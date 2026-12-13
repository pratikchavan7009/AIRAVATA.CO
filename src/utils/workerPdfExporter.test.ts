import test from 'node:test';
import assert from 'node:assert/strict';
import { createSampleWorkforceData } from './workerStorage.ts';
import {
  applyCreateSettlement,
  computeDashboardMetrics,
  computeWorkerMonthlySummary,
} from './workerCalculator.ts';
import {
  buildAttendanceMusterPdf,
  buildPaymentDashboardPdf,
  buildSalarySlipPdf,
  buildWorkerMonthlyPdf,
  formatPdfRs,
  pdfSafeText,
} from './workerPdfExporter.ts';
import { DEFAULT_SETTINGS } from '../data/sampleData.ts';

function assertValidPdf(doc: ReturnType<typeof buildAttendanceMusterPdf>['doc']) {
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  assert.ok(bytes.byteLength > 1500, `Expected real PDF binary > 1500 bytes, got ${bytes.byteLength}`);
  const header = Buffer.from(bytes.slice(0, 8)).toString('ascii');
  assert.ok(header.startsWith('%PDF-'), `Expected %PDF- header, got: ${header}`);
}

test('formatPdfRs and pdfSafeText strictly avoid Unicode rupee symbol and use en-IN grouping', () => {
  assert.equal(formatPdfRs(12500), 'Rs. 12,500.00');
  assert.equal(formatPdfRs(123456.5), 'Rs. 1,23,456.50');
  assert.equal(formatPdfRs(-2500), '-Rs. 2,500.00');
  assert.equal(formatPdfRs(1000, 0), 'Rs. 1,000');

  const cleaned = pdfSafeText('₹12,500 — Paid · Ashok’s “Site”');
  assert.ok(!cleaned.includes('₹'), 'pdfSafeText must strip Unicode rupee sign');
  assert.ok(cleaned.includes('Rs. 12,500'));
});

test('1. buildAttendanceMusterPdf generates A4 Landscape PDF with exact filename', () => {
  const data = createSampleWorkforceData(new Date('2026-12-12T10:00:00'));
  const { doc, filename } = buildAttendanceMusterPdf(
    data.workers,
    data.attendance,
    '2026-12',
    DEFAULT_SETTINGS
  );

  assert.equal(filename, 'Airavata_Attendance_2026-12.pdf');
  assert.ok(Math.abs(doc.internal.pageSize.getWidth() - 297) < 1, 'Expected A4 Landscape width ~297mm');
  assert.ok(Math.abs(doc.internal.pageSize.getHeight() - 210) < 1, 'Expected A4 Landscape height ~210mm');
  assertValidPdf(doc);
});

test('2. buildPaymentDashboardPdf generates A4 Landscape PDF with KPIs, master table & exact filename', () => {
  const data = createSampleWorkforceData(new Date('2026-12-12T10:00:00'));
  const metrics = computeDashboardMetrics(
    data.workers,
    '2026-12',
    data.attendance,
    data.advances,
    data.settlements
  );
  const { doc, filename } = buildPaymentDashboardPdf(metrics, '2026-12', DEFAULT_SETTINGS);

  assert.equal(filename, 'Airavata_Payment_Dashboard_2026-12.pdf');
  assert.ok(Math.abs(doc.internal.pageSize.getWidth() - 297) < 1);
  assert.ok(Math.abs(doc.internal.pageSize.getHeight() - 210) < 1);
  assertValidPdf(doc);
});

test('3. buildWorkerMonthlyPdf generates A4 Portrait PDF with calendar, advances & settled batches', () => {
  const baseData = createSampleWorkforceData(new Date('2026-12-12T10:00:00'));
  const srikant = baseData.workers[0];
  const before = computeWorkerMonthlySummary(
    srikant,
    '2026-12',
    baseData.attendance,
    baseData.advances,
    baseData.settlements
  );
  const { nextData } = applyCreateSettlement(baseData, {
    workerId: srikant.id,
    monthKey: '2026-12',
    selectedDates: before.unpaidDates.slice(0, 5).map((d) => d.date),
    advanceDeducted: 2500,
    mode: 'UPI',
    note: 'Part payout batch 1',
    createdAt: '2026-12-12T10:00:00.000Z',
  });

  // Test both attendanceMap object and AttendanceRecord[] array input
  const fromMap = buildWorkerMonthlyPdf(
    srikant,
    nextData.attendance,
    nextData.advances,
    nextData.settlements,
    '2026-12',
    DEFAULT_SETTINGS
  );
  assert.equal(fromMap.filename, 'Srikant_Monthly_Report_2026-12.pdf');
  assert.ok(Math.abs(fromMap.doc.internal.pageSize.getWidth() - 210) < 1, 'Expected A4 Portrait width ~210mm');
  assert.ok(Math.abs(fromMap.doc.internal.pageSize.getHeight() - 297) < 1, 'Expected A4 Portrait height ~297mm');
  assertValidPdf(fromMap.doc);

  const fromArray = buildWorkerMonthlyPdf(
    srikant,
    Object.values(nextData.attendance),
    nextData.advances,
    nextData.settlements,
    '2026-12',
    DEFAULT_SETTINGS
  );
  assertValidPdf(fromArray.doc);
});

test('4. buildSalarySlipPdf generates A4 Portrait executive payslip for both Draft and Settled batches', () => {
  const baseData = createSampleWorkforceData(new Date('2026-12-12T10:00:00'));
  const srikant = baseData.workers[0];
  const before = computeWorkerMonthlySummary(
    srikant,
    '2026-12',
    baseData.attendance,
    baseData.advances,
    baseData.settlements
  );
  const firstFive = before.unpaidDates.slice(0, 5).map((d) => d.date);

  // Draft slip
  const draftPdf = buildSalarySlipPdf(
    srikant,
    {
      monthKey: '2026-12',
      selectedDates: firstFive,
      attendanceMap: baseData.attendance,
      advanceDeducted: 0,
      mode: 'Cash',
      note: 'Draft preview with Rs. 0 advance',
      isDraft: true,
      remainingBalanceAfterSlip: 2000,
      createdAt: '2026-12-12T11:00:00.000Z',
    },
    DEFAULT_SETTINGS
  );
  assert.equal(draftPdf.filename, 'Srikant_Salary_Slip_2026-12_2026-12-12.pdf');
  assert.ok(Math.abs(draftPdf.doc.internal.pageSize.getWidth() - 210) < 1);
  assert.ok(Math.abs(draftPdf.doc.internal.pageSize.getHeight() - 297) < 1);
  assertValidPdf(draftPdf.doc);

  // Settled batch slip (passing newly created settlement object directly)
  const { nextData, settlement } = applyCreateSettlement(baseData, {
    workerId: srikant.id,
    monthKey: '2026-12',
    selectedDates: firstFive,
    advanceDeducted: 2500,
    mode: 'UPI',
    note: 'First 5 days settled',
    createdAt: '2026-12-12T12:00:00.000Z',
  });
  assert.ok(settlement);

  const settledPdf = buildSalarySlipPdf(
    srikant,
    {
      ...settlement,
      attendanceMap: nextData.attendance,
      isDraft: false,
      batchLabel: 'Batch #1',
      remainingBalanceAfterSlip: 1500,
      allowAlreadyPaid: true,
    },
    DEFAULT_SETTINGS
  );
  assert.equal(settledPdf.filename, 'Srikant_Salary_Slip_2026-12_2026-12-12.pdf');
  assertValidPdf(settledPdf.doc);
});
