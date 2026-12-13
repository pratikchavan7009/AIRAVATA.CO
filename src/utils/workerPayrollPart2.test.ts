import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import type { WorkforceData, WorkerProfile } from '../types/workers.ts';
import { DEFAULT_SETTINGS } from '../data/sampleData.ts';
import {
  applyCreateSettlement,
  applyUndoSettlement,
  computeDashboardMetrics,
  computeSelectionSlipBreakdown,
  computeWorkerMonthlySummary,
  formatWhatsAppWageSummary,
  makeAttendanceKey,
} from './workerCalculator.ts';
import {
  buildMasterPayrollWorkbookBuffer,
  buildSalarySlipWorkbookBuffer,
  buildWorkerMonthlyWorkbookBuffer,
} from './workerExcelExporter.ts';

function buildFixtureData(): WorkforceData {
  const dailyWorker: WorkerProfile = {
    id: 'w-daily',
    name: 'Ramesh Sharma',
    designation: 'Carpenter',
    payType: 'DAILY_WAGE',
    dailyWageRate: 1000,
    monthlySalary: 0,
    otHourlyRate: 125,
    phone: '9820112233',
    birthday: '1990-05-12',
    aadhaarNo: '123456789012',
    bankAccountNo: '004411223344',
    ifscOrUpi: 'ramesh@upi',
    joiningDate: '2025-01-10',
    active: true,
  };

  const monthlyWorker: WorkerProfile = {
    id: 'w-monthly',
    name: 'Suresh Patil',
    designation: 'Supervisor',
    payType: 'MONTHLY_SALARY',
    dailyWageRate: 0,
    monthlySalary: 31000,
    otHourlyRate: 150,
    fixedMonthlySalaryUnlessAbsent: false,
    phone: '9820445566',
    birthday: '1986-08-20',
    aadhaarNo: '987654321098',
    bankAccountNo: '005566778899',
    ifscOrUpi: 'suresh@upi',
    joiningDate: '2024-06-01',
    active: true,
  };

  const attendance: WorkforceData['attendance'] = {};

  // Prior month (2026-11): Ramesh worked 2 days (₹2,000 unpaid carry-forward)
  for (let d = 1; d <= 2; d++) {
    const iso = `2026-11-0${d}`;
    attendance[makeAttendanceKey(dailyWorker.id, iso)] = {
      workerId: dailyWorker.id,
      date: iso,
      status: 'P',
      otHours: 0,
    };
  }

  // Current month (2026-12, 31 days):
  // Ramesh worked 20 full days + 2h OT on Dec 5 = 20*1000 + 2*125 = ₹20,250 gross
  for (let d = 1; d <= 20; d++) {
    const iso = `2026-12-${String(d).padStart(2, '0')}`;
    attendance[makeAttendanceKey(dailyWorker.id, iso)] = {
      workerId: dailyWorker.id,
      date: iso,
      status: 'P',
      otHours: d === 5 ? 2 : 0,
    };
  }

  // Suresh worked 10 full days + 1 half day (Dec 11) + 0 OT in 31-day month = 10.5 * (31000/31) = ₹10,500 gross
  for (let d = 1; d <= 10; d++) {
    const iso = `2026-12-${String(d).padStart(2, '0')}`;
    attendance[makeAttendanceKey(monthlyWorker.id, iso)] = {
      workerId: monthlyWorker.id,
      date: iso,
      status: 'P',
      otHours: 0,
    };
  }
  attendance[makeAttendanceKey(monthlyWorker.id, '2026-12-11')] = {
    workerId: monthlyWorker.id,
    date: '2026-12-11',
    status: 'HD',
    otHours: 0,
  };

  return {
    version: 1,
    workers: [dailyWorker, monthlyWorker],
    attendance,
    advances: [
      {
        id: 'adv-1',
        workerId: dailyWorker.id,
        date: '2026-12-06',
        amount: 5000,
        mode: 'Cash',
        note: 'Weekly advance',
      },
      {
        id: 'adv-2',
        workerId: monthlyWorker.id,
        date: '2026-12-08',
        amount: 2000,
        mode: 'UPI',
        note: 'Mid-month advance',
      },
    ],
    settlements: [],
  };
}

test('Partial-date settlement locks selected dates, tracks pendingAdvance, and reverses cleanly on Undo', () => {
  const initial = buildFixtureData();
  const daily = initial.workers[0];

  const beforeSummary = computeWorkerMonthlySummary(
    daily,
    '2026-12',
    initial.attendance,
    initial.advances,
    initial.settlements
  );
  assert.equal(beforeSummary.grossEarned, 20250);
  assert.equal(beforeSummary.totalAdvance, 5000);
  assert.equal(beforeSummary.pendingAdvance, 5000);
  assert.equal(beforeSummary.netPayable, 15250);
  assert.equal(beforeSummary.unpaidDates.length, 20);

  // Settle first 15 days (includes Dec 5 with 2h OT = ₹15,250 gross), deduct ₹3,000 advance -> Net Paid = ₹12,250
  const first15Dates = beforeSummary.unpaidDates.slice(0, 15).map((u) => u.date);
  const preview = computeSelectionSlipBreakdown(
    daily,
    '2026-12',
    first15Dates,
    initial.attendance,
    3000
  );
  assert.equal(preview.effectiveDays, 15);
  assert.equal(preview.otHours, 2);
  assert.equal(preview.wageAmount, 15000);
  assert.equal(preview.otAmount, 250);
  assert.equal(preview.netPaid, 12250);

  const { nextData, settlement } = applyCreateSettlement(initial, {
    workerId: daily.id,
    monthKey: '2026-12',
    selectedDates: first15Dates,
    advanceDeducted: 3000,
    mode: 'UPI',
    note: 'First 15 days part payout',
    settlementId: 'batch-1',
    createdAt: '2026-12-15T10:00:00.000Z',
  });

  assert.ok(settlement);
  assert.equal(settlement.netPaid, 12250);
  assert.equal(nextData.attendance[makeAttendanceKey(daily.id, '2026-12-01')].paidBatchId, 'batch-1');
  assert.equal(nextData.attendance[makeAttendanceKey(daily.id, '2026-12-16')].paidBatchId, undefined);

  const afterSummary = computeWorkerMonthlySummary(
    daily,
    '2026-12',
    nextData.attendance,
    nextData.advances,
    nextData.settlements
  );
  assert.equal(afterSummary.paidDatesCount, 15);
  assert.equal(afterSummary.unpaidDates.length, 5);
  assert.equal(afterSummary.alreadyPaid, 12250);
  assert.equal(afterSummary.pendingAdvance, 2000);
  // Remaining: 5 days * ₹1,000 = ₹5,000 minus ₹2,000 unadjusted advance = ₹3,000
  assert.equal(afterSummary.netPayable, 3000);

  // Trying to double-pay already paid dates yields 0 selectable entries
  const doublePayCheck = computeSelectionSlipBreakdown(
    daily,
    '2026-12',
    first15Dates,
    nextData.attendance,
    0
  );
  assert.equal(doublePayCheck.selectedDates.length, 0);

  // Undo / Reverse Settlement restores original unpaid state identically
  const reversed = applyUndoSettlement(nextData, 'batch-1');
  const restoredSummary = computeWorkerMonthlySummary(
    daily,
    '2026-12',
    reversed.attendance,
    reversed.advances,
    reversed.settlements
  );
  assert.equal(restoredSummary.paidDatesCount, 0);
  assert.equal(restoredSummary.unpaidDates.length, 20);
  assert.equal(restoredSummary.pendingAdvance, 5000);
  assert.equal(restoredSummary.netPayable, 15250);
});

test('Dashboard 5 KPIs, paid percentage, and prior carry-forward calculate accurately', () => {
  const initial = buildFixtureData();
  const daily = initial.workers[0];
  const monthly = initial.workers[1];

  // Settle Ramesh 10 days (₹10,250 gross, ₹2,000 adv deducted -> ₹8,250 net paid)
  const step1 = applyCreateSettlement(initial, {
    workerId: daily.id,
    monthKey: '2026-12',
    selectedDates: Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`),
    advanceDeducted: 2000,
    mode: 'UPI',
    settlementId: 's-daily',
    createdAt: '2026-12-12T10:00:00.000Z',
  }).nextData;

  // Settle Suresh 5 days (₹5,000 gross, ₹1,000 adv deducted -> ₹4,000 net paid)
  const step2 = applyCreateSettlement(step1, {
    workerId: monthly.id,
    monthKey: '2026-12',
    selectedDates: Array.from({ length: 5 }, (_, i) => `2026-12-0${i + 1}`),
    advanceDeducted: 1000,
    mode: 'Bank',
    settlementId: 's-monthly',
    createdAt: '2026-12-12T11:00:00.000Z',
  }).nextData;

  const metrics = computeDashboardMetrics(
    step2.workers,
    '2026-12',
    step2.attendance,
    step2.advances,
    step2.settlements
  );

  assert.equal(metrics.totalDailyWagesPaid, 8250);
  assert.equal(metrics.totalMonthlySalaryPaid, 4000);
  assert.equal(metrics.totalAdvancePaid, 7000); // 5000 + 2000
  assert.equal(metrics.grandGrossEarned, 30750); // 20250 + 10500
  assert.equal(metrics.totalPayable, 11500); // 30750 - 7000 - 12250
  assert.equal(metrics.allTimePriorCarryForward, 2000); // Nov 2 days unpaid for Ramesh
  assert.equal(metrics.priorMonthsCount, 1);
  assert.equal(metrics.paidPercent + metrics.unpaidPercent, 100);
});

test('WhatsApp wage summary formats cleanly without emojis', () => {
  const data = buildFixtureData();
  const daily = data.workers[0];
  const breakdown = computeSelectionSlipBreakdown(
    daily,
    '2026-12',
    ['2026-12-01', '2026-12-02', '2026-12-05'],
    data.attendance,
    500
  );
  const text = formatWhatsAppWageSummary({
    companyName: DEFAULT_SETTINGS.contractorName,
    worker: daily,
    monthKey: '2026-12',
    breakdown,
    mode: 'UPI',
    remainingBalanceAfterSlip: 12500,
    isDraft: false,
    note: 'Part payout',
  });

  assert.match(text, /Ramesh Sharma \(Carpenter\)/);
  assert.match(text, /NET PAYOUT: Rs\. 2,750/);
  assert.match(text, /Rupees Two Thousand Seven Hundred Fifty Only/);
  assert.match(text, /Payment Mode: UPI/);
  // Ensure no common emoji unicode blocks
  assert.equal(/\p{Extended_Pictographic}/u.test(text), false);
});

test('All 3 ExcelJS payroll workbooks contain exact tabs and live cross-sheet formulas', async () => {
  const initial = buildFixtureData();
  const daily = initial.workers[0];
  const settled = applyCreateSettlement(initial, {
    workerId: daily.id,
    monthKey: '2026-12',
    selectedDates: ['2026-12-01', '2026-12-02', '2026-12-05'],
    advanceDeducted: 500,
    mode: 'UPI',
    settlementId: 'batch-xls',
    createdAt: '2026-12-10T10:00:00.000Z',
  }).nextData;

  // 1. Master Payroll Workbook (3 cross-linked tabs)
  const masterBuf = await buildMasterPayrollWorkbookBuffer(
    settled,
    '2026-12',
    DEFAULT_SETTINGS
  );
  const masterWb = new ExcelJS.Workbook();
  await masterWb.xlsx.load(masterBuf as unknown as Parameters<typeof masterWb.xlsx.load>[0]);

  assert.deepEqual(
    masterWb.worksheets.map((w) => w.name),
    ['PAYMENT SUMMARY', 'ATTENDANCE REGISTER', 'ADVANCE & PAYOUT LOG']
  );

  const wsSummary = masterWb.getWorksheet('PAYMENT SUMMARY')!;
  const wsAtt = masterWb.getWorksheet('ATTENDANCE REGISTER')!;

  const f6 = wsSummary.getCell('F6').value as ExcelJS.CellFormulaValue;
  assert.equal(f6.formula, "'ATTENDANCE REGISTER'!AI6");
  const h6 = wsSummary.getCell('H6').value as ExcelJS.CellFormulaValue;
  assert.equal(h6.formula, 'F6+(G6*0.5)');
  const k6 = wsSummary.getCell('K6').value as ExcelJS.CellFormulaValue;
  assert.equal(k6.formula, 'H6*E6');
  const k7 = wsSummary.getCell('K7').value as ExcelJS.CellFormulaValue;
  assert.equal(k7.formula, '(E7/31)*H7');
  const n6 = wsSummary.getCell('N6').value as ExcelJS.CellFormulaValue;
  assert.match(n6.formula, /^SUMIFS\('ADVANCE & PAYOUT LOG'!/);
  const o6 = wsSummary.getCell('O6').value as ExcelJS.CellFormulaValue;
  assert.match(o6.formula, /^SUMIFS\('ADVANCE & PAYOUT LOG'!/);
  const p6 = wsSummary.getCell('P6').value as ExcelJS.CellFormulaValue;
  assert.equal(p6.formula, 'M6-N6-O6');

  const attPresent = wsAtt.getCell('AI6').value as ExcelJS.CellFormulaValue;
  assert.equal(attPresent.formula, 'COUNTIF(D6:AH6,"P*")');
  const attHalf = wsAtt.getCell('AJ6').value as ExcelJS.CellFormulaValue;
  assert.equal(attHalf.formula, 'COUNTIF(D6:AH6,"HD*")');
  const attOt = wsAtt.getCell('AK6').value as ExcelJS.CellFormulaValue;
  assert.match(attOt.formula, /^SUM\(D\d+:AH\d+\)$/);

  // 2. Worker Monthly Workbook (2 linked tabs)
  const workerBuf = await buildWorkerMonthlyWorkbookBuffer(
    daily,
    settled,
    '2026-12',
    DEFAULT_SETTINGS
  );
  const workerWb = new ExcelJS.Workbook();
  await workerWb.xlsx.load(workerBuf as unknown as Parameters<typeof workerWb.xlsx.load>[0]);
  assert.deepEqual(
    workerWb.worksheets.map((w) => w.name),
    ['MONTHLY SHEET', 'PAYOUTS & ADVANCES']
  );

  const wsMonthly = workerWb.getWorksheet('MONTHLY SHEET')!;
  const day1Wage = wsMonthly.getCell('F9').value as ExcelJS.CellFormulaValue;
  assert.equal(day1Wage.formula, 'D9*$E$4');
  const day1Ot = wsMonthly.getCell('G9').value as ExcelJS.CellFormulaValue;
  assert.equal(day1Ot.formula, 'E9*$G$4');
  const day1Tot = wsMonthly.getCell('H9').value as ExcelJS.CellFormulaValue;
  assert.equal(day1Tot.formula, 'F9+G9');
  assert.equal(wsMonthly.getCell('J9').value, 'PAID');

  // 3. Partial Salary Slip Workbook (1 formatted sheet with live formulas)
  const slipBuf = await buildSalarySlipWorkbookBuffer({
    worker: daily,
    monthKey: '2026-12',
    selectedDates: ['2026-12-01', '2026-12-02', '2026-12-05'],
    attendanceMap: settled.attendance,
    advanceDeducted: 500,
    mode: 'UPI',
    note: 'First 3 days settled',
    isDraft: false,
    remainingBalanceAfterSlip: 12500,
    settings: DEFAULT_SETTINGS,
    allowAlreadyPaid: true,
  });
  const slipWb = new ExcelJS.Workbook();
  await slipWb.xlsx.load(slipBuf as unknown as Parameters<typeof slipWb.xlsx.load>[0]);
  assert.deepEqual(
    slipWb.worksheets.map((w) => w.name),
    ['SALARY SLIP']
  );
  const wsSlip = slipWb.getWorksheet('SALARY SLIP')!;
  const slipRow1Wage = wsSlip.getCell('F11').value as ExcelJS.CellFormulaValue;
  assert.equal(slipRow1Wage.formula, 'D11*$F$7');
  const slipTotGross = wsSlip.getCell('H14').value as ExcelJS.CellFormulaValue;
  assert.equal(slipTotGross.formula, 'SUM(H11:H13)');
  const slipNet = wsSlip.getCell('H18').value as ExcelJS.CellFormulaValue;
  assert.equal(slipNet.formula, 'H16-H17');
});
