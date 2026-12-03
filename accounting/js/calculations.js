/**
 * calculations.js
 * Calculation Engine & Utility Functions for Philippine Government Accounting System (GAM / COA)
 * Handles auto-calculations, running balances, totals, validation, and Number-to-Words currency conversion.
 */

const AccountingCalc = {
  /**
   * Safely parse a number from string or number
   */
  parseNum(val) {
    if (val === null || val === undefined) return 0;
    if (typeof val === 'number') return isNaN(val) ? 0 : val;
    // Strip commas, spaces, currency symbols
    const clean = String(val).replace(/[^0-9.-]+/g, '');
    const num = parseFloat(clean);
    return isNaN(num) ? 0 : num;
  },

  /**
   * Format number as currency string (e.g. 1,234,567.89)
   */
  formatCurrency(val, includeBlank = false) {
    const num = this.parseNum(val);
    if (num === 0 && includeBlank) return '';
    return num.toLocaleString('en-PH', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  },

  /**
   * Format quantity (integer or decimal up to 2 places)
   */
  formatQty(val) {
    const num = this.parseNum(val);
    if (num === 0) return '0';
    return Number.isInteger(num) ? num.toString() : num.toFixed(2);
  },

  /**
   * Convert number into English words with Philippine Pesos & Centavos
   * e.g. 125000.50 -> "One Hundred Twenty-Five Thousand Pesos and 50/100 Only"
   */
  numberToWordsPesos(amount) {
    const num = this.parseNum(amount);
    if (num === 0) return 'Zero Pesos Only';

    const ones = [
      '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
      'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
      'Seventeen', 'Eighteen', 'Nineteen'
    ];

    const tens = [
      '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
    ];

    const thousands = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

    function convertGroup(n) {
      let groupStr = '';
      if (n >= 100) {
        groupStr += ones[Math.floor(n / 100)] + ' Hundred ';
        n %= 100;
      }
      if (n >= 20) {
        groupStr += tens[Math.floor(n / 10)] + (n % 10 !== 0 ? '-' + ones[n % 10] : '') + ' ';
      } else if (n > 0) {
        groupStr += ones[n] + ' ';
      }
      return groupStr.trim();
    }

    const isNegative = num < 0;
    const absNum = Math.abs(num);
    const wholePart = Math.floor(absNum);
    const centavos = Math.round((absNum - wholePart) * 100);

    if (wholePart === 0 && centavos > 0) {
      return (isNegative ? 'Negative ' : '') + `${centavos}/100 Centavos Only`;
    }

    let wholeStr = '';
    let tempNum = wholePart;
    let groupIndex = 0;

    while (tempNum > 0) {
      const remainder = tempNum % 1000;
      if (remainder !== 0) {
        const groupWords = convertGroup(remainder);
        const scale = thousands[groupIndex];
        wholeStr = groupWords + (scale ? ' ' + scale : '') + (wholeStr ? ' ' + wholeStr : '');
      }
      tempNum = Math.floor(tempNum / 1000);
      groupIndex++;
    }

    wholeStr = wholeStr.trim();
    const pesoWord = wholePart === 1 ? 'Peso' : 'Pesos';
    let result = (isNegative ? 'Negative ' : '') + wholeStr + ' ' + pesoWord;

    if (centavos > 0) {
      const centavosFormatted = centavos < 10 ? '0' + centavos : centavos;
      result += ' and ' + centavosFormatted + '/100';
    }

    result += ' Only';
    return result;
  },

  // -------------------------------------------------------------
  // FORM-SPECIFIC CALCULATIONS
  // -------------------------------------------------------------

  /**
   * Appendix 5: General Ledger & Appendix 6: Subsidiary Ledger
   * Recalculates running balance and totals for Debit, Credit, and Net Balance
   */
  calculateLedger(rows, normalBalance = 'debit') {
    let totalDebit = 0;
    let totalCredit = 0;
    let runningBalance = 0;

    const computedRows = rows.map((row) => {
      const debit = this.parseNum(row.debit);
      const credit = this.parseNum(row.credit);
      totalDebit += debit;
      totalCredit += credit;

      if (normalBalance === 'credit') {
        runningBalance = runningBalance + credit - debit;
      } else {
        // default debit normal balance
        runningBalance = runningBalance + debit - credit;
      }

      return {
        ...row,
        debit: debit,
        credit: credit,
        balance: runningBalance
      };
    });

    return {
      rows: computedRows,
      totalDebit,
      totalCredit,
      finalBalance: runningBalance
    };
  },

  /**
   * Appendix 32: Disbursement Voucher
   * Computes Particulars Amount Due, and Accounting Entry Debits/Credits balance
   */
  calculateDV(particularsRows, accountingEntries) {
    let totalAmountDue = 0;
    const computedParticulars = (particularsRows || []).map((row) => {
      const amount = this.parseNum(row.amount);
      totalAmountDue += amount;
      return { ...row, amount };
    });

    let totalDebit = 0;
    let totalCredit = 0;
    const computedEntries = (accountingEntries || []).map((entry) => {
      const debit = this.parseNum(entry.debit);
      const credit = this.parseNum(entry.credit);
      totalDebit += debit;
      totalCredit += credit;
      return { ...entry, debit, credit };
    });

    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.005;

    return {
      particulars: computedParticulars,
      totalAmountDue,
      accountingEntries: computedEntries,
      totalDebit,
      totalCredit,
      isBalanced,
      difference: Math.abs(totalDebit - totalCredit)
    };
  },

  /**
   * Appendix 36: Journal Entry Voucher
   * Computes Debit Total, Credit Total, and checks if balanced
   */
  calculateJEV(entries) {
    let totalDebit = 0;
    let totalCredit = 0;

    const computedEntries = (entries || []).map((entry) => {
      const debit = this.parseNum(entry.debit);
      const credit = this.parseNum(entry.credit);
      totalDebit += debit;
      totalCredit += credit;
      return { ...entry, debit, credit };
    });

    const isBalanced = Math.abs(totalDebit - totalCredit) < 0.005;

    return {
      entries: computedEntries,
      totalDebit,
      totalCredit,
      isBalanced,
      difference: Math.abs(totalDebit - totalCredit)
    };
  },

  /**
   * Appendix 44: Liquidation Report
   * Computes Total Amount Spent, and Reimbursement/Refund amounts
   */
  calculateLiquidation(particularsRows, cashAdvanceAmount = 0, refundedAmount = 0) {
    let totalSpent = 0;
    const computedParticulars = (particularsRows || []).map((row) => {
      const amount = this.parseNum(row.amount);
      totalSpent += amount;
      return { ...row, amount };
    });

    const advance = this.parseNum(cashAdvanceAmount);
    const refunded = this.parseNum(refundedAmount);

    // If total spent > cash advance, government reimburses employee
    // If cash advance > total spent, employee refunds government
    const netDifference = totalSpent - advance;
    let amountToReimburse = 0;
    let calculatedRefund = 0;

    if (netDifference > 0) {
      amountToReimburse = netDifference;
    } else {
      calculatedRefund = Math.abs(netDifference);
    }

    return {
      particulars: computedParticulars,
      totalSpent,
      cashAdvance: advance,
      refundedAmount: refunded > 0 ? refunded : calculatedRefund,
      amountToReimburse,
      netDifference
    };
  },

  /**
   * Appendix 57: Supplies Ledger Card
   * Computes Receipts (Qty * Unit Cost), Issues (Qty * Unit Cost), and Running Balance
   */
  calculateSuppliesLedger(rows) {
    let balanceQty = 0;
    let balanceTotalCost = 0;

    const computedRows = (rows || []).map((row) => {
      const receiptQty = this.parseNum(row.receiptQty);
      const receiptUnitCost = this.parseNum(row.receiptUnitCost);
      const receiptTotalCost = receiptQty * receiptUnitCost;

      const issueQty = this.parseNum(row.issueQty);
      const issueUnitCost = this.parseNum(row.issueUnitCost);
      const issueTotalCost = issueQty * issueUnitCost;

      balanceQty = balanceQty + receiptQty - issueQty;
      balanceTotalCost = balanceTotalCost + receiptTotalCost - issueTotalCost;
      const balanceUnitCost = balanceQty > 0 ? (balanceTotalCost / balanceQty) : 0;

      return {
        ...row,
        receiptQty,
        receiptUnitCost,
        receiptTotalCost,
        issueQty,
        issueUnitCost,
        issueTotalCost,
        balanceQty,
        balanceUnitCost,
        balanceTotalCost
      };
    });

    return {
      rows: computedRows,
      finalQty: balanceQty,
      finalTotalCost: balanceTotalCost
    };
  },

  /**
   * Appendix 58: Stock Card
   * Computes running balance of quantities (Receipts - Issues)
   */
  calculateStockCard(rows) {
    let runningQty = 0;

    const computedRows = (rows || []).map((row) => {
      const receiptQty = this.parseNum(row.receiptQty);
      const issueQty = this.parseNum(row.issueQty);
      runningQty = runningQty + receiptQty - issueQty;

      return {
        ...row,
        receiptQty,
        issueQty,
        balanceQty: runningQty
      };
    });

    return {
      rows: computedRows,
      finalQty: runningQty
    };
  },

  /**
   * Appendix 60: Purchase Request
   * Computes Total Cost per line (Qty * Unit Cost) and Grand Total
   */
  calculatePR(items) {
    let grandTotal = 0;

    const computedItems = (items || []).map((item) => {
      const qty = this.parseNum(item.quantity);
      const unitCost = this.parseNum(item.unitCost);
      const totalCost = qty * unitCost;
      grandTotal += totalCost;

      return {
        ...item,
        quantity: qty,
        unitCost: unitCost,
        totalCost: totalCost
      };
    });

    return {
      items: computedItems,
      grandTotal
    };
  },

  /**
   * Appendix 61: Purchase Order
   * Computes Amount per line (Qty * Unit Cost), Grand Total, and Words representation
   */
  calculatePO(items) {
    let grandTotal = 0;

    const computedItems = (items || []).map((item) => {
      const qty = this.parseNum(item.quantity);
      const unitCost = this.parseNum(item.unitCost);
      const amount = qty * unitCost;
      grandTotal += amount;

      return {
        ...item,
        quantity: qty,
        unitCost: unitCost,
        amount: amount
      };
    });

    const amountInWords = this.numberToWordsPesos(grandTotal);

    return {
      items: computedItems,
      grandTotal,
      amountInWords
    };
  },

  /**
   * Appendix 35: Report of Checks Issued (RCI)
   * Computes Grand Total across all check rows
   */
  calculateRCI(rows) {
    let grandTotal = 0;
    const computedRows = (rows || []).map((row) => {
      const amount = this.parseNum(row.amount);
      grandTotal += amount;
      return { ...row, amount };
    });
    return {
      rows: computedRows,
      grandTotal
    };
  },

  /**
   * Validate that accounting entries have > 0 total and Debit == Credit
   */
  validateBalancedEntries(entries) {
    let totalDebit = 0;
    let totalCredit = 0;
    (entries || []).forEach((e) => {
      totalDebit += this.parseNum(e.debit);
      totalCredit += this.parseNum(e.credit);
    });
    const difference = Math.abs(totalDebit - totalCredit);
    return {
      totalDebit,
      totalCredit,
      difference,
      isBalanced: totalDebit > 0 && difference < 0.005
    };
  },

  /**
   * Recompute chronological running balance for posted GL/SL entries
   */
  recomputePostedRunningBalances(entries, normalBalance = 'debit') {
    let running = 0;
    let totalDebit = 0;
    let totalCredit = 0;
    const rows = (entries || []).map((e) => {
      const debit = this.parseNum(e.debit);
      const credit = this.parseNum(e.credit);
      totalDebit += debit;
      totalCredit += credit;
      running = normalBalance === 'credit'
        ? running + credit - debit
        : running + debit - credit;
      return { ...e, debit, credit, computed_balance: running };
    });
    return { rows, totalDebit, totalCredit, finalBalance: running };
  }
};

// Export to window
if (typeof window !== 'undefined') {
  window.AccountingCalc = AccountingCalc;
}
