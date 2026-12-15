from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.automation.dispatcher import dispatch_domain_event

from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmService,
    CrmValidationError,
)
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

customers_bp = Blueprint("customers", __name__, url_prefix="/api")


def _service() -> CrmService:
    return CrmService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_crm_errors(fn):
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


@customers_bp.get("/crm/overview")
@_handle_crm_errors
def get_crm_overview():
    return jsonify(_service().get_overview()), 200


@customers_bp.get("/customers")
@_handle_crm_errors
def list_customers():
    customers = _service().list_customers(
        search=request.args.get("search", ""),
        customer_type=request.args.get("customer_type", ""),
        status=request.args.get("status", ""),
    )
    return jsonify({"data": customers, "meta": {"total": len(customers)}}), 200


@customers_bp.post("/customers")
@_handle_crm_errors
def create_customer():
    created = _service().create_customer(_json_body())
    dispatch_domain_event(
        "customer.created",
        {"customer": created, "customer_id": created.get("id")},
        event_key=f"customer.created:{created.get('id')}",
    )
    return jsonify({"data": created}), 201


@customers_bp.get("/customers/<customer_id>")
@_handle_crm_errors
def get_customer_profile(customer_id: str):
    profile = _service().get_customer_profile(customer_id)
    return jsonify({"data": profile}), 200


@customers_bp.patch("/customers/<customer_id>")
@_handle_crm_errors
def update_customer(customer_id: str):
    updated = _service().update_customer(customer_id, _json_body())
    return jsonify({"data": updated}), 200


@customers_bp.delete("/customers/<customer_id>")
@_handle_crm_errors
def delete_customer(customer_id: str):
    _service().delete_customer(customer_id)
    return jsonify({"deleted": True}), 200


@customers_bp.get("/customers/<customer_id>/interactions")
@_handle_crm_errors
def list_customer_interactions(customer_id: str):
    # Ensure customer exists in workspace before listing interactions.
    _service().get_customer_profile(customer_id)
    interactions = _service().list_interactions(customer_id=customer_id)
    return jsonify({"data": interactions, "meta": {"total": len(interactions)}}), 200


@customers_bp.post("/customers/<customer_id>/interactions")
@_handle_crm_errors
def create_customer_interaction(customer_id: str):
    created = _service().create_interaction(customer_id, _json_body())
    return jsonify({"data": created}), 201


@customers_bp.get("/interactions")
@_handle_crm_errors
def list_all_interactions():
    interactions = _service().list_interactions(
        customer_id=request.args.get("customer_id", ""),
        lead_id=request.args.get("lead_id", ""),
    )
    return jsonify({"data": interactions, "meta": {"total": len(interactions)}}), 200


@customers_bp.get("/leads")
@_handle_crm_errors
def list_leads():
    leads = _service().list_leads(
        search=request.args.get("search", ""),
        status=request.args.get("status", ""),
        customer_id=request.args.get("customer_id", ""),
    )
    return jsonify({"data": leads, "meta": {"total": len(leads)}}), 200


@customers_bp.post("/leads")
@_handle_crm_errors
def create_lead():
    created = _service().create_lead(_json_body())
    dispatch_domain_event(
        "lead.created",
        {
            "lead": created,
            "lead_id": created.get("id"),
            "customer_id": created.get("customer_id"),
        },
        event_key=f"lead.created:{created.get('id')}",
    )
    return jsonify({"data": created}), 201


@customers_bp.get("/leads/<lead_id>")
@_handle_crm_errors
def get_lead_detail(lead_id: str):
    detail = _service().get_lead_detail(lead_id)
    return jsonify({"data": detail}), 200


@customers_bp.patch("/leads/<lead_id>")
@_handle_crm_errors
def update_lead(lead_id: str):
    body = _json_body()
    updated = _service().update_lead(lead_id, body)
    if "status" in body:
        dispatch_domain_event(
            "lead.status_changed",
            {
                "lead": updated,
                "lead_id": updated.get("id"),
                "customer_id": updated.get("customer_id"),
            },
            event_key=f"lead.status_changed:{lead_id}:{updated.get('status')}:{updated.get('updated_at', '')}",
        )
    return jsonify({"data": updated}), 200


@customers_bp.delete("/leads/<lead_id>")
@_handle_crm_errors
def delete_lead(lead_id: str):
    _service().delete_lead(lead_id)
    return jsonify({"deleted": True}), 200


@customers_bp.get("/follow-ups")
@_handle_crm_errors
def list_follow_ups():
    follow_ups = _service().list_follow_ups(
        status=request.args.get("status", ""),
        customer_id=request.args.get("customer_id", ""),
        lead_id=request.args.get("lead_id", ""),
    )
    return jsonify({"data": follow_ups, "meta": {"total": len(follow_ups)}}), 200


@customers_bp.post("/follow-ups")
@_handle_crm_errors
def create_follow_up():
    created = _service().create_follow_up(_json_body())
    return jsonify({"data": created}), 201


@customers_bp.patch("/follow-ups/<follow_up_id>")
@_handle_crm_errors
def update_follow_up(follow_up_id: str):
    updated = _service().update_follow_up(follow_up_id, _json_body())
    return jsonify({"data": updated}), 200


@customers_bp.delete("/follow-ups/<follow_up_id>")
@_handle_crm_errors
def delete_follow_up(follow_up_id: str):
    _service().delete_follow_up(follow_up_id)
    return jsonify({"deleted": True}), 200
