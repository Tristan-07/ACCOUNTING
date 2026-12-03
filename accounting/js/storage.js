/**
 * storage.js
 * Persistent Storage Manager using HTML5 LocalStorage with JSON Export/Import
 */

const AccountingStorage = {
  RECORDS_KEY: 'ITELEC101_COA_RECORDS_V1',
  DRAFT_KEY_PREFIX: 'ITELEC101_DRAFT_',

  /**
   * Get all saved records from localStorage
   */
  getAllRecords() {
    try {
      const data = localStorage.getItem(this.RECORDS_KEY);
      return data ? JSON.parse(data) : [];
    } catch (e) {
      console.error('Error reading records from localStorage', e);
      return [];
    }
  },

  /**
   * Save a completed record
   */
  saveRecord(formId, title, formData) {
    const records = this.getAllRecords();
    const id = 'REC_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
    const newRecord = {
      id,
      formId,
      title: title || `${formId.toUpperCase()} - ${new Date().toLocaleDateString()}`,
      savedAt: new Date().toISOString(),
      data: JSON.parse(JSON.stringify(formData))
    };
    records.unshift(newRecord);
    localStorage.setItem(this.RECORDS_KEY, JSON.stringify(records));
    return newRecord;
  },

  /**
   * Get records filtered by formId
   */
  getRecordsByForm(formId) {
    const all = this.getAllRecords();
    return formId ? all.filter((r) => r.formId === formId) : all;
  },

  /**
   * Get single record by ID
   */
  getRecordById(id) {
    const all = this.getAllRecords();
    return all.find((r) => r.id === id) || null;
  },

  /**
   * Delete record by ID
   */
  deleteRecord(id) {
    const records = this.getAllRecords().filter((r) => r.id !== id);
    localStorage.setItem(this.RECORDS_KEY, JSON.stringify(records));
    return true;
  },

  /**
   * Save active working draft for a form
   */
  saveDraft(formId, formData) {
    try {
      localStorage.setItem(this.DRAFT_KEY_PREFIX + formId, JSON.stringify(formData));
    } catch (e) {
      console.warn('Failed to save draft to localStorage', e);
    }
  },

  /**
   * Load active working draft
   */
  getDraft(formId) {
    try {
      const data = localStorage.getItem(this.DRAFT_KEY_PREFIX + formId);
      return data ? JSON.parse(data) : null;
    } catch (e) {
      return null;
    }
  },

  /**
   * Clear working draft
   */
  clearDraft(formId) {
    try {
      localStorage.removeItem(this.DRAFT_KEY_PREFIX + formId);
    } catch (e) {
      // ignore
    }
  },

  /**
   * Export all system data to JSON string or file download
   */
  exportData() {
    const allRecords = this.getAllRecords();
    const payload = {
      system: 'COA / GAM Philippine Government Accounting System',
      version: '1.0.0',
      course: 'ITELEC 101 - BSIT 3A',
      exportDate: new Date().toISOString(),
      recordsCount: allRecords.length,
      records: allRecords
    };
    return JSON.stringify(payload, null, 2);
  },

  /**
   * Trigger browser download of JSON export
   */
  downloadBackupFile() {
    const jsonStr = this.exportData();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().split('T')[0];
    a.href = url;
    a.download = `Accounting_Forms_Backup_${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  /**
   * Import data from JSON string
   */
  importData(jsonString) {
    try {
      const parsed = JSON.parse(jsonString);
      if (!parsed || !Array.isArray(parsed.records)) {
        throw new Error('Invalid JSON backup format: missing records array');
      }
      const current = this.getAllRecords();
      const existingIds = new Set(current.map((r) => r.id));
      let importedCount = 0;

      parsed.records.forEach((rec) => {
        if (!existingIds.has(rec.id)) {
          current.unshift(rec);
          existingIds.add(rec.id);
          importedCount++;
        }
      });

      localStorage.setItem(this.RECORDS_KEY, JSON.stringify(current));
      return { success: true, count: importedCount, total: current.length };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }
};

// Export to window
if (typeof window !== 'undefined') {
  window.AccountingStorage = AccountingStorage;
}
