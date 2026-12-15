from flask import Flask, jsonify, request
from werkzeug.exceptions import HTTPException

from app.analytics import analytics_bp
from app.auth import auth_bp
from app.auth.middleware import register_auth_middleware
from app.automation import automation_bp
from app.config import Config, parse_cors_origins
from app.copilot import copilot_bp
from app.customers import customers_bp
from app.dashboard import dashboard_bp
from app.extensions import cors
from app.finance import finance_bp
from app.projects import projects_bp
from app.pulse import pulse_bp
from app.routes import health_bp
from app.sales import sales_bp
from app.tasks import tasks_bp
from app.team import team_bp


def create_app(config_object=Config) -> Flask:
    """Create and configure the NexFlow Flask application."""
    app = Flask(__name__)
    app.config.from_object(config_object)

    origins = parse_cors_origins(app.config.get("CORS_ORIGINS"))
    cors.init_app(
        app,
        resources={
            r"/api/*": {
                "origins": origins or ["http://localhost:5173"],
                "methods": ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
                "allow_headers": [
                    "Content-Type",
                    "Authorization",
                    "X-Workspace-Id",
                    "X-User-Role",
                    "X-Actor-Id",
                    "X-Actor-Name",
                ],
            }
        },
    )

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(customers_bp)
    app.register_blueprint(sales_bp)
    app.register_blueprint(projects_bp)
    app.register_blueprint(tasks_bp)
    app.register_blueprint(finance_bp)
    app.register_blueprint(analytics_bp)
    app.register_blueprint(copilot_bp)
    app.register_blueprint(pulse_bp)
    app.register_blueprint(automation_bp)
    app.register_blueprint(team_bp)

    register_auth_middleware(app)

    @app.errorhandler(Exception)
    def _handle_unexpected_api_error(exc: Exception):
        if isinstance(exc, HTTPException):
            if request.path.startswith("/api/"):
                return (
                    jsonify(
                        {
                            "error": {
                                "code": "http_error",
                                "message": exc.description or exc.name,
                            }
                        }
                    ),
                    exc.code or 500,
                )
            return exc
        app.logger.exception("Unhandled exception on %s %s", request.method, request.path)
        if request.path.startswith("/api/"):
            return (
                jsonify(
                    {
                        "error": {
                            "code": "internal_error",
                            "message": "An unexpected server error occurred.",
                        }
                    }
                ),
                500,
            )
        return ("Internal Server Error", 500)

    return app
