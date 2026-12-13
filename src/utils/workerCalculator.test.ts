import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAllWorkersMonthlyTotals,
  computeWorkerMonthlySummary,
  defaultOtRateForWorker,
  formatDateDDMMYYYY,
  getDaysInMonth,
  getMonthCalendarGrid,
  makeAttendanceKey,
  maskAadhaar,
  shiftIsoDate,
} from './workerCalculator.ts';
import {
  createSampleWorkforceData,
  validateImportedWorkforceJson,
} from './workerStorage.ts';
import type {
  AdvanceRecord,
  AttendanceRecord,
  PaymentSettlement,
  WorkerProfile,
} from '../types/workers.ts';

function approxEqual(actual: number, expected: number, eps = 1e-4) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

test('defaultOtRateForWorker computes daily/8 and monthly/240 rounded cleanly', () => {
  assert.equal(defaultOtRateForWorker('DAILY_WAGE', 1000, 0), 125);
  assert.equal(defaultOtRateForWorker('DAILY_WAGE', 950, 0), 119);
  assert.equal(defaultOtRateForWorker('MONTHLY_SALARY', 0, 28000), 117);
  assert.equal(defaultOtRateForWorker('MONTHLY_SALARY', 0, 24000), 100);
});

test('date helpers format DD/MM/YYYY, step days across month boundaries, and build valid calendar grids', () => {
  assert.equal(formatDateDDMMYYYY('2026-12-12'), '12/12/2026');
  assert.equal(shiftIsoDate('2026-12-01', -1), '2026-11-30');
  assert.equal(shiftIsoDate('2026-12-31', 1), '2027-01-01');
  assert.equal(getDaysInMonth(2024, 2), 29);
  assert.equal(getDaysInMonth(2026, 2), 28);
  assert.equal(getDaysInMonth(2026, 12), 31);

  const grid = getMonthCalendarGrid(2026, 12);
  assert.equal(grid.length % 7, 0);
  const actualDays = grid.filter((c) => c.isoDate !== null);
  assert.equal(actualDays.length, 31);
  assert.equal(actualDays[0].isoDate, '2026-12-01');
  assert.equal(actualDays[30].isoDate, '2026-12-31');

  assert.equal(maskAadhaar('482190347712'), 'XXXX-XXXX-7712');
});

test('DAILY_WAGE worker summary calculates P, HD, A, OT, advances, settlements, and unpaid dates accurately', () => {
  const worker: WorkerProfile = {
    id: 'w1',
    name: 'Srikant',
    designation: 'Carpenter',
    payType: 'DAILY_WAGE',
    dailyWageRate: 1000,
    monthlySalary: 0,
    otHourlyRate: 125,
    phone: '',
    birthday: '',
    aadhaarNo: '',
    bankAccountNo: '',
    ifscOrUpi: '',
    joiningDate: '2026-01-01',
    active: true,
  };

  const attendance: Record<string, AttendanceRecord> = {
    [makeAttendanceKey('w1', '2026-12-01')]: {
      workerId: 'w1',
      date: '2026-12-01',
      status: 'P',
      otHours: 2,
      paidBatchId: 'settle-1',
    },
    [makeAttendanceKey('w1', '2026-12-02')]: {
      workerId: 'w1',
      date: '2026-12-02',
      status: 'P',
      otHours: 1.5,
    },
    [makeAttendanceKey('w1', '2026-12-03')]: {
      workerId: 'w1',
      date: '2026-12-03',
      status: 'HD',
      otHours: 1,
    },
    [makeAttendanceKey('w1', '2026-12-04')]: {
      workerId: 'w1',
      date: '2026-12-04',
      status: 'A',
      otHours: 0,
    },
    // Different month should be excluded
    [makeAttendanceKey('w1', '2026-11-30')]: {
      workerId: 'w1',
      date: '2026-11-30',
      status: 'P',
      otHours: 4,
    },
  };

  const advances: AdvanceRecord[] = [
    { id: 'a1', workerId: 'w1', date: '2026-12-02', amount: 1000, mode: 'Cash', note: 'Adv' },
    { id: 'a2', workerId: 'w1', date: '2026-11-28', amount: 9999, mode: 'Cash', note: 'Prev mo' },
  ];

  const settlements: PaymentSettlement[] = [
    {
      id: 'settle-1',
      workerId: 'w1',
      monthKey: '2026-12',
      createdAt: '2026-12-02T00:00:00Z',
      paidDates: ['2026-12-01'],
      daysPaid: 1,
      otHoursPaid: 2,
      wageAmount: 1000,
      otAmount: 250,
      advanceDeducted: 0,
      netPaid: 1250,
      mode: 'UPI',
    },
  ];

  const summary = computeWorkerMonthlySummary(
    worker,
    '2026-12',
    attendance,
    advances,
    settlements
  );

  assert.equal(summary.presentCount, 2);
  assert.equal(summary.halfDayCount, 1);
  assert.equal(summary.absentCount, 1);
  assert.equal(summary.effectiveDays, 2.5);
  assert.equal(summary.totalOtHours, 4.5);
  approxEqual(summary.wageEarned, 2500);
  approxEqual(summary.otEarned, 4.5 * 125); // 562.5
  approxEqual(summary.grossEarned, 3062.5);
  approxEqual(summary.totalAdvance, 1000);
  approxEqual(summary.alreadyPaid, 1250);
  approxEqual(summary.netPayable, 3062.5 - 1000 - 1250); // 812.5
  assert.equal(summary.paidDatesCount, 1);
  assert.equal(summary.unpaidDates.length, 2); // Dec 2 & Dec 3
});

test('MONTHLY_SALARY worker supports both pro-rata attendance and fixed-unless-absent rules', () => {
  const baseWorker: WorkerProfile = {
    id: 'w-sal',
    name: 'Mahesh',
    designation: 'Supervisor',
    payType: 'MONTHLY_SALARY',
    dailyWageRate: 0,
    monthlySalary: 31000, // clean ₹1000/day in 31-day December
    otHourlyRate: 150,
    fixedMonthlySalaryUnlessAbsent: false,
    phone: '',
    birthday: '',
    aadhaarNo: '',
    bankAccountNo: '',
    ifscOrUpi: '',
    joiningDate: '2026-01-01',
    active: true,
  };

  const attendance: Record<string, AttendanceRecord> = {
    [makeAttendanceKey('w-sal', '2026-12-01')]: { workerId: 'w-sal', date: '2026-12-01', status: 'P', otHours: 2 },
    [makeAttendanceKey('w-sal', '2026-12-02')]: { workerId: 'w-sal', date: '2026-12-02', status: 'HD', otHours: 0 },
    [makeAttendanceKey('w-sal', '2026-12-03')]: { workerId: 'w-sal', date: '2026-12-03', status: 'A', otHours: 0 },
  };

  // Standard: effectiveDays (1.5) * 1000 = 1500 + OT 300 = 1800
  const standard = computeWorkerMonthlySummary(baseWorker, '2026-12', attendance, [], []);
  approxEqual(standard.perDayRate, 1000);
  approxEqual(standard.wageEarned, 1500);
  approxEqual(standard.otEarned, 300);
  approxEqual(standard.grossEarned, 1800);

  // Fixed full month unless Absent/HD deducted: 31000 - (1 A + 0.5 HD)*1000 = 29500 + 300 = 29800
  const fixed = computeWorkerMonthlySummary(
    { ...baseWorker, fixedMonthlySalaryUnlessAbsent: true },
    '2026-12',
    attendance,
    [],
    []
  );
  approxEqual(fixed.wageEarned, 29500);
  approxEqual(fixed.grossEarned, 29800);
});

test('createSampleWorkforceData seeds 4 requested workers with 10+ attendance days and exact advances', () => {
  const sample = createSampleWorkforceData(new Date('2026-12-12T10:00:00'));
  assert.equal(sample.workers.length, 4);

  const byName = new Map(sample.workers.map((w) => [w.name, w]));
  assert.equal(byName.get('Srikant')?.dailyWageRate, 1000);
  assert.equal(byName.get('Srikant')?.otHourlyRate, 125);
  assert.equal(byName.get('Ramesh')?.dailyWageRate, 950);
  assert.equal(byName.get('Ramesh')?.otHourlyRate, 120);
  assert.equal(byName.get('Sunil')?.dailyWageRate, 650);
  assert.equal(byName.get('Sunil')?.otHourlyRate, 85);
  assert.equal(byName.get('Mahesh')?.payType, 'MONTHLY_SALARY');
  assert.equal(byName.get('Mahesh')?.monthlySalary, 28000);
  assert.equal(byName.get('Mahesh')?.otHourlyRate, 150);

  const summaries = sample.workers.map((w) =>
    computeWorkerMonthlySummary(w, '2026-12', sample.attendance, sample.advances, sample.settlements)
  );
  const sByName = new Map(summaries.map((s, i) => [sample.workers[i].name, s]));
  assert.equal(sByName.get('Srikant')?.totalAdvance, 5000);
  assert.equal(sByName.get('Ramesh')?.totalAdvance, 2000);
  assert.equal(sByName.get('Sunil')?.totalAdvance, 1500);
  assert.equal(sByName.get('Mahesh')?.totalAdvance, 3000);

  // Each worker has >= 10 marked days in the month
  for (const s of summaries) {
    assert.ok(s.presentCount + s.halfDayCount + s.absentCount >= 10);
  }

  const totals = computeAllWorkersMonthlyTotals(summaries);
  assert.equal(totals.workerCount, 4);
  assert.equal(totals.totalAdvance, 11500);

  // Round-trip JSON backup validation
  const validated = validateImportedWorkforceJson(JSON.stringify(sample));
  assert.equal(validated.workers.length, 4);
  assert.throws(() => validateImportedWorkforceJson('not-json'), /Invalid JSON/);
  assert.throws(() => validateImportedWorkforceJson('{}'), /missing the "workers" list/);
});
