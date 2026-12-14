import type {
  AdvanceRecord,
  AllWorkersMonthlyTotals,
  AttendanceRecord,
  DashboardMetrics,
  PayType,
  PaymentMode,
  PaymentSettlement,
  SelectionSlipBreakdown,
  UnpaidDateEntry,
  WorkerMonthlySummary,
  WorkerProfile,
  WorkforceData,
} from '../types/workers.ts';
import { numberToIndianWords } from './indianWords.ts';
import { getTodayLocalDate, toLocalIsoDate } from './dateUtils.ts';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDate(date: Date): string {
  return toLocalIsoDate(date);
}

export function getTodayIsoDate(now: Date = new Date()): string {
  return getTodayLocalDate(now);
}

export function parseIsoDate(isoDate: string): { year: number; month: number; day: number } {
  const parts = isoDate.split('-').map((p) => Number(p));
  const year = Number.isFinite(parts[0]) && parts[0] > 1900 ? parts[0] : new Date().getFullYear();
  const month = Number.isFinite(parts[1]) && parts[1] >= 1 && parts[1] <= 12 ? parts[1] : 1;
  const day = Number.isFinite(parts[2]) && parts[2] >= 1 && parts[2] <= 31 ? parts[2] : 1;
  return { year, month, day };
}

export function formatDateDDMMYYYY(isoDate: string): string {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const { year, month, day } = parseIsoDate(isoDate);
  const dt = new Date(year, month - 1, day + deltaDays);
  return toIsoDate(dt);
}

export function getMonthKey(isoDate: string): string {
  if (!isoDate || isoDate.length < 7) {
    return getTodayIsoDate().slice(0, 7);
  }
  return isoDate.slice(0, 7);
}

export function parseMonthKey(monthKey: string): { year: number; month: number } {
  const parts = monthKey.split('-').map((p) => Number(p));
  const now = new Date();
  const year = Number.isFinite(parts[0]) && parts[0] > 1900 ? parts[0] : now.getFullYear();
  const month = Number.isFinite(parts[1]) && parts[1] >= 1 && parts[1] <= 12 ? parts[1] : now.getMonth() + 1;
  return { year, month };
}

export function formatMonthKey(year: number, month1Based: number): string {
  return `${year}-${pad2(month1Based)}`;
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const { year, month } = parseMonthKey(monthKey);
  const dt = new Date(year, month - 1 + deltaMonths, 1);
  return formatMonthKey(dt.getFullYear(), dt.getMonth() + 1);
}

export function getDaysInMonth(year: number, month1Based: number): number {
  return new Date(year, month1Based, 0).getDate();
}

export function makeAttendanceKey(workerId: string, isoDate: string): string {
  return `${workerId}_${isoDate}`;
}

export function defaultOtRateForWorker(
  payType: PayType,
  dailyWageRate: number,
  monthlySalary: number
): number {
  if (payType === 'MONTHLY_SALARY') {
    const safeMonthly = Number.isFinite(monthlySalary) ? Math.max(0, monthlySalary) : 0;
    return Math.round(safeMonthly / 240);
  }
  const safeDaily = Number.isFinite(dailyWageRate) ? Math.max(0, dailyWageRate) : 0;
  return Math.round(safeDaily / 8);
}

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export function formatMonthLabel(monthKey: string): string {
  const { year, month } = parseMonthKey(monthKey);
  return `${MONTH_NAMES[month - 1] ?? 'Month'} ${year}`;
}

export interface CalendarCell {
  isoDate: string | null;
  dayNumber: number | null;
}

/**
 * Generates a 7-column Sunday-first calendar grid for the given year & 1-based month.
 */
export function getMonthCalendarGrid(year: number, month1Based: number): CalendarCell[] {
  const firstDayOfWeek = new Date(year, month1Based - 1, 1).getDay(); // 0 = Sun
  const daysInMonth = getDaysInMonth(year, month1Based);
  const cells: CalendarCell[] = [];

  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push({ isoDate: null, dayNumber: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      isoDate: `${year}-${pad2(month1Based)}-${pad2(d)}`,
      dayNumber: d,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ isoDate: null, dayNumber: null });
  }
  return cells;
}

export function formatRupeesCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const rounded = Math.round(safe * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rounded);
}

export function maskAadhaar(aadhaar: string): string {
  const digits = (aadhaar || '').replace(/\D/g, '');
  if (!digits) return 'Not added';
  const last4 = digits.slice(-4);
  return `XXXX-XXXX-${last4}`;
}

/**
 * Core calculation engine for a single worker across any YYYY-MM month.
 * - DAILY_WAGE: effectiveDays = present + halfDay * 0.5; wageEarned = effectiveDays * dailyWageRate
 * - MONTHLY_SALARY: perDaySalary = monthlySalary / daysInMonth;
 *   default: wageEarned = effectiveDays * perDaySalary;
 *   if worker.fixedMonthlySalaryUnlessAbsent is true:
 *   wageEarned = Math.max(0, monthlySalary - (absentCount + halfDayCount * 0.5) * perDaySalary)
 * - otEarned = totalOtHours * otHourlyRate
 * - grossEarned = wageEarned + otEarned
 * - netPayable = grossEarned - totalAdvance - alreadyPaid
 */
export function computeWorkerMonthlySummary(
  worker: WorkerProfile,
  monthKey: string,
  attendanceMap: Record<string, AttendanceRecord>,
  advances: AdvanceRecord[],
  settlements: PaymentSettlement[]
): WorkerMonthlySummary {
  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(year, month);

  const safeDaily = Number.isFinite(worker.dailyWageRate) ? Math.max(0, worker.dailyWageRate) : 0;
  const safeMonthly = Number.isFinite(worker.monthlySalary) ? Math.max(0, worker.monthlySalary) : 0;
  const safeOtRate = Number.isFinite(worker.otHourlyRate) ? Math.max(0, worker.otHourlyRate) : 0;

  const perDayRate =
    worker.payType === 'MONTHLY_SALARY' ? safeMonthly / daysInMonth : safeDaily;

  let presentCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;
  let totalOtHours = 0;
  let paidDatesCount = 0;
  const unpaidDates: UnpaidDateEntry[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const isoDate = `${year}-${pad2(month)}-${pad2(d)}`;
    const rec = attendanceMap[makeAttendanceKey(worker.id, isoDate)];
    if (!rec || rec.status === 'NONE') continue;

    const ot = Number.isFinite(rec.otHours) && rec.otHours > 0 ? rec.otHours : 0;

    if (rec.status === 'P') {
      presentCount += 1;
      totalOtHours += ot;
      if (rec.paidBatchId) {
        paidDatesCount += 1;
      } else {
        const wageForDay = perDayRate;
        const otForDay = ot * safeOtRate;
        unpaidDates.push({
          date: isoDate,
          status: 'P',
          dayWeight: 1,
          otHours: ot,
          wageForDay,
          otForDay,
          totalForDay: wageForDay + otForDay,
        });
      }
    } else if (rec.status === 'HD') {
      halfDayCount += 1;
      totalOtHours += ot;
      if (rec.paidBatchId) {
        paidDatesCount += 1;
      } else {
        const wageForDay = perDayRate * 0.5;
        const otForDay = ot * safeOtRate;
        unpaidDates.push({
          date: isoDate,
          status: 'HD',
          dayWeight: 0.5,
          otHours: ot,
          wageForDay,
          otForDay,
          totalForDay: wageForDay + otForDay,
        });
      }
    } else if (rec.status === 'A') {
      absentCount += 1;
    }
  }

  const effectiveDays = presentCount + halfDayCount * 0.5;

  let wageEarned: number;
  if (worker.payType === 'MONTHLY_SALARY') {
    if (worker.fixedMonthlySalaryUnlessAbsent) {
      const deductedDays = absentCount + halfDayCount * 0.5;
      wageEarned = Math.max(0, safeMonthly - deductedDays * perDayRate);
    } else {
      wageEarned = effectiveDays * perDayRate;
    }
  } else {
    wageEarned = effectiveDays * safeDaily;
  }

  const otEarned = totalOtHours * safeOtRate;
  const grossEarned = wageEarned + otEarned;

  const monthAdvances = advances
    .filter((a) => a.workerId === worker.id && getMonthKey(a.date) === monthKey)
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalAdvance = monthAdvances.reduce(
    (sum, a) => sum + (Number.isFinite(a.amount) ? Math.max(0, a.amount) : 0),
    0
  );

  const monthSettlements = settlements
    .filter((s) => s.workerId === worker.id && s.monthKey === monthKey)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const alreadyPaid = monthSettlements.reduce(
    (sum, s) => sum + (Number.isFinite(s.netPaid) ? Math.max(0, s.netPaid) : 0),
    0
  );

  const totalAdvanceDeducted = monthSettlements.reduce(
    (sum, s) => sum + (Number.isFinite(s.advanceDeducted) ? Math.max(0, s.advanceDeducted) : 0),
    0
  );

  const pendingAdvance = Math.max(0, totalAdvance - totalAdvanceDeducted);
  const netPayable = grossEarned - totalAdvance - alreadyPaid;

  return {
    workerId: worker.id,
    monthKey,
    daysInMonth,
    perDayRate,
    presentCount,
    halfDayCount,
    absentCount,
    effectiveDays,
    totalOtHours,
    wageEarned,
    otEarned,
    grossEarned,
    totalAdvance,
    totalAdvanceDeducted,
    pendingAdvance,
    alreadyPaid,
    netPayable,
    paidDatesCount,
    unpaidDates,
    monthAdvances,
    monthSettlements,
  };
}

export function computeAllWorkersMonthlyTotals(
  summaries: WorkerMonthlySummary[]
): AllWorkersMonthlyTotals {
  return summaries.reduce<AllWorkersMonthlyTotals>(
    (acc, s) => ({
      workerCount: acc.workerCount + 1,
      totalEffectiveDays: acc.totalEffectiveDays + s.effectiveDays,
      totalOtHours: acc.totalOtHours + s.totalOtHours,
      totalWageEarned: acc.totalWageEarned + s.wageEarned,
      totalOtEarned: acc.totalOtEarned + s.otEarned,
      totalGrossEarned: acc.totalGrossEarned + s.grossEarned,
      totalAdvance: acc.totalAdvance + s.totalAdvance,
      totalAlreadyPaid: acc.totalAlreadyPaid + s.alreadyPaid,
      totalNetPayable: acc.totalNetPayable + s.netPayable,
    }),
    {
      workerCount: 0,
      totalEffectiveDays: 0,
      totalOtHours: 0,
      totalWageEarned: 0,
      totalOtEarned: 0,
      totalGrossEarned: 0,
      totalAdvance: 0,
      totalAlreadyPaid: 0,
      totalNetPayable: 0,
    }
  );
}

/**
 * Computes itemized wage, OT, advance deduction, and net payout for a selected subset of dates.
 */
export function computeSelectionSlipBreakdown(
  worker: WorkerProfile,
  monthKey: string,
  selectedDates: string[],
  attendanceMap: Record<string, AttendanceRecord>,
  advanceDeducted: number,
  options?: { allowAlreadyPaid?: boolean }
): SelectionSlipBreakdown {
  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(year, month);
  const safeDaily = Number.isFinite(worker.dailyWageRate) ? Math.max(0, worker.dailyWageRate) : 0;
  const safeMonthly = Number.isFinite(worker.monthlySalary) ? Math.max(0, worker.monthlySalary) : 0;
  const safeOtRate = Number.isFinite(worker.otHourlyRate) ? Math.max(0, worker.otHourlyRate) : 0;
  const perDayRate =
    worker.payType === 'MONTHLY_SALARY' ? safeMonthly / daysInMonth : safeDaily;

  const uniqueSorted = Array.from(new Set(selectedDates))
    .filter((d) => getMonthKey(d) === monthKey)
    .sort((a, b) => a.localeCompare(b));

  const entries: UnpaidDateEntry[] = [];
  let presentCount = 0;
  let halfDayCount = 0;
  let otHours = 0;
  let wageAmount = 0;
  let otAmount = 0;

  for (const isoDate of uniqueSorted) {
    const rec = attendanceMap[makeAttendanceKey(worker.id, isoDate)];
    if (!rec || (rec.status !== 'P' && rec.status !== 'HD')) continue;
    if (!options?.allowAlreadyPaid && rec.paidBatchId) continue;

    const ot = Number.isFinite(rec.otHours) && rec.otHours > 0 ? rec.otHours : 0;
    const dayWeight = rec.status === 'P' ? 1 : 0.5;
    if (rec.status === 'P') presentCount += 1;
    else halfDayCount += 1;

    const wageForDay = perDayRate * dayWeight;
    const otForDay = ot * safeOtRate;

    otHours += ot;
    wageAmount += wageForDay;
    otAmount += otForDay;

    entries.push({
      date: isoDate,
      status: rec.status,
      dayWeight,
      otHours: ot,
      wageForDay,
      otForDay,
      totalForDay: wageForDay + otForDay,
    });
  }

  const effectiveDays = presentCount + halfDayCount * 0.5;
  const grossAmount = wageAmount + otAmount;
  const safeAdvanceDeducted = Number.isFinite(advanceDeducted)
    ? Math.max(0, advanceDeducted)
    : 0;
  const netPaid = grossAmount - safeAdvanceDeducted;

  return {
    selectedDates: entries.map((e) => e.date),
    entries,
    presentCount,
    halfDayCount,
    effectiveDays,
    otHours,
    wageAmount,
    otAmount,
    grossAmount,
    advanceDeducted: safeAdvanceDeducted,
    netPaid,
  };
}

/**
 * Pure immutable state transition: creates a PaymentSettlement batch and tags selected attendance dates with paidBatchId.
 */
export function applyCreateSettlement(
  prev: WorkforceData,
  params: {
    workerId: string;
    monthKey: string;
    selectedDates: string[];
    advanceDeducted: number;
    mode: PaymentMode;
    note?: string;
    settlementId?: string;
    createdAt?: string;
  }
): { nextData: WorkforceData; settlement: PaymentSettlement | null } {
  const worker = prev.workers.find((w) => w.id === params.workerId);
  if (!worker) return { nextData: prev, settlement: null };

  const breakdown = computeSelectionSlipBreakdown(
    worker,
    params.monthKey,
    params.selectedDates,
    prev.attendance,
    params.advanceDeducted
  );
  if (breakdown.selectedDates.length === 0) {
    return { nextData: prev, settlement: null };
  }

  const id =
    params.settlementId ||
    `settle-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const createdAt = params.createdAt || new Date().toISOString();

  const settlement: PaymentSettlement = {
    id,
    workerId: worker.id,
    monthKey: params.monthKey,
    createdAt,
    paidDates: breakdown.selectedDates,
    daysPaid: breakdown.effectiveDays,
    otHoursPaid: breakdown.otHours,
    wageAmount: Math.round(breakdown.wageAmount * 100) / 100,
    otAmount: Math.round(breakdown.otAmount * 100) / 100,
    advanceDeducted: Math.round(breakdown.advanceDeducted * 100) / 100,
    netPaid: Math.round(breakdown.netPaid * 100) / 100,
    mode: params.mode,
    note: params.note?.trim() || undefined,
  };

  const nextAttendance: Record<string, AttendanceRecord> = { ...prev.attendance };
  for (const isoDate of breakdown.selectedDates) {
    const key = makeAttendanceKey(worker.id, isoDate);
    const existing = nextAttendance[key];
    if (existing) {
      nextAttendance[key] = { ...existing, paidBatchId: id };
    }
  }

  return {
    settlement,
    nextData: {
      ...prev,
      attendance: nextAttendance,
      settlements: [...prev.settlements, settlement],
    },
  };
}

/**
 * Pure immutable state transition: reverses a PaymentSettlement and clears paidBatchId from all tagged attendance records.
 */
export function applyUndoSettlement(
  prev: WorkforceData,
  settlementId: string
): WorkforceData {
  const target = prev.settlements.find((s) => s.id === settlementId);
  if (!target) return prev;

  const nextAttendance: Record<string, AttendanceRecord> = { ...prev.attendance };
  for (const [key, rec] of Object.entries(nextAttendance)) {
    if (rec.paidBatchId === settlementId) {
      const { paidBatchId: _removed, ...rest } = rec;
      nextAttendance[key] = rest;
    }
  }

  return {
    ...prev,
    attendance: nextAttendance,
    settlements: prev.settlements.filter((s) => s.id !== settlementId),
  };
}

/**
 * Computes all-workers dashboard KPIs, charts breakdown, and all-time prior carry-forward balance.
 */
export function computeDashboardMetrics(
  workers: WorkerProfile[],
  monthKey: string,
  attendanceMap: Record<string, AttendanceRecord>,
  advances: AdvanceRecord[],
  settlements: PaymentSettlement[]
): DashboardMetrics {
  const rows = workers.map((worker) => ({
    worker,
    summary: computeWorkerMonthlySummary(
      worker,
      monthKey,
      attendanceMap,
      advances,
      settlements
    ),
  }));

  let totalDailyWagesPaid = 0;
  let totalMonthlySalaryPaid = 0;
  let totalAdvancePaid = 0;
  let totalAlreadyPaid = 0;
  let totalPayable = 0;
  let grandGrossEarned = 0;
  let totalWageEarned = 0;
  let totalOtEarned = 0;
  let totalEffectiveDays = 0;
  let totalOtHours = 0;

  for (const { worker, summary } of rows) {
    if (worker.payType === 'MONTHLY_SALARY') {
      totalMonthlySalaryPaid += summary.alreadyPaid;
    } else {
      totalDailyWagesPaid += summary.alreadyPaid;
    }
    totalAdvancePaid += summary.totalAdvance;
    totalAlreadyPaid += summary.alreadyPaid;
    totalPayable += summary.netPayable;
    grandGrossEarned += summary.grossEarned;
    totalWageEarned += summary.wageEarned;
    totalOtEarned += summary.otEarned;
    totalEffectiveDays += summary.effectiveDays;
    totalOtHours += summary.totalOtHours;
  }

  const totalDisbursed = totalAlreadyPaid + totalAdvancePaid;
  const paidPercent =
    grandGrossEarned > 0
      ? Math.min(100, Math.max(0, Math.round((totalDisbursed / grandGrossEarned) * 100)))
      : 0;
  const unpaidPercent = grandGrossEarned > 0 ? Math.max(0, 100 - paidPercent) : 0;

  // All-Time Prior Pending Carry-Forward across all months strictly before monthKey
  const priorMonthSet = new Set<string>();
  for (const rec of Object.values(attendanceMap)) {
    const mk = getMonthKey(rec.date);
    if (mk < monthKey) priorMonthSet.add(mk);
  }
  for (const adv of advances) {
    const mk = getMonthKey(adv.date);
    if (mk < monthKey) priorMonthSet.add(mk);
  }
  for (const st of settlements) {
    if (st.monthKey < monthKey) priorMonthSet.add(st.monthKey);
  }

  let allTimePriorCarryForward = 0;
  for (const priorMk of priorMonthSet) {
    for (const worker of workers) {
      const priorSummary = computeWorkerMonthlySummary(
        worker,
        priorMk,
        attendanceMap,
        advances,
        settlements
      );
      allTimePriorCarryForward += priorSummary.netPayable;
    }
  }

  return {
    monthKey,
    rows,
    totalDailyWagesPaid,
    totalMonthlySalaryPaid,
    totalAdvancePaid,
    totalAlreadyPaid,
    totalPayable,
    grandGrossEarned,
    totalWageEarned,
    totalOtEarned,
    totalEffectiveDays,
    totalOtHours,
    paidPercent,
    unpaidPercent,
    allTimePriorCarryForward,
    priorMonthsCount: priorMonthSet.size,
  };
}

/**
 * Formats a compact range summary for selected ISO dates, e.g. "01/12/2026 to 15/12/2026 (15 dates)".
 */
export function formatDateRangeLabel(dates: string[]): string {
  if (dates.length === 0) return 'No dates selected';
  const sorted = [...dates].sort((a, b) => a.localeCompare(b));
  if (sorted.length === 1) return formatDateDDMMYYYY(sorted[0]);
  return `${formatDateDDMMYYYY(sorted[0])} to ${formatDateDDMMYYYY(sorted[sorted.length - 1])} (${sorted.length} dates)`;
}

/**
 * Builds an emoji-free, clean WhatsApp-ready wage/salary summary text.
 */
export function formatWhatsAppWageSummary(params: {
  companyName: string;
  worker: WorkerProfile;
  monthKey: string;
  breakdown: SelectionSlipBreakdown;
  mode: PaymentMode;
  remainingBalanceAfterSlip: number;
  isDraft: boolean;
  note?: string;
}): string {
  const {
    companyName,
    worker,
    monthKey,
    breakdown,
    mode,
    remainingBalanceAfterSlip,
    isDraft,
    note,
  } = params;

  const lines = [
    `${(companyName || 'AIRAVATA BUILDERS & CONTRACTORS').toUpperCase()}`,
    `${isDraft ? 'WAGE / SALARY SLIP (DRAFT)' : 'WAGE / SALARY PAYOUT SLIP'} - ${formatMonthLabel(monthKey)}`,
    '--------------------------------',
    `Worker: ${worker.name} (${worker.designation})`,
    `Pay Type: ${
      worker.payType === 'MONTHLY_SALARY'
        ? `Monthly Salary (Rs. ${formatRupeesCompact(worker.monthlySalary)}/mo)`
        : `Daily Wage (Rs. ${formatRupeesCompact(worker.dailyWageRate)}/day)`
    }`,
    `Period Covered: ${formatDateRangeLabel(breakdown.selectedDates)}`,
    `Attendance: ${breakdown.presentCount} Present, ${breakdown.halfDayCount} Half Day = ${breakdown.effectiveDays} Effective Days`,
    `Overtime: ${breakdown.otHours} hrs @ Rs. ${formatRupeesCompact(worker.otHourlyRate)}/hr`,
    '--------------------------------',
    `Basic Wages: Rs. ${formatRupeesCompact(breakdown.wageAmount)}`,
    `Overtime Pay: Rs. ${formatRupeesCompact(breakdown.otAmount)}`,
    `Gross Selected: Rs. ${formatRupeesCompact(breakdown.grossAmount)}`,
    `Less Advance Deducted: Rs. ${formatRupeesCompact(breakdown.advanceDeducted)}`,
    `NET PAYOUT: Rs. ${formatRupeesCompact(breakdown.netPaid)}`,
    `In Words: ${numberToIndianWords(Math.max(0, breakdown.netPaid))}`,
    `Payment Mode: ${mode}`,
    `Remaining Month Balance: Rs. ${formatRupeesCompact(remainingBalanceAfterSlip)}`,
  ];

  if (note?.trim()) {
    lines.push(`Remarks: ${note.trim()}`);
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// MULTI-SITE RELATIONAL WORKFORCE HELPERS (PART A)
// ---------------------------------------------------------------------------

/**
 * Resolves a worker's primary assigned SiteProfile.id, supporting both new
 * `primarySiteId` and legacy `siteId` with fallback to Site #1.
 */
export function getWorkerPrimarySiteId(
  worker: Pick<WorkerProfile, 'primarySiteId' | 'siteId'>,
  fallbackSiteId?: string
): string {
  return worker.primarySiteId || worker.siteId || fallbackSiteId || '';
}

/**
 * Idempotent backward-compatible migration: assigns existing workers without
 * `primarySiteId` to Site #1, and backfills `siteId` on existing AttendanceRecord
 * and AdvanceRecord entries so no historical data disappears when filtering by site.
 */
export function migrateWorkforceSiteLinks(
  data: WorkforceData,
  defaultSiteId: string
): { data: WorkforceData; changed: boolean } {
  if (!defaultSiteId) return { data, changed: false };

  let changed = false;
  const workerSiteMap = new Map<string, string>();

  const nextWorkers = data.workers.map((w) => {
    const resolved = w.primarySiteId || w.siteId || defaultSiteId;
    workerSiteMap.set(w.id, resolved);
    if (w.primarySiteId !== resolved || w.siteId !== resolved) {
      changed = true;
      return {
        ...w,
        primarySiteId: resolved,
        siteId: resolved,
      };
    }
    return w;
  });

  const nextAttendance: Record<string, AttendanceRecord> = {};
  for (const [key, rec] of Object.entries(data.attendance)) {
    const resolved = rec.siteId || workerSiteMap.get(rec.workerId) || defaultSiteId;
    if (rec.siteId !== resolved) {
      changed = true;
      nextAttendance[key] = { ...rec, siteId: resolved };
    } else {
      nextAttendance[key] = rec;
    }
  }

  const nextAdvances = data.advances.map((adv) => {
    const resolved = adv.siteId || workerSiteMap.get(adv.workerId) || defaultSiteId;
    if (adv.siteId !== resolved) {
      changed = true;
      return { ...adv, siteId: resolved };
    }
    return adv;
  });

  if (!changed) return { data, changed: false };

  return {
    changed: true,
    data: {
      ...data,
      workers: nextWorkers,
      attendance: nextAttendance,
      advances: nextAdvances,
    },
  };
}

/**
 * Checks whether a worker belongs to or is working at `siteId` on `isoDate`.
 */
export function isWorkerRelevantToSiteOnDate(
  worker: WorkerProfile,
  attendanceMap: Record<string, AttendanceRecord>,
  siteId: string,
  isoDate: string,
  fallbackSiteId?: string
): boolean {
  const primary = getWorkerPrimarySiteId(worker, fallbackSiteId);
  if (primary === siteId) return true;
  const dayRec = attendanceMap[makeAttendanceKey(worker.id, isoDate)];
  if (dayRec && dayRec.siteId === siteId) return true;
  return false;
}

/**
 * Returns a strictly site-scoped slice of WorkforceData (workers, attendance,
 * advances, settlements) for Payment Dashboard and Site Profile KPIs.
 * - Includes workers whose primarySiteId === siteId OR who worked at least 1 day at siteId.
 * - Filters attendance records strictly to days worked at `siteId`.
 * - Filters advances strictly to advances logged under `siteId`.
 * - Filters settlements to those covering dates worked at `siteId` (or tagged with `siteId`).
 */
export function filterWorkforceForSite(
  data: WorkforceData,
  siteId: string,
  fallbackSiteId?: string,
  monthKey?: string
): WorkforceData {
  const workerPrimaryMap = new Map<string, string>();
  for (const w of data.workers) {
    workerPrimaryMap.set(w.id, getWorkerPrimarySiteId(w, fallbackSiteId));
  }

  const workedAtSiteWorkerIds = new Set<string>();
  const siteAttendance: Record<string, AttendanceRecord> = {};

  for (const [key, rec] of Object.entries(data.attendance)) {
    const recSite = rec.siteId || workerPrimaryMap.get(rec.workerId) || fallbackSiteId || '';
    if (recSite === siteId) {
      siteAttendance[key] = rec;
      if (!monthKey || getMonthKey(rec.date) === monthKey) {
        if (rec.status === 'P' || rec.status === 'HD' || rec.status === 'A') {
          workedAtSiteWorkerIds.add(rec.workerId);
        }
      } else {
        workedAtSiteWorkerIds.add(rec.workerId);
      }
    }
  }

  const siteAdvances = data.advances.filter((adv) => {
    const advSite = adv.siteId || workerPrimaryMap.get(adv.workerId) || fallbackSiteId || '';
    return advSite === siteId;
  });

  const siteSettlements = data.settlements.filter((st) => {
    if (st.siteId) return st.siteId === siteId;
    if (st.paidDates.length > 0) {
      return st.paidDates.some((d) => {
        const rec = data.attendance[makeAttendanceKey(st.workerId, d)];
        const recSite = rec?.siteId || workerPrimaryMap.get(st.workerId) || fallbackSiteId || '';
        return recSite === siteId;
      });
    }
    return (workerPrimaryMap.get(st.workerId) || fallbackSiteId || '') === siteId;
  });

  const siteWorkers = data.workers.filter((w) => {
    const primary = workerPrimaryMap.get(w.id) || '';
    return primary === siteId || workedAtSiteWorkerIds.has(w.id);
  });

  return {
    ...data,
    workers: siteWorkers,
    attendance: siteAttendance,
    advances: siteAdvances,
    settlements: siteSettlements,
  };
}

