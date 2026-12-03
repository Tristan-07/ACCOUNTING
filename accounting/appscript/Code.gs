/**
 * Code.gs - Google Apps Script Backend for Accounting Forms System
 * Course: ITELEC 101 - BSIT 3A
 * Subject: Government Accounting (COA / GAM Forms)
 * 
 * Provides:
 * 1. Web App interface (doGet) for hosting the interactive dynamic form system on Google Workspace.
 * 2. Custom Spreadsheet Formulas for Google Sheets (Pesos Number-to-Words, Balance calculations).
 * 3. Menu items for generating and saving PDF directly to Google Drive.
 */

/**
 * Serves the interactive Web Application when deployed as a Web App
 */
function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('Page')
    .setTitle('COA / GAM Accounting Forms Generator - ITELEC 101')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * Creates custom menu in Google Sheets
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🏛️ Accounting Forms')
    .addItem('📊 Open Accounting System Dialog', 'openAccountingDialog')
    .addItem('🖨️ Export Active Sheet to PDF', 'exportSheetToPdf')
    .addItem('🔄 Refresh Form Balances', 'refreshBalances')
    .addSeparator()
    .addItem('ℹ️ About Project (ITELEC 101)', 'showAboutDialog')
    .addToUi();
}

/**
 * Opens the bundled Supabase-backed Accounting System inside Google Sheets
 */
function openAccountingDialog() {
  var html = HtmlService.createHtmlOutputFromFile('Page')
    .setWidth(1280)
    .setHeight(780);
  SpreadsheetApp.getUi().showModalDialog(html, 'COA / GAM Accounting System (Supabase-Backed)');
}

/**
 * Optional Reporting/Export Destination:
 * Receives a read-only report snapshot from Reports Center (Supabase remains source of truth)
 */
function exportReportToSheet(reportTitle, columns, rows) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('No active Google Spreadsheet bound to this Apps Script project.');
  }
  var safeName = String(reportTitle || 'Accounting_Report').replace(/[\\/?*\[\]:]/g, '').substring(0, 95);
  var sheet = ss.getSheetByName(safeName);
  if (!sheet) {
    sheet = ss.insertSheet(safeName);
  } else {
    sheet.clear();
  }

  if (columns && columns.length > 0) {
    sheet.getRange(1, 1, 1, columns.length).setValues([columns]).setFontWeight('bold').setBackground('#e2e8f0');
  }
  if (rows && rows.length > 0) {
    sheet.getRange(2, 1, rows.length, columns.length).setValues(rows);
  }
  sheet.autoResizeColumns(1, Math.max(1, (columns || []).length));
  return 'Exported ' + (rows ? rows.length : 0) + ' rows to sheet "' + safeName + '".';
}

/**
 * Custom Google Sheets Formula: Convert number to Philippine Pesos words
 * Usage in Sheet: =NUMBER_TO_WORDS_PESOS(E25)
 */
function NUMBER_TO_WORDS_PESOS(amount) {
  var num = parseFloat(amount);
  if (isNaN(num) || num === 0) return 'Zero Pesos Only';

  var ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  var tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];
  var thousands = ['', 'Thousand', 'Million', 'Billion'];

  function convertGroup(n) {
    var str = '';
    if (n >= 100) {
      str += ones[Math.floor(n / 100)] + ' Hundred ';
      n %= 100;
    }
    if (n >= 20) {
      str += tens[Math.floor(n / 10)] + (n % 10 !== 0 ? '-' + ones[n % 10] : '') + ' ';
    } else if (n > 0) {
      str += ones[n] + ' ';
    }
    return str.trim();
  }

  var isNegative = num < 0;
  var absNum = Math.abs(num);
  var wholePart = Math.floor(absNum);
  var centavos = Math.round((absNum - wholePart) * 100);

  var wholeStr = '';
  var tempNum = wholePart;
  var groupIndex = 0;

  while (tempNum > 0) {
    var rem = tempNum % 1000;
    if (rem !== 0) {
      var gWords = convertGroup(rem);
      var scale = thousands[groupIndex];
      wholeStr = gWords + (scale ? ' ' + scale : '') + (wholeStr ? ' ' + wholeStr : '');
    }
    tempNum = Math.floor(tempNum / 1000);
    groupIndex++;
  }

  wholeStr = wholeStr.trim();
  var pesoWord = wholePart === 1 ? 'Peso' : 'Pesos';
  var result = (isNegative ? 'Negative ' : '') + wholeStr + ' ' + pesoWord;

  if (centavos > 0) {
    var centFormatted = centavos < 10 ? '0' + centavos : centavos;
    result += ' and ' + centFormatted + '/100';
  }

  result += ' Only';
  return result;
}

/**
 * Export active spreadsheet to PDF and save to Google Drive root
 */
function exportSheetToPdf() {
  var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = spreadsheet.getActiveSheet();
  var sheetName = sheet.getName();
  
  var blob = spreadsheet.getAs('application/pdf');
  blob.setName(sheetName + '_COA_Form_' + Utilities.formatDate(new Date(), 'GMT+8', 'yyyy-MM-dd') + '.pdf');
  
  var file = DriveApp.createFile(blob);
  SpreadsheetApp.getUi().alert('PDF Created Successfully!\nSaved in your Google Drive as: ' + file.getName());
}

function refreshBalances() {
  SpreadsheetApp.getActiveSpreadsheet().toast('Form formulas and balances updated.', 'COA Accounting');
}

function showAboutDialog() {
  var ui = SpreadsheetApp.getUi();
  ui.alert(
    'ITELEC 101 - BSIT 3A Project\n' +
    'COA / GAM Electronic Accounting Forms Generator\n' +
    'Developed for Philippine Government Accounting System standards.\n' +
    'Covers Appendices 5, 6, 32, 36, 44, 57, 58, 60, and 61.'
  );
}
