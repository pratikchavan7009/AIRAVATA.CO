import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCategoryBreakdown,
  computeDailySpendTrend,
  computeExpenseGstBreakdown,
  computeExpenseKpis,
  computePettyCashNetFloat,
  computeVendorUdhaarSummaries,
  filterExpenses,
  getExpenseDisplayStatus,
  getExpensePendingAmount,
  normalizeExpenseRecord,
} from './expenseCalculator.ts';
import {
  createSampleSiteExpensesData,
  validateImportedExpensesJson,
} from './expenseStorage.ts';

test('Sample site expenses seed contains 7 expenses + 1 petty cash entry with exact KPI totals', () => {
  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');
  assert.equal(seed.expenses.length, 7);
  assert.equal(seed.pettyCash.length, 1);
  assert.equal(seed.pettyCash[0].amount, 25000);

  const kpis = computeExpenseKpis(seed.expenses);
  assert.equal(kpis.totalExpenses, 40005);
  assert.equal(kpis.expenseCount, 7);
  assert.equal(kpis.paidOutTotal, 27905);
  assert.equal(kpis.pendingUdhaarTotal, 12100);
  assert.equal(kpis.pendingCount, 2);
  assert.equal(kpis.partialCount, 1);
  assert.equal(kpis.gstBillsCount, 1);
  assert.equal(kpis.gstItcTotal, 1738.98);
});

test('GST ITC calculation splits inclusive invoice amount accurately', () => {
  const gst18 = computeExpenseGstBreakdown(11400, true, 18);
  assert.equal(gst18.taxableValue, 9661.02);
  assert.equal(gst18.gstAmount, 1738.98);
  assert.equal(gst18.taxableValue + gst18.gstAmount, 11400);

  const nonGst = computeExpenseGstBreakdown(4600, false, 18);
  assert.equal(nonGst.taxableValue, 4600);
  assert.equal(nonGst.gstAmount, 0);
});

test('Partial payment vs Pending vs Paid display status and auto-promotion when paidAmount >= amount', () => {
  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');
  const shinde = seed.expenses.find((e) => e.vendorName === 'Shinde Hardware')!;
  const patil = seed.expenses.find((e) => e.vendorName === 'Patil Shuttering Works')!;
  const mahavir = seed.expenses.find((e) => e.vendorName === 'Mahavir Traders')!;

  assert.equal(getExpenseDisplayStatus(shinde), 'PENDING');
  assert.equal(getExpensePendingAmount(shinde), 4600);

  assert.equal(getExpenseDisplayStatus(patil), 'PARTIAL');
  assert.equal(getExpensePendingAmount(patil), 7500);

  assert.equal(getExpenseDisplayStatus(mahavir), 'PAID');
  assert.equal(getExpensePendingAmount(mahavir), 0);

  // Promoting pending to full payment flips status to PAID
  const settled = normalizeExpenseRecord({
    ...shinde,
    paymentStatus: 'PENDING',
    paidAmount: 4600,
  });
  assert.equal(settled.paymentStatus, 'PAID');
  assert.equal(getExpensePendingAmount(settled), 0);
});

test('Category breakdown, daily trend, vendor Udhaar summary, and filtering work accurately', () => {
  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');

  const categories = computeCategoryBreakdown(seed.expenses);
  assert.equal(categories.length, 7);
  assert.equal(categories[0].category, 'Machinery & Shuttering');
  assert.equal(categories[0].total, 12500);

  const daily = computeDailySpendTrend(seed.expenses, '2026-12', false);
  assert.equal(daily.length, 31); // December has 31 days
  const dec12 = daily.find((d) => d.date === '2026-12-12')!;
  assert.equal(dec12.total, 4600);

  const vendors = computeVendorUdhaarSummaries(seed.expenses);
  assert.equal(vendors[0].vendorName, 'Patil Shuttering Works');
  assert.equal(vendors[0].pendingBalance, 7500);
  assert.equal(vendors[1].vendorName, 'Shinde Hardware');
  assert.equal(vendors[1].pendingBalance, 4600);

  const pendingOnly = filterExpenses(seed.expenses, {
    monthKey: '2026-12',
    allMonths: false,
    siteName: 'ALL',
    searchQuery: '',
    category: 'ALL',
    status: 'PENDING',
    paymentMode: 'ALL',
  });
  assert.equal(pendingOnly.length, 2);

  const petty = computePettyCashNetFloat(seed.pettyCash, 3680);
  assert.equal(petty.balanceInHand, 21320);
});

test('Backup JSON validator accepts valid exports and rejects invalid payloads', () => {
  const seed = createSampleSiteExpensesData('ALIBAUG T2', '2026-12-12');
  const validated = validateImportedExpensesJson(JSON.parse(JSON.stringify(seed)));
  assert.ok(validated);
  assert.equal(validated.expenses.length, 7);
  assert.equal(validated.pettyCash.length, 1);

  assert.equal(validateImportedExpensesJson(null), null);
  assert.equal(validateImportedExpensesJson({ foo: 'bar' }), null);
});
