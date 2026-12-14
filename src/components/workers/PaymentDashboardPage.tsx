import { useMemo, useState } from 'react';
import {
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
  History,
  Loader2,
  Printer,
  Search,
  Wallet,
} from 'lucide-react';
import type { SiteProfile } from '../../types/sites.ts';
import {
  STANDARD_DESIGNATIONS,
  type DashboardMetrics,
  type DashboardWorkerRow,
  type WorkerProfile,
} from '../../types/workers.ts';
import {
  MONTH_NAMES,
  formatMonthKey,
  formatMonthLabel,
  formatRupeesCompact,
  getWorkerPrimarySiteId,
  parseMonthKey,
  shiftMonthKey,
} from '../../utils/workerCalculator.ts';

type QuickFilterMode = 'ALL' | 'DAILY_WAGE' | 'MONTHLY_SALARY' | 'UNPAID_ONLY';

interface PaymentDashboardPageProps {
  monthKey: string;
  onMonthKeyChange: (nextMonthKey: string) => void;
  metrics: DashboardMetrics;
  showArchived: boolean;
  archivedCount: number;
  onShowArchivedChange: (next: boolean) => void;
  activeSiteName: string;
  siteScope: 'active' | 'all';
  onSiteScopeChange: (next: 'active' | 'all') => void;
  sites: SiteProfile[];
  fallbackSiteId?: string;
  onOpenWorkerCalendar: (workerId: string) => void;
  onOpenWorkerPaySlip: (workerId: string) => void;
  onDownloadMasterExcel: () => Promise<void> | void;
  onPrintDashboardPdf: () => void;
  onDownloadWorkerExcel: (worker: WorkerProfile) => Promise<void> | void;
  onPrintWorkerMonthlyPdf: (worker: WorkerProfile) => void;
  isExportingMasterExcel?: boolean;
}

interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  textClass: string;
}

function PayrollDonutChart({ metrics }: { metrics: DashboardMetrics }) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const slices: DonutSlice[] = [
    {
      id: 'wages_paid',
      label: 'Daily Wages Paid',
      value: Math.max(0, metrics.totalDailyWagesPaid),
      color: '#94A39B',
      textClass: 'text-[#121614] dark:text-[#E5ECE8]',
    },
    {
      id: 'salary_paid',
      label: 'Monthly Salary Paid',
      value: Math.max(0, metrics.totalMonthlySalaryPaid),
      color: '#5C6660',
      textClass: 'text-[#444E49] dark:text-[#B4C0B9]',
    },
    {
      id: 'advance_paid',
      label: 'Total Advance Paid',
      value: Math.max(0, metrics.totalAdvancePaid),
      color: '#F59E0B',
      textClass: 'text-[#B25E00] dark:text-[#FBBF24]',
    },
    {
      id: 'unpaid',
      label: 'Remaining Unpaid Payable',
      value: Math.max(0, metrics.totalPayable),
      color: '#108258',
      textClass: 'text-[#0F6B48] dark:text-[#34D399]',
    },
  ];

  const total = slices.reduce((s, item) => s + item.value, 0);
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const activeSlice = hoveredId ? slices.find((s) => s.id === hoveredId) || null : null;

  return (
    <div
      data-testid="dashboard-donut-chart"
      className="ron-glass-card flex h-full flex-col p-5"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className="ron-heading text-base font-normal tracking-[-0.015em] text-[#121614] dark:text-[#F4F6F5]">
            Payroll Distribution
          </h3>
          <p className="text-[11px] text-[#5C6660] dark:text-[#8E9B94]">
            Wages Paid vs. Salary Paid vs. Advances vs. Unpaid Payable
          </p>
        </div>
        <span className="ron-pill-neutral font-mono text-[11px] font-semibold tabular-nums">
          {metrics.paidPercent}% disbursed
        </span>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-5 sm:flex-row">
        <div className="relative h-44 w-44 shrink-0">
          <svg
            viewBox="0 0 150 150"
            className="h-full w-full -rotate-90"
            role="img"
            aria-label="Payroll payout distribution donut chart"
          >
            <circle
              cx="75"
              cy="75"
              r={radius}
              fill="none"
              stroke="currentColor"
              className="text-black/[0.07] dark:text-white/[0.08]"
              strokeWidth="18"
            />
            {total > 0 &&
              slices.map((slice) => {
                if (slice.value <= 0) return null;
                const frac = slice.value / total;
                const dashLen = frac * circumference;
                const dashOffset = -offset;
                offset += dashLen;
                const isHovered = hoveredId === slice.id;
                return (
                  <circle
                    key={slice.id}
                    cx="75"
                    cy="75"
                    r={radius}
                    fill="none"
                    stroke={slice.color}
                    strokeWidth={isHovered ? 22 : 18}
                    strokeDasharray={`${dashLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    className="cursor-pointer transition-all duration-150"
                    onMouseEnter={() => setHoveredId(slice.id)}
                    onMouseLeave={() => setHoveredId(null)}
                  />
                );
              })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
            <span className="text-[10px] font-medium text-[#6E6E73] dark:text-[#86868B] leading-tight">
              {activeSlice ? activeSlice.label : 'Gross Earned'}
            </span>
            <span className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
              ₹{formatRupeesCompact(activeSlice ? activeSlice.value : metrics.grandGrossEarned)}
            </span>
            {activeSlice && total > 0 && (
              <span className="font-mono text-[10px] font-semibold tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                {Math.round((activeSlice.value / total) * 100)}%
              </span>
            )}
          </div>
        </div>

        <div className="w-full flex-1 space-y-1.5 text-xs">
          {slices.map((slice) => {
            const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
            const isHovered = hoveredId === slice.id;
            return (
              <div
                key={slice.id}
                onMouseEnter={() => setHoveredId(slice.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 transition-colors ${
                  isHovered
                    ? 'bg-black/[0.06] dark:bg-white/[0.08]'
                    : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: slice.color }}
                  />
                  <span className="truncate font-medium text-[#1D1D1F]/80 dark:text-[#D1D1D6]">
                    {slice.label}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                  <span className={`font-semibold ${slice.textClass}`}>
                    ₹{formatRupeesCompact(slice.value)}
                  </span>
                  <span className="w-8 text-right text-[11px] text-[#86868B] dark:text-[#6E6E73]">
                    {pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function WorkerComparisonBarChart({
  rows,
  onSelectWorker,
}: {
  rows: DashboardWorkerRow[];
  onSelectWorker: (workerId: string) => void;
}) {
  const [hoveredWorkerId, setHoveredWorkerId] = useState<string | null>(null);

  const chartRows = useMemo(() => rows.slice(0, 10), [rows]);
  const maxVal = useMemo(() => {
    let m = 0;
    for (const { summary } of chartRows) {
      const paidPlusAdv = summary.alreadyPaid + summary.totalAdvance;
      m = Math.max(m, summary.grossEarned, paidPlusAdv, Math.max(0, summary.netPayable));
    }
    return m > 0 ? Math.ceil(m / 1000) * 1000 : 10000;
  }, [chartRows]);

  const hoveredRow = hoveredWorkerId
    ? chartRows.find((r) => r.worker.id === hoveredWorkerId) || null
    : null;

  const svgWidth = Math.max(520, chartRows.length * 76 + 64);
  const svgHeight = 205;
  const padLeft = 52;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 38;
  const plotW = svgWidth - padLeft - padRight;
  const plotH = svgHeight - padTop - padBottom;
  const groupW = chartRows.length > 0 ? plotW / chartRows.length : plotW;
  const barW = Math.min(14, Math.max(8, (groupW - 22) / 3));

  const ticks = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div
      data-testid="dashboard-grouped-bar-chart"
      className="ron-glass-card flex h-full flex-col p-5"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="ron-heading text-base font-normal tracking-[-0.015em] text-[#121614] dark:text-[#F4F6F5]">
            Worker-Wise Comparison
          </h3>
          <p className="text-[11px] text-[#5C6660] dark:text-[#8E9B94]">
            Click any worker&apos;s bar to open their Payment Calendar directly
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#5C6660] dark:text-[#8E9B94]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#3A433E] dark:bg-[#E5ECE8]" />
            Gross
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#F59E0B] dark:bg-[#FBBF24]" />
            Paid + Adv
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#108258] dark:bg-[#34D399]" />
            Pending
          </span>
        </div>
      </div>

      {/* Hover Tooltip Bar */}
      <div className="mb-2.5 flex min-h-[28px] items-center justify-between rounded-xl border border-black/[0.05] bg-black/[0.025] px-3 py-1 text-[11px] dark:border-white/[0.06] dark:bg-[#080C0A]">
        {hoveredRow ? (
          <>
            <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] truncate">
              {hoveredRow.worker.name} ({hoveredRow.worker.designation})
            </span>
            <span className="font-mono tabular-nums text-[#6E6E73] dark:text-[#AEAEB2] shrink-0">
              Gross ₹{formatRupeesCompact(hoveredRow.summary.grossEarned)} · Paid+Adv ₹
              {formatRupeesCompact(
                hoveredRow.summary.alreadyPaid + hoveredRow.summary.totalAdvance
              )}{' '}
              · Pending ₹{formatRupeesCompact(hoveredRow.summary.netPayable)}
            </span>
          </>
        ) : (
          <span className="text-[#6E6E73] dark:text-[#6E6E73]">
            Hover bars for exact ₹ breakdown · Click any bar group to open calendar
          </span>
        )}
      </div>

      {chartRows.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-10 text-xs text-[#6E6E73] dark:text-[#86868B]">
          No workers match current filter.
        </div>
      ) : (
        <div className="w-full overflow-x-auto">
          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="h-52 w-full min-w-[460px]"
            role="img"
            aria-label="Worker-wise gross earned, paid plus advance, and pending payable comparison"
          >
            {/* Horizontal grid lines + Y-axis labels */}
            {ticks.map((t) => {
              const y = padTop + plotH - t * plotH;
              const val = Math.round(maxVal * t);
              const shortLabel = val >= 1000 ? `${(val / 1000).toFixed(val % 1000 === 0 ? 0 : 1)}k` : String(val);
              return (
                <g key={t}>
                  <line
                    x1={padLeft}
                    x2={svgWidth - padRight}
                    y1={y}
                    y2={y}
                    stroke="currentColor"
                    className="text-black/[0.07] dark:text-white/[0.07]"
                    strokeWidth="1"
                  />
                  <text
                    x={padLeft - 6}
                    y={y + 3.5}
                    textAnchor="end"
                    className="fill-[#86868B] font-mono text-[9.5px] dark:fill-[#6E6E73]"
                  >
                    ₹{shortLabel}
                  </text>
                </g>
              );
            })}

            {/* Grouped Bars per Worker */}
            {chartRows.map(({ worker, summary }, idx) => {
              const groupX = padLeft + idx * groupW;
              const centerX = groupX + groupW / 2;
              const totalBarsW = barW * 3 + 6;
              const startX = centerX - totalBarsW / 2;

              const grossH = (Math.max(0, summary.grossEarned) / maxVal) * plotH;
              const disbursedH =
                (Math.max(0, summary.alreadyPaid + summary.totalAdvance) / maxVal) * plotH;
              const pendingH = (Math.max(0, summary.netPayable) / maxVal) * plotH;
              const isHovered = hoveredWorkerId === worker.id;
              const firstName = worker.name.split(' ')[0] || worker.name;

              return (
                <g
                  key={worker.id}
                  data-testid={`bar-worker-${worker.id}`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredWorkerId(worker.id)}
                  onMouseLeave={() => setHoveredWorkerId(null)}
                  onClick={() => onSelectWorker(worker.id)}
                >
                  {/* Hover background column */}
                  <rect
                    x={groupX + 3}
                    y={padTop}
                    width={Math.max(0, groupW - 6)}
                    height={plotH}
                    rx="6"
                    fill="currentColor"
                    className={
                      isHovered
                        ? 'text-black/[0.05] dark:text-white/[0.07]'
                        : 'text-transparent'
                    }
                  />

                  {/* Bar 1: Gross */}
                  <rect
                    x={startX}
                    y={padTop + plotH - grossH}
                    width={barW}
                    height={Math.max(1.5, grossH)}
                    rx="3"
                    className="fill-[#3A433E] dark:fill-[#E5ECE8]"
                  />

                  {/* Bar 2: Paid + Advance */}
                  <rect
                    x={startX + barW + 3}
                    y={padTop + plotH - disbursedH}
                    width={barW}
                    height={Math.max(1.5, disbursedH)}
                    rx="3"
                    fill="#F59E0B"
                  />

                  {/* Bar 3: Pending Payable */}
                  <rect
                    x={startX + (barW + 3) * 2}
                    y={padTop + plotH - pendingH}
                    width={barW}
                    height={Math.max(1.5, pendingH)}
                    rx="3"
                    fill="#108258"
                  />

                  {/* X-axis worker label */}
                  <text
                    x={centerX}
                    y={padTop + plotH + 15}
                    textAnchor="middle"
                    className={`text-[10px] font-semibold ${
                      isHovered
                        ? 'fill-[#1D1D1F] dark:fill-white'
                        : 'fill-[#6E6E73] dark:fill-[#AEAEB2]'
                    }`}
                  >
                    {firstName.length > 9 ? `${firstName.slice(0, 8)}…` : firstName}
                  </text>
                  <text
                    x={centerX}
                    y={padTop + plotH + 27}
                    textAnchor="middle"
                    className="fill-[#86868B] font-mono text-[8.5px] dark:fill-[#6E6E73]"
                  >
                    {summary.effectiveDays}d
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}

export function PaymentDashboardPage({
  monthKey,
  onMonthKeyChange,
  metrics,
  showArchived,
  archivedCount,
  onShowArchivedChange,
  activeSiteName,
  siteScope,
  onSiteScopeChange,
  sites,
  fallbackSiteId,
  onOpenWorkerCalendar,
  onOpenWorkerPaySlip,
  onDownloadMasterExcel,
  onPrintDashboardPdf,
  onDownloadWorkerExcel,
  onPrintWorkerMonthlyPdf,
  isExportingMasterExcel = false,
}: PaymentDashboardPageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilterMode>('ALL');
  const [designationFilter, setDesignationFilter] = useState<string>('ALL');

  const siteById = useMemo(() => {
    const m = new Map<string, SiteProfile>();
    for (const s of sites) m.set(s.id, s);
    return m;
  }, [sites]);

  const { year, month } = parseMonthKey(monthKey);
  const yearOptions = useMemo(() => {
    const cy = new Date().getFullYear();
    const list: number[] = [];
    for (let y = cy - 3; y <= cy + 2; y++) list.push(y);
    if (!list.includes(year)) list.push(year);
    return list.sort((a, b) => a - b);
  }, [year]);

  const designationOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_DESIGNATIONS);
    for (const r of metrics.rows) {
      if (r.worker.designation) set.add(r.worker.designation);
    }
    return Array.from(set);
  }, [metrics.rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return metrics.rows.filter(({ worker, summary }) => {
      if (quickFilter === 'DAILY_WAGE' && worker.payType !== 'DAILY_WAGE') return false;
      if (quickFilter === 'MONTHLY_SALARY' && worker.payType !== 'MONTHLY_SALARY') return false;
      if (quickFilter === 'UNPAID_ONLY' && summary.netPayable <= 0.01) return false;
      if (designationFilter !== 'ALL' && worker.designation !== designationFilter) return false;
      if (
        q &&
        !worker.name.toLowerCase().includes(q) &&
        !worker.designation.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [metrics.rows, searchQuery, quickFilter, designationFilter]);

  const tableTotals = useMemo(() => {
    return filteredRows.reduce(
      (acc, { summary }) => ({
        days: acc.days + summary.effectiveDays,
        ot: acc.ot + summary.totalOtHours,
        gross: acc.gross + summary.grossEarned,
        advance: acc.advance + summary.totalAdvance,
        paid: acc.paid + summary.alreadyPaid,
        net: acc.net + summary.netPayable,
      }),
      { days: 0, ot: 0, gross: 0, advance: 0, paid: 0, net: 0 }
    );
  }, [filteredRows]);

  return (
    <div className="space-y-6" data-testid="payment-dashboard-page">
      {/* Top Month & Export Control Bar */}
      <div className="ron-glass-card flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-3">
          {/* Month / Year Switcher */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous dashboard month"
              onClick={() => onMonthKeyChange(shiftMonthKey(monthKey, -1))}
              className="ron-icon-btn h-9 w-9"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <select
              aria-label="Dashboard month"
              value={month}
              onChange={(e) => onMonthKeyChange(formatMonthKey(year, Number(e.target.value)))}
              className="h-9 rounded-xl border border-black/[0.09] bg-white/80 px-3 text-xs font-semibold text-[#121614] focus:border-[#121614] focus:outline-none dark:border-white/[0.11] dark:bg-[#080C0A] dark:text-[#F4F6F5] dark:focus:border-white/50"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="Dashboard year"
              value={year}
              onChange={(e) => onMonthKeyChange(formatMonthKey(Number(e.target.value), month))}
              className="h-9 rounded-xl border border-black/[0.09] bg-white/80 px-3 font-mono text-xs font-semibold tabular-nums text-[#121614] focus:border-[#121614] focus:outline-none dark:border-white/[0.11] dark:bg-[#080C0A] dark:text-[#F4F6F5] dark:focus:border-white/50"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Next dashboard month"
              onClick={() => onMonthKeyChange(shiftMonthKey(monthKey, 1))}
              className="ron-icon-btn h-9 w-9"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* All-Time Pending Carry-Forward Indicator */}
          <div
            data-testid="prior-carry-forward-indicator"
            className="inline-flex items-center gap-2 rounded-full border border-black/[0.06] bg-black/[0.03] px-3.5 py-1.5 text-xs dark:border-white/[0.09] dark:bg-white/[0.05]"
            title="Net unpaid balance summed across all months prior to the selected month"
          >
            <History
              className={`h-3.5 w-3.5 ${
                metrics.allTimePriorCarryForward > 0
                  ? 'text-[#B25E00] dark:text-[#FF9F0A]'
                  : 'text-[#6E6E73] dark:text-[#86868B]'
              }`}
            />
            <span className="text-[#6E6E73] dark:text-[#86868B]">
              Prior Carry-Forward:
            </span>
            <span
              className={`font-mono font-semibold tabular-nums ${
                metrics.allTimePriorCarryForward > 0
                  ? 'text-[#B25E00] dark:text-[#FF9F0A]'
                  : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
              }`}
            >
              ₹{formatRupeesCompact(metrics.allTimePriorCarryForward)}
            </span>
          </div>
        </div>

        {/* Master Export Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onPrintDashboardPdf}
            data-testid="download-dashboard-pdf-btn"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.08] bg-black/[0.04] px-4 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.08] active:scale-[0.98] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#86868B]" />
            <span>Dashboard PDF (A4 Landscape)</span>
          </button>

          <button
            type="button"
            disabled={isExportingMasterExcel}
            onClick={onDownloadMasterExcel}
            data-testid="download-master-excel-btn"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
          >
            {isExportingMasterExcel ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5" />
            )}
            <span>Download Monthly Master Excel (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* TOP 5 SMOKY-GLASS KPI TELEMETRY CARDS */}
      <div
        data-testid="dashboard-kpi-strip"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="text-[10.5px] font-semibold tracking-[0.09em] uppercase text-[#5C6660] dark:text-[#8E9B94]">
              01 · Wages Paid
            </div>
            <div
              data-testid="kpi-daily-wages-paid"
              className="ron-heading mt-2 font-mono text-2xl font-normal tracking-tight tabular-nums text-[#121614] dark:text-[#F4F6F5]"
            >
              ₹{formatRupeesCompact(metrics.totalDailyWagesPaid)}
            </div>
            <div className="mt-1 text-[11px] text-[#5C6660] dark:text-[#8E9B94]">
              Daily-wage settled payouts
            </div>
          </div>
          <div className="mt-3.5 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full bg-[#121614]/60 dark:bg-white/60"
              style={{
                width: `${metrics.grandGrossEarned > 0 ? Math.min(100, Math.round((metrics.totalDailyWagesPaid / metrics.grandGrossEarned) * 100)) : 0}%`,
              }}
            />
          </div>
        </div>

        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="text-[10.5px] font-semibold tracking-[0.09em] uppercase text-[#5C6660] dark:text-[#8E9B94]">
              02 · Salary Paid
            </div>
            <div
              data-testid="kpi-monthly-salary-paid"
              className="ron-heading mt-2 font-mono text-2xl font-normal tracking-tight tabular-nums text-[#121614] dark:text-[#F4F6F5]"
            >
              ₹{formatRupeesCompact(metrics.totalMonthlySalaryPaid)}
            </div>
            <div className="mt-1 text-[11px] text-[#5C6660] dark:text-[#8E9B94]">
              Monthly staff settled payouts
            </div>
          </div>
          <div className="mt-3.5 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full bg-[#5C6660] dark:bg-[#94A39B]"
              style={{
                width: `${metrics.grandGrossEarned > 0 ? Math.min(100, Math.round((metrics.totalMonthlySalaryPaid / metrics.grandGrossEarned) * 100)) : 0}%`,
              }}
            />
          </div>
        </div>

        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="text-[10.5px] font-semibold tracking-[0.09em] uppercase text-[#5C6660] dark:text-[#8E9B94]">
              03 · Advance Paid
            </div>
            <div
              data-testid="kpi-total-advance"
              className="ron-heading mt-2 font-mono text-2xl font-normal tracking-tight tabular-nums text-[#B25E00] dark:text-[#FBBF24]"
            >
              ₹{formatRupeesCompact(metrics.totalAdvancePaid)}
            </div>
            <div className="mt-1 text-[11px] text-[#5C6660] dark:text-[#8E9B94]">
              All workers · {formatMonthLabel(monthKey)}
            </div>
          </div>
          <div className="mt-3.5 h-[2px] w-full overflow-hidden rounded-full bg-[#F59E0B]/15">
            <div
              className="h-full bg-[#F59E0B] dark:bg-[#FBBF24]"
              style={{
                width: `${metrics.grandGrossEarned > 0 ? Math.min(100, Math.round((metrics.totalAdvancePaid / metrics.grandGrossEarned) * 100)) : 0}%`,
              }}
            />
          </div>
        </div>

        <div className="ron-glass-card flex flex-col justify-between border-[#108258]/25 bg-[#108258]/[0.05] p-5 dark:border-[#34D399]/25 dark:bg-[#108258]/[0.10]">
          <div>
            <div className="text-[10.5px] font-semibold tracking-[0.09em] uppercase text-[#0F6B48] dark:text-[#34D399]">
              04 · Net Payable
            </div>
            <div
              data-testid="kpi-total-payable"
              className="ron-heading mt-2 font-mono text-2xl font-normal tracking-tight tabular-nums text-[#0F6B48] dark:text-[#34D399]"
            >
              ₹{formatRupeesCompact(metrics.totalPayable)}
            </div>
            <div className="mt-1 text-[11px] text-[#0F6B48]/80 dark:text-[#34D399]/80">
              Remaining unpaid balance
            </div>
          </div>
          <div className="mt-3.5 h-[2px] w-full overflow-hidden rounded-full bg-[#108258]/15 dark:bg-[#34D399]/15">
            <div
              className="h-full bg-[#108258] dark:bg-[#34D399]"
              style={{ width: `${metrics.unpaidPercent}%` }}
            />
          </div>
        </div>

        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-[0.09em] uppercase text-[#5C6660] dark:text-[#8E9B94]">
              <span>05 · Grand Gross</span>
              <span className="font-mono font-semibold normal-case tracking-normal tabular-nums text-[#121614] dark:text-[#F4F6F5]">
                {metrics.paidPercent}% paid
              </span>
            </div>
            <div
              data-testid="kpi-grand-gross"
              className="ron-heading mt-2 font-mono text-2xl font-normal tracking-tight tabular-nums text-[#121614] dark:text-[#F4F6F5]"
            >
              ₹{formatRupeesCompact(metrics.grandGrossEarned)}
            </div>
          </div>
          {/* Paid vs. Unpaid Percentage Hairline */}
          <div className="mt-3 space-y-1">
            <div className="h-[3px] w-full overflow-hidden rounded-full bg-black/[0.08] dark:bg-white/[0.12]">
              <div
                className="h-full rounded-full bg-[#108258] transition-all duration-500 dark:bg-[#34D399]"
                style={{ width: `${metrics.paidPercent}%` }}
              />
            </div>
            <div className="flex justify-between font-mono text-[10px] tabular-nums text-[#5C6660] dark:text-[#8E9B94]">
              <span>Disbursed {metrics.paidPercent}%</span>
              <span>Unpaid {metrics.unpaidPercent}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* INTERACTIVE VISUAL CHARTS (DONUT + GROUPED BAR) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <PayrollDonutChart metrics={metrics} />
        </div>
        <div className="lg:col-span-7">
          <WorkerComparisonBarChart
            rows={filteredRows}
            onSelectWorker={onOpenWorkerCalendar}
          />
        </div>
      </div>

      {/* MASTER ALL-WORKERS TABLE (Tier-2 High-Contrast Surface) */}
      <div className="ron-table-surface overflow-hidden">
        {/* Search & Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Apple Segmented Site Scope Pill */}
            <div
              role="group"
              aria-label="Payment dashboard site scope"
              className="inline-flex items-center rounded-full border border-black/[0.08] bg-black/[0.04] p-0.5 text-[11px] font-semibold dark:border-white/[0.1] dark:bg-white/[0.06]"
            >
              <button
                type="button"
                data-testid="payroll-site-scope-active"
                onClick={() => onSiteScopeChange('active')}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                  siteScope === 'active'
                    ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                <Building2 className="h-3 w-3" />
                <span className="max-w-[160px] truncate">Active Site ({activeSiteName})</span>
              </button>
              <button
                type="button"
                data-testid="payroll-site-scope-all"
                onClick={() => onSiteScopeChange('all')}
                className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                  siteScope === 'all'
                    ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                All Sites
              </button>
            </div>

            <div className="relative w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#86868B]" />
              <input
                type="search"
                aria-label="Search payroll workers"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search worker or role..."
                className="h-9 w-full rounded-xl border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50"
              />
            </div>

            {/* Quick Segment Filters */}
            <div className="inline-flex flex-wrap items-center gap-0.5 rounded-full border border-black/[0.06] bg-black/[0.04] p-0.5 text-[11px] font-semibold dark:border-white/[0.09] dark:bg-white/[0.05]">
              {(
                [
                  { id: 'ALL', label: 'All' },
                  { id: 'DAILY_WAGE', label: 'Daily Wage' },
                  { id: 'MONTHLY_SALARY', label: 'Monthly Salary' },
                  { id: 'UNPAID_ONLY', label: 'Unpaid Balance Only' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQuickFilter(tab.id)}
                  className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                    quickFilter === tab.id
                      ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Filter dashboard by designation"
              value={designationFilter}
              onChange={(e) => setDesignationFilter(e.target.value)}
              className="h-9 rounded-xl border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
            >
              <option value="ALL">All Designations</option>
              {designationOptions.map((role) => (
                <option key={role} value={role}>
                  {role}
                </option>
              ))}
            </select>

            {archivedCount > 0 && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.06] bg-black/[0.03] px-3 py-1.5 text-xs font-medium text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#86868B]">
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={(e) => onShowArchivedChange(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-neutral-400 accent-[#1D1D1F] dark:accent-white"
                />
                <span>Archived ({archivedCount})</span>
              </label>
            )}
          </div>
        </div>

        {/* Scrollable Master Table with Sticky Footer */}
        <div className="max-h-[540px] overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-black/[0.06] bg-[#F5F5F7]/95 text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] backdrop-blur-md dark:border-white/[0.08] dark:bg-[#161618]/95 dark:text-[#86868B]">
              <tr>
                <th className="px-5 py-3.5 font-semibold">Worker Name</th>
                <th className="px-3.5 py-3.5 font-semibold">Designation</th>
                <th className="px-3.5 py-3.5 font-semibold">Pay Type & Rate</th>
                <th className="px-3.5 py-3.5 text-center font-semibold">Total Days</th>
                <th className="px-3.5 py-3.5 text-right font-semibold">O/T Hrs</th>
                <th className="px-3.5 py-3.5 text-right font-semibold">Gross Earned (₹)</th>
                <th className="px-3.5 py-3.5 text-right font-semibold">Advance Paid (₹)</th>
                <th className="px-3.5 py-3.5 text-right font-semibold">Settled / Paid (₹)</th>
                <th className="px-3.5 py-3.5 text-right font-semibold">Net Payable (₹)</th>
                <th className="px-5 py-3.5 text-right font-semibold">Quick Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={10}
                    className="px-5 py-12 text-center text-[#6E6E73] dark:text-[#86868B]"
                  >
                    No workers match the active search or filter criteria.
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ worker, summary }) => (
                  <tr
                    key={worker.id}
                    data-testid={`dashboard-row-${worker.id}`}
                    className="transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                  >
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenWorkerCalendar(worker.id)}
                          className="text-left text-sm font-semibold tracking-tight text-[#1D1D1F] transition-opacity hover:opacity-70 hover:underline dark:text-[#F5F5F7]"
                        >
                          {worker.name}
                        </button>
                        {siteScope === 'all' && (() => {
                          const s = siteById.get(getWorkerPrimarySiteId(worker, fallbackSiteId));
                          if (!s) return null;
                          return (
                            <span
                              data-testid={`dashboard-site-badge-${worker.id}`}
                              className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] px-2 py-0.5 text-[10px] font-semibold text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-[#AEAEB2]"
                            >
                              {s.name}
                            </span>
                          );
                        })()}
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-[#6E6E73] dark:text-[#86868B]">
                      {worker.designation}
                    </td>
                    <td className="px-3.5 py-3 font-mono tabular-nums text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80 whitespace-nowrap">
                      {worker.payType === 'MONTHLY_SALARY'
                        ? `Monthly · ₹${formatRupeesCompact(worker.monthlySalary)}`
                        : `Daily · ₹${formatRupeesCompact(worker.dailyWageRate)}`}
                    </td>
                    <td className="px-3.5 py-3 text-center">
                      <button
                        type="button"
                        data-testid={`dashboard-days-badge-${worker.id}`}
                        onClick={() => onOpenWorkerCalendar(worker.id)}
                        title={`Open ${worker.name}'s interactive monthly attendance calendar`}
                        className="inline-flex items-center gap-1 rounded-full border border-[#0A84FF]/25 bg-[#0A84FF]/[0.08] px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[#0066CC] transition-colors hover:bg-[#0A84FF]/[0.16] dark:border-[#0A84FF]/30 dark:bg-[#0A84FF]/[0.14] dark:text-[#0A84FF] dark:hover:bg-[#0A84FF]/[0.24]"
                      >
                        <CalendarDays className="h-3 w-3" />
                        <span>{summary.effectiveDays}d</span>
                      </button>
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                      {summary.totalOtHours}h
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                      ₹{formatRupeesCompact(summary.grossEarned)}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono font-semibold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                      ₹{formatRupeesCompact(summary.totalAdvance)}
                    </td>
                    <td className="px-3.5 py-3 text-right font-mono font-semibold tabular-nums text-[#6E6E73] dark:text-[#A1A1AA]">
                      ₹{formatRupeesCompact(summary.alreadyPaid)}
                    </td>
                    <td
                      className={`px-3.5 py-3 text-right font-mono text-sm font-semibold tabular-nums ${
                        summary.netPayable < 0
                          ? 'text-[#D70015] dark:text-[#FF453A]'
                          : summary.netPayable === 0
                            ? 'text-[#6E6E73] dark:text-[#6E6E73]'
                            : 'text-[#146C2E] dark:text-[#30D158]'
                      }`}
                    >
                      ₹{formatRupeesCompact(summary.netPayable)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          data-testid={`dashboard-payslip-btn-${worker.id}`}
                          onClick={() => onOpenWorkerPaySlip(worker.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[#121614] px-3 text-[11px] font-semibold text-white transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-black dark:hover:bg-[#E5ECE8] whitespace-nowrap"
                        >
                          <Wallet className="h-3 w-3" />
                          Pay Slip
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadWorkerExcel(worker)}
                          aria-label={`Download ${worker.name} monthly Excel`}
                          title={`Download ${worker.name}'s monthly Excel (.xlsx)`}
                          className="ron-icon-btn h-8 w-8"
                        >
                          <FileSpreadsheet className="h-3.5 w-3.5 text-[#0F6B48] dark:text-[#34D399]" />
                        </button>
                        <button
                          type="button"
                          data-testid={`dashboard-worker-pdf-btn-${worker.id}`}
                          onClick={() => onPrintWorkerMonthlyPdf(worker)}
                          aria-label={`Download ${worker.name} monthly PDF`}
                          title={`Download ${worker.name}'s monthly A4 Portrait PDF`}
                          className="ron-icon-btn h-8 w-8"
                        >
                          <FileText className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {/* Sticky Grand Total Footer Row */}
            <tfoot className="sticky bottom-0 z-10 border-t border-black/[0.1] bg-[#EFEFED]/95 font-semibold text-[#121614] backdrop-blur-md dark:border-white/[0.12] dark:bg-[#111714]/95 dark:text-[#F4F6F5]">
              <tr>
                <td colSpan={3} className="px-5 py-3.5 text-xs tracking-wide uppercase">
                  Grand Total ({filteredRows.length}{' '}
                  {filteredRows.length === 1 ? 'worker' : 'workers'})
                </td>
                <td className="px-3.5 py-3.5 text-center font-mono tabular-nums">
                  {tableTotals.days}d
                </td>
                <td className="px-3.5 py-3.5 text-right font-mono tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                  {tableTotals.ot}h
                </td>
                <td className="px-3.5 py-3.5 text-right font-mono tabular-nums">
                  ₹{formatRupeesCompact(tableTotals.gross)}
                </td>
                <td className="px-3.5 py-3.5 text-right font-mono tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                  ₹{formatRupeesCompact(tableTotals.advance)}
                </td>
                <td className="px-3.5 py-3.5 text-right font-mono tabular-nums text-[#6E6E73] dark:text-[#A1A1AA]">
                  ₹{formatRupeesCompact(tableTotals.paid)}
                </td>
                <td className="px-3.5 py-3.5 text-right font-mono text-sm tabular-nums text-[#146C2E] dark:text-[#30D158]">
                  ₹{formatRupeesCompact(tableTotals.net)}
                </td>
                <td className="px-5 py-3.5 text-right text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  {formatMonthLabel(monthKey)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
