import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SiteExpensesData } from '../types/expenses.ts';
import type { VendorProfile } from '../types/vendors.ts';
import type { WorkforceData } from '../types/workers.ts';
import {
  computeDashboardMetrics,
  filterWorkforceForSite,
  isWorkerRelevantToSiteOnDate,
  makeAttendanceKey,
  migrateWorkforceSiteLinks,
} from './workerCalculator.ts';
import { applyVendorSettlement } from './expenseCalculator.ts';
import {
  computeVendorMasterSummaries,
  deleteVendorFromData,
  migrateVendorsFromExpenses,
  renameVendorAcrossExpensesData,
  upsertVendorProfile,
} from './vendorStorage.ts';

describe('Part A — Workforce & Payroll Site Relational Linking', () => {
  const legacyWorkforce: WorkforceData = {
    version: 1,
    workers: [
      {
        id: 'w1',
        name: 'Ramesh Patel',
        designation: 'Mason',
        payType: 'DAILY_WAGE',
        dailyWageRate: 900,
        monthlySalary: 0,
        otHourlyRate: 112.5,
        fixedMonthlySalaryUnlessAbsent: false,
        phone: '',
        birthday: '',
        aadhaarNo: '',
        bankAccountNo: '',
        ifscOrUpi: '',
        joiningDate: '2026-01-01',
        active: true,
      },
      {
        id: 'w2',
        name: 'Suresh Yadav',
        designation: 'Helper',
        payType: 'DAILY_WAGE',
        dailyWageRate: 600,
        monthlySalary: 0,
        otHourlyRate: 75,
        fixedMonthlySalaryUnlessAbsent: false,
        phone: '',
        birthday: '',
        aadhaarNo: '',
        bankAccountNo: '',
        ifscOrUpi: '',
        joiningDate: '2026-01-01',
        active: true,
        primarySiteId: 'site-2',
        siteId: 'site-2',
      },
    ],
    attendance: {
      [makeAttendanceKey('w1', '2026-04-01')]: {
        workerId: 'w1',
        date: '2026-04-01',
        status: 'P',
        otHours: 0,
      },
      // Ramesh shifted to site-2 on 2026-04-02
      [makeAttendanceKey('w1', '2026-04-02')]: {
        workerId: 'w1',
        date: '2026-04-02',
        status: 'P',
        otHours: 2,
        siteId: 'site-2',
      },
      [makeAttendanceKey('w2', '2026-04-01')]: {
        workerId: 'w2',
        date: '2026-04-01',
        status: 'P',
        otHours: 0,
        siteId: 'site-2',
      },
    },
    advances: [
      {
        id: 'adv-1',
        workerId: 'w1',
        date: '2026-04-01',
        amount: 300,
        mode: 'Cash',
        note: 'Kharchi',
      },
      {
        id: 'adv-2',
        workerId: 'w2',
        date: '2026-04-01',
        amount: 200,
        mode: 'UPI',
        note: 'Site 2 advance',
        siteId: 'site-2',
      },
    ],
    settlements: [],
  };

  it('auto-assigns legacy unassigned workers, attendance, and advances to Site #1 without altering Site #2 records', () => {
    const { data: nextData, changed } = migrateWorkforceSiteLinks(legacyWorkforce, 'site-1');
    assert.equal(changed, true);

    const w1 = nextData.workers.find((w) => w.id === 'w1')!;
    const w2 = nextData.workers.find((w) => w.id === 'w2')!;
    assert.equal(w1.primarySiteId, 'site-1');
    assert.equal(w1.siteId, 'site-1');
    assert.equal(w2.primarySiteId, 'site-2');

    assert.equal(
      nextData.attendance[makeAttendanceKey('w1', '2026-04-01')].siteId,
      'site-1'
    );
    assert.equal(
      nextData.attendance[makeAttendanceKey('w1', '2026-04-02')].siteId,
      'site-2'
    );
    assert.equal(nextData.advances.find((a) => a.id === 'adv-1')?.siteId, 'site-1');
    assert.equal(nextData.advances.find((a) => a.id === 'adv-2')?.siteId, 'site-2');

    // Second run is a clean idempotent no-op
    const second = migrateWorkforceSiteLinks(nextData, 'site-1');
    assert.equal(second.changed, false);
  });

  it('isolates daily attendance and dashboard payroll KPIs cleanly per site including day-level transfers', () => {
    const migrated = migrateWorkforceSiteLinks(legacyWorkforce, 'site-1').data;

    // On 2026-04-02, w1 was shifted to site-2
    assert.equal(
      isWorkerRelevantToSiteOnDate(
        migrated.workers[0],
        migrated.attendance,
        'site-2',
        '2026-04-02',
        'site-1'
      ),
      true
    );

    const site1Slice = filterWorkforceForSite(migrated, 'site-1', 'site-1');
    const site2Slice = filterWorkforceForSite(migrated, 'site-2', 'site-1');

    // Site 1 gets w1's 2026-04-01 day (₹900 earned, ₹300 advance -> ₹600 payable)
    const m1 = computeDashboardMetrics(
      site1Slice.workers,
      '2026-04',
      site1Slice.attendance,
      site1Slice.advances,
      site1Slice.settlements
    );
    assert.equal(m1.rows.length, 1);
    assert.equal(m1.grandGrossEarned, 900);
    assert.equal(m1.totalAdvancePaid, 300);
    assert.equal(m1.totalPayable, 600);

    // Site 2 gets w2's day (₹600) + w1's shifted day on 2026-04-02 (₹900 + 2*112.5 = ₹1,125)
    const m2 = computeDashboardMetrics(
      site2Slice.workers,
      '2026-04',
      site2Slice.attendance,
      site2Slice.advances,
      site2Slice.settlements
    );
    assert.equal(m2.rows.length, 2);
    assert.equal(m2.grandGrossEarned, 600 + 1125);
    assert.equal(m2.totalAdvancePaid, 200);
    assert.equal(m2.totalPayable, 1525);
  });
});

describe('Part B — Vendor Master CRUD, Cascading Rename, Safe Delete & Synchronized Udhaar', () => {
  const baseExpensesData: SiteExpensesData = {
    version: 1,
    expenses: [
      {
        id: 'exp-1',
        date: '2026-04-05',
        siteName: 'ALIBAUG T2',
        category: 'Materials',
        title: 'Binding Wire 25kg',
        vendorName: 'Shinde Hardware',
        amount: 2500,
        hasGst: false,
        paymentStatus: 'PENDING',
        paidAmount: 0,
        paymentMode: 'Credit',
        paidBy: 'Self',
      },
      {
        id: 'exp-2',
        date: '2026-04-06',
        siteName: 'ALIBAUG T2',
        category: 'Diesel & Fuel',
        title: 'Generator Diesel',
        vendorName: 'HP Petrol Pump',
        amount: 4000,
        hasGst: false,
        paymentStatus: 'PAID',
        paidAmount: 4000,
        paymentMode: 'UPI',
        paidBy: 'Self',
      },
    ],
    vendorSettlements: [],
    pettyCash: [],
  };

  it('migrates unique vendors from existing expenses cleanly without duplicates', () => {
    const first = migrateVendorsFromExpenses([], baseExpensesData.expenses);
    assert.equal(first.addedCount, 2);
    assert.equal(first.vendors.length, 2);
    assert.equal(
      first.vendors.find((v) => v.name === 'Shinde Hardware')?.tradeCategory,
      'Materials'
    );
    assert.equal(
      first.vendors.find((v) => v.name === 'HP Petrol Pump')?.tradeCategory,
      'Diesel & Fuel'
    );

    const second = migrateVendorsFromExpenses(first.vendors, baseExpensesData.expenses);
    assert.equal(second.addedCount, 0);
  });

  it('computes Opening Udhaar + pending bills - unallocated settlements accurately', () => {
    const added = upsertVendorProfile([], {
      name: 'Patel Steel Traders',
      tradeCategory: 'Materials',
      openingUdhaar: 5000,
      phone: '9820012345',
    });

    const dataWithBill: SiteExpensesData = {
      ...baseExpensesData,
      expenses: [
        ...baseExpensesData.expenses,
        {
          id: 'exp-steel',
          date: '2026-04-10',
          siteName: 'ALIBAUG T2',
          category: 'Materials',
          title: 'TMT Steel 10mm',
          vendorName: 'Patel Steel Traders',
          amount: 10000,
          hasGst: false,
          paymentStatus: 'PENDING',
          paidAmount: 0,
          paymentMode: 'Credit',
          paidBy: 'Self',
        },
      ],
    };

    const beforeSettle = computeVendorMasterSummaries({
      vendors: added.vendors,
      expenses: dataWithBill.expenses,
      settlements: dataWithBill.vendorSettlements,
    }).find((s) => s.vendorName === 'Patel Steel Traders')!;

    assert.equal(beforeSettle.openingUdhaar, 5000);
    assert.equal(beforeSettle.billsTotal, 10000);
    assert.equal(beforeSettle.pendingBalance, 15000);

    // Settle ₹12,000 -> ₹10,000 clears the bill, ₹2,000 reduces openingUdhaar -> ₹3,000 left!
    const settled = applyVendorSettlement(dataWithBill, {
      vendorName: 'Patel Steel Traders',
      amount: 12000,
      date: '2026-04-11',
      mode: 'UPI',
      allowUnallocatedOverflow: true,
    });

    const afterSettle = computeVendorMasterSummaries({
      vendors: added.vendors,
      expenses: settled.nextData.expenses,
      settlements: settled.nextData.vendorSettlements,
    }).find((s) => s.vendorName === 'Patel Steel Traders')!;

    assert.equal(afterSettle.unallocatedSettlements, 2000);
    assert.equal(afterSettle.pendingBalance, 3000);
  });

  it('cascades vendor renames across all linked expenses and settlements', () => {
    const initialVendors: VendorProfile[] = migrateVendorsFromExpenses(
      [],
      baseExpensesData.expenses
    ).vendors;
    const shinde = initialVendors.find((v) => v.name === 'Shinde Hardware')!;

    const upserted = upsertVendorProfile(initialVendors, {
      id: shinde.id,
      name: 'Shinde Builders & Hardware',
      tradeCategory: 'Materials',
      openingUdhaar: 0,
    });
    assert.equal(upserted.wasRenamed, true);
    assert.equal(upserted.previousName, 'Shinde Hardware');

    const renamed = renameVendorAcrossExpensesData(
      baseExpensesData,
      upserted.previousName!,
      upserted.saved.name
    );
    assert.equal(renamed.updatedExpensesCount, 1);
    assert.equal(
      renamed.nextData.expenses.find((e) => e.id === 'exp-1')?.vendorName,
      'Shinde Builders & Hardware'
    );
  });

  it('supports both Delete Vendor Profile Only and Delete Vendor & All Linked Bills', () => {
    const initialVendors = migrateVendorsFromExpenses([], baseExpensesData.expenses).vendors;
    const shinde = initialVendors.find((v) => v.name === 'Shinde Hardware')!;

    // Mode 1: PROFILE_ONLY preserves past bills
    const profileOnly = deleteVendorFromData(
      initialVendors,
      baseExpensesData,
      { vendorId: shinde.id, vendorName: shinde.name },
      'PROFILE_ONLY'
    );
    assert.equal(profileOnly.nextVendors.length, 1);
    assert.equal(profileOnly.nextExpensesData.expenses.length, 2);
    assert.equal(profileOnly.removedBillsCount, 0);

    // Mode 2: WITH_LINKED_BILLS deletes vendor and all linked expenses
    const withBills = deleteVendorFromData(
      initialVendors,
      baseExpensesData,
      { vendorId: shinde.id, vendorName: shinde.name },
      'WITH_LINKED_BILLS'
    );
    assert.equal(withBills.nextVendors.length, 1);
    assert.equal(withBills.nextExpensesData.expenses.length, 1);
    assert.equal(withBills.removedBillsCount, 1);
    assert.equal(
      withBills.nextExpensesData.expenses.some((e) => e.vendorName === 'Shinde Hardware'),
      false
    );
  });
});
