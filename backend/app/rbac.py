from typing import Any

from app.customers.service import CrmValidationError

WORKSPACE_ROLES = ("Owner", "Admin", "Manager", "Member", "Viewer")

ROLE_RANK: dict[str, int] = {
    "Viewer": 1,
    "Member": 2,
    "Manager": 3,
    "Admin": 4,
    "Owner": 5,
}

RBAC_MODULES: tuple[dict[str, str], ...] = (
    {"key": "dashboard", "label": "Dashboard"},
    {"key": "crm", "label": "Customers & CRM"},
    {"key": "sales", "label": "Sales Pipeline"},
    {"key": "projects", "label": "Projects"},
    {"key": "tasks", "label": "Tasks"},
    {"key": "finance", "label": "Financial Management"},
    {"key": "analytics", "label": "Business Analytics"},
    {"key": "copilot", "label": "AI Business Copilot"},
    {"key": "pulse", "label": "Business Pulse"},
    {"key": "automation", "label": "Workflow Automation"},
    {"key": "team", "label": "Team Management"},
)

VALID_MODULE_KEYS = tuple(m["key"] for m in RBAC_MODULES)
PERMISSION_FLAGS = ("can_view", "can_create", "can_edit", "can_delete", "can_manage")


def _perm(
    *,
    view: bool = False,
    create: bool = False,
    edit: bool = False,
    delete: bool = False,
    manage: bool = False,
) -> dict[str, bool]:
    return {
        "can_view": view,
        "can_create": create,
        "can_edit": edit,
        "can_delete": delete,
        "can_manage": manage,
    }


DEFAULT_PERMISSION_MATRIX: dict[str, dict[str, dict[str, bool]]] = {
    "Owner": {
        key: _perm(view=True, create=True, edit=True, delete=True, manage=True)
        for key in VALID_MODULE_KEYS
    },
    "Admin": {
        "dashboard": _perm(view=True, manage=True),
        "crm": _perm(view=True, create=True, edit=True, delete=True, manage=True),
        "sales": _perm(view=True, create=True, edit=True, delete=True, manage=True),
        "projects": _perm(view=True, create=True, edit=True, delete=True, manage=True),
        "tasks": _perm(view=True, create=True, edit=True, delete=True, manage=True),
        "finance": _perm(view=True, create=True, edit=True, delete=True, manage=True),
        "analytics": _perm(view=True, manage=True),
        "copilot": _perm(view=True, create=True, manage=True),
        "pulse": _perm(view=True, edit=True, manage=True),
        "automation": _perm(view=True, create=True, edit=True, delete=True, manage=True),
        "team": _perm(view=True, create=True, edit=True, delete=True, manage=True),
    },
    "Manager": {
        "dashboard": _perm(view=True),
        "crm": _perm(view=True, create=True, edit=True, delete=False),
        "sales": _perm(view=True, create=True, edit=True, delete=False),
        "projects": _perm(view=True, create=True, edit=True, delete=False, manage=True),
        "tasks": _perm(view=True, create=True, edit=True, delete=True, manage=True),
        "finance": _perm(view=True, create=True, edit=False, delete=False),
        "analytics": _perm(view=True),
        "copilot": _perm(view=True, create=True),
        "pulse": _perm(view=True, edit=True),
        "automation": _perm(view=True, create=True, edit=True, delete=False),
        "team": _perm(view=True, create=True, edit=False, delete=False),
    },
    "Member": {
        "dashboard": _perm(view=True),
        "crm": _perm(view=True, create=True, edit=True),
        "sales": _perm(view=True, create=True, edit=True),
        "projects": _perm(view=True, create=True, edit=True),
        "tasks": _perm(view=True, create=True, edit=True),
        "finance": _perm(view=False),
        "analytics": _perm(view=True),
        "copilot": _perm(view=True, create=True),
        "pulse": _perm(view=True),
        "automation": _perm(view=True, create=True, edit=True),
        "team": _perm(view=True),
    },
    "Viewer": {
        "dashboard": _perm(view=True),
        "crm": _perm(view=True),
        "sales": _perm(view=True),
        "projects": _perm(view=True),
        "tasks": _perm(view=True),
        "finance": _perm(view=False),
        "analytics": _perm(view=True),
        "copilot": _perm(view=True),
        "pulse": _perm(view=True),
        "automation": _perm(view=True),
        "team": _perm(view=True),
    },
}


def resolve_role(requested_role: str | None, *, default: str = "Owner") -> str:
    raw = (requested_role or default).strip()
    for role in WORKSPACE_ROLES:
        if role.lower() == raw.lower():
            return role
    raise CrmValidationError(
        f"Role must be one of: {', '.join(WORKSPACE_ROLES)}."
    )


def build_effective_matrix(
    overrides: list[dict[str, Any]] | None = None,
) -> dict[str, dict[str, dict[str, bool]]]:
    """Merge persisted workspace overrides cleanly onto the default permission matrix."""
    matrix: dict[str, dict[str, dict[str, bool]]] = {
        role: {
            mod: dict(flags)
            for mod, flags in modules.items()
        }
        for role, modules in DEFAULT_PERMISSION_MATRIX.items()
    }
    if not overrides:
        return matrix

    for row in overrides:
        role = str(row.get("role") or "")
        module_key = str(row.get("module_key") or "")
        # Owner always preserves full workspace permissions to prevent accidental lockout.
        if role == "Owner" or role not in matrix or module_key not in matrix[role]:
            continue
        for flag in PERMISSION_FLAGS:
            if flag in row and isinstance(row[flag], bool):
                matrix[role][module_key][flag] = row[flag]

    return matrix


def has_module_permission(
    role: str,
    module_key: str,
    action: str,
    matrix: dict[str, dict[str, dict[str, bool]]] | None = None,
) -> bool:
    resolved_matrix = matrix or DEFAULT_PERMISSION_MATRIX
    perms = resolved_matrix.get(role, {}).get(module_key, {})
    flag = action if action.startswith("can_") else f"can_{action}"
    return bool(perms.get(flag, False))
