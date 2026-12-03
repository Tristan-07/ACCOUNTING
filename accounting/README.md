# Philippine Government Accounting Forms System (COA / GAM)
### ITELEC 101 - BSIT 3A Final Academic Project

![Status](https://img.shields.io/badge/Status-Complete%20%26%20Ready%20to%20Submit-success)
![Platform](https://img.shields.io/badge/Platform-HTML5%20%7C%20CSS3%20%7C%20JavaScript%20%7C%20Apps%20Script-blue)
![Standard](https://img.shields.io/badge/Standard-COA%20%2F%20GAM%20for%20NGAs-darkred)

---

## 📌 Project Overview & Instructor Directive

This electronic accounting forms system was designed and developed in strict compliance with the project specifications given by the instructor for **ITELEC 101 - BSIT 3A**:

> *"For record ready, Sa Project ninyo, you will use the provided forms, para ma generate using, either Appscript or HTML, the purpose is, to let the form be dynamic, editable, and ma print in PDF"*

The system faithfully digitizes all **9 official Philippine Government Accounting Forms** from the **Government Accounting Manual (GAM) for National Government Agencies (NGAs)** issued by the **Commission on Audit (COA)**. Every form is fully **dynamic**, **live editable**, **auto-calculating**, and **print-ready for PDF** with pixel-perfect adherence to official government layouts.

---

## 🏛️ Comprehensive Catalog of Included Forms

| Appendix No. | Official Form Name | Category | Purpose in Philippine Government Accounting |
| :--- | :--- | :--- | :--- |
| **Appendix 5** | **General Ledger (GL)** | Ledgers | Summarizes all transactions per account title and UACS code; maintains running balance of assets, liabilities, equity, income, and expenses. |
| **Appendix 6** | **Subsidiary Ledger (SL)** | Ledgers | Details individual customer, supplier, or employee balances supporting control accounts in the General Ledger. |
| **Appendix 32** | **Disbursement Voucher (DV)** | Vouchers | Used to pay government obligations, goods delivered, services rendered, and cash advances; contains certifications, accounting entries, and check/ADA payment details. |
| **Appendix 36** | **Journal Entry Voucher (JEV)** | Vouchers | Serves as the primary book of original entry to record accounting transactions, adjustments, and year-end closing with debit/credit verification. |
| **Appendix 44** | **Liquidation Report (LR)** | Liquidation | Used by officials and employees to liquidate cash advances granted for official travel or special operating expenses; calculates net refund or reimbursement. |
| **Appendix 57** | **Supplies Ledger Card (SLC)** | Inventory | Maintained by the Accounting Division to record receipts, issuances, unit costs, and inventory values of supplies and materials using weighted moving average / FIFO. |
| **Appendix 58** | **Stock Card (SC)** | Inventory | Maintained by the Supply and Property Management Office to track physical quantities of items received, issued, and on-hand. |
| **Appendix 60** | **Purchase Request (PR)** | Procurement | Prepared by the end-user unit to request procurement of supplies, materials, or equipment with estimated costs and purpose. |
| **Appendix 61** | **Purchase Order (PO)** | Procurement | Formal contract between the government agency and winning supplier detailing items, quantities, unit prices, delivery terms, and penalty clauses. |

---

## 🚀 Key System Features

### 1. Dynamic & Live Editable
- Every field, heading, reference number, date, responsibility center code, UACS code, and signature block is live editable directly on screen.
- **Dynamic Table Row Operations**: Click `+ Add Row` to add new transaction or item lines. Click `&times;` to remove unwanted rows.

### 2. Built-in Automated Calculation Engine
- **Line Computations**: Automatically calculates `Quantity × Unit Cost = Total Cost / Amount`.
- **Running Balance Tracking**:
  - Automatically calculates running balances for the **General Ledger** and **Subsidiary Ledger** as entries are entered.
  - Automatically updates running stock quantities on the **Stock Card** (`Balance = Previous + Receipts - Issues`).
  - Automatically calculates running weighted average unit costs and inventory balances on the **Supplies Ledger Card**.
- **Real-Time Debit/Credit Balancing**:
  - The **Journal Entry Voucher (JEV)** and **Disbursement Voucher (DV)** continuously compare Total Debits vs. Total Credits.
  - Displays a live status badge: `✓ Balanced: ₱ XX,XXX.XX` in green, or warns `⚠️ Out of Balance! Diff: ₱ XX.XX` in red.
- **Automatic Number-to-Words Philippine Peso Converter**:
  - The **Purchase Order (PO)** automatically converts grand total numbers into formal words representation including Pesos and Centavos (e.g. `₱ 103,600.00` &rarr; *"One Hundred Three Thousand Six Hundred Pesos Only"*).
- **Cash Advance & Liquidation Reconciliation**:
  - In the **Liquidation Report (App. 44)**, automatically sums total travel expenses, deducts the Cash Advance granted, and determines whether an amount is **Refunded** or **Reimbursed**.

### 3. Print-to-PDF Engine (`@media print`)
- Clicking `🖨️ Print / Save to PDF` triggers optimized print styling:
  - Hides sidebars, navigation bars, buttons, placeholders, and toolbars.
  - Eliminates input borders so values appear cleanly printed on the official form.
  - Adheres strictly to standard A4 and 8.5" × 11" (Letter) paper dimensions.
  - Uses official typography (Times New Roman / Serif) with sharp 1px borders matching COA specifications.
  - Enforces `page-break-inside: avoid` on tables, signature blocks, and certifications to eliminate awkward page breaks.

### 4. Data Persistence & Backup Management
- **Auto-Save Draft**: Changes are automatically saved to browser LocalStorage so work is never lost.
- **Save Record**: Store multiple historical snapshots of completed forms with custom labels.
- **Saved Records Manager**: Open `📋 Saved Records` to browse, load, or delete archived forms.
- **JSON Backup & Restore**: Open `🔄 Backup & Restore` to export all records into a single portable `.json` backup file or restore previously saved data.
- **One-Click Realistic Sample Data**: Every single form includes pre-configured realistic government accounting transactions for quick grading and demonstrations.

### 5. Supabase Cloud Database Integration (PostgreSQL)
- **Direct Cloud Sync**: Connected to your live Supabase database (`https://kfbolysjloxvauqrxtye.supabase.co`).
- **Live Connection Monitor**: Real-time status badge in the application header: `Supabase: Connected 🟢`.
- **Cloud CRUD**:
  - `☁️ Save to Cloud`: Persists completed forms directly into the cloud PostgreSQL database.
  - `📋 Saved Records > Supabase Cloud Tab`: Fetches, previews, loads, and deletes cloud records on demand.
- **SQL Schema Included**: Ready-to-execute schema in `supabase_schema.sql` with table definitions, performance indexes, Row Level Security (RLS) policies, and seeded sample data.

### 6. Modern Homepage & "About System" (Awwwards Segment Six Inspo)
- **Aesthetic**: Deep dark forest green palette (`#07100d`, `#12241f`, `#10b981`), geometric cards, glowing badges, refined typography, and smooth view transitions.
- **Homepage**: Hero headline, quick metrics (09 GAM Forms, 100% Math Engine, Cloud PostgreSQL), and an interactive 9-module showcase grid.
- **About Page**: Academic details, COA/GAM regulatory background, technical architecture diagram, and ITELEC 101 course credits.

### 7. Strict Password Integration & Authentication Engine
- **Strict 5-Rule Complexity Enforcement**:
  1. Minimum 8 characters
  2. At least one uppercase letter (`A-Z`)
  3. At least one lowercase letter (`a-z`)
  4. At least one numeric digit (`0-9`)
  5. At least one special symbol (`?!@#$%^&*...`)
- **Live Interactive Checklist & Entropy Meter**: Displays real-time green checkmarks and animated progress bar as criteria are satisfied.
- **Pre-configured Demo Accounts**:
  - `instructor@itelec101.edu.ph` &bull; Password: `Instructor123?!`
  - `student@bsit3a.edu.ph` &bull; Password: `Student123?!`

### 8. Dual Implementation: HTML + Google Apps Script
- **HTML/JS System**: Completely standalone and portable. Can be run locally without any internet connection or web server.
- **Google Apps Script System**: Located in `appscript/Code.gs` and `appscript/Page.html`, providing both a deployable Google Cloud Web App and custom Google Sheets formulas (`=NUMBER_TO_WORDS_PESOS()`).

---

## ☁️ How to Set Up Supabase Cloud Database

1. Log in to your [Supabase Dashboard](https://supabase.com/dashboard/project/kfbolysjloxvauqrxtye).
2. Click **SQL Editor** on the left menu (or click the **`📜 Supabase SQL`** button inside the web app).
3. Open the file [**`supabase_schema.sql`**](file:///d:/accounting/supabase_schema.sql) and copy its entire contents.
4. Paste the SQL script into the Supabase SQL Editor and click **Run** (or press `Ctrl + Enter`).
5. All tables (`accounting_records`, `ledgers`, `disbursement_vouchers`, `purchase_orders`), indexes, RLS policies, and initial sample records will be created in seconds.
6. Return to your web app — the status pill will turn green: `Supabase: Connected 🟢`!

---

## 📂 Project Directory Structure

```
d:\accounting/
│
├── index.html                   # Main Interactive Accounting Forms Application
├── start_system.bat            # Windows 1-Click System Launcher (Opens in default browser)
├── supabase_schema.sql         # Supabase PostgreSQL Database Schema & Seed Data
├── README.md                   # Project Submission Documentation & User Manual
├── build-appscript.js          # Build script for single-file Google Apps Script bundling
│
├── css/
│   ├── style.css               # Application shell, sidebar, modal, toolbar, and toast styling
│   └── forms.css               # Pixel-perfect COA/GAM print & form layout styles
│
├── js/
│   ├── app.js                  # Main controller, event listeners, dynamic form renderers
│   ├── supabase-client.js      # Supabase Cloud Database REST & Client Service
│   ├── forms-data.js           # Schema definitions and realistic sample data for 9 forms
│   ├── calculations.js         # Math engine, running balances, totals, Pesos Number-to-Words
│   └── storage.js              # HTML5 LocalStorage manager, backup export and import
│
└── appscript/                  # Google Apps Script version (meets "either Appscript or HTML")
    ├── Code.gs                 # Server-side Apps Script handler and Google Sheets formulas
    ├── Page.html               # Self-contained bundled Web App for Apps Script
    └── README_APPSCRIPT.md     # Deployment guide for Google Workspace
```
│
├── index.html                   # Main Interactive Accounting Forms Application
├── start_system.bat            # Windows 1-Click System Launcher (Opens in default browser)
├── README.md                   # Project Submission Documentation & User Manual
├── build-appscript.js          # Build script for single-file Google Apps Script bundling
│
├── css/
│   ├── style.css               # Application shell, sidebar, modal, toolbar, and toast styling
│   └── forms.css               # Pixel-perfect COA/GAM print & form layout styles
│
├── js/
│   ├── app.js                  # Main controller, event listeners, dynamic form renderers
│   ├── forms-data.js           # Schema definitions and realistic sample data for 9 forms
│   ├── calculations.js         # Math engine, running balances, totals, Pesos Number-to-Words
│   └── storage.js              # HTML5 LocalStorage manager, backup export and import
│
└── appscript/                  # Google Apps Script version (meets "either Appscript or HTML")
    ├── Code.gs                 # Server-side Apps Script handler and Google Sheets formulas
    ├── Page.html               # Self-contained bundled Web App for Apps Script
    └── README_APPSCRIPT.md     # Deployment guide for Google Workspace
```

---

## 💻 How to Run the System

### Method 1: Windows One-Click Launcher (Easiest)
1. Navigate to the `d:\accounting` folder.
2. Double-click `start_system.bat`.
3. The system will open in your default browser (Google Chrome, Microsoft Edge, Brave, etc.).

### Method 2: Open HTML File Directly
1. Right-click `index.html`.
2. Select **Open with** &rarr; **Google Chrome** (or any modern web browser).
3. The system runs 100% locally with zero internet required.

### Method 3: Local Web Server (Optional)
If running inside a web server environment:
```bash
# Using Node.js:
npx serve .

# Or using Python:
python -m http.server 8000
```
Then visit `http://localhost:8000` in your browser.

### Method 4: Deploy to Google Apps Script
See the step-by-step instructions in [appscript/README_APPSCRIPT.md](file:///d:/accounting/appscript/README_APPSCRIPT.md).

---

## 📝 User Guide: How to Use the System

1. **Select a Form**: Click on any of the 9 forms in the left sidebar (e.g. *Disbursement Voucher (DV)* or *Purchase Order (PO)*).
2. **Explore Sample Data**: Click the `📂 Load Sample` button in the top toolbar to automatically fill the form with realistic Philippine Government data (agency names, UACS codes, valid debit/credits, supplies items).
3. **Edit Fields**: Type into any underline, box, or date field.
4. **Modify Table Rows**:
   - Click `+ Add Row` to insert a new line.
   - Click the red `&times;` button to delete a row.
   - Input quantities and unit costs; watch line totals and grand totals calculate instantly!
5. **Verify Balancing**: For JEV and DV, observe the status badge in the top toolbar indicating whether Debits equal Credits.
6. **Save Your Record**: Click `💾 Save Record` to archive your entry in the local database.
7. **Print / Export to PDF**:
   - Click `🖨️ Print / Save to PDF`.
   - In the browser print dialog, choose **Destination: Save as PDF**.
   - Paper size: **A4** or **Letter**.
   - Margins: **Default** or **Minimum**.
   - Click **Save**. The generated PDF will be an authentic, crisp Philippine government form!

---

## 🎓 Academic Submission Metadata

- **Course Title:** ITELEC 101 - IT Elective 1
- **Year & Section:** BSIT 3A
- **Topic:** Electronic Accounting Information Systems (AIS) / Government Accounting Manual (GAM)
- **Forms Standard:** Commission on Audit (COA) Circulars & GAM for NGAs
- **Project Scope:** Full Dynamic Web System (All 9 Appendices), Live Calculations, PDF Printing, Local Storage & Apps Script Alternative.
