-- NexFlow Module 06: Financial Management Schema
-- Target: Supabase PostgreSQL

-- ============================================================================
-- 1. Invoices
-- ============================================================================
CREATE TABLE IF NOT EXISTS invoices (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
    project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
    opportunity_id uuid REFERENCES leads(id) ON DELETE SET NULL,
    invoice_number text NOT NULL CHECK (char_length(trim(invoice_number)) > 0),
    title text NOT NULL DEFAULT '',
    issue_date date NOT NULL DEFAULT CURRENT_DATE,
    due_date date NOT NULL,
    status text NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Sent', 'Partially Paid', 'Paid', 'Overdue', 'Cancelled')),
    subtotal numeric(12, 2) NOT NULL DEFAULT 0.00
        CHECK (subtotal >= 0),
    tax_rate numeric(5, 2) NOT NULL DEFAULT 0.00
        CHECK (tax_rate >= 0 AND tax_rate <= 100),
    tax_amount numeric(12, 2) NOT NULL DEFAULT 0.00
        CHECK (tax_amount >= 0),
    total_amount numeric(12, 2) NOT NULL DEFAULT 0.00
        CHECK (total_amount >= 0),
    paid_amount numeric(12, 2) NOT NULL DEFAULT 0.00
        CHECK (paid_amount >= 0 AND paid_amount <= total_amount),
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_invoices_dates CHECK (due_date >= issue_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_workspace_number_unique
    ON invoices (workspace_id, lower(invoice_number));

CREATE INDEX IF NOT EXISTS idx_invoices_workspace_status_due
    ON invoices (workspace_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_invoices_customer_id
    ON invoices (workspace_id, customer_id)
    WHERE customer_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_invoices_project_id
    ON invoices (workspace_id, project_id)
    WHERE project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_invoices_opportunity_id
    ON invoices (workspace_id, opportunity_id)
    WHERE opportunity_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON invoices;
CREATE TRIGGER trg_invoices_updated_at
    BEFORE UPDATE ON invoices
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 2. Invoice Line Items
-- ============================================================================
CREATE TABLE IF NOT EXISTS invoice_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    description text NOT NULL CHECK (char_length(trim(description)) > 0),
    quantity numeric(10, 2) NOT NULL DEFAULT 1.00 CHECK (quantity > 0),
    unit_price numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (unit_price >= 0),
    line_total numeric(12, 2) NOT NULL DEFAULT 0.00 CHECK (line_total >= 0),
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id
    ON invoice_items (workspace_id, invoice_id, sort_order);

DROP TRIGGER IF EXISTS trg_invoice_items_updated_at ON invoice_items;
CREATE TRIGGER trg_invoice_items_updated_at
    BEFORE UPDATE ON invoice_items
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 3. Invoice Payments
-- ============================================================================
CREATE TABLE IF NOT EXISTS invoice_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    payment_date date NOT NULL DEFAULT CURRENT_DATE,
    amount numeric(12, 2) NOT NULL CHECK (amount > 0),
    payment_method text NOT NULL DEFAULT 'Bank Transfer'
        CHECK (payment_method IN ('Bank Transfer', 'Card', 'Cash', 'Check', 'ACH', 'Wire', 'Other')),
    reference text NOT NULL DEFAULT '',
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice_id
    ON invoice_payments (workspace_id, invoice_id, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_invoice_payments_date
    ON invoice_payments (workspace_id, payment_date DESC);

DROP TRIGGER IF EXISTS trg_invoice_payments_updated_at ON invoice_payments;
CREATE TRIGGER trg_invoice_payments_updated_at
    BEFORE UPDATE ON invoice_payments
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- 4. Expenses
-- ============================================================================
CREATE TABLE IF NOT EXISTS expenses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001',
    project_id uuid REFERENCES projects(id) ON DELETE SET NULL,
    customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
    category text NOT NULL DEFAULT 'Operations'
        CHECK (category IN (
            'Software & Tools',
            'Payroll & Contractors',
            'Marketing',
            'Office & Operations',
            'Travel',
            'Professional Services',
            'Taxes & Fees',
            'Operations',
            'Other'
        )),
    description text NOT NULL CHECK (char_length(trim(description)) > 0),
    amount numeric(12, 2) NOT NULL CHECK (amount > 0),
    expense_date date NOT NULL DEFAULT CURRENT_DATE,
    payment_method text NOT NULL DEFAULT 'Card'
        CHECK (payment_method IN ('Bank Transfer', 'Card', 'Cash', 'Check', 'ACH', 'Wire', 'Other')),
    notes text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_expenses_workspace_date
    ON expenses (workspace_id, expense_date DESC);

CREATE INDEX IF NOT EXISTS idx_expenses_workspace_category
    ON expenses (workspace_id, category, expense_date DESC);

CREATE INDEX IF NOT EXISTS idx_expenses_project_id
    ON expenses (workspace_id, project_id)
    WHERE project_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON expenses;
CREATE TRIGGER trg_expenses_updated_at
    BEFORE UPDATE ON expenses
    FOR EACH ROW
    EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Row Level Security (RLS) & Privileges
-- Backend service_role / secret key bypasses RLS and enforces workspace_id scoping.
-- ============================================================================
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoice_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
    ON TABLE invoices, invoice_items, invoice_payments, expenses
    TO service_role;
