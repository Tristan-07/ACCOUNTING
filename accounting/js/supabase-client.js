/**
 * supabase-client.js
 * Supabase Cloud Database Client for Philippine Government Accounting System
 * Connected to project: https://kfbolysjloxvauqrxtye.supabase.co
 */

const SupabaseService = {
  config: {
    url: 'https://kfbolysjloxvauqrxtye.supabase.co',
    anonKey: 'sb_publishable_QRRGM5APc7vR1tU4i_LZQA_VblMrHgV',
    tableName: 'accounting_records'
  },

  getSchemaSql() {
    return `-- ==============================================================================
-- PHILIPPINE GOVERNMENT ACCOUNTING SYSTEM (COA / GAM) - SUPABASE DATABASE SCHEMA
-- Course: ITELEC 101 - BSIT 3A
-- Database: Supabase PostgreSQL
-- Project URL: https://kfbolysjloxvauqrxtye.supabase.co
-- Covers All 9 Appendices (Appendices 5, 6, 32, 36, 44, 57, 58, 60, 61)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. PRIMARY UNIFIED TABLE: accounting_records (Direct Cloud Sync)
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

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_accounting_records_form_id ON public.accounting_records(form_id);
CREATE INDEX IF NOT EXISTS idx_accounting_records_created_at ON public.accounting_records(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_accounting_records_entity ON public.accounting_records(entity_name);
CREATE INDEX IF NOT EXISTS idx_accounting_records_ref ON public.accounting_records(reference_no);

-- Enable Row Level Security (RLS) & Grant Access for anon / publishable key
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

-- 2. NORMALIZED RELATIONAL TABLES (For Relational Database Demonstration)

-- 2.1 Ledgers (Appendices 5 & 6)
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

-- 2.4 Purchase Orders (Appendix 61)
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

-- Enable RLS on relational tables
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

-- 3. SEED INITIAL SAMPLE DATA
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
);`;
  },

  client: null,
  accessToken: null,
  isConnected: false,
  connectionState: 'checking', // 'checking' | 'connected' | 'needs_schema' | 'offline'

  /**
   * Store active Supabase Auth JWT token for authenticated REST/RPC calls
   */
  setSession(accessToken) {
    this.accessToken = accessToken || null;
  },

  clearSession() {
    this.accessToken = null;
  },

  /**
   * Initialize Supabase client (loads custom URL/Key from localStorage if configured)
   */
  init() {
    try {
      const savedCfg = localStorage.getItem('ITELEC101_SUPABASE_CONFIG');
      if (savedCfg) {
        const parsed = JSON.parse(savedCfg);
        if (parsed && parsed.url && parsed.anonKey) {
          this.config.url = parsed.url.replace(/\/+$/, '');
          this.config.anonKey = parsed.anonKey;
        }
      }
    } catch (e) {
      // ignore invalid config
    }

    if (window.supabase && typeof window.supabase.createClient === 'function') {
      try {
        this.client = window.supabase.createClient(this.config.url, this.config.anonKey);
      } catch (e) {
        console.warn('Supabase JS SDK init failed, falling back to direct REST API', e);
      }
    }
    return this.checkConnection();
  },

  /**
   * Update Supabase Project URL & Anon Key at runtime
   */
  setConfig(url, anonKey) {
    this.config.url = String(url || '').trim().replace(/\/+$/, '');
    this.config.anonKey = String(anonKey || '').trim();
    localStorage.setItem('ITELEC101_SUPABASE_CONFIG', JSON.stringify({
      url: this.config.url,
      anonKey: this.config.anonKey
    }));
    return this.checkConnection();
  },

  /**
   * Resilient fetch with automatic retry for transient ERR_CONNECTION_CLOSED / network drops
   */
  async safeFetch(url, options = {}, retries = 2) {
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, options);
        return res;
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        }
      }
    }
    this.isConnected = false;
    this.connectionState = 'offline';
    const pill = document.getElementById('supabaseStatusPill');
    const txt = document.getElementById('supabaseStatusText');
    if (pill) pill.className = 'supabase-status-pill offline';
    if (txt) txt.textContent = 'Supabase: Offline';
    throw new Error('Cannot reach Supabase server (connection closed/offline). Check your internet connection and click Retry.');
  },

  /**
   * Helper headers for direct fetch calls (uses user JWT when authenticated)
   */
  getHeaders(extraHeaders = {}) {
    const token = this.accessToken || this.config.anonKey;
    return {
      'apikey': this.config.anonKey,
      'Authorization': `Bearer ${token}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=representation',
      ...extraHeaders
    };
  },

  /**
   * Auth API: Sign Up with email & password
   */
  async authSignUp(email, password, metadata = {}) {
    const redirectTo = window.location.origin && window.location.origin !== 'null'
      ? `${window.location.origin}${window.location.pathname}`
      : undefined;
    const res = await fetch(`${this.config.url}/auth/v1/signup`, {
      method: 'POST',
      headers: {
        'apikey': this.config.anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email,
        password,
        data: metadata,
        ...(redirectTo ? { gotrue_meta_security: {}, email_redirect_to: redirectTo } : {})
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.msg || data.error_description || data.message || `Sign up failed (HTTP ${res.status})`);
    }
    return data;
  },

  /**
   * Auth API: Get authenticated user from access token (used after OAuth / email redirect)
   */
  async authGetUser(accessToken) {
    const res = await fetch(`${this.config.url}/auth/v1/user`, {
      method: 'GET',
      headers: {
        'apikey': this.config.anonKey,
        'Authorization': `Bearer ${accessToken}`
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.msg || data.error_description || 'Failed to fetch user from token');
    }
    return data;
  },

  /**
   * Build Supabase Google OAuth authorize URL
   */
  getGoogleOAuthUrl() {
    const redirectTo = window.location.origin && window.location.origin !== 'null'
      ? `${window.location.origin}${window.location.pathname}`
      : window.location.href.split('#')[0];
    return `${this.config.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
  },

  /**
   * Auth API: Sign In with email & password
   */
  async authSignIn(email, password) {
    const res = await fetch(`${this.config.url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: {
        'apikey': this.config.anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error_description || data.msg || data.message || `Invalid email or password (HTTP ${res.status})`);
    }
    return data;
  },

  /**
   * Auth API: Refresh expired JWT token
   */
  async authRefresh(refreshToken) {
    const res = await fetch(`${this.config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: {
        'apikey': this.config.anonKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ refresh_token: refreshToken })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error_description || data.msg || 'Session expired');
    }
    return data;
  },

  /**
   * Auth API: Sign Out
   */
  async authSignOut() {
    if (!this.accessToken) return;
    await fetch(`${this.config.url}/auth/v1/logout`, {
      method: 'POST',
      headers: this.getHeaders()
    }).catch(() => null);
    this.clearSession();
  },

  /**
   * Fetch user profile from public.profiles
   */
  async getProfile(userId) {
    const endpoint = `${this.config.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=*`;
    const res = await this.safeFetch(endpoint, {
      method: 'GET',
      headers: this.getHeaders()
    }, 1);
    if (!res.ok) return null;
    const rows = await res.json().catch(() => []);
    return rows && rows.length > 0 ? rows[0] : null;
  },

  /**
   * Fetch all user profiles (Admin / User Management)
   */
  async listProfiles() {
    const endpoint = `${this.config.url}/rest/v1/profiles?select=*&order=created_at.desc`;
    const res = await this.safeFetch(endpoint, {
      method: 'GET',
      headers: this.getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Failed to load profiles (HTTP ${res.status})`);
    }
    return await res.json();
  },

  /**
   * Update user profile role/active status (Admin only via RLS)
   */
  async updateProfile(userId, updates) {
    const endpoint = `${this.config.url}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`;
    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: this.getHeaders(),
      body: JSON.stringify(updates)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Failed to update profile (HTTP ${res.status})`);
    }
    const rows = await res.json().catch(() => []);
    return rows[0] || null;
  },

  /**
   * Execute a PostgreSQL RPC function
   */
  async rpc(fnName, params = {}) {
    const endpoint = `${this.config.url}/rest/v1/rpc/${encodeURIComponent(fnName)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: this.getHeaders(),
      body: JSON.stringify(params)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || data.hint || `RPC ${fnName} failed (HTTP ${res.status})`);
    }
    return data;
  },

  /**
   * Check connection and verify if v2 schema (transactions) or v1 table exists
   */
  async checkConnection() {
    try {
      const endpoint = `${this.config.url}/rest/v1/transactions?select=id&limit=1`;
      const res = await this.safeFetch(endpoint, {
        method: 'GET',
        headers: this.getHeaders()
      }, 1);

      if (res.ok) {
        this.isConnected = true;
        this.connectionState = 'connected';
        return { success: true, state: 'connected' };
      } else if (res.status === 404) {
        this.isConnected = false;
        this.connectionState = 'needs_schema';
        return { success: false, state: 'needs_schema', error: 'v2 schema (transactions) not yet created' };
      } else {
        this.isConnected = false;
        this.connectionState = 'offline';
        return { success: false, state: 'offline', error: `HTTP ${res.status}` };
      }
    } catch (err) {
      this.isConnected = false;
      this.connectionState = 'offline';
      return { success: false, state: 'offline', error: err.message };
    }
  },

  /**
   * Fetch all records or filtered by formId from Supabase
   */
  async getRecords(formId = null) {
    try {
      let endpoint = `${this.config.url}/rest/v1/${this.config.tableName}?select=*&order=created_at.desc`;
      if (formId) {
        endpoint += `&form_id=eq.${encodeURIComponent(formId)}`;
      }

      const res = await fetch(endpoint, {
        method: 'GET',
        headers: this.getHeaders()
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `Failed to fetch from Supabase (HTTP ${res.status})`);
      }

      return await res.json();
    } catch (err) {
      console.error('Supabase fetch error:', err);
      throw err;
    }
  },

  /**
   * Get single record by UUID
   */
  async getRecordById(id) {
    try {
      const endpoint = `${this.config.url}/rest/v1/${this.config.tableName}?id=eq.${encodeURIComponent(id)}&select=*`;
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: this.getHeaders()
      });

      if (!res.ok) throw new Error('Record not found');
      const data = await res.json();
      return data && data.length > 0 ? data[0] : null;
    } catch (err) {
      console.error('Supabase getRecordById error:', err);
      throw err;
    }
  },

  /**
   * Save (Insert) new record into Supabase
   */
  async saveRecord(formId, appendix, title, formData) {
    try {
      const endpoint = `${this.config.url}/rest/v1/${this.config.tableName}`;

      // Extract reference and amount where applicable
      let refNo = formData.poNo || formData.prNo || formData.dvNo || formData.jevNo || formData.itemCode || formData.stockNo || formData.serialNo || '';
      let totalAmount = 0;
      if (formData.items) {
        totalAmount = formData.items.reduce((sum, item) => sum + (parseFloat(item.totalCost || item.amount) || 0), 0);
      } else if (formData.particularsRows) {
        totalAmount = formData.particularsRows.reduce((sum, row) => sum + (parseFloat(row.amount) || 0), 0);
      } else if (formData.entries) {
        totalAmount = formData.entries.reduce((sum, row) => sum + (parseFloat(row.debit) || 0), 0);
      }

      const payload = {
        form_id: formId,
        appendix: appendix || '',
        title: title || `${appendix} Record - ${new Date().toLocaleDateString()}`,
        entity_name: formData.entityName || '',
        fund_cluster: formData.fundCluster || '',
        reference_no: refNo,
        total_amount: totalAmount,
        status: 'Completed',
        form_data: formData,
        created_at: new Date().toISOString()
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || `Failed to save to Supabase (HTTP ${res.status})`);
      }

      const inserted = await res.json();
      return { success: true, data: inserted[0] };
    } catch (err) {
      console.error('Supabase saveRecord error:', err);
      return { success: false, error: err.message };
    }
  },

  /**
   * Delete record from Supabase by UUID
   */
  async deleteRecord(id) {
    try {
      const endpoint = `${this.config.url}/rest/v1/${this.config.tableName}?id=eq.${encodeURIComponent(id)}`;
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: this.getHeaders()
      });

      if (!res.ok) throw new Error('Failed to delete from Supabase');
      return { success: true };
    } catch (err) {
      console.error('Supabase deleteRecord error:', err);
      return { success: false, error: err.message };
    }
  }
};

// Export to window
if (typeof window !== 'undefined') {
  window.SupabaseService = SupabaseService;
}
