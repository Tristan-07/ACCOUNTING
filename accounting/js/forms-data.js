/**
 * forms-data.js
 * Template definitions, default structures, and realistic sample data for all 9 GAM / COA Accounting Forms.
 */

const AccountingForms = {
  formsList: [
    { id: 'app5_gl', name: 'General Ledger', appendix: 'Appendix 5', category: 'Ledgers' },
    { id: 'app6_sl', name: 'Subsidiary Ledger', appendix: 'Appendix 6', category: 'Ledgers' },
    { id: 'app32_dv', name: 'Disbursement Voucher', appendix: 'Appendix 32', category: 'Vouchers' },
    { id: 'app35_rci', name: 'Report of Checks Issued', appendix: 'Appendix 35', category: 'Vouchers' },
    { id: 'app36_jev', name: 'Journal Entry Voucher', appendix: 'Appendix 36', category: 'Vouchers' },
    { id: 'app44_lr', name: 'Liquidation Report', appendix: 'Appendix 44', category: 'Liquidation' },
    { id: 'app57_slc', name: 'Supplies Ledger Card', appendix: 'Appendix 57', category: 'Inventory' },
    { id: 'app58_sc', name: 'Stock Card', appendix: 'Appendix 58', category: 'Inventory' },
    { id: 'app60_pr', name: 'Purchase Request', appendix: 'Appendix 60', category: 'Procurement' },
    { id: 'app61_po', name: 'Purchase Order', appendix: 'Appendix 61', category: 'Procurement' }
  ],

  getDefaultData(formId) {
    const today = new Date().toISOString().split('T')[0];

    switch (formId) {
      case 'app5_gl':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          accountTitle: '',
          uacsObjectCode: '',
          normalBalance: 'debit',
          rows: [
            { date: today, particulars: '', ref: '', debit: '', credit: '', balance: 0 },
            { date: '', particulars: '', ref: '', debit: '', credit: '', balance: 0 },
            { date: '', particulars: '', ref: '', debit: '', credit: '', balance: 0 }
          ]
        };

      case 'app6_sl':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          accountOf: '',
          officeAddress: '',
          contactPerson: '',
          contactNumberEmail: '',
          glCode: '',
          slCode: '',
          normalBalance: 'debit',
          rows: [
            { date: today, particulars: '', ref: '', debit: '', credit: '', balance: 0 },
            { date: '', particulars: '', ref: '', debit: '', credit: '', balance: 0 },
            { date: '', particulars: '', ref: '', debit: '', credit: '', balance: 0 }
          ]
        };

      case 'app32_dv':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          date: today,
          dvNo: '',
          modeOfPayment: 'mds_check', // mds_check | commercial_check | ada | others
          modeOthersSpecify: '',
          payee: '',
          tinEmployeeNo: '',
          orsBursNo: '',
          address: '',
          particularsRows: [
            { particulars: '', responsibilityCenter: '', mfoPap: '', amount: '' }
          ],
          certifiedA_name: '',
          certifiedA_designation: 'Supervisor',
          accountingEntries: [
            { accountTitle: '', uacsCode: '', debit: '', credit: '' },
            { accountTitle: '', uacsCode: '', debit: '', credit: '' }
          ],
          certC_cashAvailable: true,
          certC_subjectAda: false,
          certC_supportingDocs: true,
          headAccounting_name: '',
          headAccounting_position: 'Head, Accounting Division/Unit',
          headAccounting_date: today,
          agencyHead_name: '',
          agencyHead_position: 'Head of Procuring Entity / Regional Director',
          agencyHead_date: today,
          receipt_checkAdaNo: '',
          receipt_date: today,
          receipt_bankAccount: '',
          receipt_jevNo: '',
          receipt_signatureName: '',
          receipt_orNoDate: ''
        };

      case 'app35_rci':
        return {
          periodCovered: 'June 1-30, 2026',
          entityName: '',
          fundCluster: 'MDS Current',
          bankNameAccount: '2452-9000-00',
          reportNo: '2026-06-06',
          sheetNo: '1',
          rows: [
            { checkDate: today, serialNo: '', dvPayrollNo: '', orsBursNo: '', payee: '', uacsObjectCode: '', natureOfPayment: '', amount: '' }
          ],
          certifierName: '',
          certifierPosition: ''
        };

      case 'app36_jev':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          jevNo: '',
          date: today,
          entries: [
            { responsibilityCenter: '', accountsExplanation: '', uacsObjectCode: '', debit: '', credit: '' },
            { responsibilityCenter: '', accountsExplanation: '', uacsObjectCode: '', debit: '', credit: '' },
            { responsibilityCenter: '', accountsExplanation: '', uacsObjectCode: '', debit: '', credit: '' }
          ],
          preparedByName: '',
          preparedByDesignation: 'Accounting Personnel',
          certifiedCorrectName: '',
          certifiedCorrectDesignation: 'Head, Accounting Division/Unit'
        };

      case 'app44_lr':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          periodCovered: '',
          serialNo: '',
          date: today,
          responsibilityCenterCode: '',
          particularsRows: [
            { particulars: '', amount: '' },
            { particulars: '', amount: '' }
          ],
          cashAdvanceDvNo: '',
          cashAdvanceDate: today,
          cashAdvanceAmount: '',
          refundOrNo: '',
          refundDate: '',
          refundAmount: '',
          claimantName: '',
          claimantDate: today,
          supervisorName: '',
          supervisorDate: today,
          headAccountingName: '',
          headAccountingJevNo: '',
          headAccountingDate: today
        };

      case 'app57_slc':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          item: '',
          itemCode: '',
          description: '',
          reorderPoint: '',
          unitOfMeasurement: '',
          rows: [
            {
              date: today,
              reference: '',
              receiptQty: '',
              receiptUnitCost: '',
              issueQty: '',
              issueUnitCost: '',
              noOfDaysToConsume: ''
            }
          ]
        };

      case 'app58_sc':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          item: '',
          stockNo: '',
          description: '',
          reorderPoint: '',
          unitOfMeasurement: '',
          rows: [
            {
              date: today,
              reference: '',
              receiptQty: '',
              issueQty: '',
              issueOffice: '',
              noOfDaysToConsume: ''
            }
          ]
        };

      case 'app60_pr':
        return {
          entityName: '',
          fundCluster: '01 - Regular Agency Fund',
          officeSection: '',
          prNo: '',
          date: today,
          responsibilityCenterCode: '',
          items: [
            { stockNo: '1', unit: 'box', itemDescription: '', quantity: '', unitCost: '' },
            { stockNo: '2', unit: 'ream', itemDescription: '', quantity: '', unitCost: '' }
          ],
          purpose: '',
          requestedByName: '',
          requestedByDesignation: '',
          approvedByName: '',
          approvedByDesignation: ''
        };

      case 'app35_rci':
        return {
          periodCovered: 'June 1-30, 2026',
          entityName: 'BATAAN PENINSULA STATE UNIVERSITY',
          fundCluster: 'MDS Current',
          bankNameAccount: '2452-9000-00',
          reportNo: '2026-06-06',
          sheetNo: '1',
          rows: [
            { checkDate: '2026-06-04', serialNo: '1001', dvPayrollNo: '26-06-0765', orsBursNo: '2026-06-0614', payee: 'Jake Yacapin', uacsObjectCode: '50207020-00', natureOfPayment: 'CA, Salary of Project Staff for May 16-31, 2026', amount: 9900.00 },
            { checkDate: '2026-06-04', serialNo: '1002', dvPayrollNo: '26-06-0770', orsBursNo: '2026-06-0615', payee: 'Jake Yacapin', uacsObjectCode: '50212990-00', natureOfPayment: 'CA, Salary of JO Staff for May 16-31, 2026', amount: 16800.00 },
            { checkDate: '2026-06-05', serialNo: '1003', dvPayrollNo: '26-04-0592', orsBursNo: '2026-04-0467', payee: 'Jake Yacapin', uacsObjectCode: '50206010-00', natureOfPayment: 'CA, Payroll for Student Prizes', amount: 12800.00 },
            { checkDate: '2026-06-05', serialNo: '1004', dvPayrollNo: '26-06-0782', orsBursNo: '2026-06-0644', payee: 'Suarez Silver Metal Arts', uacsObjectCode: '50203990-00', natureOfPayment: 'Pymt., PO=26-05-265A, Service Ring for Retirees', amount: 91000.00 },
            { checkDate: '2026-06-13', serialNo: '1005', dvPayrollNo: '26-06-0778', orsBursNo: '2026-06-0631', payee: 'Jake Yacapin', uacsObjectCode: '50207020-00', natureOfPayment: 'CA, Payment for Farm Tractor Operator for Soybean Project', amount: 13500.00 }
          ],
          certifierName: 'MARITES S. CORTEZ, CPA',
          certifierPosition: 'Chief Accountant / Disbursing Officer'
        };

      case 'app61_po':
        return {
          entityName: '',
          supplier: '',
          address: '',
          tin: '',
          poNo: '',
          date: today,
          modeOfProcurement: 'NP-53.9 - Small Value Procurement',
          placeOfDelivery: '',
          dateOfDelivery: '',
          deliveryTerm: 'Within 15 Calendar Days upon receipt of PO',
          paymentTerm: 'Government Terms (Charge)',
          items: [
            { stockNo: '1', unit: 'ream', description: '', quantity: '', unitCost: '' },
            { stockNo: '2', unit: 'box', description: '', quantity: '', unitCost: '' }
          ],
          supplierConformeName: '',
          supplierConformeDate: today,
          authorizedOfficialName: '',
          authorizedOfficialDesignation: 'Head of Procuring Entity',
          authorizedOfficialDate: today,
          fundCluster: '01 - Regular Agency Fund',
          fundsAvailable: '',
          chiefAccountantName: '',
          orsBursNo: '',
          orsBursDate: today,
          orsBursAmount: ''
        };

      default:
        return {};
    }
  },

  getSampleData(formId) {
    switch (formId) {
      case 'app5_gl':
        return {
          entityName: 'DEPARTMENT OF INFORMATION AND COMMUNICATIONS TECHNOLOGY - REGION III',
          fundCluster: '01 - Regular Agency Fund',
          accountTitle: 'Cash - Modified Disbursement System (MDS), Regular',
          uacsObjectCode: '1-01-04-040',
          normalBalance: 'debit',
          rows: [
            { date: '2026-01-05', particulars: 'Receipt of Notice of Cash Allocation (NCA No. BMB-E-26-0001234)', ref: 'JEV-2026-01-001', debit: 2500000.00, credit: 0, balance: 2500000.00 },
            { date: '2026-01-12', particulars: 'Payment of Janitorial and Security Services for Dec 2025', ref: 'JEV-2026-01-014', debit: 0, credit: 185450.00, balance: 2314550.00 },
            { date: '2026-01-18', particulars: 'Procurement of IT Equipment and Office Supplies', ref: 'JEV-2026-01-022', debit: 0, credit: 342100.50, balance: 1972449.50 },
            { date: '2026-01-25', particulars: 'Payment of Communication & Internet Subscription (GovNet)', ref: 'JEV-2026-01-035', debit: 0, credit: 88200.00, balance: 1884249.50 },
            { date: '2026-01-30', particulars: 'Replenishment of Petty Cash Fund for Operating Expenses', ref: 'JEV-2026-01-048', debit: 0, credit: 45000.00, balance: 1839249.50 }
          ]
        };

      case 'app6_sl':
        return {
          entityName: 'DON HONORIO VENTURA STATE UNIVERSITY - MAIN CAMPUS',
          fundCluster: '05 - Internally Generated Income (IGI)',
          accountOf: 'TECHNOVATE SOLUTIONS PHILIPPINES INC.',
          officeAddress: 'Unit 402 Cyberpark Tower 1, Araneta City, Cubao, Quezon City',
          contactPerson: 'Engr. Roberto M. Santos',
          contactNumberEmail: '+63 917 555 4321 / contact@technovate.ph',
          glCode: '2-01-01-010 (Accounts Payable)',
          slCode: 'AP-2026-VEND-0042',
          normalBalance: 'credit',
          rows: [
            { date: '2026-02-02', particulars: 'Billing for Delivery of 50 Units Desktop Computers (PO #2026-01-015)', ref: 'IAR-2026-024', debit: 0, credit: 1750000.00, balance: 1750000.00 },
            { date: '2026-02-15', particulars: 'Partial Payment via ADA No. 2026-02-0088 (50% Downpayment)', ref: 'DV-2026-02-0112', debit: 875000.00, credit: 0, balance: 875000.00 },
            { date: '2026-02-28', particulars: 'Final Settlement of Balance per DV #2026-02-0230', ref: 'DV-2026-02-0230', debit: 875000.00, credit: 0, balance: 0.00 }
          ]
        };

      case 'app32_dv':
        return {
          entityName: 'COMMISSION ON HIGHER EDUCATION - REGIONAL OFFICE III',
          fundCluster: '01 - Regular Agency Fund',
          date: '2026-03-10',
          dvNo: '2026-03-0185',
          modeOfPayment: 'ada',
          modeOthersSpecify: '',
          payee: 'DATACENTER HARDWARE & NETWORK SOLUTIONS CORP.',
          tinEmployeeNo: '008-765-432-000',
          orsBursNo: '01-101101-2026-03-00412',
          address: 'G/F Tech Hub Plaza, MacArthur Highway, City of San Fernando, Pampanga',
          particularsRows: [
            {
              particulars: 'Payment for the supply, delivery, and configuration of High-Speed Network Switches and Cat6 Cabling for BSIT Computer Laboratory renovation per PO No. 2026-02-0091 dated Feb 20, 2026 and Inspection and Acceptance Report No. 2026-03-015',
              responsibilityCenter: 'RC-101-ICT',
              mfoPap: '310100100002000',
              amount: 148500.00
            }
          ],
          certifiedA_name: 'PROF. MARIA L. CARREON, MIT',
          certifiedA_designation: 'Dean, College of Computing Studies / End-User Supervisor',
          accountingEntries: [
            { accountTitle: 'ICT Equipment (Semi-Expendable Machinery)', uacsCode: '1-06-05-030', debit: 148500.00, credit: '' },
            { accountTitle: 'Due to BIR (Expanded Withholding Tax 1% + 5% VAT)', uacsCode: '2-02-01-010', debit: '', credit: 8910.00 },
            { accountTitle: 'Cash - Modified Disbursement System (MDS), Regular', uacsCode: '1-01-04-040', debit: '', credit: 139590.00 }
          ],
          certC_cashAvailable: true,
          certC_subjectAda: true,
          certC_supportingDocs: true,
          headAccounting_name: 'ATTY. EDUARDO V. MENDOZA, CPA',
          headAccounting_position: 'Chief Accountant / Head, Accounting Division',
          headAccounting_date: '2026-03-10',
          agencyHead_name: 'DR. ROSARIO T. DELA CRUZ, CESO III',
          agencyHead_position: 'Regional Director / Head of Agency',
          agencyHead_date: '2026-03-11',
          receipt_checkAdaNo: 'ADA-LBP-2026-03-0941',
          receipt_date: '2026-03-12',
          receipt_bankAccount: 'Land Bank of the Philippines - Acct #0382-1049-55',
          receipt_jevNo: 'JEV-2026-03-0245',
          receipt_signatureName: 'Engr. Vincent Paul Gomez (Supplier Rep)',
          receipt_orNoDate: 'OR # 98452 dated March 12, 2026'
        };

      case 'app36_jev':
        return {
          entityName: 'DEPARTMENT OF BUDGET AND MANAGEMENT - REGIONAL OFFICE III',
          fundCluster: '01 - Regular Agency Fund',
          jevNo: '2026-04-0078',
          date: '2026-04-15',
          entries: [
            {
              responsibilityCenter: '10-001-0300003',
              accountsExplanation: 'Office Supplies Expense\n(To recognize consumption of office supplies for Q1 2026 per Requisition and Issue Slips)',
              uacsObjectCode: '5-02-03-010',
              debit: 64250.00,
              credit: ''
            },
            {
              responsibilityCenter: '10-001-0300003',
              accountsExplanation: 'Office Supplies Inventory\n(Credit inventory account upon issuance to departments)',
              uacsObjectCode: '1-04-04-010',
              debit: '',
              credit: 64250.00
            }
          ],
          preparedByName: 'JUANITA P. VALENCIA, CPA',
          preparedByDesignation: 'Accountant II / Accounting Personnel',
          certifiedCorrectName: 'FERNANDO S. CASTRO, CPA, MBA',
          certifiedCorrectDesignation: 'Chief Administrative Officer / Head, Accounting Division'
        };

      case 'app44_lr':
        return {
          entityName: 'PAMPANGA STATE AGRICULTURAL UNIVERSITY',
          fundCluster: '01 - Regular Agency Fund',
          periodCovered: 'April 20, 2026 to April 24, 2026',
          serialNo: 'LR-2026-04-0019',
          date: '2026-04-28',
          responsibilityCenterCode: 'PSAU-CCS-04',
          particularsRows: [
            { particulars: 'Plane Fare (Clark to Davao City - Roundtrip via Cebu Pacific per Ticket # 58920194)', amount: 11450.00 },
            { particulars: 'Hotel Accommodation (5 days / 4 nights at Grand Regal Hotel Davao @ P2,200/night)', amount: 8800.00 },
            { particulars: 'Registration Fee for National IT Education Conference (NITEC 2026)', amount: 6500.00 },
            { particulars: 'Daily Travel Allowance / Per Diem (Meals & Incidentals @ P800/day x 5 days)', amount: 4000.00 },
            { particulars: 'Local Terminal Fees and Inland Taxi Transportation with Official Receipts', amount: 1250.00 }
          ],
          cashAdvanceDvNo: 'DV-2026-04-0102',
          cashAdvanceDate: '2026-04-14',
          cashAdvanceAmount: 35000.00,
          refundOrNo: 'OR # 6649102',
          refundDate: '2026-04-28',
          refundAmount: 3000.00,
          claimantName: 'PROF. JONATHAN B. RAMOS, MSIT',
          claimantDate: '2026-04-28',
          supervisorName: 'DR. ANNA LEAH M. SANTOS',
          supervisorDate: '2026-04-29',
          headAccountingName: 'CYNTHIA R. MANALOTO, CPA',
          headAccountingJevNo: 'JEV-2026-04-0312',
          headAccountingDate: '2026-04-30'
        };

      case 'app57_slc':
        return {
          entityName: 'TARLAC STATE UNIVERSITY - SUPPLY AND PROPERTY MANAGEMENT OFFICE',
          fundCluster: '01 - Regular Agency Fund',
          item: 'Copy Paper A4 80gsm Multipurpose (Subsidiary Ledger)',
          itemCode: 'OS-PAP-A4-80',
          description: 'Multi-purpose Ultra White Copy Paper, 80gsm, 500 sheets/ream, Acid-free ISO certified',
          reorderPoint: '100 reams',
          unitOfMeasurement: 'ream',
          rows: [
            {
              date: '2026-01-10',
              reference: 'PO # 2026-01-008 / IAR # 0014',
              receiptQty: 500,
              receiptUnitCost: 245.00,
              issueQty: 0,
              issueUnitCost: 0,
              noOfDaysToConsume: '60 days'
            },
            {
              date: '2026-01-22',
              reference: 'RIS # 2026-01-042 (College of Computer Studies)',
              receiptQty: 0,
              receiptUnitCost: 0,
              issueQty: 120,
              issueUnitCost: 245.00,
              noOfDaysToConsume: '45 days'
            },
            {
              date: '2026-02-05',
              reference: 'RIS # 2026-02-019 (College of Engineering & Architecture)',
              receiptQty: 0,
              receiptUnitCost: 0,
              issueQty: 150,
              issueUnitCost: 245.00,
              noOfDaysToConsume: '30 days'
            },
            {
              date: '2026-02-18',
              reference: 'PO # 2026-02-045 / IAR # 0068',
              receiptQty: 300,
              receiptUnitCost: 250.00,
              issueQty: 0,
              issueUnitCost: 0,
              noOfDaysToConsume: '75 days'
            },
            {
              date: '2026-03-02',
              reference: 'RIS # 2026-03-005 (Administrative & Accounting Offices)',
              receiptQty: 0,
              receiptUnitCost: 0,
              issueQty: 180,
              issueUnitCost: 247.93,
              noOfDaysToConsume: '50 days'
            }
          ]
        };

      case 'app58_sc':
        return {
          entityName: 'TARLAC STATE UNIVERSITY - SUPPLY AND PROPERTY MANAGEMENT OFFICE',
          fundCluster: '01 - Regular Agency Fund',
          item: 'Copy Paper A4 80gsm Multipurpose (Warehouse Stock)',
          stockNo: 'STK-2026-PAP-001',
          description: 'Multi-purpose Ultra White Copy Paper, 80gsm, 500 sheets/ream',
          reorderPoint: '100 reams',
          unitOfMeasurement: 'ream',
          rows: [
            {
              date: '2026-01-10',
              reference: 'IAR # 2026-0014 (Supplier: PaperTech Phil.)',
              receiptQty: 500,
              issueQty: 0,
              issueOffice: '',
              noOfDaysToConsume: '60 days'
            },
            {
              date: '2026-01-22',
              reference: 'RIS # 2026-01-042',
              receiptQty: 0,
              issueQty: 120,
              issueOffice: 'College of Computer Studies (CCS)',
              noOfDaysToConsume: '45 days'
            },
            {
              date: '2026-02-05',
              reference: 'RIS # 2026-02-019',
              receiptQty: 0,
              issueQty: 150,
              issueOffice: 'College of Engineering & Architecture',
              noOfDaysToConsume: '30 days'
            },
            {
              date: '2026-02-18',
              reference: 'IAR # 2026-0068 (Supplier: OfficePro Depot)',
              receiptQty: 300,
              issueQty: 0,
              issueOffice: '',
              noOfDaysToConsume: '75 days'
            },
            {
              date: '2026-03-02',
              reference: 'RIS # 2026-03-005',
              receiptQty: 0,
              issueQty: 180,
              issueOffice: 'Admin & Finance Division',
              noOfDaysToConsume: '50 days'
            }
          ]
        };

      case 'app60_pr':
        return {
          entityName: 'BATAAN PENINSULA STATE UNIVERSITY',
          fundCluster: '01 - Regular Agency Fund',
          officeSection: 'College of Information and Communications Technology (CICT)',
          prNo: 'PR-2026-03-0072',
          date: '2026-03-15',
          responsibilityCenterCode: 'CICT-LAB-01',
          items: [
            { stockNo: '1', unit: 'ream', itemDescription: 'Copy Paper A4 Premium 80gsm, 500 sheets/ream', quantity: 80, unitCost: 245.00 },
            { stockNo: '2', unit: 'cartridge', itemDescription: 'Original HP LaserJet Toner Cartridge 85A Black (CE285A)', quantity: 8, unitCost: 3650.00 },
            { stockNo: '3', unit: 'box', itemDescription: 'Cat6 UTP Cable 305 meters, Pure Copper, 23AWG', quantity: 3, unitCost: 4850.00 },
            { stockNo: '4', unit: 'piece', itemDescription: 'RJ45 Modular Plug Connector Cat6 (Gold Plated, 100 pcs/pack)', quantity: 5, unitCost: 650.00 },
            { stockNo: '5', unit: 'unit', itemDescription: '24-Port Gigabit Smart Managed PoE+ Switch', quantity: 2, unitCost: 18500.00 }
          ],
          purpose: 'For the hands-on laboratory exercises and networking capstone project of BSIT 3rd Year students for 2nd Semester AY 2025-2026.',
          requestedByName: 'ENGR. MARLON D. BAUTISTA, MIT',
          requestedByDesignation: 'BSIT Program Chairperson / Assistant Professor',
          approvedByName: 'DR. HERMINIO A. SERRANO',
          approvedByDesignation: 'University President / Head of Procuring Entity'
        };

      case 'app35_rci':
        return {
          periodCovered: 'June 1-30, 2026',
          entityName: 'BATAAN PENINSULA STATE UNIVERSITY',
          fundCluster: 'MDS Current',
          bankNameAccount: '2452-9000-00',
          reportNo: '2026-06-06',
          sheetNo: '1',
          rows: [
            { checkDate: '2026-06-04', serialNo: '1001', dvPayrollNo: '26-06-0765', orsBursNo: '2026-06-0614', payee: 'Jake Yacapin', uacsObjectCode: '50207020-00', natureOfPayment: 'CA, Salary of Project Staff for May 16-31, 2026', amount: 9900.00 },
            { checkDate: '2026-06-04', serialNo: '1002', dvPayrollNo: '26-06-0770', orsBursNo: '2026-06-0615', payee: 'Jake Yacapin', uacsObjectCode: '50212990-00', natureOfPayment: 'CA, Salary of JO Staff for May 16-31, 2026', amount: 16800.00 },
            { checkDate: '2026-06-05', serialNo: '1003', dvPayrollNo: '26-04-0592', orsBursNo: '2026-04-0467', payee: 'Jake Yacapin', uacsObjectCode: '50206010-00', natureOfPayment: 'CA, Payroll for Student Prizes', amount: 12800.00 },
            { checkDate: '2026-06-05', serialNo: '1004', dvPayrollNo: '26-06-0782', orsBursNo: '2026-06-0644', payee: 'Suarez Silver Metal Arts', uacsObjectCode: '50203990-00', natureOfPayment: 'Pymt., PO=26-05-265A, Service Ring for Retirees', amount: 91000.00 },
            { checkDate: '2026-06-13', serialNo: '1005', dvPayrollNo: '26-06-0778', orsBursNo: '2026-06-0631', payee: 'Jake Yacapin', uacsObjectCode: '50207020-00', natureOfPayment: 'CA, Payment for Farm Tractor Operator for Soybean Project', amount: 13500.00 }
          ],
          certifierName: 'MARITES S. CORTEZ, CPA',
          certifierPosition: 'Chief Accountant / Disbursing Officer'
        };

      case 'app61_po':
        return {
          entityName: 'BATAAN PENINSULA STATE UNIVERSITY',
          supplier: 'MEGATECH IT SOLUTIONS AND OFFICE DEPOT INC.',
          address: 'Suite 301 Cyber Plaza, Capitol Drive, Balanga City, Bataan',
          tin: '412-890-123-000',
          poNo: 'PO-2026-03-0054',
          date: '2026-03-24',
          modeOfProcurement: 'NP-53.9 - Small Value Procurement',
          placeOfDelivery: 'BPSU Main Campus Supply Office, Balanga City',
          dateOfDelivery: 'On or before April 15, 2026',
          deliveryTerm: '15 Calendar Days upon receipt of PO',
          paymentTerm: 'Government Terms (Subject to withholding tax)',
          items: [
            { stockNo: '1', unit: 'ream', description: 'Copy Paper A4 Premium 80gsm, 500 sheets/ream', quantity: 80, unitCost: 245.00 },
            { stockNo: '2', unit: 'cartridge', description: 'Original HP LaserJet Toner Cartridge 85A Black (CE285A)', quantity: 8, unitCost: 3650.00 },
            { stockNo: '3', unit: 'box', description: 'Cat6 UTP Cable 305 meters, Pure Copper, 23AWG', quantity: 3, unitCost: 4850.00 },
            { stockNo: '4', unit: 'pack', description: 'RJ45 Modular Plug Connector Cat6 (Gold Plated, 100 pcs/pack)', quantity: 5, unitCost: 650.00 },
            { stockNo: '5', unit: 'unit', description: '24-Port Gigabit Smart Managed PoE+ Switch with Rackmount Kit', quantity: 2, unitCost: 18500.00 }
          ],
          supplierConformeName: 'MS. JOCELYN T. DIZON',
          supplierConformeDate: '2026-03-25',
          authorizedOfficialName: 'DR. HERMINIO A. SERRANO',
          authorizedOfficialDesignation: 'University President / Head of Procuring Entity',
          authorizedOfficialDate: '2026-03-24',
          fundCluster: '01 - Regular Agency Fund',
          fundsAvailable: 'P 103,600.00',
          chiefAccountantName: 'MARITES S. CORTEZ, CPA',
          orsBursNo: '01-101101-2026-03-00789',
          orsBursDate: '2026-03-24',
          orsBursAmount: '103,600.00'
        };

      default:
        return this.getDefaultData(formId);
    }
  }
};

// Export to window
if (typeof window !== 'undefined') {
  window.AccountingForms = AccountingForms;
}
