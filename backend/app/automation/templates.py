from typing import Any

TRIGGER_EVENTS: tuple[dict[str, Any], ...] = (
    {
        "id": "customer.created",
        "label": "New Customer Created",
        "module": "Customers",
        "description": "Runs when a new customer profile is added in CRM.",
        "sample_fields": [
            "customer.full_name",
            "customer.company_name",
            "customer.customer_type",
            "customer.status",
        ],
    },
    {
        "id": "lead.created",
        "label": "New Lead Created",
        "module": "Customers",
        "description": "Runs when a new sales lead or opportunity is added.",
        "sample_fields": [
            "lead.title",
            "lead.status",
            "lead.estimated_value",
            "lead.source",
        ],
    },
    {
        "id": "lead.status_changed",
        "label": "Lead Status Changed",
        "module": "Sales Pipeline",
        "description": "Runs when a lead moves to a different pipeline stage.",
        "sample_fields": [
            "lead.status",
            "previous_status",
            "lead.estimated_value",
            "lead.title",
        ],
    },
    {
        "id": "project.created",
        "label": "Project Created",
        "module": "Projects",
        "description": "Runs when a new project is created.",
        "sample_fields": [
            "project.name",
            "project.status",
            "project.priority",
            "project.budget",
        ],
    },
    {
        "id": "project.status_changed",
        "label": "Project Status Changed",
        "module": "Projects",
        "description": "Runs when a project's status changes (e.g., to Completed).",
        "sample_fields": [
            "project.status",
            "previous_status",
            "project.priority",
            "project.name",
        ],
    },
    {
        "id": "task.created",
        "label": "Task Created",
        "module": "Tasks",
        "description": "Runs when a new task is created.",
        "sample_fields": [
            "task.title",
            "task.priority",
            "task.status",
            "task.project_id",
        ],
    },
    {
        "id": "task.completed",
        "label": "Task Completed",
        "module": "Tasks",
        "description": "Runs when a task transitions to Completed.",
        "sample_fields": [
            "task.title",
            "task.priority",
            "task.project_id",
            "task.customer_id",
        ],
    },
    {
        "id": "invoice.created",
        "label": "Invoice Created",
        "module": "Financial Management",
        "description": "Runs when a new invoice is issued or drafted.",
        "sample_fields": [
            "invoice.invoice_number",
            "invoice.status",
            "invoice.total_amount",
        ],
    },
    {
        "id": "invoice.payment_status_changed",
        "label": "Invoice Payment Status Changed",
        "module": "Financial Management",
        "description": "Runs when an invoice becomes Paid, Partially Paid, or Overdue.",
        "sample_fields": [
            "invoice.status",
            "previous_status",
            "invoice.balance_due",
            "invoice.total_amount",
        ],
    },
    {
        "id": "follow_up.due",
        "label": "Follow-Up Due",
        "module": "Customers",
        "description": "Runs for pending customer/lead follow-ups due today or overdue.",
        "sample_fields": [
            "follow_up.title",
            "follow_up.due_date",
            "follow_up.status",
        ],
    },
    {
        "id": "manual.triggered",
        "label": "Manual Trigger",
        "module": "Workflow Automation",
        "description": "Runs only when manually triggered by an authorized team member.",
        "sample_fields": ["note", "customer_id", "project_id"],
    },
)

CONDITION_OPERATORS: tuple[dict[str, str], ...] = (
    {"id": "equals", "label": "Equals"},
    {"id": "not_equals", "label": "Does not equal"},
    {"id": "contains", "label": "Contains"},
    {"id": "not_contains", "label": "Does not contain"},
    {"id": "greater_than", "label": "Greater than"},
    {"id": "greater_or_equal", "label": "Greater than or equal"},
    {"id": "less_than", "label": "Less than"},
    {"id": "less_or_equal", "label": "Less than or equal"},
    {"id": "is_empty", "label": "Is empty"},
    {"id": "is_not_empty", "label": "Is not empty"},
    {"id": "in", "label": "In comma-separated list"},
)

ACTION_TYPES: tuple[dict[str, Any], ...] = (
    {
        "id": "create_task",
        "label": "Create Task",
        "description": "Create a follow-through task linked to the workspace record.",
        "consequential": False,
    },
    {
        "id": "assign_task",
        "label": "Assign Task",
        "description": "Assign the created or triggered task to a team member UUID.",
        "consequential": False,
    },
    {
        "id": "create_follow_up",
        "label": "Create Follow-Up Reminder",
        "description": "Schedule a CRM follow-up linked to the customer or lead.",
        "consequential": False,
    },
    {
        "id": "update_record",
        "label": "Update Record Fields",
        "description": "Update validated status, priority, or note fields on a record.",
        "consequential": True,
    },
    {
        "id": "send_notification",
        "label": "Send Workspace Notification",
        "description": "Post an attention alert visible in Business Pulse and Dashboard.",
        "consequential": False,
    },
)

WORKFLOW_TEMPLATES: tuple[dict[str, Any], ...] = (
    {
        "key": "won-deal-onboarding",
        "name": "Won Deal Onboarding Kit",
        "description": "When a sales deal reaches Won, create an onboarding task, schedule a 2-day check-in, and notify the team.",
        "trigger_event": "lead.status_changed",
        "trigger_config": {"to_status": "Won"},
        "conditions": {
            "logic": "AND",
            "rules": [
                {"field": "lead.status", "operator": "equals", "value": "Won"},
            ],
        },
        "actions": [
            {
                "type": "create_task",
                "title": "Kickoff onboarding for {{lead.title}}",
                "description": "Prepare welcome checklist and initial project scope for won deal.",
                "priority": "High",
                "due_in_days": 2,
            },
            {
                "type": "create_follow_up",
                "title": "Welcome call with {{lead.contact_name}}",
                "due_in_days": 2,
                "notes": "Automated post-win onboarding reminder.",
            },
            {
                "type": "send_notification",
                "title": "Deal Won: {{lead.title}}",
                "description": "Onboarding task and follow-up have been created automatically.",
                "severity": "Low",
            },
        ],
        "else_actions": [],
        "requires_confirmation": False,
    },
    {
        "key": "new-customer-welcome",
        "name": "New Customer Welcome & Follow-Up",
        "description": "Automatically schedule a welcome check-in and setup task whenever a new customer joins.",
        "trigger_event": "customer.created",
        "trigger_config": {},
        "conditions": {
            "logic": "AND",
            "rules": [
                {"field": "customer.status", "operator": "not_equals", "value": "Churned"},
            ],
        },
        "actions": [
            {
                "type": "create_task",
                "title": "Verify workspace setup for {{customer.full_name}}",
                "description": "Confirm primary contact details, billing preferences, and onboarding goals.",
                "priority": "Medium",
                "due_in_days": 3,
            },
            {
                "type": "create_follow_up",
                "title": "Check-in with {{customer.full_name}}",
                "due_in_days": 3,
                "notes": "First-week customer onboarding touchpoint.",
            },
        ],
        "else_actions": [],
        "requires_confirmation": False,
    },
    {
        "key": "high-value-lead-fast-track",
        "name": "High-Value Lead Fast Track",
        "description": "When a new lead is worth $5,000 or more, create an urgent qualification task; otherwise create a standard follow-up.",
        "trigger_event": "lead.created",
        "trigger_config": {},
        "conditions": {
            "logic": "AND",
            "rules": [
                {"field": "lead.estimated_value", "operator": "greater_or_equal", "value": "5000"},
            ],
        },
        "actions": [
            {
                "type": "create_task",
                "title": "Fast-track qualification: {{lead.title}}",
                "description": "High-value opportunity requires founder review within 24 hours.",
                "priority": "Urgent",
                "due_in_days": 1,
            },
            {
                "type": "send_notification",
                "title": "High-value lead added: {{lead.title}}",
                "description": "Estimated deal value meets priority threshold ($5,000+).",
                "severity": "Medium",
            },
        ],
        "else_actions": [
            {
                "type": "create_follow_up",
                "title": "Standard intro outreach: {{lead.title}}",
                "due_in_days": 2,
                "notes": "Scheduled automatically for new lead.",
            },
        ],
        "requires_confirmation": False,
    },
    {
        "key": "overdue-invoice-escalation",
        "name": "Invoice Payment Alert & Collection",
        "description": "Notify the team and create a collection task when an invoice becomes Overdue or Partially Paid.",
        "trigger_event": "invoice.payment_status_changed",
        "trigger_config": {},
        "conditions": {
            "logic": "OR",
            "rules": [
                {"field": "invoice.status", "operator": "equals", "value": "Overdue"},
                {"field": "invoice.status", "operator": "equals", "value": "Partially Paid"},
            ],
        },
        "actions": [
            {
                "type": "create_task",
                "title": "Follow up on invoice {{invoice.invoice_number}}",
                "description": "Confirm payment schedule and remaining balance collection.",
                "priority": "High",
                "due_in_days": 1,
            },
            {
                "type": "send_notification",
                "title": "Payment update on {{invoice.invoice_number}}",
                "description": "Invoice transitioned to {{invoice.status}}; follow-up task created.",
                "severity": "High",
            },
        ],
        "else_actions": [],
        "requires_confirmation": False,
    },
    {
        "key": "project-completion-handoff",
        "name": "Project Completion Wrap-Up",
        "description": "When a project is marked Completed, create a final billing & client sign-off task.",
        "trigger_event": "project.status_changed",
        "trigger_config": {"to_status": "Completed"},
        "conditions": {
            "logic": "AND",
            "rules": [
                {"field": "project.status", "operator": "equals", "value": "Completed"},
            ],
        },
        "actions": [
            {
                "type": "create_task",
                "title": "Final sign-off & invoice check: {{project.name}}",
                "description": "Confirm all deliverables are handed over and final invoice is issued.",
                "priority": "High",
                "due_in_days": 2,
            },
            {
                "type": "send_notification",
                "title": "Project completed: {{project.name}}",
                "description": "Post-completion wrap-up task created.",
                "severity": "Low",
            },
        ],
        "else_actions": [],
        "requires_confirmation": False,
    },
)
