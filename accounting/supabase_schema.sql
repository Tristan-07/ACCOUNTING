-- ==============================================================================
-- PHILIPPINE GOVERNMENT ACCOUNTING SYSTEM (COA / GAM) - DATABASE SCHEMA
-- Course: ITELEC 101 - BSIT 3A
-- Database: Supabase PostgreSQL
-- Covers All 9 Appendices (Appendices 5, 6, 32, 36, 44, 57, 58, 60, 61)
-- ==============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==============================================================================
-- 1. PRIMARY UNIFIED TABLE: accounting_records
-- Connects directly to the web application for saving, loading, and syncing forms.
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.accounting_records (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    form_id TEXT NOT NULL,                     -- 'app5_gl', 'app6_sl', 'app32_dv', etc.
    appendix TEXT NOT NULL,                    -- 'Appendix 5', 'Appendix 32', etc.
    title TEXT NOT NULL,                       -- Record title or label
    entity_name TEXT,                          -- Government Agency / State University
    fund_cluster TEXT,                         -- e.g., '01 - Regular Agency Fund'
    reference_no TEXT,                         -- JEV No., DV No., PO No., PR No., etc.
    total_amount NUMERIC(15, 2) DEFAULT 0.00,  -- Monetary total where applicable
    status TEXT DEFAULT 'Completed',           -- 'Draft', 'Pending', 'Completed'
    form_data JSONB NOT NULL,                  -- Complete structured dynamic form payload
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for lightning fast queries
CREATE INDEX IF NOT EXISTS idx_accounting_records_form_id ON public.accounting_records(form_id);
CREATE INDEX IF NOT EXISTS idx_accounting_records_created_at ON public.accounting_records(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounting_records_entity ON public.accounting_records(entity_name);
CREATE INDEX IF NOT EXISTS idx_accounting_records_ref ON public.accounting_records(reference_no);

-- Row Level Security (RLS) Configuration
-- Allows the anon/publishable key to read, insert, update, and delete records seamlessly.
ALTER TABLE public.accounting_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public Read Accounting Records" ON public.accounting_records;
CREATE POLICY "Public Read Accounting Records" 
ON public.accounting_records FOR SELECT 
TO anon, authenticated 
USING (true);

DROP POLICY IF EXISTS "Public Insert Accounting Records" ON public.accounting_records;
CREATE POLICY "Public Insert Accounting Records" 
ON public.accounting_records FOR INSERT 
TO anon, authenticated 
WITH CHECK (true);

DROP POLICY IF EXISTS "Public Update Accounting Records" ON public.accounting_records;
CREATE POLICY "Public Update Accounting Records" 
ON public.accounting_records FOR UPDATE 
TO anon, authenticated 
USING (true);

DROP POLICY IF EXISTS "Public Delete Accounting Records" ON public.accounting_records;
CREATE POLICY "Public Delete Accounting Records" 
ON public.accounting_records FOR DELETE 
TO anon, authenticated 
USING (true);


-- ==============================================================================
-- 2. NORMALIZED RELATIONAL TABLES (Demonstrates Database Normalization)
-- ==============================================================================

-- 2.1 General & Subsidiary Ledgers (Appendices 5 & 6)
CREATE TABLE IF NOT EXISTS public.ledgers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ledger_type TEXT NOT NULL CHECK (ledger_type IN ('general', 'subsidiary')),
    appendix TEXT NOT NULL,
    entity_name TEXT NOT NULL,
    fund_cluster TEXT NOT NULL,
    account_title TEXT,
    uacs_code TEXT,
    account_of TEXT,
    gl_code TEXT,
    sl_code TEXT,
    normal_balance TEXT DEFAULT 'debit',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ledger_id UUID REFERENCES public.ledgers(id) ON DELETE CASCADE,
    entry_date DATE NOT NULL,
    particulars TEXT NOT NULL,
    reference TEXT,
    debit NUMERIC(15, 2) DEFAULT 0.00,
    credit NUMERIC(15, 2) DEFAULT 0.00,
    running_balance NUMERIC(15, 2) DEFAULT 0.00,
    line_order INT DEFAULT 1
);

-- 2.2 Disbursement Vouchers (Appendix 32)
CREATE TABLE IF NOT EXISTS public.disbursement_vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dv_no TEXT NOT NULL UNIQUE,
    entity_name TEXT NOT NULL,
    fund_cluster TEXT NOT NULL,
    dv_date DATE NOT NULL,
    mode_of_payment TEXT DEFAULT 'MDS Check',
    payee TEXT NOT NULL,
    tin_employee_no TEXT,
    ors_burs_no TEXT,
    address TEXT,
    amount_due NUMERIC(15, 2) NOT NULL,
    supervisor_name TEXT,
    head_accounting_name TEXT,
    agency_head_name TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.dv_accounting_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    dv_id UUID REFERENCES public.disbursement_vouchers(id) ON DELETE CASCADE,
    account_title TEXT NOT NULL,
    uacs_code TEXT,
    debit NUMERIC(15, 2) DEFAULT 0.00,
    credit NUMERIC(15, 2) DEFAULT 0.00
);

-- 2.3 Journal Entry Vouchers (Appendix 36)
CREATE TABLE IF NOT EXISTS public.journal_entry_vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jev_no TEXT NOT NULL UNIQUE,
    entity_name TEXT NOT NULL,
    fund_cluster TEXT NOT NULL,
    jev_date DATE NOT NULL,
    total_debit NUMERIC(15, 2) NOT NULL,
    total_credit NUMERIC(15, 2) NOT NULL,
    prepared_by TEXT,
    certified_correct TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.jev_lines (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    jev_id UUID REFERENCES public.journal_entry_vouchers(id) ON DELETE CASCADE,
    responsibility_center TEXT,
    accounts_explanation TEXT NOT NULL,
    uacs_code TEXT,
    debit NUMERIC(15, 2) DEFAULT 0.00,
    credit NUMERIC(15, 2) DEFAULT 0.00
);

-- 2.4 Procurement: Purchase Requests & Orders (Appendices 60 & 61)
CREATE TABLE IF NOT EXISTS public.purchase_orders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_no TEXT NOT NULL UNIQUE,
    entity_name TEXT NOT NULL,
    supplier TEXT NOT NULL,
    address TEXT,
    tin TEXT,
    po_date DATE NOT NULL,
    mode_of_procurement TEXT,
    place_of_delivery TEXT,
    delivery_term TEXT,
    payment_term TEXT,
    total_amount NUMERIC(15, 2) NOT NULL,
    total_amount_in_words TEXT,
    fund_cluster TEXT,
    funds_available TEXT,
    chief_accountant TEXT,
    ors_burs_no TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_order_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    po_id UUID REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
    item_no INT DEFAULT 1,
    unit TEXT NOT NULL,
    description TEXT NOT NULL,
    quantity NUMERIC(12, 2) NOT NULL,
    unit_cost NUMERIC(15, 2) NOT NULL,
    total_amount NUMERIC(15, 2) NOT NULL
);

-- Enable RLS on relational tables as well
ALTER TABLE public.ledgers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.disbursement_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dv_accounting_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.journal_entry_vouchers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jev_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public Read Relational Tables" ON public.ledgers FOR ALL USING (true);
CREATE POLICY "Public Read Relational Entries" ON public.ledger_entries FOR ALL USING (true);
CREATE POLICY "Public Read Relational DVs" ON public.disbursement_vouchers FOR ALL USING (true);
CREATE POLICY "Public Read Relational DV Entries" ON public.dv_accounting_entries FOR ALL USING (true);
CREATE POLICY "Public Read Relational JEVs" ON public.journal_entry_vouchers FOR ALL USING (true);
CREATE POLICY "Public Read Relational JEV Lines" ON public.jev_lines FOR ALL USING (true);
CREATE POLICY "Public Read Relational POs" ON public.purchase_orders FOR ALL USING (true);
CREATE POLICY "Public Read Relational PO Items" ON public.purchase_order_items FOR ALL USING (true);


-- ==============================================================================
-- 3. SEED INITIAL SAMPLE DATA (Ready for Immediate Testing)
-- ==============================================================================

INSERT INTO public.accounting_records (form_id, appendix, title, entity_name, fund_cluster, reference_no, total_amount, status, form_data)
VALUES 
(
    'app61_po',
    'Appendix 61',
    'PO-2026-03-0054 - IT Equipment & Supplies (BPSU)',
    'BATAAN PENINSULA STATE UNIVERSITY',
    '01 - Regular Agency Fund',
    'PO-2026-03-0054',
    103600.00,
    'Completed',
    '{
        "entityName": "BATAAN PENINSULA STATE UNIVERSITY",
        "supplier": "MEGATECH IT SOLUTIONS AND OFFICE DEPOT INC.",
        "address": "Suite 301 Cyber Plaza, Capitol Drive, Balanga City, Bataan",
        "tin": "412-890-123-000",
        "poNo": "PO-2026-03-0054",
        "date": "2026-03-24",
        "modeOfProcurement": "NP-53.9 - Small Value Procurement",
        "placeOfDelivery": "BPSU Main Campus Supply Office, Balanga City",
        "dateOfDelivery": "On or before April 15, 2026",
        "deliveryTerm": "15 Calendar Days upon receipt of PO",
        "paymentTerm": "Government Terms (Subject to withholding tax)",
        "items": [
            { "stockNo": "1", "unit": "ream", "description": "Copy Paper A4 Premium 80gsm, 500 sheets/ream", "quantity": 80, "unitCost": 245.00, "amount": 19600.00 },
            { "stockNo": "2", "unit": "cartridge", "description": "Original HP LaserJet Toner Cartridge 85A Black (CE285A)", "quantity": 8, "unitCost": 3650.00, "amount": 29200.00 },
            { "stockNo": "3", "unit": "box", "description": "Cat6 UTP Cable 305 meters, Pure Copper, 23AWG", "quantity": 3, "unitCost": 4850.00, "amount": 14550.00 },
            { "stockNo": "4", "unit": "pack", "description": "RJ45 Modular Plug Connector Cat6 (Gold Plated, 100 pcs/pack)", "quantity": 5, "unitCost": 650.00, "amount": 3250.00 },
            { "stockNo": "5", "unit": "unit", "description": "24-Port Gigabit Smart Managed PoE+ Switch with Rackmount Kit", "quantity": 2, "unitCost": 18500.00, "amount": 37000.00 }
        ],
        "supplierConformeName": "MS. JOCELYN T. DIZON",
        "supplierConformeDate": "2026-03-25",
        "authorizedOfficialName": "DR. HERMINIO A. SERRANO",
        "authorizedOfficialDesignation": "University President / Head of Procuring Entity",
        "authorizedOfficialDate": "2026-03-24",
        "fundCluster": "01 - Regular Agency Fund",
        "fundsAvailable": "P 103,600.00",
        "chiefAccountantName": "MARITES S. CORTEZ, CPA",
        "orsBursNo": "01-101101-2026-03-00789",
        "orsBursDate": "2026-03-24",
        "orsBursAmount": "103,600.00"
    }'::jsonb
),
(
    'app36_jev',
    'Appendix 36',
    'JEV-2026-04-0078 - Consumption of Office Supplies (DBM)',
    'DEPARTMENT OF BUDGET AND MANAGEMENT - REGIONAL OFFICE III',
    '01 - Regular Agency Fund',
    '2026-04-0078',
    64250.00,
    'Completed',
    '{
        "entityName": "DEPARTMENT OF BUDGET AND MANAGEMENT - REGIONAL OFFICE III",
        "fundCluster": "01 - Regular Agency Fund",
        "jevNo": "2026-04-0078",
        "date": "2026-04-15",
        "entries": [
            {
                "responsibilityCenter": "10-001-0300003",
                "accountsExplanation": "Office Supplies Expense\\n(To recognize consumption of office supplies for Q1 2026 per Requisition and Issue Slips)",
                "uacsObjectCode": "5-02-03-010",
                "debit": 64250.00,
                "credit": 0.00
            },
            {
                "responsibilityCenter": "10-001-0300003",
                "accountsExplanation": "Office Supplies Inventory\\n(Credit inventory account upon issuance to departments)",
                "uacsObjectCode": "1-04-04-010",
                "debit": 0.00,
                "credit": 64250.00
            }
        ],
        "preparedByName": "JUANITA P. VALENCIA, CPA",
        "preparedByDesignation": "Accountant II / Accounting Personnel",
        "certifiedCorrectName": "FERNANDO S. CASTRO, CPA, MBA",
        "certifiedCorrectDesignation": "Chief Administrative Officer / Head, Accounting Division"
    }'::jsonb
);

-- ==============================================================================
-- 4. HELPER VIEWS FOR REPORTS & DASHBOARDS
-- ==============================================================================

CREATE OR REPLACE VIEW public.vw_accounting_records_summary AS
SELECT 
    id,
    form_id,
    appendix,
    title,
    entity_name,
    reference_no,
    total_amount,
    status,
    created_at
FROM public.accounting_records
ORDER BY created_at DESC;

-- ==============================================================================
-- 5. USER ACCOUNTS & REGISTRATION TABLE
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.users_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    agency TEXT,
    role TEXT DEFAULT 'Accounting Officer',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.users_accounts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public Read Users" ON public.users_accounts;
CREATE POLICY "Public Read Users" ON public.users_accounts FOR SELECT USING (true);

DROP POLICY IF EXISTS "Public Insert Users" ON public.users_accounts;
CREATE POLICY "Public Insert Users" ON public.users_accounts FOR INSERT WITH CHECK (true);

