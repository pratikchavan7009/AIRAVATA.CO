import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import type { ProjectSettings } from '../types/billing.ts';
import type { SiteExpensesData } from '../types/expenses.ts';
import type { SavedRaBill, SiteProfile } from '../types/sites.ts';
import type { SiteDrawingMeta, SiteItrMeta, SitePhotoMeta } from '../types/siteVault.ts';
import type { WorkerProfile } from '../types/workers.ts';
import { INITIAL_BBS_DOCUMENT } from '../data/bbsShapes.ts';
import { computeAllSitesExpenseSummary } from './expenseCalculator.ts';
import { buildAllSitesExpensesWorkbookBuffer } from './expenseExcelExporter.ts';
import { buildAllSitesExpensesPdfDoc } from './expensePdfExporter.ts';
import { buildSiteProfileExecutivePdfDoc } from './siteProfilePdfExporter.ts';

const SAMPLE_SETTINGS: ProjectSettings = {
  contractorName: 'SS Construction',
  signatory: 'Ashok Chavan',
  contractorAddress: 'Alibaug, Raigad, Maharashtra',
  contractorGstin: '27ABCDE1234F1Z5',
  contractorPan: 'ABCDE1234F',
  buyerName: 'Alibaug Infrastructure Pvt. Ltd.',
  buyerAddress: 'Mumbai, Maharashtra',
  buyerState: 'Maharashtra',
  buyerStateCode: '27',
  buyerGstin: '27XYZAB5678G1Z9',
  woNo: 'WO/2026/ALI-01',
  plantName: 'Alibaug Plant',
  projectName: 'ALIBAUG T2',
  workDescription: 'Civil & Structural Works',
  invoiceNo: 'INV/2026/01',
  raBillNo: 'RA-01',
  invoiceDate: '2026-04-15',
  paymentTerms: '30 Days',
  defaultSacCode: '995411',
  cgstPercent: 9,
  sgstPercent: 9,
  enableRetention: true,
  retentionPercent: 5,
  enableTds: true,
  tdsPercent: 2,
};

const SAMPLE_SITES: SiteProfile[] = [
  {
    id: 'site-ali-t2',
    name: 'ALIBAUG T2',
    code: 'ALI-T2',
    status: 'ACTIVE',
    clientName: 'Alibaug Infra Pvt Ltd',
    clientGstin: '27AAACA1234A1Z5',
    workOrderNo: 'WO/2026/ALI-01',
    workOrderValue: 4500000,
    workDescription: 'Main RCC Tower Structural Works',
    siteEngineer: 'Er. Rohan Deshmukh',
    startDate: '2026-01-10',
    expectedEndDate: '2026-12-31',
    address: 'Plot 14, MIDC Road, Alibaug, Maharashtra',
    notes: 'Main structural tower',
    createdAt: '2026-01-10T00:00:00.000Z',
  },
  {
    id: 'site-kcb',
    name: 'KARAD COMMERCIAL BLOCK',
    code: 'KCB',
    status: 'ACTIVE',
    clientName: 'Karad Developers LLP',
    clientGstin: '27BBBCB5678B1Z2',
    workOrderNo: 'WO/2026/KCB-09',
    workOrderValue: 2800000,
    workDescription: 'Commercial G+3 Block Civil Works',
    siteEngineer: 'Er. Prasad Kulkarni',
    startDate: '2026-02-01',
    expectedEndDate: '2026-10-30',
    address: 'Station Road, Karad, Satara',
    notes: '',
    createdAt: '2026-02-01T00:00:00.000Z',
  },
  {
    id: 'site-idle',
    name: 'PUNE WAREHOUSE ANNEX',
    code: 'PWA',
    status: 'ON_HOLD',
    clientName: 'Deccan Logistics',
    workOrderNo: 'WO/2026/PWA-03',
    workOrderValue: 1200000,
    workDescription: 'Warehouse Annex Floor & Shed',
    siteEngineer: 'Er. Sameer Joshi',
    startDate: '2026-03-01',
    address: 'Chakan MIDC, Pune',
    createdAt: '2026-03-01T00:00:00.000Z',
  },
];

const SAMPLE_EXPENSE_DATA: SiteExpensesData = {
  version: 1,
  expenses: [
    {
      id: 'exp-1',
      date: '2026-04-04',
      siteId: 'site-ali-t2',
      siteName: 'ALIBAUG T2',
      category: 'Materials & Hardware',
      title: 'OPC 53 Cement 100 Bags',
      vendorName: 'Shree Balaji Traders',
      billNo: 'SB-104',
      qty: 100,
      unit: 'Bags',
      unitRate: 410,
      amount: 41000,
      hasGst: true,
      gstPercent: 18,
      taxableValue: 34745.76,
      gstAmount: 6254.24,
      paymentMode: 'Credit',
      paymentStatus: 'PENDING',
      paidAmount: 15000,
      paidBy: 'Self',
      note: 'First slab batch',
    },
    {
      id: 'exp-2',
      date: '2026-04-08',
      siteId: 'site-ali-t2',
      siteName: 'ALIBAUG T2',
      category: 'Diesel & Machinery',
      title: 'JCB Excavation Diesel',
      vendorName: 'Konkan Fuel Point',
      billNo: 'KF-88',
      qty: 80,
      unit: 'Litres',
      unitRate: 95,
      amount: 7600,
      hasGst: false,
      taxableValue: 7600,
      gstAmount: 0,
      paymentMode: 'Cash',
      paymentStatus: 'PAID',
      paidAmount: 7600,
      paidBy: 'Supervisor',
      note: 'Paid from site petty cash',
    },
    {
      id: 'exp-3',
      date: '2026-04-10',
      siteId: 'site-kcb',
      siteName: 'KARAD COMMERCIAL BLOCK',
      category: 'Transport & Freight',
      title: 'River Sand 2 Brass Dumper',
      vendorName: 'Sahyadri Transport',
      billNo: 'ST-211',
      qty: 2,
      unit: 'Brass',
      unitRate: 6200,
      amount: 12400,
      hasGst: false,
      taxableValue: 12400,
      gstAmount: 0,
      paymentMode: 'UPI',
      paymentStatus: 'PAID',
      paidAmount: 12400,
      paidBy: 'Self',
    },
    {
      id: 'exp-4',
      date: '2026-03-22',
      siteId: 'site-kcb',
      siteName: 'KARAD COMMERCIAL BLOCK',
      category: 'Materials & Hardware',
      title: 'Binding Wire & Nails',
      vendorName: 'Karad Steel Mart',
      billNo: 'KS-51',
      qty: null,
      unitRate: null,
      amount: 5000,
      hasGst: true,
      gstPercent: 18,
      taxableValue: 4237.29,
      gstAmount: 762.71,
      paymentMode: 'Credit',
      paymentStatus: 'PENDING',
      paidAmount: 0,
      paidBy: 'Self',
    },
  ],
  pettyCash: [
    {
      id: 'pc-1',
      date: '2026-04-01',
      siteName: 'ALIBAUG T2',
      type: 'CASH_IN',
      amount: 20000,
      mode: 'Cash',
      givenToOrBy: 'Rohan Deshmukh',
      note: 'April imprest',
    },
    {
      id: 'pc-2',
      date: '2026-04-02',
      siteName: 'KARAD COMMERCIAL BLOCK',
      type: 'CASH_IN',
      amount: 10000,
      mode: 'Cash',
      givenToOrBy: 'Prasad Kulkarni',
      note: 'Karad imprest',
    },
  ],
  vendorSettlements: [],
};

function decodePdfText(dataUri: string): string {
  const raw = Buffer.from(dataUri.split(',')[1], 'base64').toString('latin1');
  // Unescape PDF literal parentheses so text checks match printed strings cleanly
  return raw.replace(/\\\(/g, '(').replace(/\\\)/g, ')');
}

test('computeAllSitesExpenseSummary aggregates multi-site totals, shares, petty cash, and retains zero-spend sites', () => {
  const april = computeAllSitesExpenseSummary({
    sites: SAMPLE_SITES,
    data: SAMPLE_EXPENSE_DATA,
    monthKey: '2026-04',
    allMonths: false,
  });

  // April has exp-1 (41000), exp-2 (7600), exp-3 (12400) => 61000 total
  assert.equal(april.rows.length, 3);
  assert.equal(april.grandTotalExpenses, 61000);
  assert.equal(april.totalBillsCount, 3);
  assert.equal(april.grandTotalPaid, 35000); // 15000 + 7600 + 12400
  assert.equal(april.grandTotalPending, 26000); // 41000 - 15000
  assert.equal(april.pendingBillsCount, 1);
  assert.equal(april.grandTotalGstItc, 6254.24);
  // Petty cash: ALI-T2 = 20000 - 7600 = 12400; KCB = 10000; PWA = 0 => 22400
  assert.equal(april.grandTotalPettyCash, 22400);

  // Sorted by highest spend first: ALIBAUG T2 (48600), KCB (12400), PWA (0)
  assert.equal(april.rows[0].siteCode, 'ALI-T2');
  assert.equal(april.rows[0].totalExpense, 48600);
  assert.equal(april.rows[0].paidAmount, 22600);
  assert.equal(april.rows[0].pendingUdhaar, 26000);
  assert.equal(april.rows[0].pettyCashBalance, 12400);

  assert.equal(april.rows[1].siteCode, 'KCB');
  assert.equal(april.rows[1].totalExpense, 12400);
  assert.equal(april.rows[1].pettyCashBalance, 10000);

  assert.equal(april.rows[2].siteCode, 'PWA');
  assert.equal(april.rows[2].totalExpense, 0);
  assert.equal(april.rows[2].billsCount, 0);

  // All Time should include March bill exp-4 (5000) -> 66000 total
  const allTime = computeAllSitesExpenseSummary({
    sites: SAMPLE_SITES,
    data: SAMPLE_EXPENSE_DATA,
    monthKey: '2026-04',
    allMonths: true,
  });
  assert.equal(allTime.grandTotalExpenses, 66000);
  assert.equal(allTime.totalBillsCount, 4);
  assert.equal(allTime.grandTotalPending, 31000);
});

test('buildAllSitesExpensesWorkbookBuffer produces 4 cross-linked live-formula tabs with frozen panes and no gridlines', async () => {
  const { buffer, filename } = await buildAllSitesExpensesWorkbookBuffer({
    sites: SAMPLE_SITES,
    data: SAMPLE_EXPENSE_DATA,
    settings: SAMPLE_SETTINGS,
    monthKey: '2026-04',
    allMonths: false,
  });

  assert.equal(filename, 'Airavata_AllSites_Expenses_2026-04.xlsx');
  assert.ok(buffer.byteLength > 5000);

  // Round-trip load with ExcelJS to prove binary validity and inspect formulas
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);

  const sheetNames = wb.worksheets.map((w) => w.name);
  assert.deepEqual(sheetNames, [
    'ALL SITES OVERVIEW',
    'CATEGORY & VENDOR SUMMARY',
    'EXPENSE REGISTER',
    'PETTY CASH BOOK',
  ]);

  for (const ws of wb.worksheets) {
    assert.equal(ws.views[0]?.state, 'frozen');
    assert.equal(ws.views[0]?.showGridLines, false);
  }

  // Tab 1: ALL SITES OVERVIEW formulas link to 'EXPENSE REGISTER'!$C$6:$C$8
  const wsOverview = wb.getWorksheet('ALL SITES OVERVIEW')!;
  const row6Total = wsOverview.getCell('E6').value as ExcelJS.CellFormulaValue;
  assert.equal(
    row6Total.formula,
    "SUMIF('EXPENSE REGISTER'!$C$6:$C$8,B6,'EXPENSE REGISTER'!$M$6:$M$8)"
  );
  assert.equal(row6Total.result, 48600);

  const row6Count = wsOverview.getCell('D6').value as ExcelJS.CellFormulaValue;
  assert.equal(row6Count.formula, "COUNTIF('EXPENSE REGISTER'!$C$6:$C$8,B6)");
  assert.equal(row6Count.result, 2);

  const row6Share = wsOverview.getCell('J6').value as ExcelJS.CellFormulaValue;
  assert.equal(row6Share.formula, 'IF($E$9>0,E6/$E$9,0)');

  const grandTotCell = wsOverview.getCell('E9').value as ExcelJS.CellFormulaValue;
  assert.equal(grandTotCell.formula, 'SUM(E6:E8)');
  assert.equal(grandTotCell.result, 61000);

  // Tab 2: CATEGORY & VENDOR SUMMARY live SUMIF
  const wsCatVen = wb.getWorksheet('CATEGORY & VENDOR SUMMARY')!;
  const catFormulaCell = wsCatVen.getCell('B7').value as ExcelJS.CellFormulaValue;
  assert.ok(catFormulaCell.formula.startsWith("SUMIF('EXPENSE REGISTER'!$D$6:$D$8,A7,"));

  // Tab 3: EXPENSE REGISTER Qty*Rate & Pending = M-N formulas
  const wsReg = wb.getWorksheet('EXPENSE REGISTER')!;
  assert.equal((wsReg.getCell('M6').value as ExcelJS.CellFormulaValue).formula, 'H6*J6');
  assert.equal((wsReg.getCell('O6').value as ExcelJS.CellFormulaValue).formula, 'M6-N6');
  assert.equal((wsReg.getCell('M9').value as ExcelJS.CellFormulaValue).formula, 'SUM(M6:M8)');

  // Tab 4: PETTY CASH BOOK live running balance formulas
  const wsPetty = wb.getWorksheet('PETTY CASH BOOK')!;
  assert.equal((wsPetty.getCell('H6').value as ExcelJS.CellFormulaValue).formula, 'F6-G6');
  assert.equal((wsPetty.getCell('H7').value as ExcelJS.CellFormulaValue).formula, 'H6+F7-G7');
});

test('buildAllSitesExpensesPdfDoc builds A4 Landscape PDF with Rs. formatting and zero raw rupee glyphs', () => {
  const { doc, filename } = buildAllSitesExpensesPdfDoc({
    sites: SAMPLE_SITES,
    data: SAMPLE_EXPENSE_DATA,
    settings: SAMPLE_SETTINGS,
    monthKey: '2026-04',
    allMonths: false,
  });

  assert.equal(filename, 'Airavata_AllSites_Expenses_2026-04.pdf');
  // A4 Landscape dimensions (~297 x 210 mm)
  assert.ok(doc.internal.pageSize.getWidth() > 290);
  assert.ok(doc.internal.pageSize.getHeight() < 215);

  const rawPdf = doc.output('datauristring');
  assert.ok(rawPdf.length > 3000);
  const decoded = decodePdfText(rawPdf);
  assert.ok(decoded.includes('ALL-SITES EXPENSE & PAYABLES SUMMARY'));
  assert.ok(decoded.includes('ALIBAUG T2 (ALI-T2)'));
  assert.ok(decoded.includes('Rs. 61,000.00'));
  assert.equal(decoded.includes('₹'), false, 'PDF must never contain raw Unicode ₹ symbol');
});

test('buildSiteProfileExecutivePdfDoc builds A4 Portrait executive dossier with all sections and zero raw rupee glyphs', () => {
  const sampleBills: SavedRaBill[] = [
    {
      id: 'ra-1',
      siteId: 'site-ali-t2',
      billNumber: 'RA-01',
      billType: 'RA',
      billDate: '2026-03-31',
      invoiceNo: 'INV/2026/01',
      status: 'PAID',
      receivedAmount: 850000,
      updatedAt: '2026-04-02T00:00:00.000Z',
      cachedTotals: {
        grossTaxable: 800000,
        gstAmount: 144000,
        totalInclGst: 944000,
        retentionAmount: 40000,
        tdsAmount: 16000,
        netPayable: 888000,
      },
      snapshot: {
        projectSettings: SAMPLE_SETTINGS,
        boqItems: [],
        bbsItems: INITIAL_BBS_DOCUMENT,
        includeBbs: true,
        includeProforma: false,
        enableRetention: true,
        retentionPercent: 5,
        retentionBase: 'BASIC',
        enableTds: true,
        tdsPercent: 2,
      },
    },
  ];

  const sampleWorker: WorkerProfile = {
    id: 'w-1',
    name: 'Ramesh Patil',
    phone: '9820012345',
    designation: 'Mason',
    payType: 'DAILY_WAGE',
    dailyWageRate: 900,
    monthlySalary: 0,
    otHourlyRate: 150,
    birthday: '1992-05-14',
    aadhaarNo: '1234-5678-9012',
    bankAccountNo: '0011223344',
    ifscOrUpi: 'ramesh@upi',
    joiningDate: '2026-01-15',
    active: true,
    primarySiteId: 'site-ali-t2',
  };

  const photos: SitePhotoMeta[] = [
    {
      id: 'ph-1',
      siteId: 'site-ali-t2',
      category: 'PHOTO',
      fileName: 'slab_casting.jpg',
      mimeType: 'image/jpeg',
      sizeBytes: 245000,
      date: '2026-04-05',
      stageTag: 'Slab',
      locationZone: '2nd Floor Slab',
      caption: 'Second floor slab concrete pour',
      createdAt: '2026-04-05T10:00:00.000Z',
      updatedAt: '2026-04-05T10:00:00.000Z',
    },
  ];

  const itrs: SiteItrMeta[] = [
    {
      id: 'itr-1',
      siteId: 'site-ali-t2',
      category: 'ITR',
      fileName: 'ITR-004_Slab_Steel.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 310000,
      itrNumber: 'ITR-004',
      date: '2026-04-03',
      elementActivity: '2nd Floor Slab Reinforcement',
      locationGrid: 'Grid A1-D4',
      status: 'APPROVED',
      remarks: 'Checked and signed by PMC',
      createdAt: '2026-04-03T12:00:00.000Z',
      updatedAt: '2026-04-03T12:00:00.000Z',
    },
  ];

  const drawings: SiteDrawingMeta[] = [
    {
      id: 'dwg-1',
      siteId: 'site-ali-t2',
      category: 'DRAWING',
      fileName: 'STR-204_Slab_R2.dwg',
      mimeType: 'application/acad',
      sizeBytes: 1280000,
      drawingNo: 'STR-204',
      title: 'Typical Slab Reinforcement Plan',
      revision: 'R2',
      discipline: 'Structural',
      approvalStatus: 'GFC',
      issueDate: '2026-03-18',
      notes: 'Good for construction',
      fileKind: 'CAD',
      createdAt: '2026-03-18T09:00:00.000Z',
      updatedAt: '2026-03-18T09:00:00.000Z',
    },
  ];

  const { doc, filename } = buildSiteProfileExecutivePdfDoc({
    site: SAMPLE_SITES[0],
    contractorName: 'SS Construction',
    contractorGstin: '27ABCDE1234F1Z5',
    signatory: 'Ashok Chavan',
    raBills: sampleBills,
    expenses: SAMPLE_EXPENSE_DATA.expenses.filter((e) => e.siteId === 'site-ali-t2'),
    manpowerRows: [
      {
        worker: sampleWorker,
        effectiveDays: 22,
        totalOtHours: 6,
        grossEarned: 20700,
        totalAdvance: 3000,
        alreadyPaid: 10000,
        netPayable: 7700,
      },
    ],
    manpowerAllTimeCost: 20700,
    photos,
    itrs,
    drawings,
    totalVaultBytes: 1835000,
    reportDate: '2026-04-15',
  });

  assert.equal(filename, 'ALI-T2_Site_Profile_Report_2026-04-15.pdf');
  // A4 Portrait (~210 x 297 mm)
  assert.ok(doc.internal.pageSize.getWidth() < 215);
  assert.ok(doc.internal.pageSize.getHeight() > 290);

  const decoded = decodePdfText(doc.output('datauristring'));

  assert.ok(decoded.includes('MASTER SITE PROFILE - EXECUTIVE REPORT'));
  assert.ok(decoded.includes('ALIBAUG T2 (ALI-T2)'));
  assert.ok(decoded.includes('RA-01'));
  assert.ok(decoded.includes('Ramesh Patil'));
  assert.ok(decoded.includes('ITR-004'));
  assert.ok(decoded.includes('2nd Floor Slab Reinforcement'));
  assert.ok(decoded.includes('STR-204'));
  assert.ok(decoded.includes('Typical Slab Reinforcement Plan'));
  assert.ok(decoded.includes('For Ashok Chavan'));
  assert.ok(decoded.includes('Rs. 8,88,000.00'));
  assert.equal(decoded.includes('₹'), false, 'PDF must never contain raw Unicode ₹ symbol');
});
