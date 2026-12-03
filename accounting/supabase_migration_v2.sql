-- ==============================================================================
-- PHILIPPINE GOVERNMENT ACCOUNTING FORMS & RECORDS MANAGEMENT SYSTEM (COA / GAM)
-- PHASE 2: HYBRID RELATIONAL + JSONB DATABASE ARCHITECTURE MIGRATION (v2.0)
-- Target: Supabase PostgreSQL 15+
-- Course: ITELEC 101 - BSIT 3A
-- ==============================================================================
-- This script is idempotent and upgrades the existing v1 schema without
-- discarding legacy tables (accounting_records remains intact for migration).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ==============================================================================
-- 0. UTILITY TRIGGER FUNCTION: updated_at
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$;

-- ==============================================================================
-- 1. CORE REFERENCE & IDENTITY TABLES
-- ==============================================================================

-- 1.1 User Profiles (Linked to Supabase Auth: auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    full_name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'accounting_staff'
        CHECK (role IN ('admin', 'accounting_staff', 'reviewer', 'approver', 'accountant', 'auditor')),
    agency TEXT DEFAULT 'Government Agency / State University',
    department TEXT DEFAULT 'Accounting Division',
    designation TEXT DEFAULT 'Accounting Officer',
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.profiles
    ADD COLUMN IF NOT EXISTS email TEXT,
    ADD COLUMN IF NOT EXISTS full_name TEXT,
    ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'accounting_staff',
    ADD COLUMN IF NOT EXISTS agency TEXT DEFAULT 'Government Agency / State University',
    ADD COLUMN IF NOT EXISTS department TEXT DEFAULT 'Accounting Division',
    ADD COLUMN IF NOT EXISTS designation TEXT DEFAULT 'Accounting Officer',
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
    CHECK (role IN ('admin', 'accounting_staff', 'reviewer', 'approver', 'accountant', 'auditor')) NOT VALID;

-- Auto-create profile when a new user registers via Supabase Auth
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_role TEXT;
BEGIN
    -- Prevent privilege escalation: only allow non-admin roles on self-signup, default to accounting_staff
    v_role := COALESCE(NEW.raw_user_meta_data->>'role', 'accounting_staff');
    IF v_role NOT IN ('accounting_staff', 'reviewer', 'approver', 'accountant', 'auditor') THEN
        v_role := 'accounting_staff';
    END IF;

    INSERT INTO public.profiles (id, email, full_name, role, agency, department)
    VALUES (
        NEW.id,
        NEW.email,
        COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
        v_role,
        COALESCE(NEW.raw_user_meta_data->>'agency', 'Government Agency / State University'),
        COALESCE(NEW.raw_user_meta_data->>'department', 'Accounting Division')
    )
    ON CONFLICT (id) DO NOTHING;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 1.2 Fund Sources (GAM Fund Clusters)
CREATE TABLE IF NOT EXISTS public.fund_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fund_code TEXT UNIQUE NOT NULL,
    fund_cluster_name TEXT NOT NULL,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.fund_sources (fund_code, fund_cluster_name, description) VALUES
    ('01', '01 - Regular Agency Fund', 'General Fund / Regular Agency Appropriations'),
    ('02', '02 - Foreign Assisted Projects Fund', 'Loans and Grants from Foreign Institutions'),
    ('03', '03 - Special Account - Locally Funded', 'Special Accounts in the General Fund (SAGF)'),
    ('05', '05 - Internally Generated Funds', 'Retained Income / Revolving Funds (SUCs)'),
    ('06', '06 - Business Related Funds', 'Income from Business-Type Activities'),
    ('07', '07 - Trust Receipts', 'Funds Held in Trust for Specific Purposes')
ON CONFLICT (fund_code) DO NOTHING;

-- 1.3 Accounting Periods
CREATE TABLE IF NOT EXISTS public.accounting_periods (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    fiscal_year INT NOT NULL,
    period_month INT NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    period_name TEXT NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_closed BOOLEAN NOT NULL DEFAULT false,
    closed_by UUID REFERENCES public.profiles(id),
    closed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (fiscal_year, period_month)
);

-- Seed 2026 Accounting Periods
INSERT INTO public.accounting_periods (fiscal_year, period_month, period_name, start_date, end_date, is_closed)
SELECT
    2026,
    m,
    TO_CHAR(MAKE_DATE(2026, m, 1), 'Month YYYY'),
    MAKE_DATE(2026, m, 1),
    (MAKE_DATE(2026, m, 1) + INTERVAL '1 month - 1 day')::DATE,
    false
FROM generate_series(1, 12) AS m
ON CONFLICT (fiscal_year, period_month) DO NOTHING;

-- 1.4 Chart of Accounts (Philippine UACS)
CREATE TABLE IF NOT EXISTS public.chart_of_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uacs_code TEXT UNIQUE NOT NULL,
    account_title TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('Asset', 'Liability', 'Equity', 'Income', 'Expense')),
    normal_balance TEXT NOT NULL CHECK (normal_balance IN ('debit', 'credit')),
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.chart_of_accounts (uacs_code, account_title, account_type, normal_balance) VALUES
    ('1-01-01-010', 'Cash - Collecting Officers', 'Asset', 'debit'),
    ('1-01-04-040', 'Cash - Modified Disbursement System (MDS), Regular', 'Asset', 'debit'),
    ('1-03-05-020', 'Due from Officers and Employees', 'Asset', 'debit'),
    ('1-04-04-010', 'Office Supplies Inventory', 'Asset', 'debit'),
    ('1-06-05-020', 'Office Equipment', 'Asset', 'debit'),
    ('1-06-05-030', 'Information and Communication Technology Equipment', 'Asset', 'debit'),
    ('1-99-01-010', 'Advances for Operating Expenses', 'Asset', 'debit'),
    ('1-99-01-040', 'Advances to Officers and Employees', 'Asset', 'debit'),
    ('2-01-01-010', 'Accounts Payable', 'Liability', 'credit'),
    ('2-02-01-010', 'Due to BIR', 'Liability', 'credit'),
    ('3-01-01-010', 'Accumulated Surplus/(Deficit)', 'Equity', 'credit'),
    ('4-03-01-010', 'Subsidy from National Government', 'Income', 'credit'),
    ('5-02-01-010', 'Traveling Expenses - Local', 'Expense', 'debit'),
    ('5-02-03-010', 'Office Supplies Expenses', 'Expense', 'debit'),
    ('5-02-03-990', 'Other Supplies and Materials Expenses', 'Expense', 'debit'),
    ('5-02-13-050', 'Repairs and Maintenance - Machinery and Equipment', 'Expense', 'debit')
ON CONFLICT (uacs_code) DO NOTHING;

-- ==============================================================================
-- 2. CENTRALIZED TRANSACTION MANAGEMENT TABLES
-- ==============================================================================

-- Document Numbering Sequences per Form Type & Year
CREATE TABLE IF NOT EXISTS public.document_sequences (
    form_id TEXT NOT NULL,
    fiscal_year INT NOT NULL,
    last_seq INT NOT NULL DEFAULT 0,
    PRIMARY KEY (form_id, fiscal_year)
);

-- 2.1 Master Transactions Table
CREATE TABLE IF NOT EXISTS public.transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_no TEXT NOT NULL,
    form_id TEXT NOT NULL CHECK (form_id IN (
        'app5_gl', 'app6_sl', 'app32_dv', 'app36_jev',
        'app44_lr', 'app57_slc', 'app58_sc', 'app60_pr', 'app61_po'
    )),
    appendix TEXT NOT NULL,
    transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
    fiscal_year INT NOT NULL DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INT,
    entity_name TEXT NOT NULL,
    fund_source_id UUID REFERENCES public.fund_sources(id),
    fund_cluster TEXT NOT NULL DEFAULT '01 - Regular Agency Fund',
    department_office TEXT,
    responsibility_center TEXT,
    payee_or_supplier TEXT,
    description TEXT NOT NULL DEFAULT '',
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (total_amount >= 0),
    status TEXT NOT NULL DEFAULT 'Draft'
        CHECK (status IN ('Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected', 'Posted', 'Cancelled')),
    source_transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    rejection_reason TEXT,
    cancellation_reason TEXT,
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    reviewed_at TIMESTAMPTZ,
    approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    approved_at TIMESTAMPTZ,
    posted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    posted_at TIMESTAMPTZ,
    cancelled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (form_id, fiscal_year, document_no)
);

ALTER TABLE public.transactions
    ADD COLUMN IF NOT EXISTS document_no TEXT,
    ADD COLUMN IF NOT EXISTS form_id TEXT,
    ADD COLUMN IF NOT EXISTS appendix TEXT,
    ADD COLUMN IF NOT EXISTS transaction_date DATE DEFAULT CURRENT_DATE,
    ADD COLUMN IF NOT EXISTS fiscal_year INT DEFAULT EXTRACT(YEAR FROM CURRENT_DATE)::INT,
    ADD COLUMN IF NOT EXISTS entity_name TEXT,
    ADD COLUMN IF NOT EXISTS fund_cluster TEXT DEFAULT '01 - Regular Agency Fund',
    ADD COLUMN IF NOT EXISTS department_office TEXT,
    ADD COLUMN IF NOT EXISTS responsibility_center TEXT,
    ADD COLUMN IF NOT EXISTS payee_or_supplier TEXT,
    ADD COLUMN IF NOT EXISTS description TEXT DEFAULT '',
    ADD COLUMN IF NOT EXISTS total_amount NUMERIC(15, 2) DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'Draft',
    ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_form_id ON public.transactions(form_id);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON public.transactions(status);
CREATE INDEX IF NOT EXISTS idx_transactions_date ON public.transactions(transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_fiscal_year ON public.transactions(fiscal_year);
CREATE INDEX IF NOT EXISTS idx_transactions_created_by ON public.transactions(created_by);
CREATE INDEX IF NOT EXISTS idx_transactions_doc_no ON public.transactions(document_no);
CREATE INDEX IF NOT EXISTS idx_transactions_payee ON public.transactions(payee_or_supplier);

DROP TRIGGER IF EXISTS trg_transactions_updated_at ON public.transactions;
CREATE TRIGGER trg_transactions_updated_at
    BEFORE UPDATE ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2.2 Transaction Line Items (Shared across PR, PO, LR, DV Particulars, Inventory)
CREATE TABLE IF NOT EXISTS public.transaction_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    line_order INT NOT NULL DEFAULT 1,
    stock_no TEXT,
    unit TEXT,
    description TEXT NOT NULL,
    responsibility_center TEXT,
    mfo_pap TEXT,
    quantity NUMERIC(12, 2) NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    unit_cost NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (unit_cost >= 0),
    total_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    item_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.transaction_items ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_transaction_items_tx_id ON public.transaction_items(transaction_id);

-- 2.3 Transaction Accounting Entries (Debit/Credit lines for DV, JEV, etc.)
CREATE TABLE IF NOT EXISTS public.accounting_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    line_order INT NOT NULL DEFAULT 1,
    account_id UUID REFERENCES public.chart_of_accounts(id),
    uacs_code TEXT,
    account_title TEXT NOT NULL,
    responsibility_center TEXT,
    sl_code TEXT,
    account_of TEXT,
    debit NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (debit >= 0),
    credit NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (credit >= 0),
    explanation TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_debit_or_credit CHECK (NOT (debit > 0 AND credit > 0))
);

ALTER TABLE public.accounting_entries
    ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS uacs_code TEXT;
CREATE INDEX IF NOT EXISTS idx_accounting_entries_tx_id ON public.accounting_entries(transaction_id);
CREATE INDEX IF NOT EXISTS idx_accounting_entries_uacs ON public.accounting_entries(uacs_code);

-- 2.4 Workflow Approvals History
CREATE TABLE IF NOT EXISTS public.approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    action TEXT NOT NULL CHECK (action IN ('submit', 'review', 'approve', 'reject', 'post', 'cancel', 'reverse')),
    from_status TEXT NOT NULL,
    to_status TEXT NOT NULL,
    acted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    role_at_action TEXT,
    remarks TEXT,
    acted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.approvals
    ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS acted_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_approvals_tx_id ON public.approvals(transaction_id, acted_at DESC);

-- 2.5 Append-Only Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    table_name TEXT NOT NULL,
    record_id UUID,
    transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
    action TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'STATUS_CHANGE', 'POST', 'CANCEL', 'LOGIN')),
    old_values JSONB,
    new_values JSONB,
    changed_fields TEXT[],
    performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.audit_logs
    ADD COLUMN IF NOT EXISTS table_name TEXT,
    ADD COLUMN IF NOT EXISTS record_id UUID,
    ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS action TEXT,
    ADD COLUMN IF NOT EXISTS old_values JSONB,
    ADD COLUMN IF NOT EXISTS new_values JSONB,
    ADD COLUMN IF NOT EXISTS changed_fields TEXT[],
    ADD COLUMN IF NOT EXISTS performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS performed_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- If audit_logs pre-existed from another project with extra NOT NULL columns (e.g. module, description), drop NOT NULL on them
DO $$
DECLARE col RECORD;
BEGIN
    FOR col IN
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'audit_logs'
          AND is_nullable = 'NO'
          AND column_name NOT IN ('id', 'table_name', 'action', 'performed_at')
    LOOP
        EXECUTE format('ALTER TABLE public.audit_logs ALTER COLUMN %I DROP NOT NULL', col.column_name);
    END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_audit_logs_tx_id ON public.audit_logs(transaction_id, performed_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_performed_at ON public.audit_logs(performed_at DESC);

-- 2.6 Supporting Document Attachments
CREATE TABLE IF NOT EXISTS public.attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    file_size BIGINT NOT NULL CHECK (file_size > 0 AND file_size <= 10485760),
    uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.attachments
    ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS uploaded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_attachments_tx_id ON public.attachments(transaction_id);

-- ==============================================================================
-- 3. SPECIALIZED ACCOUNTING & DOCUMENT TABLES
-- ==============================================================================

-- 3.1 General Ledger Entries (Generated strictly upon posting)
CREATE TABLE IF NOT EXISTS public.general_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
    accounting_entry_id UUID REFERENCES public.accounting_entries(id) ON DELETE SET NULL,
    account_id UUID REFERENCES public.chart_of_accounts(id),
    entity_name TEXT NOT NULL,
    fund_cluster TEXT NOT NULL,
    uacs_code TEXT NOT NULL,
    account_title TEXT NOT NULL,
    entry_date DATE NOT NULL,
    fiscal_year INT NOT NULL,
    particulars TEXT NOT NULL,
    reference_no TEXT NOT NULL,
    debit NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (debit >= 0),
    credit NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (credit >= 0),
    running_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    posted_by UUID REFERENCES public.profiles(id),
    posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.general_ledger_entries
    ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS uacs_code TEXT,
    ADD COLUMN IF NOT EXISTS entry_date DATE,
    ADD COLUMN IF NOT EXISTS posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_gl_entries_uacs_date ON public.general_ledger_entries(uacs_code, entry_date, posted_at);
ALTER TABLE public.general_ledger_entries ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_gl_entries_tx_id ON public.general_ledger_entries(transaction_id);

-- 3.2 Subsidiary Ledger Entries (Generated upon posting when SL code is specified)
CREATE TABLE IF NOT EXISTS public.subsidiary_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE RESTRICT,
    accounting_entry_id UUID REFERENCES public.accounting_entries(id) ON DELETE SET NULL,
    entity_name TEXT NOT NULL,
    fund_cluster TEXT NOT NULL,
    account_of TEXT NOT NULL,
    gl_code TEXT NOT NULL,
    sl_code TEXT NOT NULL,
    entry_date DATE NOT NULL,
    fiscal_year INT NOT NULL,
    particulars TEXT NOT NULL,
    reference_no TEXT NOT NULL,
    debit NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (debit >= 0),
    credit NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (credit >= 0),
    running_balance NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    posted_by UUID REFERENCES public.profiles(id),
    posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.subsidiary_ledger_entries
    ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS sl_code TEXT,
    ADD COLUMN IF NOT EXISTS entry_date DATE,
    ADD COLUMN IF NOT EXISTS posted_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
CREATE INDEX IF NOT EXISTS idx_sl_entries_sl_code ON public.subsidiary_ledger_entries(sl_code, entry_date);
ALTER TABLE public.subsidiary_ledger_entries ADD COLUMN IF NOT EXISTS transaction_id UUID REFERENCES public.transactions(id) ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS idx_sl_entries_tx_id ON public.subsidiary_ledger_entries(transaction_id);

-- 3.3 Upgrade existing v1 tables with transaction_id link
ALTER TABLE IF EXISTS public.disbursement_vouchers
    ADD COLUMN IF NOT EXISTS transaction_id UUID UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE;

ALTER TABLE IF EXISTS public.journal_entry_vouchers
    ADD COLUMN IF NOT EXISTS transaction_id UUID UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE;

ALTER TABLE IF EXISTS public.purchase_orders
    ADD COLUMN IF NOT EXISTS transaction_id UUID UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
    ADD COLUMN IF NOT EXISTS pr_id UUID;

-- 3.4 Liquidation Reports (Appendix 44)
CREATE TABLE IF NOT EXISTS public.liquidation_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID UNIQUE NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    serial_no TEXT NOT NULL,
    period_covered TEXT,
    responsibility_center_code TEXT,
    cash_advance_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    dv_no_date TEXT,
    total_spent NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    refunded_amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    or_no_date TEXT,
    amount_to_reimburse NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    claimant_name TEXT,
    supervisor_name TEXT,
    accountant_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.liquidation_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    liquidation_id UUID NOT NULL REFERENCES public.liquidation_reports(id) ON DELETE CASCADE,
    line_order INT NOT NULL DEFAULT 1,
    particulars TEXT NOT NULL,
    amount NUMERIC(15, 2) NOT NULL DEFAULT 0.00
);

-- 3.5 Supplies Ledger Card Entries (Appendix 57)
CREATE TABLE IF NOT EXISTS public.supplies_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    item_code TEXT NOT NULL,
    item_description TEXT NOT NULL,
    unit_of_measurement TEXT NOT NULL,
    entry_date DATE NOT NULL,
    reference_no TEXT,
    receipt_qty NUMERIC(12, 2) DEFAULT 0,
    receipt_unit_cost NUMERIC(15, 2) DEFAULT 0,
    receipt_total_cost NUMERIC(15, 2) DEFAULT 0,
    issue_qty NUMERIC(12, 2) DEFAULT 0,
    issue_unit_cost NUMERIC(15, 2) DEFAULT 0,
    issue_total_cost NUMERIC(15, 2) DEFAULT 0,
    balance_qty NUMERIC(12, 2) DEFAULT 0,
    balance_unit_cost NUMERIC(15, 2) DEFAULT 0,
    balance_total_cost NUMERIC(15, 2) DEFAULT 0,
    days_to_consume TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.6 Stock Card Entries (Appendix 58)
CREATE TABLE IF NOT EXISTS public.stock_card_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    stock_no TEXT NOT NULL,
    item_description TEXT NOT NULL,
    unit_of_measurement TEXT NOT NULL,
    reorder_point TEXT,
    entry_date DATE NOT NULL,
    reference_no TEXT,
    receipt_qty NUMERIC(12, 2) DEFAULT 0,
    issue_qty NUMERIC(12, 2) DEFAULT 0,
    issue_office TEXT,
    balance_qty NUMERIC(12, 2) DEFAULT 0,
    days_to_consume TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3.7 Purchase Requests (Appendix 60)
CREATE TABLE IF NOT EXISTS public.purchase_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    transaction_id UUID UNIQUE NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
    pr_no TEXT UNIQUE NOT NULL,
    entity_name TEXT NOT NULL,
    fund_cluster TEXT NOT NULL,
    office_section TEXT,
    responsibility_center_code TEXT,
    pr_date DATE NOT NULL,
    purpose TEXT NOT NULL,
    total_estimated_cost NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    requested_by TEXT,
    approved_by TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_request_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pr_id UUID NOT NULL REFERENCES public.purchase_requests(id) ON DELETE CASCADE,
    line_order INT NOT NULL DEFAULT 1,
    stock_property_no TEXT,
    unit TEXT NOT NULL,
    item_description TEXT NOT NULL,
    quantity NUMERIC(12, 2) NOT NULL CHECK (quantity > 0),
    unit_cost NUMERIC(15, 2) NOT NULL CHECK (unit_cost >= 0),
    total_cost NUMERIC(15, 2) NOT NULL CHECK (total_cost >= 0)
);

-- ==============================================================================
-- 4. ROLE-BASED ACCESS CONTROL (RBAC) HELPERS & RLS POLICIES
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = true;
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.profiles
        WHERE id = auth.uid()
          AND is_active = true
          AND role = ANY(p_roles)
    );
$$;

-- Enable RLS on all new/upgraded tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fund_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chart_of_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.general_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subsidiary_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liquidation_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.liquidation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplies_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_card_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_request_items ENABLE ROW LEVEL SECURITY;

-- Profiles Policies
DROP POLICY IF EXISTS "Profiles: authenticated read" ON public.profiles;
CREATE POLICY "Profiles: authenticated read"
    ON public.profiles FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Profiles: self update non-role" ON public.profiles;
CREATE POLICY "Profiles: self update"
    ON public.profiles FOR UPDATE TO authenticated
    USING (id = auth.uid() OR public.has_any_role(ARRAY['admin']))
    WITH CHECK (id = auth.uid() OR public.has_any_role(ARRAY['admin']));

-- Reference Tables Policies (Read for all authenticated, Write for admin/accountant)
DROP POLICY IF EXISTS "Fund Sources: authenticated read" ON public.fund_sources;
CREATE POLICY "Fund Sources: authenticated read"
    ON public.fund_sources FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Fund Sources: admin manage" ON public.fund_sources;
CREATE POLICY "Fund Sources: admin manage"
    ON public.fund_sources FOR ALL TO authenticated
    USING (public.has_any_role(ARRAY['admin', 'accountant']))
    WITH CHECK (public.has_any_role(ARRAY['admin', 'accountant']));

DROP POLICY IF EXISTS "Accounting Periods: authenticated read" ON public.accounting_periods;
CREATE POLICY "Accounting Periods: authenticated read"
    ON public.accounting_periods FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Accounting Periods: admin/accountant manage" ON public.accounting_periods;
CREATE POLICY "Accounting Periods: admin/accountant manage"
    ON public.accounting_periods FOR ALL TO authenticated
    USING (public.has_any_role(ARRAY['admin', 'accountant']))
    WITH CHECK (public.has_any_role(ARRAY['admin', 'accountant']));

DROP POLICY IF EXISTS "COA: authenticated read" ON public.chart_of_accounts;
CREATE POLICY "COA: authenticated read"
    ON public.chart_of_accounts FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "COA: admin/accountant manage" ON public.chart_of_accounts;
CREATE POLICY "COA: admin/accountant manage"
    ON public.chart_of_accounts FOR ALL TO authenticated
    USING (public.has_any_role(ARRAY['admin', 'accountant']))
    WITH CHECK (public.has_any_role(ARRAY['admin', 'accountant']));

-- Transactions Policies
DROP POLICY IF EXISTS "Transactions: authenticated read" ON public.transactions;
CREATE POLICY "Transactions: authenticated read"
    ON public.transactions FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Transactions: authorized create" ON public.transactions;
CREATE POLICY "Transactions: authorized create"
    ON public.transactions FOR INSERT TO authenticated
    WITH CHECK (
        public.has_any_role(ARRAY['admin', 'accounting_staff', 'accountant'])
        AND created_by = auth.uid()
        AND status = 'Draft'
    );

DROP POLICY IF EXISTS "Transactions: draft owner or admin update" ON public.transactions;
CREATE POLICY "Transactions: draft owner or admin update"
    ON public.transactions FOR UPDATE TO authenticated
    USING (
        (status IN ('Draft', 'Rejected') AND (created_by = auth.uid() OR public.has_any_role(ARRAY['admin'])))
    )
    WITH CHECK (
        status IN ('Draft', 'Rejected')
    );

DROP POLICY IF EXISTS "Transactions: draft owner or admin delete" ON public.transactions;
CREATE POLICY "Transactions: draft owner or admin delete"
    ON public.transactions FOR DELETE TO authenticated
    USING (
        status = 'Draft' AND (created_by = auth.uid() OR public.has_any_role(ARRAY['admin']))
    );

-- Transaction Items & Accounting Entries (Editable only when parent transaction is Draft/Rejected)
DROP POLICY IF EXISTS "Tx Items: authenticated read" ON public.transaction_items;
CREATE POLICY "Tx Items: authenticated read"
    ON public.transaction_items FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Tx Items: draft edit" ON public.transaction_items;
CREATE POLICY "Tx Items: draft edit"
    ON public.transaction_items FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = transaction_id
              AND t.status IN ('Draft', 'Rejected')
              AND (t.created_by = auth.uid() OR public.has_any_role(ARRAY['admin', 'accountant']))
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = transaction_id
              AND t.status IN ('Draft', 'Rejected')
              AND (t.created_by = auth.uid() OR public.has_any_role(ARRAY['admin', 'accountant']))
        )
    );

DROP POLICY IF EXISTS "Accounting Entries: authenticated read" ON public.accounting_entries;
CREATE POLICY "Accounting Entries: authenticated read"
    ON public.accounting_entries FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Accounting Entries: draft edit" ON public.accounting_entries;
CREATE POLICY "Accounting Entries: draft edit"
    ON public.accounting_entries FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = transaction_id
              AND t.status IN ('Draft', 'Rejected')
              AND (t.created_by = auth.uid() OR public.has_any_role(ARRAY['admin', 'accountant']))
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.transactions t
            WHERE t.id = transaction_id
              AND t.status IN ('Draft', 'Rejected')
              AND (t.created_by = auth.uid() OR public.has_any_role(ARRAY['admin', 'accountant']))
        )
    );

-- Approvals & Audit Logs (Append-only via RPC/Triggers; Read-only via REST)
DROP POLICY IF EXISTS "Approvals: authenticated read" ON public.approvals;
CREATE POLICY "Approvals: authenticated read"
    ON public.approvals FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Audit Logs: authenticated read" ON public.audit_logs;
CREATE POLICY "Audit Logs: authenticated read"
    ON public.audit_logs FOR SELECT TO authenticated USING (true);

-- Attachments
DROP POLICY IF EXISTS "Attachments: authenticated read" ON public.attachments;
CREATE POLICY "Attachments: authenticated read"
    ON public.attachments FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Attachments: authorized insert" ON public.attachments;
CREATE POLICY "Attachments: authorized insert"
    ON public.attachments FOR INSERT TO authenticated
    WITH CHECK (
        uploaded_by = auth.uid()
        AND public.has_any_role(ARRAY['admin', 'accounting_staff', 'accountant', 'reviewer'])
    );

DROP POLICY IF EXISTS "Attachments: owner or admin delete" ON public.attachments;
CREATE POLICY "Attachments: owner or admin delete"
    ON public.attachments FOR DELETE TO authenticated
    USING (uploaded_by = auth.uid() OR public.has_any_role(ARRAY['admin']));

-- Ledgers (Read-only via REST; populated exclusively by post_transaction RPC)
DROP POLICY IF EXISTS "GL Entries: authenticated read" ON public.general_ledger_entries;
CREATE POLICY "GL Entries: authenticated read"
    ON public.general_ledger_entries FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "SL Entries: authenticated read" ON public.subsidiary_ledger_entries;
CREATE POLICY "SL Entries: authenticated read"
    ON public.subsidiary_ledger_entries FOR SELECT TO authenticated USING (true);

-- Ensure legacy v1 accounting_records table exists before hardening RLS
CREATE TABLE IF NOT EXISTS public.accounting_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    form_id TEXT NOT NULL,
    appendix TEXT NOT NULL,
    title TEXT NOT NULL,
    entity_name TEXT,
    fund_cluster TEXT,
    reference_no TEXT,
    total_amount NUMERIC(15, 2) DEFAULT 0.00,
    status TEXT DEFAULT 'Completed',
    form_data JSONB NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE public.accounting_records ENABLE ROW LEVEL SECURITY;

-- Harden legacy v1 accounting_records table (require authenticated session)
DROP POLICY IF EXISTS "Public Read Accounting Records" ON public.accounting_records;
DROP POLICY IF EXISTS "Public Insert Accounting Records" ON public.accounting_records;
DROP POLICY IF EXISTS "Public Update Accounting Records" ON public.accounting_records;
DROP POLICY IF EXISTS "Public Delete Accounting Records" ON public.accounting_records;

DROP POLICY IF EXISTS "Authenticated Read Legacy Records" ON public.accounting_records;
CREATE POLICY "Authenticated Read Legacy Records"
    ON public.accounting_records FOR SELECT TO authenticated
    USING (form_id <> 'user_profile');

DROP POLICY IF EXISTS "Authenticated Write Legacy Records" ON public.accounting_records;
CREATE POLICY "Authenticated Write Legacy Records"
    ON public.accounting_records FOR INSERT TO authenticated
    WITH CHECK (form_id <> 'user_profile');

-- ==============================================================================
-- 5. ATOMIC DATABASE FUNCTIONS (RPCs) & AUDIT TRIGGERS
-- ==============================================================================

-- 5.1 Atomic Document Number Generator
CREATE OR REPLACE FUNCTION public.generate_document_number(p_form_id TEXT, p_fiscal_year INT DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_year INT := COALESCE(p_fiscal_year, EXTRACT(YEAR FROM CURRENT_DATE)::INT);
    v_seq INT;
    v_prefix TEXT;
BEGIN
    v_prefix := CASE p_form_id
        WHEN 'app5_gl'   THEN 'GL'
        WHEN 'app6_sl'   THEN 'SL'
        WHEN 'app32_dv'  THEN 'DV'
        WHEN 'app36_jev' THEN 'JEV'
        WHEN 'app44_lr'  THEN 'LR'
        WHEN 'app57_slc' THEN 'SLC'
        WHEN 'app58_sc'  THEN 'SC'
        WHEN 'app60_pr'  THEN 'PR'
        WHEN 'app61_po'  THEN 'PO'
        ELSE 'DOC'
    END;

    INSERT INTO public.document_sequences (form_id, fiscal_year, last_seq)
    VALUES (p_form_id, v_year, 1)
    ON CONFLICT (form_id, fiscal_year)
    DO UPDATE SET last_seq = public.document_sequences.last_seq + 1
    RETURNING last_seq INTO v_seq;

    RETURN v_prefix || '-' || v_year::TEXT || '-' || LPAD(v_seq::TEXT, 4, '0');
END;
$$;

-- 5.2 Append-Only Audit Trigger on Transactions
CREATE OR REPLACE FUNCTION public.audit_transaction_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.audit_logs (table_name, record_id, transaction_id, action, new_values, performed_by)
        VALUES ('transactions', NEW.id, NEW.id, 'INSERT', to_jsonb(NEW), COALESCE(auth.uid(), NEW.created_by));
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO public.audit_logs (table_name, record_id, transaction_id, action, old_values, new_values, performed_by)
        VALUES ('transactions', NEW.id, NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW), auth.uid());
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_logs (table_name, record_id, transaction_id, action, old_values, performed_by)
        VALUES ('transactions', OLD.id, NULL, 'DELETE', to_jsonb(OLD), auth.uid());
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_transactions ON public.transactions;
CREATE TRIGGER trg_audit_transactions
    AFTER INSERT OR UPDATE OR DELETE ON public.transactions
    FOR EACH ROW EXECUTE FUNCTION public.audit_transaction_changes();

-- 5.3 Workflow Status Transition RPC (submit, review, approve, reject, cancel)
CREATE OR REPLACE FUNCTION public.transition_transaction_status(
    p_transaction_id UUID,
    p_action TEXT,
    p_remarks TEXT DEFAULT NULL
)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tx public.transactions;
    v_role TEXT;
    v_prev_status TEXT;
    v_next_status TEXT;
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    v_role := public.get_my_role();
    IF v_role IS NULL THEN
        RAISE EXCEPTION 'Active user profile not found';
    END IF;

    SELECT * INTO v_tx FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction not found';
    END IF;
    v_prev_status := v_tx.status;

    IF p_action = 'submit' THEN
        IF v_tx.status NOT IN ('Draft', 'Rejected') THEN
            RAISE EXCEPTION 'Only Draft or Rejected transactions can be submitted';
        END IF;
        IF v_tx.created_by <> v_uid AND v_role NOT IN ('admin', 'accountant') THEN
            RAISE EXCEPTION 'Only the creator or an admin can submit this transaction';
        END IF;
        v_next_status := 'Submitted';

    ELSIF p_action = 'review' THEN
        IF v_tx.status <> 'Submitted' THEN
            RAISE EXCEPTION 'Only Submitted transactions can be moved to Under Review';
        END IF;
        IF v_role NOT IN ('reviewer', 'accountant', 'admin') THEN
            RAISE EXCEPTION 'Insufficient role permissions to review';
        END IF;
        v_next_status := 'Under Review';

    ELSIF p_action = 'approve' THEN
        IF v_tx.status NOT IN ('Submitted', 'Under Review') THEN
            RAISE EXCEPTION 'Only Submitted or Under Review transactions can be approved';
        END IF;
        IF v_role NOT IN ('approver', 'admin') THEN
            RAISE EXCEPTION 'Insufficient role permissions to approve';
        END IF;
        v_next_status := 'Approved';

    ELSIF p_action = 'reject' THEN
        IF v_tx.status NOT IN ('Submitted', 'Under Review', 'Approved') THEN
            RAISE EXCEPTION 'Transaction cannot be rejected from status %', v_tx.status;
        END IF;
        IF v_role NOT IN ('reviewer', 'approver', 'accountant', 'admin') THEN
            RAISE EXCEPTION 'Insufficient role permissions to reject';
        END IF;
        IF COALESCE(TRIM(p_remarks), '') = '' THEN
            RAISE EXCEPTION 'Rejection reason is required';
        END IF;
        v_next_status := 'Rejected';

    ELSIF p_action = 'cancel' THEN
        IF v_tx.status = 'Cancelled' THEN
            RAISE EXCEPTION 'Transaction is already cancelled';
        END IF;
        IF v_role NOT IN ('admin', 'accountant') AND NOT (v_tx.status = 'Draft' AND v_tx.created_by = v_uid) THEN
            RAISE EXCEPTION 'Insufficient role permissions to cancel';
        END IF;
        v_next_status := 'Cancelled';

    ELSE
        RAISE EXCEPTION 'Unsupported workflow action: %', p_action;
    END IF;

    UPDATE public.transactions
    SET
        status = v_next_status,
        reviewed_by = CASE WHEN p_action = 'review' THEN v_uid ELSE reviewed_by END,
        reviewed_at = CASE WHEN p_action = 'review' THEN NOW() ELSE reviewed_at END,
        approved_by = CASE WHEN p_action = 'approve' THEN v_uid ELSE approved_by END,
        approved_at = CASE WHEN p_action = 'approve' THEN NOW() ELSE approved_at END,
        rejection_reason = CASE WHEN p_action = 'reject' THEN p_remarks ELSE rejection_reason END,
        cancellation_reason = CASE WHEN p_action = 'cancel' THEN COALESCE(p_remarks, 'Cancelled by authorized user') ELSE cancellation_reason END,
        cancelled_by = CASE WHEN p_action = 'cancel' THEN v_uid ELSE cancelled_by END,
        cancelled_at = CASE WHEN p_action = 'cancel' THEN NOW() ELSE cancelled_at END
    WHERE id = p_transaction_id
    RETURNING * INTO v_tx;

    INSERT INTO public.approvals (transaction_id, action, from_status, to_status, acted_by, role_at_action, remarks)
    VALUES (p_transaction_id, p_action, v_prev_status, v_next_status, v_uid, v_role, p_remarks);

    RETURN v_tx;
END;
$$;

-- 5.4 Atomic Posting RPC (Validates balance, period, and generates GL/SL entries)
CREATE OR REPLACE FUNCTION public.post_transaction(p_transaction_id UUID)
RETURNS public.transactions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_tx public.transactions;
    v_role TEXT;
    v_uid UUID := auth.uid();
    v_period_closed BOOLEAN;
    v_total_debit NUMERIC(15, 2) := 0;
    v_total_credit NUMERIC(15, 2) := 0;
    v_entry RECORD;
    v_prev_balance NUMERIC(15, 2);
    v_normal_bal TEXT;
    v_new_balance NUMERIC(15, 2);
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    v_role := public.get_my_role();
    IF v_role NOT IN ('accountant', 'admin') THEN
        RAISE EXCEPTION 'Only an Accountant or Administrator can post transactions';
    END IF;

    SELECT * INTO v_tx FROM public.transactions WHERE id = p_transaction_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaction not found';
    END IF;

    IF v_tx.status <> 'Approved' THEN
        RAISE EXCEPTION 'Only Approved transactions can be posted (current status: %)', v_tx.status;
    END IF;

    -- Check Accounting Period
    SELECT is_closed INTO v_period_closed
    FROM public.accounting_periods
    WHERE v_tx.transaction_date BETWEEN start_date AND end_date
    LIMIT 1;

    IF COALESCE(v_period_closed, false) = true THEN
        RAISE EXCEPTION 'Cannot post into a closed accounting period';
    END IF;

    -- Validate Debit = Credit for accounting-entry-bearing forms (DV, JEV, or LR with entries)
    IF v_tx.form_id IN ('app32_dv', 'app36_jev') THEN
        SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0)
        INTO v_total_debit, v_total_credit
        FROM public.accounting_entries
        WHERE transaction_id = p_transaction_id;

        IF v_total_debit <= 0 OR ABS(v_total_debit - v_total_credit) >= 0.005 THEN
            RAISE EXCEPTION 'Transaction is out of balance or has zero total (Debit: %, Credit: %)', v_total_debit, v_total_credit;
        END IF;
    END IF;

    -- Generate General Ledger & Subsidiary Ledger entries only for accounting-impacting forms
    -- (Purchase Requests and Purchase Orders are procurement commitments, not GL postings)
    IF v_tx.form_id IN ('app32_dv', 'app36_jev', 'app44_lr', 'app5_gl', 'app6_sl') THEN
        FOR v_entry IN
            SELECT ae.*, coa.normal_balance
            FROM public.accounting_entries ae
            LEFT JOIN public.chart_of_accounts coa ON coa.uacs_code = ae.uacs_code
            WHERE ae.transaction_id = p_transaction_id
            ORDER BY ae.line_order ASC
        LOOP
            v_normal_bal := COALESCE(v_entry.normal_balance, 'debit');

            SELECT COALESCE(running_balance, 0) INTO v_prev_balance
            FROM public.general_ledger_entries
            WHERE uacs_code = COALESCE(v_entry.uacs_code, 'UNCLASSIFIED')
              AND fund_cluster = v_tx.fund_cluster
            ORDER BY entry_date DESC, posted_at DESC
            LIMIT 1;

            v_prev_balance := COALESCE(v_prev_balance, 0);
            IF v_normal_bal = 'credit' THEN
                v_new_balance := v_prev_balance + v_entry.credit - v_entry.debit;
            ELSE
                v_new_balance := v_prev_balance + v_entry.debit - v_entry.credit;
            END IF;

            INSERT INTO public.general_ledger_entries (
                transaction_id, accounting_entry_id, account_id, entity_name, fund_cluster,
                uacs_code, account_title, entry_date, fiscal_year, particulars, reference_no,
                debit, credit, running_balance, posted_by
            ) VALUES (
                v_tx.id, v_entry.id, v_entry.account_id, v_tx.entity_name, v_tx.fund_cluster,
                COALESCE(v_entry.uacs_code, 'UNCLASSIFIED'), v_entry.account_title, v_tx.transaction_date,
                v_tx.fiscal_year, COALESCE(v_entry.explanation, v_tx.description), v_tx.document_no,
                v_entry.debit, v_entry.credit, v_new_balance, v_uid
            );

            IF COALESCE(TRIM(v_entry.sl_code), '') <> '' THEN
                INSERT INTO public.subsidiary_ledger_entries (
                    transaction_id, accounting_entry_id, entity_name, fund_cluster,
                    account_of, gl_code, sl_code, entry_date, fiscal_year,
                    particulars, reference_no, debit, credit, running_balance, posted_by
                ) VALUES (
                    v_tx.id, v_entry.id, v_tx.entity_name, v_tx.fund_cluster,
                    COALESCE(v_entry.account_of, v_tx.payee_or_supplier, v_entry.account_title),
                    COALESCE(v_entry.uacs_code, 'UNCLASSIFIED'), v_entry.sl_code,
                    v_tx.transaction_date, v_tx.fiscal_year,
                    COALESCE(v_entry.explanation, v_tx.description), v_tx.document_no,
                    v_entry.debit, v_entry.credit, v_new_balance, v_uid
                );
            END IF;
        END LOOP;
    END IF;

    UPDATE public.transactions
    SET status = 'Posted', posted_by = v_uid, posted_at = NOW()
    WHERE id = p_transaction_id
    RETURNING * INTO v_tx;

    INSERT INTO public.approvals (transaction_id, action, from_status, to_status, acted_by, role_at_action, remarks)
    VALUES (p_transaction_id, 'post', 'Approved', 'Posted', v_uid, v_role, 'Posted to accounting ledgers');

    RETURN v_tx;
END;
$$;

-- ==============================================================================
-- 6. SUPABASE STORAGE BUCKET & ACCESS POLICIES (Supporting Documents)
-- ==============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'supporting-documents',
    'supporting-documents',
    false,
    10485760,
    ARRAY['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Supporting Docs: authenticated read" ON storage.objects;
CREATE POLICY "Supporting Docs: authenticated read"
    ON storage.objects FOR SELECT TO authenticated
    USING (bucket_id = 'supporting-documents');

DROP POLICY IF EXISTS "Supporting Docs: authorized upload" ON storage.objects;
CREATE POLICY "Supporting Docs: authorized upload"
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'supporting-documents'
        AND public.has_any_role(ARRAY['admin', 'accounting_staff', 'accountant', 'reviewer'])
    );

DROP POLICY IF EXISTS "Supporting Docs: owner or admin delete" ON storage.objects;
CREATE POLICY "Supporting Docs: owner or admin delete"
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id = 'supporting-documents'
        AND (owner = auth.uid() OR public.has_any_role(ARRAY['admin']))
    );
