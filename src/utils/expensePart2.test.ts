import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { DEFAULT_SETTINGS } from '../data/sampleData.ts';
import {
  applyVendorSettlement,
  buildPettyCashLedger,
  computeSiteCashflowSnapshot,
  formatVendorWhatsAppLedger,
  getExpensePendingAmount,
} from './expenseCalculator.ts';
import { createSampleSiteExpensesData } from './expenseStorage.ts';
import { buildSiteExpensesWorkbookBuffer } from './expenseExcelExporter.ts';
import {
  buildSiteExpensesPdfDoc,
  buildVendorStatementPdfDoc,
  formatExpensePdfRs,
  pdfSafeExpenseText,
} from './expensePdfExporter.ts';

test('applyVendorSettlement applies FIFO oldest-first, supports partial payments, and syncs Petty Cash without double-counting', () => {
  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');
  // Add a second older pending bill for Shinde Hardware to test FIFO
  const olderBill = {
    ...seed.expenses.find((e) => e.vendorName === 'Shinde Hardware')!,
    id: 'exp-shinde-old',
    date: '2026-12-03',
    title: 'Nails & Tie Wire Lot 1',
    amount: 2000,
    paidAmount: 0,
    paymentStatus: 'PENDING' as const,
    paymentMode: 'Credit' as const,
  };
  const data = {
    ...seed,
    expenses: [olderBill, ...seed.expenses],
  };

  // Settle Rs. 3,000 in Cash -> should fully pay olderBill (2,000) and partially pay newer Shinde bill (1,000 of 4,600)
  const res = applyVendorSettlement(data, {
    vendorName: 'Shinde Hardware',
    amount: 3000,
    date: '2026-12-12',
    mode: 'Cash',
    note: 'Part settlement at shop',
  });

  assert.equal(res.appliedTotal, 3000);
  assert.equal(res.allocations.length, 2);
  assert.equal(res.allocations[0].expenseId, 'exp-shinde-old');
  assert.equal(res.allocations[0].amount, 2000);
  assert.equal(res.allocations[1].amount, 1000);

  const updatedOld = res.nextData.expenses.find((e) => e.id === 'exp-shinde-old')!;
  const updatedNew = res.nextData.expenses.find(
    (e) => e.vendorName === 'Shinde Hardware' && e.id !== 'exp-shinde-old'
  )!;
  assert.equal(updatedOld.paymentStatus, 'PAID');
  assert.equal(getExpensePendingAmount(updatedOld), 0);
  assert.equal(updatedNew.paymentStatus, 'PENDING');
  assert.equal(updatedNew.paidAmount, 1000);
  assert.equal(getExpensePendingAmount(updatedNew), 3600);

  // Verify Petty Cash Book deducts:
  // Initial Cash-In: 25,000
  // Cash Expenses: Local Tempo (3,200) + Workers Tea (480) = 3,680
  // Cash Vendor Settlement: Shinde Hardware = 3,000 (NOT double-counted!)
  // Expected Balance = 25,000 - 3,680 - 3,000 = 18,320
  const ledger = buildPettyCashLedger(res.nextData, {
    monthKey: '2026-12',
    allMonths: false,
    siteName: 'ALL',
  });
  assert.equal(ledger.totalCashIn, 25000);
  assert.equal(ledger.cashExpensesOut, 3680);
  assert.equal(ledger.cashSettlementsOut, 3000);
  assert.equal(ledger.totalCashOut, 6680);
  assert.equal(ledger.balanceInHand, 18320);
  assert.equal(ledger.rows[ledger.rows.length - 1].runningBalance, 18320);
});

test('computeSiteCashflowSnapshot calculates Total Site Cost and Estimated Net Margin accurately', () => {
  const snap = computeSiteCashflowSnapshot({
    periodLabel: 'December 2026',
    raBillNo: 'RA BILL NO. 05',
    raBillGross: 500000,
    raBillNetReceivable: 475000,
    workersEarnedTotal: 120000,
    workersAdvancesTotal: 15000,
    workersPaidOutTotal: 80000,
    siteExpensesTotal: 40005,
    siteExpensesPaid: 27905,
    siteExpensesPending: 12100,
  });

  assert.equal(snap.workersOutflowTotal, 120000);
  assert.equal(snap.totalSiteCost, 160005);
  assert.equal(snap.estimatedNetMargin, 314995);
  assert.equal(snap.marginPercent, 66.3);
});

test('formatVendorWhatsAppLedger outputs clean ASCII Rs. text without broken characters', () => {
  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');
  const patilBills = seed.expenses.filter((e) => e.vendorName === 'Patil Shuttering Works');
  const msg = formatVendorWhatsAppLedger({
    contractorName: 'SS Construction',
    projectName: 'ALIBAUG T2',
    periodLabel: 'December 2026',
    vendor: {
      vendorName: 'Patil Shuttering Works',
      totalBilled: 12500,
      totalPaid: 5000,
      pendingBalance: 7500,
      pendingBillsCount: 1,
      totalBillsCount: 1,
      lastBillDate: '2026-12-08',
    },
    bills: patilBills,
    settlements: [],
  });
  assert.ok(msg.includes('Patil Shuttering Works'));
  assert.ok(msg.includes('Rs. 7,500'));
  assert.ok(!msg.includes('₹'));
});

test('buildSiteExpensesWorkbookBuffer generates 3 cross-linked Excel tabs with live formulas', async () => {
  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');
  const { buffer, filename } = await buildSiteExpensesWorkbookBuffer({
    data: seed,
    periodExpenses: seed.expenses,
    settings: DEFAULT_SETTINGS,
    monthKey: '2026-12',
    allMonths: false,
    siteFilter: 'ALL',
  });

  assert.equal(filename, 'Airavata_Site_Expenses_2026-12.xlsx');
  assert.ok(buffer.length > 4000);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);

  assert.deepEqual(
    wb.worksheets.map((w) => w.name),
    ['EXPENSE SUMMARY', 'EXPENSE REGISTER', 'PETTY CASH BOOK']
  );

  const wsSummary = wb.getWorksheet('EXPENSE SUMMARY')!;
  const wsRegister = wb.getWorksheet('EXPENSE REGISTER')!;
  const wsPetty = wb.getWorksheet('PETTY CASH BOOK')!;

  // Verify SUMIF formula on EXPENSE SUMMARY Category row 7
  const catTotalCell = wsSummary.getCell('B7').value as { formula?: string };
  assert.ok(catTotalCell?.formula?.includes("SUMIF('EXPENSE REGISTER'!$D$5:$D$11"));

  // Verify live Qty * Rate and Pending = M - N formulas on EXPENSE REGISTER
  const qtyRateFormulas: string[] = [];
  const pendingFormulas: string[] = [];
  for (let r = 5; r <= 11; r++) {
    const mVal = wsRegister.getCell(`M${r}`).value as { formula?: string };
    const oVal = wsRegister.getCell(`O${r}`).value as { formula?: string };
    if (mVal?.formula) qtyRateFormulas.push(mVal.formula);
    if (oVal?.formula) pendingFormulas.push(oVal.formula);
  }
  assert.ok(qtyRateFormulas.some((f) => /^H\d+\*J\d+$/.test(f)));
  assert.equal(pendingFormulas.length, 7);
  assert.equal(pendingFormulas[0], 'M5-N5');

  // Verify Grand Total SUM formula on EXPENSE REGISTER row 12
  const regTotalFormula = (wsRegister.getCell('M12').value as { formula?: string })?.formula;
  assert.equal(regTotalFormula, 'SUM(M5:M11)');

  // Verify Running Balance formulas on PETTY CASH BOOK
  const pettyBal1 = (wsPetty.getCell('H5').value as { formula?: string })?.formula;
  const pettyBal2 = (wsPetty.getCell('H6').value as { formula?: string })?.formula;
  assert.equal(pettyBal1, 'F5-G5');
  assert.equal(pettyBal2, 'H5+F6-G6');

  // Verify EXPENSE SUMMARY links directly to PETTY CASH BOOK closing cell
  let foundPettyLink = false;
  wsSummary.eachRow((row) => {
    const val = row.getCell(4).value as { formula?: string } | null;
    if (val?.formula?.includes("'PETTY CASH BOOK'!H")) {
      foundPettyLink = true;
    }
  });
  assert.equal(foundPettyLink, true);
});

test('jsPDF Site Expenses Report and Vendor Statement PDFs generate crisp Rs. files with zero raw rupee symbols', () => {
  assert.equal(formatExpensePdfRs(14500, 2), 'Rs. 14,500.00');
  assert.equal(formatExpensePdfRs(123456.78, 2), 'Rs. 1,23,456.78');
  assert.ok(!formatExpensePdfRs(14500, 2).includes('₹'));
  assert.equal(pdfSafeExpenseText('Paid ₹5,000 — Ok'), 'Paid Rs. 5,000 - Ok');

  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');

  const report = buildSiteExpensesPdfDoc({
    data: seed,
    periodExpenses: seed.expenses,
    settings: DEFAULT_SETTINGS,
    monthKey: '2026-12',
    allMonths: false,
    siteFilter: 'ALL',
  });
  assert.equal(report.filename, 'Airavata_Site_Expenses_2026-12.pdf');
  const reportBytes = report.doc.output('arraybuffer');
  assert.ok(reportBytes.byteLength > 2000);

  const patilBills = seed.expenses.filter((e) => e.vendorName === 'Patil Shuttering Works');
  const statement = buildVendorStatementPdfDoc({
    vendorName: 'Patil Shuttering Works',
    bills: patilBills,
    settlements: [],
    settings: DEFAULT_SETTINGS,
    monthKey: '2026-12',
    allMonths: false,
    periodLabel: 'December 2026',
    siteLabel: 'ALIBAUG T2',
  });
  assert.equal(statement.filename, 'Patil_Shuttering_Works_Statement_2026-12.pdf');
  const stmtBytes = statement.doc.output('arraybuffer');
  assert.ok(stmtBytes.byteLength > 2000);
});
