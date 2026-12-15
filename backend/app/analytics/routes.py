from functools import wraps
from flask import Blueprint, current_app, jsonify, request

from app.analytics.service import AnalyticsService
from app.customers.service import CrmValidationError
from app.supabase_client import DatabaseUnavailableError, SchemaNotInitializedError

analytics_bp = Blueprint("analytics", __name__, url_prefix="/api/analytics")


def _service() -> AnalyticsService:
    return AnalyticsService.from_app_config(
        current_app.config,
        requested_workspace_id=request.headers.get("X-Workspace-Id"),
    )


def _error_response(code: str, message: str, status_code: int):
    return jsonify({"error": {"code": code, "message": message}}), status_code


def _handle_analytics_errors(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except CrmValidationError as exc:
            return _error_response("validation_error", str(exc), 400)
        except SchemaNotInitializedError as exc:
            return _error_response("schema_not_initialized", str(exc), 503)
        except DatabaseUnavailableError as exc:
            return _error_response("database_unavailable", str(exc), 503)

    return wrapper


def _range_args() -> tuple[str, str, str]:
    return (
        request.args.get("range", "30d"),
        request.args.get("start_date", ""),
        request.args.get("end_date", ""),
    )


@analytics_bp.get("/overview")
@_handle_analytics_errors
def get_analytics_overview():
    range_preset, start_date, end_date = _range_args()
    return (
        jsonify(
            _service().get_overview(
                range_preset=range_preset,
                start_date=start_date,
                end_date=end_date,
            )
        ),
        200,
    )


@analytics_bp.get("/financial")
@_handle_analytics_errors
def get_financial_analytics():
    range_preset, start_date, end_date = _range_args()
    return (
        jsonify(
            _service().get_financial(
                range_preset=range_preset,
                start_date=start_date,
                end_date=end_date,
            )
        ),
        200,
    )


@analytics_bp.get("/sales")
@_handle_analytics_errors
def get_sales_analytics():
    range_preset, start_date, end_date = _range_args()
    return (
        jsonify(
            _service().get_sales(
                range_preset=range_preset,
                start_date=start_date,
                end_date=end_date,
            )
        ),
        200,
    )


@analytics_bp.get("/customers")
@_handle_analytics_errors
def get_customer_analytics():
    range_preset, start_date, end_date = _range_args()
    return (
        jsonify(
            _service().get_customers(
                range_preset=range_preset,
                start_date=start_date,
                end_date=end_date,
            )
        ),
        200,
    )


@analytics_bp.get("/projects")
@_handle_analytics_errors
def get_project_analytics():
    range_preset, start_date, end_date = _range_args()
    return (
        jsonify(
            _service().get_projects(
                range_preset=range_preset,
                start_date=start_date,
                end_date=end_date,
            )
        ),
        200,
    )


@analytics_bp.get("/tasks")
@_handle_analytics_errors
def get_task_analytics():
    range_preset, start_date, end_date = _range_args()
    return (
        jsonify(
            _service().get_tasks(
                range_preset=range_preset,
                start_date=start_date,
                end_date=end_date,
            )
        ),
        200,
    )


@analytics_bp.get("/insights")
@_handle_analytics_errors
def get_analytics_insights():
    range_preset, start_date, end_date = _range_args()
    return (
        jsonify(
            _service().get_insights(
                range_preset=range_preset,
                start_date=start_date,
                end_date=end_date,
            )
        ),
        200,
    )
