import { useEffect, useMemo } from 'react';
import type { ProjectSettings } from '../../types/billing.ts';
import type {
  PaymentMode,
  WorkerProfile,
  WorkforceData,
} from '../../types/workers.ts';
import {
  computeDashboardMetrics,
  computeSelectionSlipBreakdown,
  computeWorkerMonthlySummary,
  formatDateDDMMYYYY,
  formatDateRangeLabel,
  formatMonthLabel,
  formatRupeesCompact,
  getDaysInMonth,
  getMonthCalendarGrid,
  makeAttendanceKey,
  parseMonthKey,
} from '../../utils/workerCalculator.ts';
import { numberToIndianWords } from '../../utils/indianWords.ts';

export type WorkerPdfJob =
  | {
      kind: 'dashboard';
      monthKey: string;
      includeArchived?: boolean;
    }
  | {
      kind: 'attendance';
      monthKey: string;
      includeArchived?: boolean;
    }
  | {
      kind: 'worker_monthly';
      worker: WorkerProfile;
      monthKey: string;
    }
  | {
      kind: 'salary_slip';
      worker: WorkerProfile;
      monthKey: string;
      selectedDates: string[];
      advanceDeducted: number;
      mode: PaymentMode;
      note?: string;
      isDraft?: boolean;
      remainingBalanceAfterSlip: number;
      allowAlreadyPaid?: boolean;
      batchLabel?: string;
    };

interface WorkerPdfReportsProps {
  job: WorkerPdfJob | null;
  data: WorkforceData;
  settings: ProjectSettings;
  onComplete: () => void;
}

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function CompanyLetterhead({
  settings,
  docTitle,
  docSubtitle,
}: {
  settings: ProjectSettings;
  docTitle: string;
  docSubtitle: string;
}) {
  return (
    <div className="mb-4 border-b-2 border-[#0F294A] pb-3 text-black">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-extrabold tracking-tight text-[#0F294A] uppercase">
            {settings.contractorName || 'AIRAVATA BUILDERS & CONTRACTORS'}
          </h1>
          {settings.contractorAddress && (
            <p className="mt-0.5 text-[10px] text-slate-700">{settings.contractorAddress}</p>
          )}
          <p className="mt-0.5 text-[10px] text-slate-700">
            {settings.contractorGstin ? `GSTIN: ${settings.contractorGstin}` : ''}
            {settings.contractorGstin && settings.contractorPan ? '  |  ' : ''}
            {settings.contractorPan ? `PAN: ${settings.contractorPan}` : ''}
            {settings.projectName ? `  |  Project: ${settings.projectName}` : ''}
          </p>
        </div>
        <div className="text-right shrink-0">
          <div className="inline-block bg-[#0F294A] px-2.5 py-1 text-[11px] font-bold tracking-wide text-white uppercase">
            {docTitle}
          </div>
          <div className="mt-1 text-[11px] font-semibold text-slate-800">{docSubtitle}</div>
          <div className="text-[9.5px] text-slate-600">
            Printed: {formatDateDDMMYYYY(new Date().toISOString().slice(0, 10))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function WorkerPdfReports({
  job,
  data,
  settings,
  onComplete,
}: WorkerPdfReportsProps) {
  const orientation: 'landscape' | 'portrait' =
    job && (job.kind === 'dashboard' || job.kind === 'attendance')
      ? 'landscape'
      : 'portrait';

  useEffect(() => {
    if (!job) return;

    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-worker-pdf-page', 'true');
    styleEl.textContent = `@page { size: A4 ${orientation}; margin: 10mm; }`;
    document.head.appendChild(styleEl);
    document.body.classList.add('printing-worker-pdf');

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      document.body.classList.remove('printing-worker-pdf');
      styleEl.remove();
      onComplete();
    };

    const onAfterPrint = () => {
      cleanup();
    };

    window.addEventListener('afterprint', onAfterPrint);
    const rafTimer = window.setTimeout(() => {
      window.print();
    }, 120);

    // Safety fallback in case browser blocks print dialog or skips afterprint
    const fallbackTimer = window.setTimeout(() => {
      cleanup();
    }, 60000);

    return () => {
      window.clearTimeout(rafTimer);
      window.clearTimeout(fallbackTimer);
      window.removeEventListener('afterprint', onAfterPrint);
      if (!cleaned) {
        document.body.classList.remove('printing-worker-pdf');
        styleEl.remove();
      }
    };
  }, [job, orientation, onComplete]);

  const dashboardMetrics = useMemo(() => {
    if (!job || (job.kind !== 'dashboard' && job.kind !== 'attendance')) return null;
    const workers = data.workers.filter((w) => job.includeArchived || w.active);
    return computeDashboardMetrics(
      workers,
      job.monthKey,
      data.attendance,
      data.advances,
      data.settlements
    );
  }, [job, data]);

  const workerMonthlySummary = useMemo(() => {
    if (!job || job.kind !== 'worker_monthly') return null;
    return computeWorkerMonthlySummary(
      job.worker,
      job.monthKey,
      data.attendance,
      data.advances,
      data.settlements
    );
  }, [job, data]);

  const slipBreakdown = useMemo(() => {
    if (!job || job.kind !== 'salary_slip') return null;
    return computeSelectionSlipBreakdown(
      job.worker,
      job.monthKey,
      job.selectedDates,
      data.attendance,
      job.advanceDeducted,
      { allowAlreadyPaid: Boolean(job.allowAlreadyPaid) }
    );
  }, [job, data.attendance]);

  if (!job) return null;

  const signatoryText = settings.signatory || 'For Ashok Chavan';

  return (
    <div
      className="worker-pdf-print-root hidden bg-white text-black"
      data-testid="worker-pdf-print-root"
    >
      {/* ================================================================== */}
      {/* 1. DASHBOARD SUMMARY PDF (A4 LANDSCAPE)                            */}
      {/* ================================================================== */}
      {job.kind === 'dashboard' && dashboardMetrics && (
        <div className="p-2 text-black">
          <CompanyLetterhead
            settings={settings}
            docTitle="Monthly Payroll Summary"
            docSubtitle={formatMonthLabel(job.monthKey)}
          />

          {/* KPI Strip */}
          <div className="mb-4 grid grid-cols-5 gap-2">
            <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
              <div className="text-[9.5px] font-semibold text-slate-600">Daily Wages Paid</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                ₹{formatRupeesCompact(dashboardMetrics.totalDailyWagesPaid)}
              </div>
            </div>
            <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
              <div className="text-[9.5px] font-semibold text-slate-600">Monthly Salary Paid</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                ₹{formatRupeesCompact(dashboardMetrics.totalMonthlySalaryPaid)}
              </div>
            </div>
            <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
              <div className="text-[9.5px] font-semibold text-slate-600">Total Advance Paid</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-purple-800">
                ₹{formatRupeesCompact(dashboardMetrics.totalAdvancePaid)}
              </div>
            </div>
            <div className="rounded border border-emerald-400 bg-emerald-50 p-2.5">
              <div className="text-[9.5px] font-semibold text-emerald-900">Net Payable Balance</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-emerald-900">
                ₹{formatRupeesCompact(dashboardMetrics.totalPayable)}
              </div>
            </div>
            <div className="rounded border border-slate-300 bg-slate-100 p-2.5">
              <div className="text-[9.5px] font-semibold text-slate-700">Grand Gross Earned</div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-950">
                ₹{formatRupeesCompact(dashboardMetrics.grandGrossEarned)}
              </div>
              <div className="text-[9px] text-slate-600">
                Paid/Adv: {dashboardMetrics.paidPercent}% | Unpaid: {dashboardMetrics.unpaidPercent}%
              </div>
            </div>
          </div>

          {/* Master Payroll Table */}
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="bg-[#0F294A] text-white">
                <th className="border border-slate-400 px-2 py-1.5 text-center">Sr</th>
                <th className="border border-slate-400 px-2 py-1.5 text-left">Worker Name</th>
                <th className="border border-slate-400 px-2 py-1.5 text-left">Designation</th>
                <th className="border border-slate-400 px-2 py-1.5 text-left">Pay Type & Rate</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">Eff. Days</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">O/T Hrs</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">Basic (₹)</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">O/T (₹)</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">Gross (₹)</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">Advance (₹)</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">Paid (₹)</th>
                <th className="border border-slate-400 px-2 py-1.5 text-right">Net Payable (₹)</th>
              </tr>
            </thead>
            <tbody>
              {dashboardMetrics.rows.map(({ worker, summary }, idx) => (
                <tr key={worker.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                  <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 font-semibold text-black">
                    {worker.name}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-slate-800">
                    {worker.designation}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 font-mono text-slate-800">
                    {worker.payType === 'MONTHLY_SALARY'
                      ? `Monthly ₹${formatRupeesCompact(worker.monthlySalary)}`
                      : `Daily ₹${formatRupeesCompact(worker.dailyWageRate)}`}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {summary.effectiveDays}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {summary.totalOtHours}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {formatRupeesCompact(summary.wageEarned)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {formatRupeesCompact(summary.otEarned)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold">
                    {formatRupeesCompact(summary.grossEarned)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {formatRupeesCompact(summary.totalAdvance)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {formatRupeesCompact(summary.alreadyPaid)}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono font-bold">
                    {formatRupeesCompact(summary.netPayable)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-200 font-bold text-black">
                <td colSpan={4} className="border border-slate-400 px-2 py-1.5 text-right">
                  GRAND TOTAL ({dashboardMetrics.rows.length} Workers)
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {dashboardMetrics.totalEffectiveDays}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {dashboardMetrics.totalOtHours}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {formatRupeesCompact(dashboardMetrics.totalWageEarned)}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {formatRupeesCompact(dashboardMetrics.totalOtEarned)}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {formatRupeesCompact(dashboardMetrics.grandGrossEarned)}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {formatRupeesCompact(dashboardMetrics.totalAdvancePaid)}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {formatRupeesCompact(dashboardMetrics.totalAlreadyPaid)}
                </td>
                <td className="border border-slate-400 px-2 py-1.5 text-right font-mono">
                  {formatRupeesCompact(dashboardMetrics.totalPayable)}
                </td>
              </tr>
            </tfoot>
          </table>

          <div className="print-avoid-break mt-6 flex items-end justify-between text-[10px]">
            <div className="text-slate-700">
              <div>
                Net Balance Payable in Words:{' '}
                <strong className="text-black">
                  {numberToIndianWords(Math.max(0, dashboardMetrics.totalPayable))}
                </strong>
              </div>
              {dashboardMetrics.allTimePriorCarryForward !== 0 && (
                <div className="mt-0.5">
                  Prior Months Pending Carry-Forward: ₹
                  {formatRupeesCompact(dashboardMetrics.allTimePriorCarryForward)}
                </div>
              )}
            </div>
            <div className="w-56 border-t border-slate-600 pt-1.5 text-center font-bold text-black">
              Authorised Signatory — {signatoryText}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* 2. MONTHLY ATTENDANCE MUSTER ROLL PDF (A4 LANDSCAPE)               */}
      {/* ================================================================== */}
      {job.kind === 'attendance' && dashboardMetrics && (() => {
        const { year, month } = parseMonthKey(job.monthKey);
        const daysInMonth = getDaysInMonth(year, month);
        const dayNums = Array.from({ length: daysInMonth }, (_, i) => i + 1);
        return (
          <div className="p-1 text-black">
            <CompanyLetterhead
              settings={settings}
              docTitle="Monthly Attendance Muster Roll"
              docSubtitle={`${formatMonthLabel(job.monthKey)} (${daysInMonth} Days)`}
            />

            <table className="w-full border-collapse text-[8.5px]">
              <thead>
                <tr className="bg-[#0F294A] text-white">
                  <th className="border border-slate-400 px-1 py-1 text-center">Sr</th>
                  <th className="border border-slate-400 px-1.5 py-1 text-left">Worker Name</th>
                  <th className="border border-slate-400 px-1 py-1 text-left">Role</th>
                  {dayNums.map((d) => (
                    <th key={d} className="border border-slate-400 px-0.5 py-1 text-center font-mono">
                      {d}
                    </th>
                  ))}
                  <th className="border border-slate-400 px-1 py-1 text-center">P</th>
                  <th className="border border-slate-400 px-1 py-1 text-center">HD</th>
                  <th className="border border-slate-400 px-1 py-1 text-center">Eff</th>
                  <th className="border border-slate-400 px-1 py-1 text-center">OT</th>
                </tr>
              </thead>
              <tbody>
                {dashboardMetrics.rows.map(({ worker, summary }, idx) => (
                  <tr key={worker.id} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                    <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                      {idx + 1}
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1 font-semibold whitespace-nowrap">
                      {worker.name}
                    </td>
                    <td className="border border-slate-300 px-1 py-1 whitespace-nowrap text-slate-700">
                      {worker.designation}
                    </td>
                    {dayNums.map((d) => {
                      const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                      const rec = data.attendance[makeAttendanceKey(worker.id, iso)];
                      const ot = rec && (rec.status === 'P' || rec.status === 'HD') && rec.otHours > 0 ? rec.otHours : 0;
                      const label =
                        !rec || rec.status === 'NONE'
                          ? ''
                          : ot > 0
                            ? `${rec.status}+${ot}`
                            : rec.status;
                      const cellTone =
                        rec?.status === 'P'
                          ? ot > 0
                            ? 'bg-amber-100 text-amber-900 font-bold'
                            : 'bg-emerald-100 text-emerald-900 font-bold'
                          : rec?.status === 'HD'
                            ? 'bg-blue-100 text-blue-900 font-bold'
                            : rec?.status === 'A'
                              ? 'bg-red-100 text-red-900 font-bold'
                              : '';
                      return (
                        <td
                          key={d}
                          className={`border border-slate-300 px-0.5 py-1 text-center font-mono ${cellTone}`}
                        >
                          {label}
                        </td>
                      );
                    })}
                    <td className="border border-slate-300 px-1 py-1 text-center font-mono font-bold">
                      {summary.presentCount}
                    </td>
                    <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                      {summary.halfDayCount}
                    </td>
                    <td className="border border-slate-300 px-1 py-1 text-center font-mono font-bold">
                      {summary.effectiveDays}
                    </td>
                    <td className="border border-slate-300 px-1 py-1 text-center font-mono">
                      {summary.totalOtHours}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="print-avoid-break mt-5 flex items-end justify-between text-[9.5px] text-slate-700">
              <div>
                Legend: <strong>P</strong> = Present · <strong>P+X</strong> = Present + OT hrs ·{' '}
                <strong>HD</strong> = Half Day · <strong>A</strong> = Absent
              </div>
              <div className="w-56 border-t border-slate-600 pt-1.5 text-center font-bold text-black">
                Site In-Charge / {signatoryText}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================================================================== */}
      {/* 3. WORKER MONTHLY REPORT PDF (A4 PORTRAIT)                         */}
      {/* ================================================================== */}
      {job.kind === 'worker_monthly' && workerMonthlySummary && (() => {
        const { year, month } = parseMonthKey(job.monthKey);
        const grid = getMonthCalendarGrid(year, month);
        return (
          <div className="p-2 text-black">
            <CompanyLetterhead
              settings={settings}
              docTitle="Worker Monthly Statement"
              docSubtitle={formatMonthLabel(job.monthKey)}
            />

            {/* Profile Summary Box */}
            <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded border border-slate-300 bg-slate-50 p-3 text-[10.5px]">
              <div>
                <span className="text-slate-600">Worker Name:</span>{' '}
                <strong className="text-black">{job.worker.name}</strong>
              </div>
              <div>
                <span className="text-slate-600">Designation:</span>{' '}
                <strong>{job.worker.designation}</strong>
              </div>
              <div>
                <span className="text-slate-600">Pay Structure:</span>{' '}
                <strong className="font-mono">
                  {job.worker.payType === 'MONTHLY_SALARY'
                    ? `Monthly ₹${formatRupeesCompact(job.worker.monthlySalary)}/mo`
                    : `Daily ₹${formatRupeesCompact(job.worker.dailyWageRate)}/day`}
                </strong>
              </div>
              <div>
                <span className="text-slate-600">O/T Hourly Rate:</span>{' '}
                <strong className="font-mono">₹{formatRupeesCompact(job.worker.otHourlyRate)}/hr</strong>
              </div>
              <div>
                <span className="text-slate-600">Phone:</span>{' '}
                <span className="font-mono">{job.worker.phone || '—'}</span>
              </div>
              <div>
                <span className="text-slate-600">Bank / UPI:</span>{' '}
                <span className="font-mono">
                  {[job.worker.bankAccountNo, job.worker.ifscOrUpi].filter(Boolean).join(' / ') || '—'}
                </span>
              </div>
            </div>

            {/* Color-Coded Visual Calendar */}
            <div className="print-avoid-break mb-4">
              <h2 className="mb-1.5 text-xs font-bold text-[#0F294A] uppercase">
                Monthly Attendance Calendar — {formatMonthLabel(job.monthKey)}
              </h2>
              <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-bold text-slate-600">
                {WEEKDAY_HEADERS.map((wd) => (
                  <div key={wd} className="border border-slate-300 bg-slate-100 py-1">
                    {wd}
                  </div>
                ))}
                {grid.map((cell, idx) => {
                  if (!cell.isoDate) {
                    return <div key={idx} className="h-11 border border-slate-200 bg-slate-50/40" />;
                  }
                  const rec = data.attendance[makeAttendanceKey(job.worker.id, cell.isoDate)];
                  const ot = rec && (rec.status === 'P' || rec.status === 'HD') && rec.otHours > 0 ? rec.otHours : 0;
                  const tone =
                    rec?.status === 'P'
                      ? ot > 0
                        ? 'bg-amber-100 border-amber-400 text-amber-950'
                        : 'bg-emerald-100 border-emerald-400 text-emerald-950'
                      : rec?.status === 'HD'
                        ? 'bg-blue-100 border-blue-400 text-blue-950'
                        : rec?.status === 'A'
                          ? 'bg-red-100 border-red-400 text-red-950'
                          : 'bg-white border-slate-200 text-slate-500';
                  return (
                    <div
                      key={cell.isoDate}
                      className={`flex h-11 flex-col items-center justify-between border p-1 ${tone}`}
                    >
                      <div className="flex w-full items-center justify-between text-[8.5px] font-mono">
                        <span>{cell.dayNumber}</span>
                        {rec?.paidBatchId && (
                          <span className="text-[7px] font-bold text-emerald-800">PAID</span>
                        )}
                      </div>
                      <div className="font-mono text-[9.5px] font-bold">
                        {rec && rec.status !== 'NONE'
                          ? ot > 0
                            ? `${rec.status}+${ot}h`
                            : rec.status
                          : '—'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Financial Summary */}
            <div className="print-avoid-break mb-4 grid grid-cols-2 gap-4">
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-[#0F294A] text-white">
                    <th colSpan={2} className="border border-slate-400 px-2.5 py-1.5 text-left">
                      Earnings & Deductions Summary
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="border border-slate-300 px-2.5 py-1">
                      Attendance ({workerMonthlySummary.presentCount} P, {workerMonthlySummary.halfDayCount} HD)
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1 text-right font-mono font-semibold">
                      {workerMonthlySummary.effectiveDays} Eff. Days
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-2.5 py-1">Basic Wages / Salary</td>
                    <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">
                      ₹{formatRupeesCompact(workerMonthlySummary.wageEarned)}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-2.5 py-1">
                      Overtime ({workerMonthlySummary.totalOtHours} hrs)
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">
                      ₹{formatRupeesCompact(workerMonthlySummary.otEarned)}
                    </td>
                  </tr>
                  <tr className="bg-slate-100 font-bold">
                    <td className="border border-slate-300 px-2.5 py-1">Gross Earned</td>
                    <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">
                      ₹{formatRupeesCompact(workerMonthlySummary.grossEarned)}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-2.5 py-1">Less: Advances Paid</td>
                    <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">
                      - ₹{formatRupeesCompact(workerMonthlySummary.totalAdvance)}
                    </td>
                  </tr>
                  <tr>
                    <td className="border border-slate-300 px-2.5 py-1">Less: Settled Payout Slips</td>
                    <td className="border border-slate-300 px-2.5 py-1 text-right font-mono">
                      - ₹{formatRupeesCompact(workerMonthlySummary.alreadyPaid)}
                    </td>
                  </tr>
                  <tr className="bg-emerald-50 font-extrabold text-emerald-950">
                    <td className="border border-slate-400 px-2.5 py-1.5">NET BALANCE PAYABLE</td>
                    <td className="border border-slate-400 px-2.5 py-1.5 text-right font-mono">
                      ₹{formatRupeesCompact(workerMonthlySummary.netPayable)}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Advances & Settlements Log */}
              <div>
                <table className="w-full border-collapse text-[9.5px]">
                  <thead>
                    <tr className="bg-slate-800 text-white">
                      <th className="border border-slate-400 px-2 py-1.5 text-left">Date</th>
                      <th className="border border-slate-400 px-2 py-1.5 text-left">Type / Mode</th>
                      <th className="border border-slate-400 px-2 py-1.5 text-right">Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workerMonthlySummary.monthAdvances.length === 0 &&
                    workerMonthlySummary.monthSettlements.length === 0 ? (
                      <tr>
                        <td
                          colSpan={3}
                          className="border border-slate-300 px-2 py-3 text-center text-slate-500"
                        >
                          No advances or settled batches recorded this month.
                        </td>
                      </tr>
                    ) : (
                      <>
                        {workerMonthlySummary.monthAdvances.map((adv) => (
                          <tr key={adv.id}>
                            <td className="border border-slate-300 px-2 py-1 font-mono">
                              {formatDateDDMMYYYY(adv.date)}
                            </td>
                            <td className="border border-slate-300 px-2 py-1">
                              Advance ({adv.mode}) {adv.note ? `· ${adv.note}` : ''}
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold">
                              ₹{formatRupeesCompact(adv.amount)}
                            </td>
                          </tr>
                        ))}
                        {workerMonthlySummary.monthSettlements.map((st, idx) => (
                          <tr key={st.id} className="bg-sky-50/60">
                            <td className="border border-slate-300 px-2 py-1 font-mono">
                              {formatDateDDMMYYYY(st.createdAt.slice(0, 10))}
                            </td>
                            <td className="border border-slate-300 px-2 py-1">
                              Batch #{idx + 1} ({st.daysPaid}d, {st.mode})
                            </td>
                            <td className="border border-slate-300 px-2 py-1 text-right font-mono font-semibold">
                              ₹{formatRupeesCompact(st.netPaid)}
                            </td>
                          </tr>
                        ))}
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="print-avoid-break mt-10 grid grid-cols-2 gap-12 text-[10px]">
              <div className="border-t border-slate-600 pt-1.5 text-center font-semibold">
                Worker Signature / Thumb Impression
              </div>
              <div className="border-t border-slate-600 pt-1.5 text-center font-bold">
                Authorised Signatory — {signatoryText}
              </div>
            </div>
          </div>
        );
      })()}

      {/* ================================================================== */}
      {/* 4. CORPORATE SALARY / WAGE SLIP PDF (A4 PORTRAIT)                  */}
      {/* ================================================================== */}
      {job.kind === 'salary_slip' && slipBreakdown && (
        <div className="p-2 text-black">
          <CompanyLetterhead
            settings={settings}
            docTitle={job.isDraft ? 'Draft Salary / Wage Slip' : 'Salary / Wage Payout Slip'}
            docSubtitle={`${formatMonthLabel(job.monthKey)}${job.batchLabel ? ` · ${job.batchLabel}` : ''}`}
          />

          {/* Worker Details Grid */}
          <div className="mb-4 grid grid-cols-2 gap-x-6 gap-y-1.5 rounded border border-slate-300 bg-slate-50 p-3 text-[10.5px]">
            <div>
              <span className="text-slate-600">Worker Name:</span>{' '}
              <strong className="text-black">{job.worker.name}</strong>
            </div>
            <div>
              <span className="text-slate-600">Designation:</span>{' '}
              <strong>{job.worker.designation}</strong>
            </div>
            <div>
              <span className="text-slate-600">Phone:</span>{' '}
              <span className="font-mono">{job.worker.phone || '—'}</span>
            </div>
            <div>
              <span className="text-slate-600">Account / UPI:</span>{' '}
              <span className="font-mono">
                {[job.worker.bankAccountNo, job.worker.ifscOrUpi].filter(Boolean).join(' / ') || '—'}
              </span>
            </div>
            <div>
              <span className="text-slate-600">Paid Dates Covered:</span>{' '}
              <strong className="font-mono">{formatDateRangeLabel(slipBreakdown.selectedDates)}</strong>
            </div>
            <div>
              <span className="text-slate-600">Payment Mode:</span>{' '}
              <strong>{job.mode}</strong>
              {job.isDraft && (
                <span className="ml-2 rounded border border-amber-500 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                  UNSETTLED DRAFT
                </span>
              )}
            </div>
          </div>

          {/* Itemized Payout Summary */}
          <table className="mb-4 w-full border-collapse text-[10.5px]">
            <thead>
              <tr className="bg-[#0F294A] text-white">
                <th className="border border-slate-400 px-3 py-2 text-left">Description</th>
                <th className="border border-slate-400 px-3 py-2 text-right">Qty / Details</th>
                <th className="border border-slate-400 px-3 py-2 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border border-slate-300 px-3 py-1.5 font-medium">
                  Basic Wages / Salary ({slipBreakdown.presentCount} Present, {slipBreakdown.halfDayCount} Half Day)
                </td>
                <td className="border border-slate-300 px-3 py-1.5 text-right font-mono">
                  {slipBreakdown.effectiveDays} Eff. Days
                </td>
                <td className="border border-slate-300 px-3 py-1.5 text-right font-mono font-semibold">
                  ₹{formatRupeesCompact(slipBreakdown.wageAmount)}
                </td>
              </tr>
              <tr>
                <td className="border border-slate-300 px-3 py-1.5 font-medium">
                  Overtime Pay (@ ₹{formatRupeesCompact(job.worker.otHourlyRate)}/hr)
                </td>
                <td className="border border-slate-300 px-3 py-1.5 text-right font-mono">
                  {slipBreakdown.otHours} hrs
                </td>
                <td className="border border-slate-300 px-3 py-1.5 text-right font-mono font-semibold">
                  ₹{formatRupeesCompact(slipBreakdown.otAmount)}
                </td>
              </tr>
              <tr className="bg-slate-100 font-bold">
                <td colSpan={2} className="border border-slate-300 px-3 py-1.5 text-right">
                  Gross Selected Earnings
                </td>
                <td className="border border-slate-300 px-3 py-1.5 text-right font-mono">
                  ₹{formatRupeesCompact(slipBreakdown.grossAmount)}
                </td>
              </tr>
              <tr>
                <td colSpan={2} className="border border-slate-300 px-3 py-1.5 text-right text-purple-900">
                  Less: Advance Deducted on This Slip
                </td>
                <td className="border border-slate-300 px-3 py-1.5 text-right font-mono font-semibold text-purple-900">
                  - ₹{formatRupeesCompact(slipBreakdown.advanceDeducted)}
                </td>
              </tr>
              <tr className="bg-emerald-50 text-xs font-extrabold text-emerald-950">
                <td colSpan={2} className="border border-slate-400 px-3 py-2 text-right">
                  NET PAYOUT THIS SLIP
                </td>
                <td className="border border-slate-400 px-3 py-2 text-right font-mono">
                  ₹{formatRupeesCompact(slipBreakdown.netPaid)}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="mb-4 rounded border border-slate-300 bg-slate-50 px-3 py-2 text-[10px]">
            <div>
              <strong>Amount in Words:</strong>{' '}
              {numberToIndianWords(Math.max(0, slipBreakdown.netPaid))}
            </div>
            <div className="mt-1 flex flex-wrap justify-between gap-2 text-slate-700">
              <span>
                Remaining Unpaid Month Balance (After Slip):{' '}
                <strong className="font-mono text-black">
                  ₹{formatRupeesCompact(job.remainingBalanceAfterSlip)}
                </strong>
              </span>
              {job.note?.trim() && <span>Remarks: {job.note.trim()}</span>}
            </div>
          </div>

          {/* Selected Dates Schedule */}
          <div className="mb-5">
            <h3 className="mb-1.5 text-[10px] font-bold tracking-wide text-[#0F294A] uppercase">
              Dates Included in This Payout ({slipBreakdown.entries.length} Worked Dates)
            </h3>
            <div className="grid grid-cols-3 gap-1.5 text-[9px] font-mono">
              {slipBreakdown.entries.map((entry) => (
                <div
                  key={entry.date}
                  className="flex items-center justify-between rounded border border-slate-200 px-2 py-1"
                >
                  <span>
                    {formatDateDDMMYYYY(entry.date)} ({entry.status}
                    {entry.otHours > 0 ? `+${entry.otHours}h` : ''})
                  </span>
                  <span className="font-semibold">₹{formatRupeesCompact(entry.totalForDay)}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Dual Signature Boxes */}
          <div className="print-avoid-break mt-12 grid grid-cols-2 gap-14 text-[10px]">
            <div className="border-t border-slate-700 pt-2 text-center font-semibold">
              Worker Signature / Thumb Impression
            </div>
            <div className="border-t border-slate-700 pt-2 text-center font-bold">
              Authorised Signatory — {signatoryText}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
