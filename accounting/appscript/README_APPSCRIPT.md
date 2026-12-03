# Google Apps Script Deployment Guide
**Course:** ITELEC 101 - BSIT 3A  
**Project:** COA / GAM Electronic Accounting Forms System

This folder contains the complete Google Apps Script code to fulfill the instructor's requirement:
> *"Sa Project ninyo, you will use the provided forms, para ma generate using, either Appscript or HTML, the purpose is, to let the form be dynamic, editable, and ma print in PDF"*

---

## Option 1: Deploy as a Google Apps Script Web App (Standalone Web App)

1. Open your browser and go to [script.google.com](https://script.google.com/).
2. Click **New Project**.
3. Rename the project to: `ITELEC101_Accounting_Forms_System`.
4. In the left files list, select `Code.gs`:
   - Replace its contents with the code inside `appscript/Code.gs`.
5. Click the **+** (Add a file) button next to Files &gt; select **HTML**:
   - Name the file `Page` (do not type `.html`, Apps Script adds it automatically).
   - Paste the entire contents of `appscript/Page.html` into this file.
6. Click **Save** (disk icon or `Ctrl + S`).
7. In the top right corner, click **Deploy** &gt; **New deployment**:
   - Click the gear icon next to "Select type" &gt; choose **Web app**.
   - Description: `COA GAM Forms Web App v1`.
   - Execute as: `Me` (your email).
   - Who has access: `Anyone` (or `Anyone with Google account`).
8. Click **Deploy**.
9. Copy the **Web App URL** provided.
10. Open the URL in any browser: the system is now running live on Google Cloud / Google Workspace infrastructure!

---

## Option 2: Use inside Google Sheets with Custom Formulas

If your instructor wants the forms to be integrated inside a Google Spreadsheet:

1. Open a new Google Sheet at [sheets.new](https://sheets.new).
2. Go to **Extensions** &gt; **Apps Script**.
3. Paste the contents of `appscript/Code.gs` into the script editor.
4. Save and return to your Google Sheet.
5. Reload the Google Sheet:
   - A new menu item `🏛️ Accounting Forms` will appear on the menu bar.
   - You can use the custom formula `=NUMBER_TO_WORDS_PESOS(cell_reference)` anywhere in the sheet to convert numbers to Philippine Pesos and centavos words automatically (e.g. `One Hundred Twenty Thousand Pesos Only`).
   - You can click `🏛️ Accounting Forms` &gt; `🖨️ Export Active Sheet to PDF` to export the sheet directly to Google Drive.
