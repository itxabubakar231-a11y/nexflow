from flask import Blueprint, current_app, jsonify

health_bp = Blueprint("health", __name__, url_prefix="/api")


@health_bp.get("/health")
def health_check():
    """Return a basic health status confirming the backend is running."""
    return (
        jsonify(
            {
                "status": "ok",
                "service": "nexflow-backend",
                "environment": current_app.config.get("FLASK_ENV", "development"),
            }
        ),
        200,
    )
