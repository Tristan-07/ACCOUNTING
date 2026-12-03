/**
 * transactions.js
 * Centralized Database-First Transaction Management Service
 * Connects to Supabase PostgreSQL v2 tables:
 *   - transactions, transaction_items, accounting_entries
 *   - fund_sources, chart_of_accounts, approvals, attachments
 */

const TransactionService = {
  _cache: {
    fundSources: null,
    chartOfAccounts: null
  },

  /**
   * Fetch reference data (Fund Sources & Chart of Accounts) from Supabase
   */
  async getReferenceData(forceRefresh = false) {
    if (!window.SupabaseService) return { fundSources: [], chartOfAccounts: [] };

    if (!forceRefresh && this._cache.fundSources && this._cache.chartOfAccounts) {
      return {
        fundSources: this._cache.fundSources,
        chartOfAccounts: this._cache.chartOfAccounts
      };
    }

    const base = SupabaseService.config.url;
    const headers = SupabaseService.getHeaders();

    const [fsRes, coaRes] = await Promise.all([
      fetch(`${base}/rest/v1/fund_sources?is_active=eq.true&order=fund_code.asc`, { headers }).catch(() => null),
      fetch(`${base}/rest/v1/chart_of_accounts?is_active=eq.true&order=uacs_code.asc`, { headers }).catch(() => null)
    ]);

    const fundSources = fsRes && fsRes.ok ? await fsRes.json() : [];
    const chartOfAccounts = coaRes && coaRes.ok ? await coaRes.json() : [];

    this._cache.fundSources = fundSources;
    this._cache.chartOfAccounts = chartOfAccounts;

    return { fundSources, chartOfAccounts };
  },

  /**
   * Generate a unique atomic document number via PostgreSQL RPC
   */
  async generateDocumentNo(formId, fiscalYear) {
    const year = parseInt(fiscalYear, 10) || new Date().getFullYear();
    return await SupabaseService.rpc('generate_document_number', {
      p_form_id: formId,
      p_fiscal_year: year
    });
  },

  /**
   * List transactions with server-side filtering, search, sorting, and pagination
   */
  async listTransactions({
    formId = '',
    status = '',
    fiscalYear = '',
    dateFrom = '',
    dateTo = '',
    search = '',
    createdBy = '',
    sortBy = 'created_at',
    sortDir = 'desc',
    page = 1,
    pageSize = 15
  } = {}) {
    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*,creator:profiles!transactions_created_by_fkey(full_name,email,role)');

    if (formId) {
      if (formId.includes(',')) {
        params.set('form_id', `in.(${formId})`);
      } else {
        params.set('form_id', `eq.${formId}`);
      }
    }
    if (status) {
      if (status.startsWith('in.(')) {
        params.set('status', status);
      } else {
        params.set('status', `eq.${status}`);
      }
    }
    if (fiscalYear) params.set('fiscal_year', `eq.${fiscalYear}`);
    const currentUser = AuthService.getCurrentUser();
    const effectiveCreator = (!AuthService.isAdmin() && currentUser) ? currentUser.id : createdBy;
    if (effectiveCreator) params.set('created_by', `eq.${effectiveCreator}`);
    if (dateFrom) params.append('transaction_date', `gte.${dateFrom}`);
    if (dateTo) params.append('transaction_date', `lte.${dateTo}`);

    if (search && search.trim()) {
      const q = search.trim().replace(/[(),]/g, '');
      params.set('or', `(document_no.ilike.*${q}*,payee_or_supplier.ilike.*${q}*,description.ilike.*${q}*,entity_name.ilike.*${q}*)`);
    }

    const allowedSort = ['created_at', 'transaction_date', 'total_amount', 'document_no'];
    const safeSort = allowedSort.includes(sortBy) ? sortBy : 'created_at';
    const safeDir = sortDir === 'asc' ? 'asc' : 'desc';
    params.set('order', `${safeSort}.${safeDir}`);

    const offset = Math.max(0, (page - 1) * pageSize);
    const limit = Math.max(1, pageSize);

    const res = await SupabaseService.safeFetch(`${base}/rest/v1/transactions?${params.toString()}`, {
      method: 'GET',
      headers: SupabaseService.getHeaders({
        'Range': `${offset}-${offset + limit - 1}`,
        'Prefer': 'count=exact'
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Failed to load transactions (HTTP ${res.status})`);
    }

    const rows = await res.json();
    const contentRange = res.headers.get('Content-Range') || '';
    const totalMatch = contentRange.match(/\/(\d+|\*)$/);
    const totalCount = totalMatch && totalMatch[1] !== '*' ? parseInt(totalMatch[1], 10) : rows.length;

    return {
      rows,
      totalCount,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(totalCount / pageSize))
    };
  },

  /**
   * Fetch complete transaction with items, accounting entries, approvals, and attachments
   */
  async getTransactionById(id) {
    const base = SupabaseService.config.url;
    const headers = SupabaseService.getHeaders();

    const [txRes, itemsRes, entriesRes, approvalsRes, attachRes] = await Promise.all([
      fetch(`${base}/rest/v1/transactions?id=eq.${encodeURIComponent(id)}&select=*,creator:profiles!transactions_created_by_fkey(full_name,email,role)`, { headers }),
      fetch(`${base}/rest/v1/transaction_items?transaction_id=eq.${encodeURIComponent(id)}&order=line_order.asc`, { headers }),
      fetch(`${base}/rest/v1/accounting_entries?transaction_id=eq.${encodeURIComponent(id)}&order=line_order.asc`, { headers }),
      fetch(`${base}/rest/v1/approvals?transaction_id=eq.${encodeURIComponent(id)}&order=acted_at.desc`, { headers }),
      fetch(`${base}/rest/v1/attachments?transaction_id=eq.${encodeURIComponent(id)}&order=uploaded_at.desc`, { headers })
    ]);

    if (!txRes.ok) throw new Error('Failed to fetch transaction');
    const txRows = await txRes.json();
    if (!txRows || txRows.length === 0) throw new Error('Transaction not found');

    const tx = txRows[0];
    tx.items = itemsRes.ok ? await itemsRes.json() : [];
    tx.accounting_entries = entriesRes.ok ? await entriesRes.json() : [];
    tx.approvals = approvalsRes.ok ? await approvalsRes.json() : [];
    tx.attachments = attachRes.ok ? await attachRes.json() : [];

    return tx;
  },

  /**
   * Validate transaction payload before saving
   */
  validateTransactionPayload(payload) {
    const errors = [];

    if (!payload.form_id) errors.push('Transaction type is required.');
    if (!payload.entity_name || !payload.entity_name.trim()) errors.push('Entity / Agency Name is required.');
    if (!payload.transaction_date || isNaN(Date.parse(payload.transaction_date))) {
      errors.push('A valid Transaction Date is required.');
    }
    if (!payload.description || !payload.description.trim()) {
      errors.push('Transaction description / purpose is required.');
    }

    const total = parseFloat(payload.total_amount);
    if (isNaN(total) || total < 0) {
      errors.push('Total amount must be a valid non-negative number.');
    }

    // Validate line items
    if (Array.isArray(payload.items)) {
      payload.items.forEach((item, idx) => {
        const qty = parseFloat(item.quantity);
        const cost = parseFloat(item.unit_cost);
        if (isNaN(qty) || qty < 0) errors.push(`Item #${idx + 1}: Quantity must be a valid non-negative number.`);
        if (isNaN(cost) || cost < 0) errors.push(`Item #${idx + 1}: Unit cost must be a valid non-negative number.`);
      });
    }

    // Validate accounting entries (no simultaneous debit & credit on same line, no negatives)
    if (Array.isArray(payload.accounting_entries)) {
      payload.accounting_entries.forEach((entry, idx) => {
        const d = parseFloat(entry.debit) || 0;
        const c = parseFloat(entry.credit) || 0;
        if (d < 0 || c < 0) errors.push(`Entry #${idx + 1}: Debit and Credit cannot be negative.`);
        if (d > 0 && c > 0) errors.push(`Entry #${idx + 1}: A single line cannot have both Debit and Credit.`);
      });
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  /**
   * Compute authoritative total_amount from items / accounting entries / metadata
   */
  computeTotalAmount(payload) {
    const formId = payload.form_id;
    const items = payload.items || [];
    const entries = payload.accounting_entries || [];

    if (formId === 'app36_jev' || formId === 'app5_gl' || formId === 'app6_sl') {
      return entries.reduce((sum, e) => sum + AccountingCalc.parseNum(e.debit), 0);
    }
    if (items.length > 0) {
      return items.reduce((sum, it) => {
        const qty = AccountingCalc.parseNum(it.quantity);
        const cost = AccountingCalc.parseNum(it.unit_cost);
        const lineTotal = it.total_amount !== undefined && it.total_amount !== '' && qty === 1 && cost === 0
          ? AccountingCalc.parseNum(it.total_amount)
          : qty * cost;
        return sum + lineTotal;
      }, 0);
    }
    return AccountingCalc.parseNum(payload.total_amount);
  },

  /**
   * Create a new Draft transaction in Supabase
   */
  async createTransaction(payload) {
    const user = AuthService.getCurrentUser();
    if (!user) throw new Error('You must be signed in to create transactions.');
    if (user.isOffline || !SupabaseService.accessToken) {
      throw new Error('You are currently in Offline Mode. Please sign in with a live Supabase account to save transactions to the database.');
    }

    const computedTotal = this.computeTotalAmount(payload);
    const payloadToValidate = { ...payload, total_amount: computedTotal };

    const validation = this.validateTransactionPayload(payloadToValidate);
    if (!validation.isValid) {
      throw new Error(validation.errors.join('\n'));
    }

    const base = SupabaseService.config.url;
    const headers = SupabaseService.getHeaders();
    const formMeta = (window.AccountingForms && AccountingForms.formsList.find((f) => f.id === payload.form_id)) || {};
    const fiscalYear = parseInt(payload.fiscal_year, 10) || new Date(payload.transaction_date).getFullYear();

    let documentNo = payload.document_no && payload.document_no.trim();
    if (!documentNo) {
      documentNo = await this.generateDocumentNo(payload.form_id, fiscalYear);
    }

    const txBody = {
      document_no: documentNo,
      form_id: payload.form_id,
      appendix: formMeta.appendix || payload.appendix || '',
      transaction_date: payload.transaction_date,
      fiscal_year: fiscalYear,
      entity_name: payload.entity_name.trim(),
      fund_source_id: payload.fund_source_id || null,
      fund_cluster: payload.fund_cluster || '01 - Regular Agency Fund',
      department_office: payload.department_office || user.department || '',
      responsibility_center: payload.responsibility_center || '',
      payee_or_supplier: payload.payee_or_supplier || '',
      description: payload.description.trim(),
      total_amount: computedTotal,
      status: 'Draft',
      source_transaction_id: payload.source_transaction_id || null,
      metadata: payload.metadata || {},
      created_by: user.id
    };

    const txRes = await SupabaseService.safeFetch(`${base}/rest/v1/transactions`, {
      method: 'POST',
      headers,
      body: JSON.stringify(txBody)
    });

    if (!txRes.ok) {
      const err = await txRes.json().catch(() => ({}));
      throw new Error(err.message || `Failed to create transaction (HTTP ${txRes.status})`);
    }

    const createdRows = await txRes.json();
    const tx = createdRows[0];

    await this._replaceChildren(tx.id, payload.items || [], payload.accounting_entries || []);
    return await this.getTransactionById(tx.id);
  },

  /**
   * Update an existing Draft or Rejected transaction
   */
  async updateTransaction(id, payload) {
    const computedTotal = this.computeTotalAmount(payload);
    const payloadToValidate = { ...payload, total_amount: computedTotal };

    const validation = this.validateTransactionPayload(payloadToValidate);
    if (!validation.isValid) {
      throw new Error(validation.errors.join('\n'));
    }

    const base = SupabaseService.config.url;
    const headers = SupabaseService.getHeaders();
    const fiscalYear = parseInt(payload.fiscal_year, 10) || new Date(payload.transaction_date).getFullYear();

    const txBody = {
      transaction_date: payload.transaction_date,
      fiscal_year: fiscalYear,
      entity_name: payload.entity_name.trim(),
      fund_source_id: payload.fund_source_id || null,
      fund_cluster: payload.fund_cluster || '01 - Regular Agency Fund',
      department_office: payload.department_office || '',
      responsibility_center: payload.responsibility_center || '',
      payee_or_supplier: payload.payee_or_supplier || '',
      description: payload.description.trim(),
      total_amount: computedTotal,
      source_transaction_id: payload.source_transaction_id || null,
      metadata: payload.metadata || {}
    };

    const res = await SupabaseService.safeFetch(`${base}/rest/v1/transactions?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(txBody)
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Failed to update transaction (HTTP ${res.status})`);
    }

    await this._replaceChildren(id, payload.items || [], payload.accounting_entries || []);
    return await this.getTransactionById(id);
  },

  async _replaceChildren(transactionId, items, entries) {
    const base = SupabaseService.config.url;
    const headers = SupabaseService.getHeaders();

    await Promise.all([
      fetch(`${base}/rest/v1/transaction_items?transaction_id=eq.${encodeURIComponent(transactionId)}`, { method: 'DELETE', headers }),
      fetch(`${base}/rest/v1/accounting_entries?transaction_id=eq.${encodeURIComponent(transactionId)}`, { method: 'DELETE', headers })
    ]);

    if (items.length > 0) {
      const itemRows = items.map((it, idx) => {
        const qty = parseFloat(it.quantity) || 0;
        const cost = parseFloat(it.unit_cost) || 0;
        const total = (qty === 1 && cost === 0 && it.total_amount !== undefined)
          ? (parseFloat(it.total_amount) || 0)
          : qty * cost;
        return {
          transaction_id: transactionId,
          line_order: idx + 1,
          stock_no: it.stock_no || String(idx + 1),
          unit: it.unit || 'pc',
          description: it.description || '',
          responsibility_center: it.responsibility_center || '',
          mfo_pap: it.mfo_pap || '',
          quantity: qty,
          unit_cost: cost,
          total_amount: total,
          item_metadata: it.item_metadata || {}
        };
      });

      const ir = await fetch(`${base}/rest/v1/transaction_items`, {
        method: 'POST',
        headers,
        body: JSON.stringify(itemRows)
      });
      if (!ir.ok) {
        const err = await ir.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to save transaction items');
      }
    }

    if (entries.length > 0) {
      const entryRows = entries.map((en, idx) => ({
        transaction_id: transactionId,
        line_order: idx + 1,
        account_id: en.account_id || null,
        uacs_code: en.uacs_code || '',
        account_title: en.account_title || '',
        responsibility_center: en.responsibility_center || '',
        sl_code: en.sl_code || '',
        account_of: en.account_of || '',
        debit: parseFloat(en.debit) || 0,
        credit: parseFloat(en.credit) || 0,
        explanation: en.explanation || ''
      }));

      const er = await fetch(`${base}/rest/v1/accounting_entries`, {
        method: 'POST',
        headers,
        body: JSON.stringify(entryRows)
      });
      if (!er.ok) {
        const err = await er.json().catch(() => ({}));
        throw new Error(err.message || 'Failed to save accounting entries');
      }
    }
  },

  /**
   * Duplicate an existing transaction into a fresh Draft with a new document number
   */
  async duplicateTransaction(id) {
    const orig = await this.getTransactionById(id);
    const today = new Date().toISOString().split('T')[0];
    return await this.createTransaction({
      form_id: orig.form_id,
      appendix: orig.appendix,
      transaction_date: today,
      fiscal_year: new Date().getFullYear(),
      entity_name: orig.entity_name,
      fund_source_id: orig.fund_source_id,
      fund_cluster: orig.fund_cluster,
      department_office: orig.department_office,
      responsibility_center: orig.responsibility_center,
      payee_or_supplier: orig.payee_or_supplier,
      description: `[COPY] ${orig.description}`,
      total_amount: orig.total_amount,
      metadata: orig.metadata || {},
      items: orig.items || [],
      accounting_entries: orig.accounting_entries || []
    });
  },

  /**
   * Delete a Draft transaction
   */
  async deleteDraft(id) {
    const base = SupabaseService.config.url;
    const res = await fetch(`${base}/rest/v1/transactions?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to delete draft');
    }
    return true;
  },

  /**
   * Workflow Actions (Enforced on DB side via SECURITY DEFINER RPCs)
   */
  async submitTransaction(id, remarks = 'Submitted for review') {
    return await SupabaseService.rpc('transition_transaction_status', {
      p_transaction_id: id,
      p_action: 'submit',
      p_remarks: remarks
    });
  },

  async reviewTransaction(id, remarks = 'Under review') {
    return await SupabaseService.rpc('transition_transaction_status', {
      p_transaction_id: id,
      p_action: 'review',
      p_remarks: remarks
    });
  },

  async approveTransaction(id, remarks = 'Approved') {
    return await SupabaseService.rpc('transition_transaction_status', {
      p_transaction_id: id,
      p_action: 'approve',
      p_remarks: remarks
    });
  },

  async rejectTransaction(id, reason) {
    if (!reason || !reason.trim()) {
      throw new Error('A rejection reason is required.');
    }
    return await SupabaseService.rpc('transition_transaction_status', {
      p_transaction_id: id,
      p_action: 'reject',
      p_remarks: reason.trim()
    });
  },

  async cancelTransaction(id, reason) {
    return await SupabaseService.rpc('transition_transaction_status', {
      p_transaction_id: id,
      p_action: 'cancel',
      p_remarks: (reason && reason.trim()) || 'Cancelled by authorized user'
    });
  },

  async postTransaction(id) {
    return await SupabaseService.rpc('post_transaction', {
      p_transaction_id: id
    });
  },

  /**
   * Determine permitted workflow actions for current user & transaction status
   */
  getAvailableActions(tx) {
    const user = AuthService.getCurrentUser();
    if (!user || !tx) return [];

    const actions = [];
    const isOwner = tx.created_by === user.id;

    if ((tx.status === 'Draft' || tx.status === 'Rejected') && (isOwner || AuthService.hasRole('admin', 'accountant'))) {
      if (AuthService.can('submit_transaction') || isOwner) {
        actions.push({ action: 'submit', label: 'Submit for Review', btnClass: 'btn-primary' });
      }
    }

    if (tx.status === 'Submitted' && AuthService.can('review_transaction')) {
      actions.push({ action: 'review', label: 'Mark Under Review', btnClass: 'btn-warning' });
    }

    if ((tx.status === 'Submitted' || tx.status === 'Under Review') && AuthService.can('approve_transaction')) {
      actions.push({ action: 'approve', label: 'Approve Transaction', btnClass: 'btn-success' });
    }

    if ((tx.status === 'Submitted' || tx.status === 'Under Review' || tx.status === 'Approved') && AuthService.can('reject_transaction')) {
      actions.push({ action: 'reject', label: 'Reject', btnClass: 'btn-danger' });
    }

    if (tx.status === 'Approved' && AuthService.can('post_transaction')) {
      actions.push({ action: 'post', label: 'Post to Ledgers', btnClass: 'btn-success' });
    }

    if (tx.status !== 'Cancelled' && (AuthService.can('cancel_transaction') || (tx.status === 'Draft' && isOwner))) {
      actions.push({ action: 'cancel', label: 'Cancel Transaction', btnClass: 'btn-outline' });
    }

    return actions;
  },

  /**
   * Retrieve Posted General Ledger Entries from Supabase
   */
  async getGeneralLedger({ uacsCode = '', fundCluster = '', dateFrom = '', dateTo = '', fiscalYear = '' } = {}) {
    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*');
    params.set('order', 'entry_date.asc,posted_at.asc');

    if (uacsCode) params.set('uacs_code', `eq.${uacsCode}`);
    if (fundCluster) params.set('fund_cluster', `eq.${fundCluster}`);
    if (fiscalYear) params.set('fiscal_year', `eq.${fiscalYear}`);
    if (dateFrom) params.append('entry_date', `gte.${dateFrom}`);
    if (dateTo) params.append('entry_date', `lte.${dateTo}`);

    const res = await fetch(`${base}/rest/v1/general_ledger_entries?${params.toString()}`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to load General Ledger entries');
    }
    const rows = await res.json();

    const ref = await this.getReferenceData();
    const acct = ref.chartOfAccounts.find((a) => a.uacs_code === uacsCode);
    const normalBalance = acct ? acct.normal_balance : 'debit';

    return {
      ...AccountingCalc.recomputePostedRunningBalances(rows, normalBalance),
      normalBalance,
      accountTitle: acct ? acct.account_title : (rows[0] ? rows[0].account_title : 'All Accounts')
    };
  },

  /**
   * Retrieve Posted Subsidiary Ledger Entries from Supabase
   */
  async getSubsidiaryLedger({ slCode = '', glCode = '', dateFrom = '', dateTo = '' } = {}) {
    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*');
    params.set('order', 'entry_date.asc,posted_at.asc');

    if (slCode) params.set('sl_code', `ilike.*${slCode.trim()}*`);
    if (glCode) params.set('gl_code', `eq.${glCode}`);
    if (dateFrom) params.append('entry_date', `gte.${dateFrom}`);
    if (dateTo) params.append('entry_date', `lte.${dateTo}`);

    const res = await fetch(`${base}/rest/v1/subsidiary_ledger_entries?${params.toString()}`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to load Subsidiary Ledger entries');
    }
    const rows = await res.json();
    return AccountingCalc.recomputePostedRunningBalances(rows, 'debit');
  },

  /**
   * Build Appendix 35 (Report of Checks Issued) directly from all active Supabase transactions
   */
  async buildRCIFormFromDatabase({ fiscalYear = '', dateFrom = '', dateTo = '' } = {}) {
    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*,accounting_entries(uacs_code,debit,credit)');
    params.set('status', 'neq.Cancelled');
    params.set('order', 'transaction_date.asc,document_no.asc');
    if (fiscalYear) params.set('fiscal_year', `eq.${fiscalYear}`);
    const rciUser = AuthService.getCurrentUser();
    if (!AuthService.isAdmin() && rciUser) params.set('created_by', `eq.${rciUser.id}`);
    if (dateFrom) params.append('transaction_date', `gte.${dateFrom}`);
    if (dateTo) params.append('transaction_date', `lte.${dateTo}`);

    const res = await SupabaseService.safeFetch(`${base}/rest/v1/transactions?${params.toString()}`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to fetch Disbursement Vouchers for RCI');
    }
    const dvs = await res.json();
    const user = AuthService.getCurrentUser() || {};
    const first = dvs[0] || {};
    const firstMeta = first.metadata || {};

    const rows = dvs.map((tx) => {
      const m = tx.metadata || {};
      const firstEntry = (tx.accounting_entries || []).find((e) => e.uacs_code) || (tx.accounting_entries || [])[0] || {};
      return {
        checkDate: m.receipt_date || tx.transaction_date || '',
        serialNo: m.receipt_checkAdaNo || '',
        dvPayrollNo: tx.document_no || '',
        orsBursNo: m.orsBursNo || '',
        payee: tx.payee_or_supplier || '',
        uacsObjectCode: firstEntry.uacs_code || m.uacsObjectCode || '',
        natureOfPayment: tx.description || '',
        amount: parseFloat(tx.total_amount) || 0
      };
    });

    const periodLabel = dateFrom && dateTo
      ? `${dateFrom} to ${dateTo}`
      : (fiscalYear ? `FY ${fiscalYear}` : new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' }));

    return {
      count: dvs.length,
      formData: {
        periodCovered: periodLabel,
        entityName: first.entity_name || user.agency || 'Government Agency / State University',
        fundCluster: first.fund_cluster || 'MDS Current',
        bankNameAccount: firstMeta.receipt_bankAccount || '',
        reportNo: `RCI-${new Date().toISOString().split('T')[0]}`,
        sheetNo: '1',
        rows: rows.length > 0 ? rows : [
          { checkDate: '', serialNo: '', dvPayrollNo: '', orsBursNo: '', payee: '', uacsObjectCode: '', natureOfPayment: 'No Disbursement Vouchers found in database', amount: 0 }
        ],
        certifierName: user.fullName || '',
        certifierPosition: AuthService.getRoleLabel(user.role)
      }
    };
  },

  /**
   * Build Appendix 44 (Liquidation Report) from Supabase app44_lr transactions
   */
  async buildLRFormFromDatabase({ fiscalYear = '' } = {}) {
    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*,items:transaction_items(*)');
    params.set('form_id', 'eq.app44_lr');
    params.set('status', 'neq.Cancelled');
    params.set('order', 'transaction_date.desc,created_at.desc');
    if (fiscalYear) params.set('fiscal_year', `eq.${fiscalYear}`);
    const lrUser = AuthService.getCurrentUser();
    if (!AuthService.isAdmin() && lrUser) params.set('created_by', `eq.${lrUser.id}`);

    const res = await SupabaseService.safeFetch(`${base}/rest/v1/transactions?${params.toString()}`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to load Liquidation Reports');
    }
    const lrs = await res.json();
    const user = AuthService.getCurrentUser() || {};

    if (lrs.length === 0) {
      return {
        count: 0,
        records: [],
        formData: {
          entityName: user.agency || 'Government Agency / State University',
          fundCluster: '01 - Regular Agency Fund',
          periodCovered: fiscalYear ? `FY ${fiscalYear}` : '',
          serialNo: `LR-${new Date().toISOString().split('T')[0]}`,
          date: new Date().toISOString().split('T')[0],
          responsibilityCenterCode: '',
          particularsRows: [{ particulars: 'No Liquidation Report transactions found in database', amount: 0 }],
          cashAdvanceAmount: 0,
          dvNoDate: '',
          refundedAmount: 0,
          orNoDate: '',
          claimantName: user.fullName || '',
          claimantDate: new Date().toISOString().split('T')[0],
          supervisorName: '',
          supervisorDate: '',
          accountantName: '',
          jevNo: '',
          accountantDate: ''
        }
      };
    }

    // Use latest LR or aggregate particulars if multiple
    const latest = lrs[0];
    return {
      count: lrs.length,
      records: lrs,
      latestTx: latest,
      formData: this.toFormData(latest)
    };
  },

  /**
   * Build Appendix 5 (General Ledger) from Posted GL or all Dashboard GL/accounting transactions
   */
  async buildGLFormFromDashboard({ fiscalYear = '', uacsCode = '' } = {}) {
    const gl = await this.getGeneralLedger({ fiscalYear, uacsCode });
    if (gl.rows && gl.rows.length > 0) {
      const first = gl.rows[0];
      return {
        source: 'posted',
        count: gl.rows.length,
        formData: {
          entityName: first.entity_name,
          fundCluster: first.fund_cluster,
          accountTitle: gl.accountTitle,
          uacsObjectCode: uacsCode || first.uacs_code,
          normalBalance: gl.normalBalance || 'debit',
          rows: gl.rows.map((r) => ({
            date: r.entry_date,
            particulars: r.particulars,
            ref: r.reference_no,
            debit: r.debit,
            credit: r.credit,
            balance: r.computed_balance
          }))
        }
      };
    }

    // Fallback: pull from app5_gl transactions and any non-cancelled transactions with accounting_entries
    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*,items:transaction_items(*),accounting_entries(*)');
    params.set('status', 'neq.Cancelled');
    params.set('order', 'transaction_date.asc,created_at.asc');
    if (fiscalYear) params.set('fiscal_year', `eq.${fiscalYear}`);
    const slUser = AuthService.getCurrentUser();
    if (!AuthService.isAdmin() && slUser) params.set('created_by', `eq.${slUser.id}`);
    const glUser = AuthService.getCurrentUser();
    if (!AuthService.isAdmin() && glUser) params.set('created_by', `eq.${glUser.id}`);

    const res = await SupabaseService.safeFetch(`${base}/rest/v1/transactions?${params.toString()}`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) throw new Error('Failed to load Dashboard transactions for General Ledger');
    const txs = await res.json();

    const rows = [];
    let firstEntity = '';
    let firstFund = '01 - Regular Agency Fund';
    let firstTitle = '';
    let firstUacs = '';
    let latestGlTx = null;

    txs.forEach((tx) => {
      if (tx.form_id === 'app5_gl') latestGlTx = tx;
      if (!firstEntity && (tx.form_id === 'app5_gl' || (tx.accounting_entries && tx.accounting_entries.length))) {
        firstEntity = tx.entity_name || '';
        if (tx.fund_cluster) firstFund = tx.fund_cluster;
      }

      const entries = tx.accounting_entries || [];
      if (entries.length > 0) {
        entries.forEach((en) => {
          if (uacsCode && en.uacs_code !== uacsCode) return;
          if (!firstTitle && en.account_title) firstTitle = en.account_title;
          if (!firstUacs && en.uacs_code) firstUacs = en.uacs_code;
          rows.push({
            date: tx.transaction_date,
            particulars: en.explanation || `${en.account_title || ''} — ${tx.description || ''}`,
            ref: tx.document_no,
            uacs: en.uacs_code || '',
            accountTitle: en.account_title || '',
            debit: parseFloat(en.debit) || 0,
            credit: parseFloat(en.credit) || 0,
            status: tx.status,
            balance: 0
          });
        });
      } else if (tx.form_id === 'app5_gl') {
        const items = tx.items || [];
        if (items.length > 0) {
          items.forEach((it) => {
            rows.push({
              date: tx.transaction_date,
              particulars: it.description || tx.description,
              ref: tx.document_no,
              uacs: '',
              accountTitle: tx.description,
              debit: parseFloat(it.total_amount) || 0,
              credit: 0,
              status: tx.status,
              balance: 0
            });
          });
        } else {
          rows.push({
            date: tx.transaction_date,
            particulars: tx.description,
            ref: tx.document_no,
            uacs: '',
            accountTitle: tx.description,
            debit: parseFloat(tx.total_amount) || 0,
            credit: 0,
            status: tx.status,
            balance: 0
          });
        }
      }
    });

    const user = AuthService.getCurrentUser() || {};
    return {
      source: 'dashboard',
      count: rows.length,
      latestTx: latestGlTx,
      formData: {
        entityName: firstEntity || user.agency || 'Government Agency / State University',
        fundCluster: firstFund,
        accountTitle: firstTitle || (latestGlTx && latestGlTx.description) || 'General Ledger (Database Records)',
        uacsObjectCode: uacsCode || firstUacs || '',
        normalBalance: 'debit',
        rows: rows.length > 0 ? rows : [{ date: new Date().toISOString().split('T')[0], particulars: 'No General Ledger entries found in database', ref: '', debit: 0, credit: 0, balance: 0 }]
      }
    };
  },

  /**
   * Build Appendix 6 (Subsidiary Ledger) from Posted SL or Dashboard app6_sl transactions
   */
  async buildSLFormFromDashboard({ fiscalYear = '', slCode = '', glCode = '' } = {}) {
    const sl = await this.getSubsidiaryLedger({ slCode, glCode });
    if (sl.rows && sl.rows.length > 0) {
      const first = sl.rows[0];
      return {
        source: 'posted',
        count: sl.rows.length,
        formData: {
          entityName: first.entity_name,
          fundCluster: first.fund_cluster,
          accountOf: first.account_of,
          glCode: first.gl_code,
          slCode: first.sl_code,
          normalBalance: 'debit',
          rows: sl.rows.map((r) => ({
            date: r.entry_date,
            particulars: r.particulars,
            ref: r.reference_no,
            debit: r.debit,
            credit: r.credit,
            balance: r.computed_balance
          }))
        }
      };
    }

    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*,items:transaction_items(*),accounting_entries(*)');
    params.set('status', 'neq.Cancelled');
    params.set('order', 'transaction_date.asc,created_at.asc');
    if (fiscalYear) params.set('fiscal_year', `eq.${fiscalYear}`);
    const slUser = AuthService.getCurrentUser();
    if (!AuthService.isAdmin() && slUser) params.set('created_by', `eq.${slUser.id}`);
    const glUser = AuthService.getCurrentUser();
    if (!AuthService.isAdmin() && glUser) params.set('created_by', `eq.${glUser.id}`);

    const res = await SupabaseService.safeFetch(`${base}/rest/v1/transactions?${params.toString()}`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) throw new Error('Failed to load Dashboard transactions for Subsidiary Ledger');
    const txs = await res.json();

    const rows = [];
    let latestSlTx = null;
    txs.forEach((tx) => {
      if (tx.form_id === 'app6_sl') latestSlTx = tx;
      const entries = tx.accounting_entries || [];
      const hasPayeeOrSl = tx.form_id === 'app6_sl' || entries.some((e) => e.sl_code) || !!(tx.payee_or_supplier && tx.payee_or_supplier.trim());
      if (hasPayeeOrSl) {
        if (entries.length > 0) {
          entries.forEach((en) => {
            const derivedSl = en.sl_code || (tx.payee_or_supplier ? `SL-${tx.payee_or_supplier.substring(0, 6).toUpperCase().replace(/[^A-Z0-9]/g, '')}` : 'SL-001');
            if (slCode && !derivedSl.toLowerCase().includes(slCode.toLowerCase())) return;
            if (glCode && en.uacs_code !== glCode) return;
            rows.push({
              date: tx.transaction_date,
              particulars: en.explanation || tx.description,
              ref: tx.document_no,
              slCode: derivedSl,
              glCode: en.uacs_code || '',
              accountOf: en.account_of || tx.payee_or_supplier || en.account_title || '',
              debit: parseFloat(en.debit) || 0,
              credit: parseFloat(en.credit) || 0,
              balance: 0
            });
          });
        } else if (tx.form_id === 'app6_sl') {
          rows.push({
            date: tx.transaction_date,
            particulars: tx.description,
            ref: tx.document_no,
            slCode: 'SL-001',
            glCode: '',
            accountOf: tx.payee_or_supplier || tx.entity_name,
            debit: parseFloat(tx.total_amount) || 0,
            credit: 0,
            balance: 0
          });
        }
      }
    });

    const user = AuthService.getCurrentUser() || {};
    const first = rows[0] || {};
    return {
      source: 'dashboard',
      count: rows.length,
      latestTx: latestSlTx,
      formData: {
        entityName: (latestSlTx && latestSlTx.entity_name) || user.agency || 'Government Agency / State University',
        fundCluster: (latestSlTx && latestSlTx.fund_cluster) || '01 - Regular Agency Fund',
        accountOf: (latestSlTx && latestSlTx.payee_or_supplier) || first.accountOf || '',
        glCode: glCode || first.glCode || '',
        slCode: slCode || first.slCode || '',
        normalBalance: 'debit',
        rows: rows.length > 0 ? rows : [{ date: new Date().toISOString().split('T')[0], particulars: 'No Subsidiary Ledger entries found in database', ref: '', debit: 0, credit: 0, balance: 0 }]
      }
    };
  },

  /**
   * Retrieve Approved/Posted Purchase Requests for PO creation
   */
  async getApprovedPurchaseRequests() {
    const base = SupabaseService.config.url;
    const res = await fetch(
      `${base}/rest/v1/transactions?form_id=eq.app60_pr&status=in.(Approved,Posted)&select=*,items:transaction_items(*)&order=created_at.desc`,
      { headers: SupabaseService.getHeaders() }
    );
    if (!res.ok) return [];
    return await res.json();
  },

  /**
   * Convert form renderer state (formData) back into a structured DB transaction payload
   */
  fromFormData(formId, d, existingTx = {}) {
    const today = new Date().toISOString().split('T')[0];
    const txDate = d.date || existingTx.transaction_date || today;
    const base = {
      form_id: formId,
      document_no: existingTx.document_no || d.dvNo || d.jevNo || d.prNo || d.poNo || d.serialNo || '',
      transaction_date: txDate,
      fiscal_year: existingTx.fiscal_year || new Date(txDate).getFullYear(),
      entity_name: d.entityName || existingTx.entity_name || 'Government Agency',
      fund_cluster: d.fundCluster || existingTx.fund_cluster || '01 - Regular Agency Fund',
      department_office: d.officeSection || existingTx.department_office || '',
      responsibility_center: d.responsibilityCenterCode || existingTx.responsibility_center || '',
      payee_or_supplier: d.payee || d.supplier || d.accountOf || d.claimantName || existingTx.payee_or_supplier || '',
      description: d.purpose || existingTx.description || `${formId.toUpperCase()} Transaction`,
      metadata: { ...(existingTx.metadata || {}), ...d },
      items: [],
      accounting_entries: []
    };

    if (formId === 'app32_dv') {
      base.items = (d.particularsRows || []).map((r) => ({
        unit: 'lot',
        description: r.particulars || '',
        responsibility_center: r.responsibilityCenter || '',
        mfo_pap: r.mfoPap || '',
        quantity: 1,
        unit_cost: AccountingCalc.parseNum(r.amount),
        total_amount: AccountingCalc.parseNum(r.amount)
      }));
      base.accounting_entries = (d.accountingEntries || []).map((e) => ({
        uacs_code: e.uacsCode || '',
        account_title: e.accountTitle || '',
        debit: AccountingCalc.parseNum(e.debit),
        credit: AccountingCalc.parseNum(e.credit)
      }));
      if (base.items[0] && base.items[0].description) base.description = base.items[0].description;
    } else if (formId === 'app36_jev') {
      base.accounting_entries = (d.entries || []).map((e) => ({
        responsibility_center: e.responsibilityCenter || '',
        uacs_code: e.uacsObjectCode || '',
        account_title: (e.accountsExplanation || '').split('\n')[0] || '',
        explanation: e.accountsExplanation || '',
        debit: AccountingCalc.parseNum(e.debit),
        credit: AccountingCalc.parseNum(e.credit)
      }));
    } else if (formId === 'app44_lr') {
      base.items = (d.particularsRows || []).map((r) => ({
        unit: 'lot',
        description: r.particulars || '',
        quantity: 1,
        unit_cost: AccountingCalc.parseNum(r.amount),
        total_amount: AccountingCalc.parseNum(r.amount)
      }));
    } else if (formId === 'app60_pr' || formId === 'app61_po') {
      base.items = (d.items || []).map((it) => ({
        stock_no: it.stockNo || '',
        unit: it.unit || 'pc',
        description: it.description || '',
        quantity: AccountingCalc.parseNum(it.quantity),
        unit_cost: AccountingCalc.parseNum(it.unitCost),
        total_amount: AccountingCalc.parseNum(it.quantity) * AccountingCalc.parseNum(it.unitCost)
      }));
    } else if (formId === 'app5_gl' || formId === 'app6_sl') {
      base.accounting_entries = (d.rows || []).map((r) => ({
        uacs_code: d.uacsObjectCode || d.glCode || '',
        sl_code: d.slCode || '',
        account_title: d.accountTitle || d.accountOf || '',
        explanation: r.particulars || '',
        debit: AccountingCalc.parseNum(r.debit),
        credit: AccountingCalc.parseNum(r.credit)
      }));
    }

    return base;
  },

  /**
   * Map a structured DB transaction record into the formData format expected by the 9 COA/GAM renderers
   */
  toFormData(tx) {
    const m = tx.metadata || {};
    const items = tx.items || [];
    const entries = tx.accounting_entries || [];

    switch (tx.form_id) {
      case 'app5_gl':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          accountTitle: m.accountTitle || (entries[0] && entries[0].account_title) || tx.description,
          uacsObjectCode: m.uacsObjectCode || (entries[0] && entries[0].uacs_code) || '',
          normalBalance: m.normalBalance || 'debit',
          rows: entries.map((e) => ({
            date: tx.transaction_date,
            particulars: e.explanation || tx.description,
            ref: tx.document_no,
            debit: e.debit,
            credit: e.credit,
            balance: 0
          }))
        };

      case 'app6_sl':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          accountOf: tx.payee_or_supplier || m.accountOf || '',
          officeAddress: m.officeAddress || '',
          contactPerson: m.contactPerson || '',
          contactNumberEmail: m.contactNumberEmail || '',
          glCode: m.glCode || (entries[0] && entries[0].uacs_code) || '',
          slCode: m.slCode || (entries[0] && entries[0].sl_code) || '',
          normalBalance: m.normalBalance || 'debit',
          rows: entries.map((e) => ({
            date: tx.transaction_date,
            particulars: e.explanation || tx.description,
            ref: tx.document_no,
            debit: e.debit,
            credit: e.credit,
            balance: 0
          }))
        };

      case 'app32_dv':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          date: tx.transaction_date,
          dvNo: tx.document_no,
          modeOfPayment: m.modeOfPayment || 'mds_check',
          modeOthersSpecify: m.modeOthersSpecify || '',
          payee: tx.payee_or_supplier || '',
          tinEmployeeNo: m.tinEmployeeNo || '',
          orsBursNo: m.orsBursNo || '',
          address: m.address || '',
          particularsRows: items.length > 0
            ? items.map((it) => ({
                particulars: it.description,
                responsibilityCenter: it.responsibility_center || tx.responsibility_center || '',
                mfoPap: it.mfo_pap || '',
                amount: it.total_amount
              }))
            : [{ particulars: tx.description, responsibilityCenter: tx.responsibility_center || '', mfoPap: '', amount: tx.total_amount }],
          certifiedA_name: m.certifiedA_name || '',
          certifiedA_designation: m.certifiedA_designation || 'Supervisor',
          accountingEntries: entries.map((e) => ({
            accountTitle: e.account_title,
            uacsCode: e.uacs_code,
            debit: e.debit,
            credit: e.credit
          })),
          certC_cashAvailable: m.certC_cashAvailable !== false,
          certC_subjectAda: !!m.certC_subjectAda,
          certC_supportingDocs: m.certC_supportingDocs !== false,
          headAccounting_name: m.headAccounting_name || '',
          headAccounting_position: m.headAccounting_position || 'Head, Accounting Division/Unit',
          headAccounting_date: m.headAccounting_date || tx.transaction_date,
          agencyHead_name: m.agencyHead_name || '',
          agencyHead_position: m.agencyHead_position || 'Head of Procuring Entity / Regional Director',
          agencyHead_date: m.agencyHead_date || tx.transaction_date,
          receipt_checkAdaNo: m.receipt_checkAdaNo || '',
          receipt_date: m.receipt_date || tx.transaction_date,
          receipt_bankAccount: m.receipt_bankAccount || '',
          receipt_jevNo: m.receipt_jevNo || '',
          receipt_signatureName: m.receipt_signatureName || '',
          receipt_orNoDate: m.receipt_orNoDate || ''
        };

      case 'app36_jev':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          jevNo: tx.document_no,
          date: tx.transaction_date,
          entries: entries.map((e) => ({
            responsibilityCenter: e.responsibility_center || tx.responsibility_center || '',
            accountsExplanation: e.explanation ? `${e.account_title}\n${e.explanation}` : e.account_title,
            uacsObjectCode: e.uacs_code,
            debit: e.debit,
            credit: e.credit
          })),
          preparedByName: m.preparedByName || (tx.creator && tx.creator.full_name) || '',
          preparedByDesignation: m.preparedByDesignation || 'Accounting Personnel',
          certifiedCorrectName: m.certifiedCorrectName || '',
          certifiedCorrectDesignation: m.certifiedCorrectDesignation || 'Head, Accounting Division/Unit'
        };

      case 'app44_lr':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          periodCovered: m.periodCovered || '',
          serialNo: tx.document_no,
          date: tx.transaction_date,
          responsibilityCenterCode: tx.responsibility_center || '',
          particularsRows: items.map((it) => ({ particulars: it.description, amount: it.total_amount })),
          cashAdvanceAmount: m.cashAdvanceAmount || 0,
          dvNoDate: m.dvNoDate || '',
          refundedAmount: m.refundedAmount || 0,
          orNoDate: m.orNoDate || '',
          claimantName: tx.payee_or_supplier || m.claimantName || '',
          claimantDate: tx.transaction_date,
          supervisorName: m.supervisorName || '',
          supervisorDate: tx.transaction_date,
          accountantName: m.accountantName || '',
          jevNo: m.jevNo || '',
          accountantDate: tx.transaction_date
        };

      case 'app57_slc':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          item: m.item || tx.description,
          stockNo: m.itemCode || '',
          description: tx.description,
          unitOfMeasurement: m.unitOfMeasurement || 'pc',
          reorderPoint: m.reorderPoint || '',
          rows: items.map((it) => ({
            date: (it.item_metadata && it.item_metadata.date) || tx.transaction_date,
            ref: (it.item_metadata && it.item_metadata.ref) || tx.document_no,
            receiptQty: (it.item_metadata && it.item_metadata.receiptQty) || it.quantity || 0,
            receiptUnitCost: (it.item_metadata && it.item_metadata.receiptUnitCost) || it.unit_cost || 0,
            issueQty: (it.item_metadata && it.item_metadata.issueQty) || 0,
            issueUnitCost: (it.item_metadata && it.item_metadata.issueUnitCost) || 0,
            daysToConsume: (it.item_metadata && it.item_metadata.daysToConsume) || ''
          }))
        };

      case 'app58_sc':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          item: m.item || tx.description,
          stockNo: m.stockNo || '',
          description: tx.description,
          unitOfMeasurement: m.unitOfMeasurement || 'pc',
          reorderPoint: m.reorderPoint || '',
          rows: items.map((it) => ({
            date: (it.item_metadata && it.item_metadata.date) || tx.transaction_date,
            ref: (it.item_metadata && it.item_metadata.ref) || tx.document_no,
            receiptQty: (it.item_metadata && it.item_metadata.receiptQty) || it.quantity || 0,
            issueQty: (it.item_metadata && it.item_metadata.issueQty) || 0,
            office: (it.item_metadata && it.item_metadata.office) || tx.department_office || '',
            daysToConsume: (it.item_metadata && it.item_metadata.daysToConsume) || ''
          }))
        };

      case 'app60_pr':
        return {
          entityName: tx.entity_name,
          fundCluster: tx.fund_cluster,
          officeSection: tx.department_office || '',
          prNo: tx.document_no,
          responsibilityCenterCode: tx.responsibility_center || '',
          date: tx.transaction_date,
          items: items.map((it) => ({
            stockNo: it.stock_no || '',
            unit: it.unit || 'pc',
            description: it.description,
            quantity: it.quantity,
            unitCost: it.unit_cost,
            totalCost: it.total_amount
          })),
          purpose: tx.description,
          requestedByName: m.requestedByName || (tx.creator && tx.creator.full_name) || '',
          requestedByDesignation: m.requestedByDesignation || 'End-User / Requesting Officer',
          approvedByName: m.approvedByName || '',
          approvedByDesignation: m.approvedByDesignation || 'Head of Procuring Entity'
        };

      case 'app61_po':
        return {
          entityName: tx.entity_name,
          supplier: tx.payee_or_supplier || '',
          address: m.address || '',
          tin: m.tin || '',
          poNo: tx.document_no,
          date: tx.transaction_date,
          modeOfProcurement: m.modeOfProcurement || 'NP-53.9 - Small Value Procurement',
          placeOfDelivery: m.placeOfDelivery || '',
          dateOfDelivery: m.dateOfDelivery || '',
          deliveryTerm: m.deliveryTerm || '',
          paymentTerm: m.paymentTerm || 'Government Terms',
          items: items.map((it) => ({
            stockNo: it.stock_no || '',
            unit: it.unit || 'pc',
            description: it.description,
            quantity: it.quantity,
            unitCost: it.unit_cost,
            amount: it.total_amount
          })),
          supplierConformeName: m.supplierConformeName || '',
          supplierConformeDate: m.supplierConformeDate || '',
          authorizedOfficialName: m.authorizedOfficialName || '',
          authorizedOfficialDesignation: m.authorizedOfficialDesignation || 'Head of Procuring Entity',
          authorizedOfficialDate: m.authorizedOfficialDate || tx.transaction_date,
          fundCluster: tx.fund_cluster,
          fundsAvailable: m.fundsAvailable || '',
          chiefAccountantName: m.chiefAccountantName || '',
          orsBursNo: m.orsBursNo || '',
          orsBursDate: m.orsBursDate || '',
          orsBursAmount: m.orsBursAmount || ''
        };

      default:
        return {};
    }
  },

  /**
   * Fetch live Dashboard Metrics from Supabase (no fabricated numbers)
   */
  async getDashboardMetrics(fiscalYear = '') {
    const base = SupabaseService.config.url;
    const headers = SupabaseService.getHeaders();
    const currentUser = AuthService.getCurrentUser();
    let txUrl = `${base}/rest/v1/transactions?select=id,document_no,form_id,appendix,transaction_date,fiscal_year,entity_name,payee_or_supplier,description,total_amount,status,created_at&order=created_at.desc&limit=500`;
    if (fiscalYear) txUrl += `&fiscal_year=eq.${encodeURIComponent(fiscalYear)}`;
    if (!AuthService.isAdmin() && currentUser) txUrl += `&created_by=eq.${encodeURIComponent(currentUser.id)}`;

    const [txRes, actRes] = await Promise.all([
      SupabaseService.safeFetch(txUrl, { headers }),
      SupabaseService.safeFetch(`${base}/rest/v1/audit_logs?table_name=eq.transactions&select=id,table_name,action,performed_at,transaction_id&order=performed_at.desc&limit=8`, { headers }).catch(() => null)
    ]);

    if (!txRes.ok) {
      const err = await txRes.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to load dashboard metrics');
    }

    const txs = await txRes.json();
    const recentActivities = actRes && actRes.ok ? await actRes.json() : [];

    const counts = {
      total: txs.length,
      draft: 0,
      pending: 0,
      approved: 0,
      posted: 0,
      rejected: 0,
      cancelled: 0
    };
    let totalAmount = 0;
    const byType = {};
    const byMonth = {};

    txs.forEach((tx) => {
      if (tx.status === 'Draft') counts.draft++;
      else if (tx.status === 'Submitted' || tx.status === 'Under Review') counts.pending++;
      else if (tx.status === 'Approved') counts.approved++;
      else if (tx.status === 'Posted') counts.posted++;
      else if (tx.status === 'Rejected') counts.rejected++;
      else if (tx.status === 'Cancelled') counts.cancelled++;

      if (tx.status !== 'Cancelled') {
        totalAmount += parseFloat(tx.total_amount) || 0;
      }

      const typeKey = `${tx.appendix} (${tx.form_id})`;
      if (!byType[typeKey]) byType[typeKey] = { count: 0, amount: 0 };
      byType[typeKey].count++;
      if (tx.status !== 'Cancelled') byType[typeKey].amount += parseFloat(tx.total_amount) || 0;

      const monthKey = (tx.transaction_date || '').substring(0, 7) || 'Unknown';
      if (!byMonth[monthKey]) byMonth[monthKey] = { count: 0, amount: 0 };
      byMonth[monthKey].count++;
      if (tx.status !== 'Cancelled') byMonth[monthKey].amount += parseFloat(tx.total_amount) || 0;
    });

    return {
      counts,
      totalAmount,
      byType,
      byMonth,
      recentTransactions: txs.slice(0, 8),
      recentActivities
    };
  },

  /**
   * Generate structured report data from Supabase
   */
  async generateReportData(reportType, { dateFrom = '', dateTo = '', fiscalYear = '' } = {}) {
    if (reportType === 'gl_report') {
      const built = await this.buildGLFormFromDashboard({ fiscalYear });
      const rawRows = (built.formData.rows || []).filter((r) => r.debit > 0 || r.credit > 0 || r.ref);
      const calc = AccountingCalc.calculateLedger(rawRows, built.formData.normalBalance || 'debit');
      return {
        title: `General Ledger Report (${built.source === 'posted' ? 'Posted' : 'Transactions'})`,
        columns: ['Date', 'UACS Code', 'Account Title', 'Reference', 'Particulars', 'Debit', 'Credit', 'Balance'],
        rows: calc.rows.map((r) => [
          r.date || '',
          r.uacs || built.formData.uacsObjectCode || '',
          r.accountTitle || built.formData.accountTitle || '',
          r.ref || '',
          r.particulars || '',
          (parseFloat(r.debit) || 0).toFixed(2),
          (parseFloat(r.credit) || 0).toFixed(2),
          (parseFloat(r.balance) || 0).toFixed(2)
        ]),
        summary: `Total Debit: ₱ ${AccountingCalc.formatCurrency(calc.totalDebit)} | Total Credit: ₱ ${AccountingCalc.formatCurrency(calc.totalCredit)}`
      };
    }

    if (reportType === 'sl_report') {
      const built = await this.buildSLFormFromDashboard({ fiscalYear });
      const rawRows = (built.formData.rows || []).filter((r) => r.debit > 0 || r.credit > 0 || r.ref);
      const calc = AccountingCalc.calculateLedger(rawRows, 'debit');
      return {
        title: `Subsidiary Ledger Report (${built.source === 'posted' ? 'Posted' : 'Transactions'})`,
        columns: ['Date', 'SL Code', 'Account Of', 'GL Code', 'Reference', 'Debit', 'Credit', 'Balance'],
        rows: calc.rows.map((r) => [
          r.date || '',
          r.slCode || built.formData.slCode || '',
          r.accountOf || built.formData.accountOf || '',
          r.glCode || built.formData.glCode || '',
          r.ref || '',
          (parseFloat(r.debit) || 0).toFixed(2),
          (parseFloat(r.credit) || 0).toFixed(2),
          (parseFloat(r.balance) || 0).toFixed(2)
        ]),
        summary: `Total Debit: ₱ ${AccountingCalc.formatCurrency(calc.totalDebit)} | Total Credit: ₱ ${AccountingCalc.formatCurrency(calc.totalCredit)}`
      };
    }

    if (reportType === 'rci_summary') {
      const built = await this.buildRCIFormFromDatabase({ dateFrom, dateTo, fiscalYear });
      const rows = built.formData.rows.map((r) => [
        r.checkDate,
        r.serialNo,
        r.dvPayrollNo,
        r.orsBursNo,
        r.payee,
        r.uacsObjectCode,
        r.natureOfPayment,
        (parseFloat(r.amount) || 0).toFixed(2)
      ]);
      const grandTotal = built.formData.rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
      return {
        title: 'Report of Checks Issued (Appendix 35)',
        columns: ['Check Date', 'Serial No.', 'DV/Payroll No.', 'ORS/BURS No.', 'Payee', 'UACS Object Code', 'Nature of Payment', 'Amount'],
        rows,
        summary: `Transactions: ${built.count} | Grand Total: ₱ ${AccountingCalc.formatCurrency(grandTotal)}`
      };
    }

    const map = {
      dv_summary: { formId: 'app32_dv', title: 'Disbursement Voucher Summary (Appendix 32)' },
      jev_summary: { formId: 'app36_jev', title: 'Journal Entry Voucher Summary (Appendix 36)' },
      lr_summary: { formId: 'app44_lr', title: 'Liquidation Report Summary (Appendix 44)' },
      slc_summary: { formId: 'app57_slc', title: 'Supplies Inventory Report (Appendix 57)' },
      sc_summary: { formId: 'app58_sc', title: 'Stock Movement Report (Appendix 58)' },
      pr_summary: { formId: 'app60_pr', title: 'Purchase Request Summary (Appendix 60)' },
      po_summary: { formId: 'app61_po', title: 'Purchase Order Summary (Appendix 61)' }
    };

    const cfg = map[reportType] || map.dv_summary;
    const res = await this.listTransactions({
      formId: cfg.formId,
      dateFrom,
      dateTo,
      fiscalYear,
      page: 1,
      pageSize: 500
    });

    const totalAmt = res.rows.reduce((s, r) => s + (r.status !== 'Cancelled' ? (parseFloat(r.total_amount) || 0) : 0), 0);
    return {
      title: cfg.title,
      columns: ['Document No.', 'Date', 'Entity', 'Payee / Supplier', 'Description', 'Status', 'Total Amount'],
      rows: res.rows.map((r) => [
        r.document_no, r.transaction_date, r.entity_name, r.payee_or_supplier || '',
        r.description, r.status, (parseFloat(r.total_amount) || 0).toFixed(2)
      ]),
      summary: `Records: ${res.rows.length} | Active Total Amount: ₱ ${AccountingCalc.formatCurrency(totalAmt)}`
    };
  },

  /**
   * Export report rows to downloadable CSV file
   */
  exportToCsv(filename, columns, rows) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [columns.map(esc).join(',')];
    rows.forEach((r) => lines.push(r.map(esc).join(',')));
    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  /**
   * Fetch Append-Only Audit Logs from Supabase
   */
  async getAuditLogs({ action = '', transactionId = '', limit = 100 } = {}) {
    const base = SupabaseService.config.url;
    const params = new URLSearchParams();
    params.set('select', '*,performer:profiles!audit_logs_performed_by_fkey(full_name,email,role)');
    params.set('table_name', 'eq.transactions');
    params.set('order', 'performed_at.desc');
    params.set('limit', String(limit));
    if (action) params.set('action', `eq.${action}`);
    if (transactionId) params.set('transaction_id', `eq.${transactionId}`);

    const res = await fetch(`${base}/rest/v1/audit_logs?${params.toString()}`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to fetch audit logs');
    }
    return await res.json();
  },

  /**
   * Upload Supporting Document to Private Supabase Storage & record in public.attachments
   */
  async uploadAttachment(transactionId, file) {
    const user = AuthService.getCurrentUser();
    if (!user) throw new Error('Authentication required');
    if (!file) throw new Error('No file selected');

    const allowedTypes = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
      throw new Error('Invalid file type. Only PDF, PNG, JPEG, and WEBP files are permitted.');
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      throw new Error('File size must be between 1 byte and 10 MB.');
    }

    const base = SupabaseService.config.url;
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `${transactionId}/${Date.now()}_${safeName}`;

    // 1. Upload binary to private Supabase Storage bucket
    const uploadRes = await fetch(`${base}/storage/v1/object/supporting-documents/${storagePath}`, {
      method: 'POST',
      headers: {
        'apikey': SupabaseService.config.anonKey,
        'Authorization': `Bearer ${SupabaseService.accessToken || SupabaseService.config.anonKey}`,
        'Content-Type': file.type
      },
      body: file
    });

    if (!uploadRes.ok) {
      const err = await uploadRes.json().catch(() => ({}));
      throw new Error(err.message || err.error || `Storage upload failed (HTTP ${uploadRes.status})`);
    }

    // 2. Insert metadata row in public.attachments
    const metaRes = await fetch(`${base}/rest/v1/attachments`, {
      method: 'POST',
      headers: SupabaseService.getHeaders(),
      body: JSON.stringify({
        transaction_id: transactionId,
        file_name: file.name,
        file_path: storagePath,
        mime_type: file.type,
        file_size: file.size,
        uploaded_by: user.id
      })
    });

    if (!metaRes.ok) {
      const err = await metaRes.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to save attachment metadata');
    }
    const rows = await metaRes.json();
    return rows[0];
  },

  /**
   * Download / Preview private attachment via authenticated Storage endpoint
   */
  async downloadAttachment(attachment) {
    const base = SupabaseService.config.url;
    const res = await fetch(`${base}/storage/v1/object/authenticated/supporting-documents/${attachment.file_path}`, {
      method: 'GET',
      headers: {
        'apikey': SupabaseService.config.anonKey,
        'Authorization': `Bearer ${SupabaseService.accessToken || SupabaseService.config.anonKey}`
      }
    });
    if (!res.ok) {
      throw new Error(`Unable to download attachment (HTTP ${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },

  /**
   * Delete attachment metadata & storage object
   */
  async deleteAttachment(attachment) {
    const base = SupabaseService.config.url;
    const headers = SupabaseService.getHeaders();
    await fetch(`${base}/storage/v1/object/supporting-documents/${attachment.file_path}`, {
      method: 'DELETE',
      headers
    }).catch(() => null);

    const res = await fetch(`${base}/rest/v1/attachments?id=eq.${encodeURIComponent(attachment.id)}`, {
      method: 'DELETE',
      headers
    });
    if (!res.ok) throw new Error('Failed to delete attachment');
    return true;
  },

  /**
   * Accounting Periods Management (System Settings)
   */
  async listAccountingPeriods() {
    const base = SupabaseService.config.url;
    const res = await fetch(`${base}/rest/v1/accounting_periods?order=fiscal_year.desc,period_month.asc`, {
      headers: SupabaseService.getHeaders()
    });
    if (!res.ok) throw new Error('Failed to load accounting periods');
    return await res.json();
  },

  async toggleAccountingPeriod(periodId, isClosed) {
    const user = AuthService.getCurrentUser();
    const base = SupabaseService.config.url;
    const res = await fetch(`${base}/rest/v1/accounting_periods?id=eq.${encodeURIComponent(periodId)}`, {
      method: 'PATCH',
      headers: SupabaseService.getHeaders(),
      body: JSON.stringify({
        is_closed: isClosed,
        closed_by: isClosed && user ? user.id : null,
        closed_at: isClosed ? new Date().toISOString() : null
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || 'Failed to update accounting period');
    }
    return await res.json();
  }
};

if (typeof window !== 'undefined') {
  window.TransactionService = TransactionService;
}
