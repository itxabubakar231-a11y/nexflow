from flask import Blueprint, current_app, jsonify, request

from app.dashboard.repository import DatabaseUnavailableError
from app.dashboard.service import DashboardService

dashboard_bp = Blueprint("dashboard", __name__, url_prefix="/api/dashboard")


@dashboard_bp.get("/overview")
def get_dashboard_overview():
    """Return aggregated startup operations overview for the Dashboard."""
    try:
        ws_id = request.headers.get("X-Workspace-Id")
        if ws_id:
            service = DashboardService.from_app_config(
                current_app.config,
                workspace_id=ws_id,
            )
        else:
            service = DashboardService.from_app_config(current_app.config)
        overview = service.get_overview()
        return jsonify(overview), 200
    except ValueError:
        return (
            jsonify(
                {
                    "error": {
                        "code": "validation_error",
                        "message": "Invalid X-Workspace-Id header. Expected a valid UUID.",
                    }
                }
            ),
            400,
        )
    except DatabaseUnavailableError as exc:
        return (
            jsonify(
                {
                    "error": {
                        "code": "database_unavailable",
                        "message": str(exc),
                    }
                }
            ),
            503,
        )
    except Exception:
        current_app.logger.exception("Unhandled error while building dashboard overview.")
        return (
            jsonify(
                {
                    "error": {
                        "code": "internal_error",
                        "message": "Unable to generate dashboard overview due to an internal server error.",
                    }
                }
            ),
            500,
        )
