from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.automation.dispatcher import dispatch_domain_event

from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmValidationError,
)
from app.sales.service import SalesPipelineService
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

sales_bp = Blueprint("sales", __name__, url_prefix="/api/sales")


def _service() -> SalesPipelineService:
    return SalesPipelineService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_sales_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except CrmValidationError as exc:
            return _error_response("validation_error", str(exc), 400)
        except CrmNotFoundError as exc:
            return _error_response("not_found", str(exc), 404)
        except CrmConflictError as exc:
            return _error_response("conflict", str(exc), 409)
        except SchemaNotInitializedError as exc:
            return _error_response("schema_not_initialized", str(exc), 503)
        except DatabaseUnavailableError as exc:
            return _error_response("database_unavailable", str(exc), 503)

    return wrapper


def _json_body() -> dict:
    payload = request.get_json(silent=True)
    if payload is None:
        raise CrmValidationError("Request body must be valid JSON.")
    return payload


@sales_bp.get("/pipeline")
@_handle_sales_errors
def get_pipeline():
    data = _service().get_pipeline(
        search=request.args.get("search", ""),
        status=request.args.get("status", ""),
        close_from=request.args.get("close_from", ""),
        close_to=request.args.get("close_to", ""),
        closing_window=request.args.get("closing_window", ""),
        sort_by=request.args.get("sort_by", "updated_at"),
        sort_dir=request.args.get("sort_dir", "desc"),
    )
    return jsonify(data), 200


@sales_bp.get("/analytics")
@_handle_sales_errors
def get_sales_analytics():
    return jsonify(_service().get_analytics()), 200


@sales_bp.get("/opportunities/<lead_id>")
@_handle_sales_errors
def get_opportunity_detail(lead_id: str):
    return jsonify({"data": _service().get_opportunity_detail(lead_id)}), 200


@sales_bp.patch("/opportunities/<lead_id>/stage")
@_handle_sales_errors
def update_opportunity_stage(lead_id: str):
    result = _service().update_stage(lead_id, _json_body())
    opp = result.get("opportunity") or {}
    if opp.get("status") != result.get("previous_status"):
        dispatch_domain_event(
            "lead.status_changed",
            {
                "lead": opp,
                "lead_id": opp.get("id"),
                "customer_id": opp.get("customer_id"),
                "previous_status": result.get("previous_status"),
            },
            event_key=f"lead.status_changed:{lead_id}:{opp.get('status')}:{opp.get('updated_at', '')}",
        )
    return jsonify({"data": result}), 200


@sales_bp.patch("/opportunities/<lead_id>")
@_handle_sales_errors
def update_opportunity(lead_id: str):
    updated = _service().update_opportunity(lead_id, _json_body())
    return jsonify({"data": updated}), 200


@sales_bp.post("/opportunities/<lead_id>/won-actions")
@_handle_sales_errors
def run_won_deal_actions(lead_id: str):
    result = _service().handle_won_actions(lead_id, _json_body())
    return jsonify({"data": result}), 200
