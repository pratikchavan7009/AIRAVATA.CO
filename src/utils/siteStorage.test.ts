import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySiteProfileToProjectSettings,
  buildNextRaBillFromPrevious,
  computeCachedTotalsFromSnapshot,
  createInitialSitesAndBills,
  deriveNextRaBillNumber,
  migrateExpensesSiteLinks,
  suggestSiteCode,
} from './siteStorage.ts';
import { DEFAULT_SETTINGS, INITIAL_BOQ_ITEMS } from '../data/sampleData.ts';
import { INITIAL_BBS_DOCUMENT } from '../data/bbsShapes.ts';
import { computeBillingSummary } from './billingCalculator.ts';
import type { SiteExpensesData } from '../types/expenses.ts';

test('suggestSiteCode generates clean uppercase short codes', () => {
  assert.equal(suggestSiteCode('ALIBAUG T2'), 'ALI-T2');
  assert.equal(suggestSiteCode('Karad Commercial Block'), 'KAR-CB');
  assert.equal(suggestSiteCode('Pune'), 'PUNE');
  assert.equal(suggestSiteCode(''), 'SITE-01');
});

test('createInitialSitesAndBills migrates Site #1 and seeds Site #2 (KARAD COMMERCIAL BLOCK)', () => {
  const store = createInitialSitesAndBills({
    settings: DEFAULT_SETTINGS,
    items: INITIAL_BOQ_ITEMS,
    bbs: INITIAL_BBS_DOCUMENT,
    includeBbs: false,
    includeProforma: true,
  });

  assert.equal(store.sites.length, 2);
  assert.equal(store.siteBills.length, 2);
  assert.equal(store.activeSiteId, store.sites[0].id);

  // Site #1 preserves existing settings & BOQ items without data loss
  const site1 = store.sites[0];
  const bill1 = store.siteBills.find((b) => b.siteId === site1.id);
  assert.ok(bill1);
  assert.equal(bill1.snapshot.boqItems.length, INITIAL_BOQ_ITEMS.length);
  assert.ok(bill1.cachedTotals.netPayable > 0);

  // Site #2 is KARAD COMMERCIAL BLOCK with WO Value 14,50,000 and independent BOQ
  const site2 = store.sites[1];
  assert.equal(site2.name, 'KARAD COMMERCIAL BLOCK');
  assert.equal(site2.workOrderValue, 1450000);
  const bill2 = store.siteBills.find((b) => b.siteId === site2.id);
  assert.ok(bill2);
  assert.equal(bill2.billNumber, 'RA-01');
  assert.equal(bill2.snapshot.boqItems.length, 2);
  assert.ok(bill2.cachedTotals.grossTaxable > 0);
  assert.notEqual(bill1.snapshot.projectSettings.woNo, bill2.snapshot.projectSettings.woNo);
});

test('buildNextRaBillFromPrevious rolls cumulativeQty into previousQty and clears current measurements', () => {
  const store = createInitialSitesAndBills({
    settings: DEFAULT_SETTINGS,
    items: INITIAL_BOQ_ITEMS,
    bbs: INITIAL_BBS_DOCUMENT,
    includeBbs: false,
    includeProforma: true,
  });

  const site1 = store.sites[0];
  const ra01 = store.siteBills.find((b) => b.siteId === site1.id)!;
  const ra01Summary = computeBillingSummary(
    ra01.snapshot.boqItems,
    ra01.snapshot.projectSettings
  );

  // Create RA-02 from RA-01
  const ra02 = buildNextRaBillFromPrevious({
    site: site1,
    existingBillsForSite: [ra01],
    previousBill: ra01,
    billType: 'RA',
    billDate: '2026-12-20',
  });

  assert.equal(ra02.billNumber, 'RA-02');
  assert.equal(ra02.billType, 'RA');
  assert.equal(ra02.status, 'DRAFT');
  assert.equal(ra02.snapshot.boqItems.length, ra01.snapshot.boqItems.length);

  // Every item's previousQty in RA-02 MUST equal RA-01's cumulativeQty,
  // with a single opening B/F carry-forward row when cumulativeQty > 0 so currentQty starts cleanly at 0
  for (let i = 0; i < ra02.snapshot.boqItems.length; i++) {
    const newItem = ra02.snapshot.boqItems[i];
    const oldComputed = ra01Summary.items[i];
    assert.ok(
      Math.abs(newItem.previousQty - oldComputed.cumulativeQty) < 0.001,
      `Item ${newItem.srNo} previousQty should carry forward RA-01 cumulativeQty`
    );
    if (newItem.previousQty > 0) {
      assert.equal(newItem.measurements.length, 1);
      assert.ok(newItem.measurements[0].location.includes('B/F'));
    } else {
      assert.deepEqual(newItem.measurements, []);
    }
  }

  // Fresh RA-02 starts at EXACT 0.00 current taxable and net payable until new measurements are entered
  assert.equal(ra02.cachedTotals.grossTaxable, 0);
  assert.equal(ra02.cachedTotals.netPayable, 0);

  // Creating FINAL BILL after RA-02 derives "FINAL BILL"
  const finalBill = buildNextRaBillFromPrevious({
    site: site1,
    existingBillsForSite: [ra01, ra02],
    previousBill: ra02,
    billType: 'FINAL',
    billDate: '2026-12-31',
  });
  assert.equal(finalBill.billNumber, 'FINAL BILL');
  assert.equal(finalBill.billType, 'FINAL');
});

test('deriveNextRaBillNumber increments RA numbers cleanly even with custom labels', () => {
  const store = createInitialSitesAndBills();
  const ra1 = store.siteBills[0];
  assert.equal(deriveNextRaBillNumber([{ ...ra1, billNumber: 'RA Bill - 01' }], 'RA'), 'RA-02');
  assert.equal(
    deriveNextRaBillNumber(
      [
        { ...ra1, billNumber: 'RA-01' },
        { ...ra1, billNumber: 'RA-02' },
      ],
      'RA'
    ),
    'RA-03'
  );
  assert.equal(deriveNextRaBillNumber([ra1], 'FINAL'), 'FINAL BILL');
});

test('computeCachedTotalsFromSnapshot respects independent Retention and TDS toggles', () => {
  const store = createInitialSitesAndBills();
  const baseSnap = store.siteBills[1].snapshot; // Karad RA-01

  const noDed = computeCachedTotalsFromSnapshot({
    ...baseSnap,
    enableRetention: false,
    enableTds: false,
  });
  assert.equal(noDed.retentionAmount, 0);
  assert.equal(noDed.tdsAmount, 0);
  assert.equal(noDed.netPayable, noDed.totalInclGst);

  const withBoth = computeCachedTotalsFromSnapshot({
    ...baseSnap,
    enableRetention: true,
    retentionPercent: 5,
    retentionBase: 'BASIC',
    enableTds: true,
    tdsPercent: 1,
  });
  assert.ok(withBoth.retentionAmount > 0);
  assert.ok(withBoth.tdsAmount > 0);
  assert.equal(
    Math.round((withBoth.totalInclGst - withBoth.retentionAmount - withBoth.tdsAmount) * 100) /
      100,
    withBoth.netPayable
  );
});

test('migrateExpensesSiteLinks stamps siteId on unlinked expenses matching site name or fallback', () => {
  const store = createInitialSitesAndBills();
  const [site1, site2] = store.sites;

  const expensesData: SiteExpensesData = {
    version: 1,
    expenses: [
      {
        id: 'e1',
        date: '2026-12-10',
        title: 'Cement Bags',
        category: 'Materials',
        vendorName: 'Shree Traders',
        amount: 12000,
        paymentMode: 'UPI',
        paymentStatus: 'PAID',
        paidAmount: 12000,
        paidBy: 'Mahesh',
        siteName: site2.name,
        hasGst: false,
      },
      {
        id: 'e2',
        date: '2026-12-11',
        title: 'Diesel',
        category: 'Fuel & Transport',
        vendorName: 'HP Pump',
        amount: 2500,
        paymentMode: 'Cash',
        paymentStatus: 'PAID',
        paidAmount: 2500,
        paidBy: 'Mahesh',
        siteName: 'Unknown Legacy Site',
        hasGst: false,
      },
    ],
    vendorSettlements: [],
    pettyCash: [],
  };

  const { nextData, changed } = migrateExpensesSiteLinks(expensesData, store.sites);
  assert.equal(changed, true);
  assert.equal(nextData.expenses[0].siteId, site2.id);
  assert.equal(nextData.expenses[1].siteId, site1.id);

  // Running a second time is idempotent
  const secondPass = migrateExpensesSiteLinks(nextData, store.sites);
  assert.equal(secondPass.changed, false);
});

test('applySiteProfileToProjectSettings syncs site profile metadata without touching tax or contractor settings', () => {
  const store = createInitialSitesAndBills();
  const site2 = store.sites[1];
  const updated = applySiteProfileToProjectSettings(site2, DEFAULT_SETTINGS);
  assert.equal(updated.projectName, site2.name);
  assert.equal(updated.buyerName, site2.clientName);
  assert.equal(updated.woNo, site2.workOrderNo);
  assert.equal(updated.cgstPercent, DEFAULT_SETTINGS.cgstPercent);
  assert.equal(updated.contractorName, DEFAULT_SETTINGS.contractorName);
});
