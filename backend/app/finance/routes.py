from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.automation.dispatcher import dispatch_domain_event

from app.customers.service import (
    CrmConflictError,
    CrmNotFoundError,
    CrmValidationError,
)
from app.finance.service import FinanceService
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

finance_bp = Blueprint("finance", __name__, url_prefix="/api/finance")


def _service() -> FinanceService:
    return FinanceService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_finance_errors(fn):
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


@finance_bp.get("/overview")
@_handle_finance_errors
def get_finance_overview():
    return jsonify(_service().get_overview()), 200


@finance_bp.get("/invoices")
@_handle_finance_errors
def list_invoices():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError as exc:
        raise CrmValidationError("page and per_page must be integers.") from exc

    overdue_only = request.args.get("overdue_only", "").lower() in {"1", "true", "yes"}
    result = _service().list_invoices(
        search=request.args.get("search", ""),
        status=request.args.get("status", ""),
        customer_id=request.args.get("customer_id", ""),
        project_id=request.args.get("project_id", ""),
        overdue_only=overdue_only,
        sort_by=request.args.get("sort_by", "created_at"),
        sort_dir=request.args.get("sort_dir", "desc"),
        page=page,
        per_page=per_page,
    )
    return jsonify(result), 200


@finance_bp.post("/invoices")
@_handle_finance_errors
def create_invoice():
    body = _json_body()
    allow_dup = bool(body.get("allow_duplicate", False))
    created = _service().create_invoice(body, allow_duplicate_opportunity=allow_dup)
    dispatch_domain_event(
        "invoice.created",
        {
            "invoice": created,
            "invoice_id": created.get("id"),
            "customer_id": created.get("customer_id"),
            "project_id": created.get("project_id"),
        },
        event_key=f"invoice.created:{created.get('id')}",
    )
    return jsonify({"data": created}), 201


@finance_bp.get("/invoices/<invoice_id>")
@_handle_finance_errors
def get_invoice_detail(invoice_id: str):
    return jsonify({"data": _service().get_invoice_detail(invoice_id)}), 200


@finance_bp.patch("/invoices/<invoice_id>")
@_handle_finance_errors
def update_invoice(invoice_id: str):
    body = _json_body()
    updated = _service().update_invoice(invoice_id, body)
    if "status" in body:
        dispatch_domain_event(
            "invoice.payment_status_changed",
            {
                "invoice": updated,
                "invoice_id": updated.get("id"),
                "customer_id": updated.get("customer_id"),
                "project_id": updated.get("project_id"),
            },
            event_key=f"invoice.payment_status_changed:{invoice_id}:{updated.get('status')}:{updated.get('updated_at', '')}",
        )
    return jsonify({"data": updated}), 200


@finance_bp.delete("/invoices/<invoice_id>")
@_handle_finance_errors
def delete_invoice(invoice_id: str):
    _service().delete_invoice(invoice_id)
    return jsonify({"deleted": True}), 200


@finance_bp.post("/invoices/<invoice_id>/payments")
@_handle_finance_errors
def record_invoice_payment(invoice_id: str):
    result = _service().record_payment(invoice_id, _json_body())
    inv = result.get("invoice") or {}
    dispatch_domain_event(
        "invoice.payment_status_changed",
        {
            "invoice": inv,
            "payment": result.get("payment"),
            "invoice_id": inv.get("id"),
            "customer_id": inv.get("customer_id"),
            "project_id": inv.get("project_id"),
        },
        event_key=f"invoice.payment_status_changed:{invoice_id}:{inv.get('status')}:{inv.get('paid_amount')}",
    )
    return jsonify({"data": result}), 201


@finance_bp.delete("/payments/<payment_id>")
@_handle_finance_errors
def delete_payment(payment_id: str):
    result = _service().delete_payment(payment_id)
    return jsonify(result), 200


@finance_bp.get("/expenses")
@_handle_finance_errors
def list_expenses():
    try:
        page = int(request.args.get("page", "1"))
        per_page = int(request.args.get("per_page", "50"))
    except ValueError as exc:
        raise CrmValidationError("page and per_page must be integers.") from exc

    result = _service().list_expenses(
        search=request.args.get("search", ""),
        category=request.args.get("category", ""),
        payment_method=request.args.get("payment_method", ""),
        project_id=request.args.get("project_id", ""),
        customer_id=request.args.get("customer_id", ""),
        date_from=request.args.get("date_from", ""),
        date_to=request.args.get("date_to", ""),
        sort_by=request.args.get("sort_by", "expense_date"),
        sort_dir=request.args.get("sort_dir", "desc"),
        page=page,
        per_page=per_page,
    )
    return jsonify(result), 200


@finance_bp.post("/expenses")
@_handle_finance_errors
def create_expense():
    created = _service().create_expense(_json_body())
    return jsonify({"data": created}), 201


@finance_bp.get("/expenses/<expense_id>")
@_handle_finance_errors
def get_expense(expense_id: str):
    return jsonify({"data": _service().get_expense(expense_id)}), 200


@finance_bp.patch("/expenses/<expense_id>")
@_handle_finance_errors
def update_expense(expense_id: str):
    updated = _service().update_expense(expense_id, _json_body())
    return jsonify({"data": updated}), 200


@finance_bp.delete("/expenses/<expense_id>")
@_handle_finance_errors
def delete_expense(expense_id: str):
    _service().delete_expense(expense_id)
    return jsonify({"deleted": True}), 200
