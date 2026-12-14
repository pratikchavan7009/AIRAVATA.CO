import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  FileText,
  Loader2,
  Receipt,
  Search,
} from 'lucide-react';
import type { SiteProfile } from '../../types/sites.ts';
import type { SiteExpensesData } from '../../types/expenses.ts';
import { SiteFootprintGrid } from '../ui/ArchitecturalWireframes.tsx';
import {
  computeAllSitesExpenseSummary,
  formatIndianMoney,
  roundMoney,
  type SiteExpenseSummaryRow,
} from '../../utils/expenseCalculator.ts';
import {
  formatMonthKey,
  formatMonthLabel,
  parseMonthKey,
  shiftMonthKey,
} from '../../utils/workerCalculator.ts';

const MONTH_NAMES = [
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
];

// High-contrast monochrome + architectural telemetry palette for site donut slices
const SITE_DONUT_COLORS = [
  '#34D399',
  '#E6ECE9',
  '#FBBF24',
  '#9CA7A2',
  '#64726C',
  '#FB7185',
  '#CBD5D0',
  '#47524D',
];

const SITE_DONUT_COLORS_LIGHT = [
  '#108258',
  '#121614',
  '#B25E00',
  '#5F6A65',
  '#8E9994',
  '#D70015',
  '#3F4A45',
  '#73827A',
];

interface AllSitesExpensesOverviewTabProps {
  sites: SiteProfile[];
  data: SiteExpensesData;
  monthKey: string;
  allMonths: boolean;
  yearOptions: number[];
  isExportingAllSitesExcel: boolean;
  onMonthKeyChange: (nextKey: string) => void;
  onAllMonthsChange: (nextAll: boolean) => void;
  onOpenSiteProfile: (siteId: string) => void;
  onOpenSiteRegister: (siteName: string, siteId?: string) => void;
  onDownloadSingleSitePdf: (siteName: string) => void;
  onDownloadAllSitesExcel: () => void;
  onDownloadAllSitesPdf: () => void;
}

function getStatusPill(status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED') {
  if (status === 'ACTIVE') {
    return {
      label: 'Active',
      dot: 'bg-[#108258] dark:bg-[#34D399]',
      cls: 'ron-pill-emerald',
    };
  }
  if (status === 'ON_HOLD') {
    return {
      label: 'On Hold',
      dot: 'bg-[#F59E0B] dark:bg-[#FBBF24]',
      cls: 'ron-pill-amber',
    };
  }
  return {
    label: 'Completed',
    dot: 'bg-[#73827A]',
    cls: 'ron-pill-neutral',
  };
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeDonutArc(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  if (
    !Number.isFinite(startAngle) ||
    !Number.isFinite(endAngle) ||
    endAngle <= startAngle
  ) {
    return '';
  }
  const clampedEnd = Math.min(endAngle, startAngle + 359.95);
  const startOuter = polarToCartesian(cx, cy, outerR, clampedEnd);
  const endOuter = polarToCartesian(cx, cy, outerR, startAngle);
  const startInner = polarToCartesian(cx, cy, innerR, clampedEnd);
  const endInner = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArc = clampedEnd - startAngle <= 180 ? '0' : '1';
  return [
    'M',
    startOuter.x.toFixed(2),
    startOuter.y.toFixed(2),
    'A',
    outerR,
    outerR,
    0,
    largeArc,
    0,
    endOuter.x.toFixed(2),
    endOuter.y.toFixed(2),
    'L',
    endInner.x.toFixed(2),
    endInner.y.toFixed(2),
    'A',
    innerR,
    innerR,
    0,
    largeArc,
    1,
    startInner.x.toFixed(2),
    startInner.y.toFixed(2),
    'Z',
  ].join(' ');
}

function compactInrAxis(val: number): string {
  if (val <= 0) return '₹0';
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`;
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`;
  return `₹${Math.round(val)}`;
}

export const AllSitesExpensesOverviewTab: React.FC<AllSitesExpensesOverviewTabProps> = ({
  sites,
  data,
  monthKey,
  allMonths,
  yearOptions,
  isExportingAllSitesExcel,
  onMonthKeyChange,
  onAllMonthsChange,
  onOpenSiteProfile,
  onOpenSiteRegister,
  onDownloadSingleSitePdf,
  onDownloadAllSitesExcel,
  onDownloadAllSitesPdf,
}) => {
  const [siteSearch, setSiteSearch] = useState<string>('');
  const [hoveredDonutSite, setHoveredDonutSite] = useState<string | null>(null);
  const [hoveredBarSite, setHoveredBarSite] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  const handleCopySiteCode = (code: string) => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    setCopiedCode(code);
    window.setTimeout(() => {
      setCopiedCode((prev) => (prev === code ? null : prev));
    }, 1500);
  };

  const { year, month } = parseMonthKey(monthKey);
  const periodLabel = allMonths ? 'All Time' : formatMonthLabel(monthKey);

  const summary = useMemo(
    () =>
      computeAllSitesExpenseSummary({
        sites,
        data,
        monthKey,
        allMonths,
      }),
    [sites, data, monthKey, allMonths]
  );

  const visibleRows = useMemo(() => {
    const q = siteSearch.trim().toLowerCase();
    if (!q) return summary.rows;
    return summary.rows.filter(
      (r) =>
        r.siteName.toLowerCase().includes(q) ||
        r.siteCode.toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q)
    );
  }, [summary.rows, siteSearch]);

  const footerTotals = useMemo(() => {
    let bills = 0;
    let total = 0;
    let paid = 0;
    let pending = 0;
    let petty = 0;
    let share = 0;
    for (const r of visibleRows) {
      bills += r.billsCount;
      total = roundMoney(total + r.totalExpense);
      paid = roundMoney(paid + r.paidAmount);
      pending = roundMoney(pending + r.pendingUdhaar);
      petty = roundMoney(petty + r.pettyCashBalance);
      share = Math.round((share + r.sharePercent) * 10) / 10;
    }
    return {
      bills,
      total,
      paid,
      pending,
      petty,
      share: Math.min(100, share),
    };
  }, [visibleRows]);

  // Donut Chart geometry (sites with > 0 spend)
  const donutSlices = useMemo(() => {
    const active = summary.rows.filter((r) => r.totalExpense > 0);
    let cursor = 0;
    return active.map((row, idx) => {
      const sweep =
        summary.grandTotalExpenses > 0
          ? (row.totalExpense / summary.grandTotalExpenses) * 360
          : 0;
      const startAngle = cursor;
      const endAngle = cursor + sweep;
      cursor = endAngle;
      return {
        row,
        startAngle,
        endAngle,
        darkColor: SITE_DONUT_COLORS[idx % SITE_DONUT_COLORS.length],
        lightColor: SITE_DONUT_COLORS_LIGHT[idx % SITE_DONUT_COLORS_LIGHT.length],
      };
    });
  }, [summary.rows, summary.grandTotalExpenses]);

  const activeDonutInfo = useMemo(() => {
    if (!hoveredDonutSite) return null;
    return summary.rows.find((r) => r.siteName === hoveredDonutSite) || null;
  }, [hoveredDonutSite, summary.rows]);

  // Grouped Bar Chart scaling (always divisible by 4 for crisp Y-axis ticks)
  const barMaxVal = useMemo(() => {
    let mx = 0;
    for (const r of visibleRows) {
      mx = Math.max(mx, r.paidAmount, r.pendingUdhaar);
    }
    if (mx <= 0) return 10000;
    const rawStep = mx / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const niceStep = Math.ceil(rawStep / mag) * mag;
    return niceStep * 4;
  }, [visibleRows]);

  const hoveredBarRow: SiteExpenseSummaryRow | null = useMemo(() => {
    if (!hoveredBarSite) return null;
    return visibleRows.find((r) => r.siteName === hoveredBarSite) || null;
  }, [hoveredBarSite, visibleRows]);

  return (
    <div className="space-y-6" data-testid="all-sites-expenses-overview">
      {/* 1. PERIOD CONTROLS + SEARCH + MULTI-SITE EXPORT ACTIONS */}
      <section className="ron-glass-card flex flex-col gap-3 px-5 py-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Month & Year Stepper */}
          <div className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.1] dark:bg-[#080C0A]">
            <button
              type="button"
              disabled={allMonths}
              aria-label="Overview previous month"
              onClick={() => onMonthKeyChange(shiftMonthKey(monthKey, -1))}
              className="ron-icon-btn !h-7 !w-7 disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <select
              aria-label="Overview month"
              disabled={allMonths}
              value={month}
              onChange={(e) => onMonthKeyChange(formatMonthKey(year, Number(e.target.value)))}
              className="h-7 rounded-lg bg-transparent px-1.5 text-xs font-semibold text-[#121614] focus:outline-none disabled:opacity-45 dark:bg-[#080C0A] dark:text-[#E6ECE9]"
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="Overview year"
              disabled={allMonths}
              value={year}
              onChange={(e) => onMonthKeyChange(formatMonthKey(Number(e.target.value), month))}
              className="h-7 rounded-lg bg-transparent px-1.5 font-mono text-xs font-semibold tabular-nums text-[#121614] focus:outline-none disabled:opacity-45 dark:bg-[#080C0A] dark:text-[#E6ECE9]"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={allMonths}
              aria-label="Overview next month"
              onClick={() => onMonthKeyChange(shiftMonthKey(monthKey, 1))}
              className="ron-icon-btn !h-7 !w-7 disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* All Time Toggle */}
          <button
            type="button"
            data-testid="overview-all-time-toggle"
            aria-pressed={allMonths}
            onClick={() => onAllMonthsChange(!allMonths)}
            className={`inline-flex h-9 items-center rounded-full px-3.5 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
              allMonths
                ? 'bg-[#121614] text-white dark:bg-[#E6ECE9] dark:text-[#050706]'
                : 'border border-black/[0.08] bg-black/[0.03] text-[#121614] hover:bg-black/[0.07] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#E6ECE9] dark:hover:bg-white/[0.12]'
            }`}
          >
            All Time
          </button>

          {/* Search Sites */}
          <div className="relative min-w-[200px] flex-1 sm:w-60 sm:flex-none">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5F6A65] dark:text-[#8E9994]" />
            <input
              type="search"
              data-testid="overview-site-search"
              aria-label="Search sites in expenses overview"
              value={siteSearch}
              onChange={(e) => setSiteSearch(e.target.value)}
              placeholder="Search sites or code..."
              className="h-9 w-full rounded-full border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3.5 text-xs text-[#121614] placeholder:text-[#5F6A65] focus:border-[#121614] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#080C0A] dark:text-[#E6ECE9] dark:placeholder:text-[#73827A] dark:focus:border-[#34D399]/60"
            />
          </div>
        </div>

        {/* Multi-Site Export Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="download-all-sites-pdf-btn"
            onClick={onDownloadAllSitesPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-white/90 px-4 text-xs font-semibold text-[#121614] transition-all hover:bg-black/[0.05] active:scale-[0.98] dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-[#E6ECE9] dark:hover:bg-white/[0.14] whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Download All-Sites PDF</span>
          </button>

          <button
            type="button"
            data-testid="download-all-sites-excel-btn"
            disabled={isExportingAllSitesExcel}
            onClick={onDownloadAllSitesExcel}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#121614] px-4 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] disabled:opacity-50 dark:bg-[#E6ECE9] dark:text-[#050706] dark:hover:bg-white whitespace-nowrap"
          >
            {isExportingAllSitesExcel ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-3.5 w-3.5" />
            )}
            <span>Download All-Sites Excel (.xlsx)</span>
          </button>
        </div>
      </section>

      {/* 2. TOP 4 ALL-SITES CONSOLIDATED KPI CARDS */}
      <section
        data-testid="all-sites-kpi-grid"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Grand Total Expenses */}
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#5F6A65] dark:text-[#8E9994]">
                1. Grand Total Expenses
              </span>
              <span className="ron-pill-neutral font-mono !text-[10px]">
                {summary.rows.length} {summary.rows.length === 1 ? 'Site' : 'Sites'}
              </span>
            </div>
            <div
              data-testid="overview-kpi-grand-total"
              className="ron-heading mt-2.5 font-mono text-2xl tabular-nums text-[#121614] dark:text-[#E6ECE9]"
            >
              ₹{formatIndianMoney(summary.grandTotalExpenses)}
            </div>
          </div>
          <div className="mt-3 border-t border-black/[0.06] pt-2.5 text-[11.5px] text-[#5F6A65] dark:border-white/[0.07] dark:text-[#8E9994]">
            {periodLabel} · {summary.totalBillsCount}{' '}
            {summary.totalBillsCount === 1 ? 'bill' : 'bills'} across all sites
          </div>
        </div>

        {/* KPI 2: Total Paid Out + % Paid Bar */}
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#5F6A65] dark:text-[#8E9994]">
                2. Total Paid Out
              </span>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-[#108258] dark:text-[#34D399]">
                {summary.paidPercent.toFixed(0)}% paid
              </span>
            </div>
            <div
              data-testid="overview-kpi-total-paid"
              className="ron-heading mt-2.5 font-mono text-2xl tabular-nums text-[#108258] dark:text-[#34D399]"
            >
              ₹{formatIndianMoney(summary.grandTotalPaid)}
            </div>
          </div>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.09]">
            <div
              className="h-full rounded-full bg-[#108258] transition-all duration-500 dark:bg-[#34D399]"
              style={{ width: `${Math.min(100, Math.max(0, summary.paidPercent))}%` }}
            />
          </div>
        </div>

        {/* KPI 3: Total Pending Udhaar */}
        <div
          className={`ron-glass-card flex flex-col justify-between p-5 ${
            summary.grandTotalPending > 0
              ? '!border-[#F59E0B]/30 dark:!border-[#FBBF24]/25'
              : ''
          }`}
        >
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#B25E00] dark:text-[#FBBF24]">
                3. Total Pending Udhaar
              </span>
              <span
                className={`h-2 w-2 rounded-full ${
                  summary.grandTotalPending > 0
                    ? 'bg-[#F59E0B] shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                    : 'bg-[#73827A]/40'
                }`}
              />
            </div>
            <div
              data-testid="overview-kpi-total-pending"
              className={`ron-heading mt-2.5 font-mono text-2xl tabular-nums ${
                summary.grandTotalPending > 0
                  ? 'text-[#B25E00] dark:text-[#FBBF24]'
                  : 'text-[#121614] dark:text-[#E6ECE9]'
              }`}
            >
              ₹{formatIndianMoney(summary.grandTotalPending)}
            </div>
          </div>
          <div className="mt-3 border-t border-black/[0.06] pt-2.5 text-[11.5px] text-[#5F6A65] dark:border-white/[0.07] dark:text-[#8E9994]">
            {summary.pendingBillsCount} unpaid {summary.pendingBillsCount === 1 ? 'bill' : 'bills'}{' '}
            company-wide
          </div>
        </div>

        {/* KPI 4: Petty Cash-in-Hand & GST ITC */}
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#5F6A65] dark:text-[#8E9994]">
                4. Petty Cash &amp; GST ITC
              </span>
              <span className="h-2 w-2 rounded-full bg-[#108258] dark:bg-[#34D399]" />
            </div>
            <div
              data-testid="overview-kpi-petty-cash"
              className={`ron-heading mt-2.5 font-mono text-2xl tabular-nums ${
                summary.grandTotalPettyCash < 0
                  ? 'text-[#D70015] dark:text-[#FB7185]'
                  : 'text-[#121614] dark:text-[#E6ECE9]'
              }`}
            >
              ₹{formatIndianMoney(summary.grandTotalPettyCash)}
            </div>
          </div>
          <div className="mt-3 border-t border-black/[0.06] pt-2.5 font-mono text-[11px] tabular-nums text-[#5F6A65] dark:border-white/[0.07] dark:text-[#9CA7A2]">
            GST ITC: ₹{formatIndianMoney(summary.grandTotalGstItc)} ({summary.gstBillsCount}{' '}
            {summary.gstBillsCount === 1 ? 'invoice' : 'invoices'})
          </div>
        </div>
      </section>

      {/* 2.5 SITE TELEMETRY CARDS GRID (SMOKY GLASS + ARCHITECTURAL FOOTPRINT WIREFRAME) */}
      {visibleRows.length > 0 && (
        <section
          aria-label="Site expense telemetry cards"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {visibleRows.map((row) => {
            const st = getStatusPill(row.status);
            const footprintStatus: 'active' | 'pending' | 'alert' =
              row.pendingUdhaar > row.paidAmount && row.pendingUdhaar > 0
                ? 'alert'
                : row.pendingUdhaar > 0
                  ? 'pending'
                  : 'active';
            const paidPct =
              row.totalExpense > 0
                ? Math.min(100, Math.round((row.paidAmount / row.totalExpense) * 100))
                : 100;

            return (
              <article
                key={row.siteId || row.siteName}
                className="ron-glass-card flex flex-col justify-between p-5"
              >
                {/* Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="ron-heading truncate text-base text-[#121614] dark:text-[#E6ECE9]">
                        {row.siteName}
                      </h3>
                      <span className={st.cls}>
                        <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-[#5F6A65] dark:text-[#8E9994]">
                      <span>{row.siteCode}</span>
                      <button
                        type="button"
                        aria-label={`Copy site code ${row.siteCode}`}
                        title="Copy site code"
                        onClick={() => handleCopySiteCode(row.siteCode)}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#5F6A65] transition-colors hover:bg-black/[0.06] hover:text-[#121614] dark:text-[#8E9994] dark:hover:bg-white/[0.1] dark:hover:text-[#E6ECE9]"
                      >
                        {copiedCode === row.siteCode ? (
                          <Check className="h-3 w-3 text-[#108258] dark:text-[#34D399]" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                      </button>
                      <span>· {row.billsCount} {row.billsCount === 1 ? 'bill' : 'bills'}</span>
                      <span>· {row.sharePercent.toFixed(1)}%</span>
                    </div>
                  </div>

                  {row.siteId && (
                    <button
                      type="button"
                      title={`Open ${row.siteName} Site Profile`}
                      aria-label={`Open ${row.siteName} Site Profile`}
                      onClick={() => onOpenSiteProfile(row.siteId!)}
                      className="ron-icon-btn !h-8.5 !w-8.5 shrink-0"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {/* Miniature Architectural Footprint Radar */}
                <div className="mt-3 overflow-hidden rounded-[20px] border border-black/[0.06] bg-black/[0.02] px-2 py-1 dark:border-white/[0.07] dark:bg-[#070B09]">
                  <SiteFootprintGrid
                    status={footprintStatus}
                    label={`${row.siteCode} · ${paidPct}% PAID`}
                    className="h-24 w-full"
                  />
                </div>

                {/* Key-Value Hairline Telemetry Rows */}
                <div className="mt-3">
                  <div className="ron-kv-row">
                    <span className="ron-kv-label">Total Spent</span>
                    <span className="ron-kv-value">₹{formatIndianMoney(row.totalExpense)}</span>
                  </div>
                  <div className="ron-kv-row">
                    <span className="ron-kv-label">Paid Out</span>
                    <span className="ron-kv-value !text-[#108258] dark:!text-[#34D399]">
                      ₹{formatIndianMoney(row.paidAmount)}
                    </span>
                  </div>
                  <div className="ron-kv-row">
                    <span className="ron-kv-label">Pending Udhaar</span>
                    <span
                      className={`ron-kv-value ${
                        row.pendingUdhaar > 0
                          ? '!text-[#B25E00] dark:!text-[#FBBF24]'
                          : '!text-[#5F6A65] dark:!text-[#8E9994]'
                      }`}
                    >
                      ₹{formatIndianMoney(row.pendingUdhaar)}
                    </span>
                  </div>
                  <div className="ron-kv-row !border-b-0">
                    <span className="ron-kv-label">Petty Cash Bal.</span>
                    <span
                      className={`ron-kv-value ${
                        row.pettyCashBalance < 0
                          ? '!text-[#D70015] dark:!text-[#FB7185]'
                          : ''
                      }`}
                    >
                      ₹{formatIndianMoney(row.pettyCashBalance)}
                    </span>
                  </div>
                </div>

                {/* Footer Quick Actions */}
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
                  <button
                    type="button"
                    onClick={() => onOpenSiteRegister(row.siteName, row.siteId)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#121614] px-3.5 text-[11px] font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-[#E6ECE9] dark:text-[#050706] dark:hover:bg-white"
                  >
                    <Receipt className="h-3 w-3" />
                    <span>Open Register</span>
                  </button>
                  <button
                    type="button"
                    title={`Download ${row.siteName} Expense PDF`}
                    onClick={() => onDownloadSingleSitePdf(row.siteName)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-black/[0.09] bg-black/[0.03] px-3 text-[11px] font-semibold text-[#121614] transition-colors hover:bg-black/[0.07] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#E6ECE9] dark:hover:bg-white/[0.13]"
                  >
                    <FileText className="h-3 w-3" />
                    <span>Site PDF</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* 3. TWO INTERACTIVE RESPONSIVE SVG CHARTS */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* CHART 1: DONUT — EXPENSE SHARE BY SITE */}
        <div
          data-testid="all-sites-expense-donut"
          className="ron-glass-card p-5 lg:col-span-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                Expense Share by Site
              </h2>
              <p className="mt-0.5 text-[11.5px] text-[#6E6E73] dark:text-[#86868B]">
                Click any site slice to open its Expense Register
              </p>
            </div>
            <span className="rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 font-mono text-[10.5px] tabular-nums text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#A1A1A6]">
              {periodLabel}
            </span>
          </div>

          {donutSlices.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center text-center">
              <p className="text-xs font-medium text-[#6E6E73] dark:text-[#86868B]">
                No expenses logged across sites for {periodLabel}.
              </p>
            </div>
          ) : (
            <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
              {/* Interactive SVG Donut */}
              <div className="relative h-48 w-48 shrink-0">
                <svg
                  viewBox="0 0 200 200"
                  className="h-full w-full overflow-visible"
                  role="img"
                  aria-label="Expense Share by Site donut chart"
                >
                  {donutSlices.map((slice) => {
                    const isHover = hoveredDonutSite === slice.row.siteName;
                    const outerR = isHover ? 91 : 85;
                    const innerR = 54;
                    const d = describeDonutArc(
                      100,
                      100,
                      outerR,
                      innerR,
                      slice.startAngle,
                      slice.endAngle
                    );
                    return (
                      <g key={slice.row.siteName}>
                        {/* Light mode slice */}
                        <path
                          d={d}
                          fill={slice.lightColor}
                          data-testid={`site-donut-slice-${slice.row.siteCode}`}
                          onMouseEnter={() => setHoveredDonutSite(slice.row.siteName)}
                          onMouseLeave={() => setHoveredDonutSite(null)}
                          onClick={() => onOpenSiteRegister(slice.row.siteName, slice.row.siteId)}
                          className="cursor-pointer transition-all duration-200 dark:hidden"
                          style={{
                            opacity: hoveredDonutSite && !isHover ? 0.45 : 1,
                          }}
                        />
                        {/* Dark mode slice */}
                        <path
                          d={d}
                          fill={slice.darkColor}
                          onMouseEnter={() => setHoveredDonutSite(slice.row.siteName)}
                          onMouseLeave={() => setHoveredDonutSite(null)}
                          onClick={() => onOpenSiteRegister(slice.row.siteName, slice.row.siteId)}
                          className="hidden cursor-pointer transition-all duration-200 dark:inline"
                          style={{
                            opacity: hoveredDonutSite && !isHover ? 0.4 : 1,
                          }}
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Center Readout */}
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                  <span className="max-w-[96px] truncate text-[10px] font-medium uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                    {activeDonutInfo ? activeDonutInfo.siteCode : 'All Sites'}
                  </span>
                  <span className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                    ₹
                    {formatIndianMoney(
                      activeDonutInfo ? activeDonutInfo.totalExpense : summary.grandTotalExpenses
                    )}
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                    {activeDonutInfo
                      ? `${activeDonutInfo.sharePercent.toFixed(1)}% share`
                      : `${summary.totalBillsCount} bills`}
                  </span>
                </div>
              </div>

              {/* Interactive Legend */}
              <div className="min-w-0 flex-1 space-y-1.5 w-full">
                {donutSlices.map((slice) => {
                  const isHover = hoveredDonutSite === slice.row.siteName;
                  return (
                    <button
                      key={slice.row.siteName}
                      type="button"
                      onMouseEnter={() => setHoveredDonutSite(slice.row.siteName)}
                      onMouseLeave={() => setHoveredDonutSite(null)}
                      onClick={() => onOpenSiteRegister(slice.row.siteName, slice.row.siteId)}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
                        isHover
                          ? 'bg-black/[0.06] dark:bg-white/[0.09]'
                          : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full dark:hidden"
                          style={{ backgroundColor: slice.lightColor }}
                        />
                        <span
                          className="hidden h-2.5 w-2.5 shrink-0 rounded-full dark:inline-block"
                          style={{ backgroundColor: slice.darkColor }}
                        />
                        <span className="truncate text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {slice.row.siteName}
                        </span>
                      </div>
                      <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                        <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          ₹{formatIndianMoney(slice.row.totalExpense)}
                        </span>
                        <span className="ml-1.5 text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                          {slice.row.sharePercent.toFixed(1)}%
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* CHART 2: GROUPED BAR — PAID VS PENDING UDHAAR PER SITE */}
        <div
          data-testid="all-sites-paid-pending-chart"
          className="ron-glass-card p-5 lg:col-span-7"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="ron-heading text-sm text-[#121614] dark:text-[#E6ECE9]">
                Paid vs. Pending Udhaar per Site
              </h2>
              <p className="mt-0.5 text-[11.5px] text-[#5F6A65] dark:text-[#8E9994]">
                Spot unpaid supplier balances across every site at a glance
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-medium text-[#5F6A65] dark:text-[#8E9994]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#108258] dark:bg-[#34D399]" />
                Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#F59E0B] dark:bg-[#FBBF24]" />
                Pending Udhaar
              </span>
            </div>
          </div>

          {/* Hover Tooltip Strip */}
          <div className="mt-3 flex min-h-[30px] items-center justify-between rounded-xl border border-black/[0.05] bg-black/[0.02] px-3 py-1.5 text-[11px] dark:border-white/[0.07] dark:bg-[#080C0A]">
            {hoveredBarRow ? (
              <>
                <span className="font-semibold text-[#121614] dark:text-[#E6ECE9]">
                  {hoveredBarRow.siteName} ({hoveredBarRow.siteCode})
                </span>
                <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                  <span className="text-[#108258] dark:text-[#34D399]">
                    Paid: ₹{formatIndianMoney(hoveredBarRow.paidAmount)}
                  </span>
                  <span className="text-[#B25E00] dark:text-[#FBBF24]">
                    Pending: ₹{formatIndianMoney(hoveredBarRow.pendingUdhaar)}
                  </span>
                  <span className="text-[#5F6A65] dark:text-[#8E9994]">
                    Total: ₹{formatIndianMoney(hoveredBarRow.totalExpense)}
                  </span>
                </div>
              </>
            ) : (
              <span className="text-[#6E6E73] dark:text-[#86868B]">
                Hover any site bars for exact ₹ breakdown · Click a site to open its Expense Register
              </span>
            )}
          </div>

          {visibleRows.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-[#6E6E73] dark:text-[#86868B]">
              No matching sites found.
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              {(() => {
                const chartH = 190;
                const padTop = 14;
                const padBottom = 38;
                const padLeft = 54;
                const plotH = chartH - padTop - padBottom;
                const groupW = Math.max(88, Math.min(130, 520 / Math.max(1, visibleRows.length)));
                const svgW = Math.max(540, padLeft + visibleRows.length * groupW + 24);
                const gridTicks = [0, 0.25, 0.5, 0.75, 1];

                return (
                  <svg
                    viewBox={`0 0 ${svgW} ${chartH}`}
                    className="h-48 w-full min-w-[420px]"
                    role="img"
                    aria-label="Paid versus Pending Udhaar per site grouped bar chart"
                  >
                    {/* Horizontal Y Gridlines */}
                    {gridTicks.map((t) => {
                      const y = padTop + plotH * (1 - t);
                      const val = barMaxVal * t;
                      return (
                        <g key={t}>
                          <line
                            x1={padLeft}
                            y1={y}
                            x2={svgW - 12}
                            y2={y}
                            stroke="currentColor"
                            strokeOpacity={0.08}
                            strokeDasharray={t === 0 ? undefined : '3 3'}
                          />
                          <text
                            x={padLeft - 8}
                            y={y + 3.5}
                            textAnchor="end"
                            className="fill-[#6E6E73] font-mono text-[9.5px] dark:fill-[#86868B]"
                          >
                            {compactInrAxis(val)}
                          </text>
                        </g>
                      );
                    })}

                    {/* Grouped Bars per Site */}
                    {visibleRows.map((row, idx) => {
                      const cx = padLeft + idx * groupW + groupW / 2;
                      const barW = Math.min(24, groupW * 0.26);
                      const gap = 5;
                      const paidH =
                        row.paidAmount > 0
                          ? Math.max(4, (row.paidAmount / barMaxVal) * plotH)
                          : 2;
                      const pendH =
                        row.pendingUdhaar > 0
                          ? Math.max(4, (row.pendingUdhaar / barMaxVal) * plotH)
                          : 2;
                      const isHover = hoveredBarSite === row.siteName;
                      const pendingBarFill =
                        row.pendingUdhaar > row.paidAmount && row.pendingUdhaar > 0
                          ? '#FB7185'
                          : '#F59E0B';

                      return (
                        <g
                          key={row.siteName}
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredBarSite(row.siteName)}
                          onMouseLeave={() => setHoveredBarSite(null)}
                          onClick={() => onOpenSiteRegister(row.siteName, row.siteId)}
                        >
                          {isHover && (
                            <rect
                              x={cx - groupW / 2 + 6}
                              y={padTop - 4}
                              width={groupW - 12}
                              height={plotH + 8}
                              rx={10}
                              fill="currentColor"
                              fillOpacity={0.04}
                            />
                          )}

                          {/* Paid Bar (Architectural Emerald) */}
                          <rect
                            x={cx - barW - gap / 2}
                            y={padTop + plotH - paidH}
                            width={barW}
                            height={paidH}
                            rx={5}
                            fill={row.paidAmount > 0 ? '#108258' : 'currentColor'}
                            fillOpacity={row.paidAmount > 0 ? (isHover ? 1 : 0.9) : 0.12}
                            className="transition-all duration-200 dark:fill-[#34D399]"
                          />

                          {/* Pending Udhaar Bar (Amber / Crimson) */}
                          <rect
                            x={cx + gap / 2}
                            y={padTop + plotH - pendH}
                            width={barW}
                            height={pendH}
                            rx={5}
                            fill={row.pendingUdhaar > 0 ? pendingBarFill : 'currentColor'}
                            fillOpacity={row.pendingUdhaar > 0 ? (isHover ? 1 : 0.9) : 0.12}
                            className="transition-all duration-200"
                          />

                          {/* X-Axis Site Code + Short Name */}
                          <text
                            x={cx}
                            y={padTop + plotH + 15}
                            textAnchor="middle"
                            className="fill-[#1D1D1F] text-[10px] font-semibold dark:fill-[#F5F5F7]"
                          >
                            {row.siteName.length > 14
                              ? `${row.siteName.slice(0, 13)}…`
                              : row.siteName}
                          </text>
                          <text
                            x={cx}
                            y={padTop + plotH + 27}
                            textAnchor="middle"
                            className="fill-[#6E6E73] font-mono text-[9px] dark:fill-[#86868B]"
                          >
                            {row.siteCode} · {row.billsCount}b
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                );
              })()}
            </div>
          )}
        </div>
      </section>

      {/* 4. SITE-WISE MASTER SUMMARY TABLE */}
      <section
        data-testid="all-sites-summary-table"
        className="ron-table-surface overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="ron-heading text-sm text-[#121614] dark:text-[#E6ECE9]">
              Site-Wise Expense &amp; Payables Comparison
            </h2>
            <p className="mt-0.5 text-[11.5px] text-[#5F6A65] dark:text-[#8E9994]">
              Consolidated company ledger for {periodLabel} · Click any quick action to drill into a site
            </p>
          </div>
          <span className="ron-pill-neutral font-mono !text-[11px] tabular-nums">
            {visibleRows.length} of {summary.rows.length} sites
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-black/[0.06] bg-black/[0.025] text-[10.5px] font-semibold tracking-[0.04em] uppercase text-[#5F6A65] dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#8E9994]">
                <th className="px-5 py-3">Site Name &amp; Code</th>
                <th className="px-3 py-3 text-center">Status</th>
                <th className="px-3 py-3 text-center">Bills</th>
                <th className="px-3 py-3 text-right">Total Expense (₹)</th>
                <th className="px-3 py-3 text-right">Paid Amount (₹)</th>
                <th className="px-3 py-3 text-right">Pending Udhaar (₹)</th>
                <th className="px-3 py-3 text-right">Petty Cash Bal. (₹)</th>
                <th className="px-3 py-3 text-right">% Share</th>
                <th className="px-5 py-3 text-right">Quick Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {visibleRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-5 py-10 text-center text-xs text-[#6E6E73] dark:text-[#86868B]"
                  >
                    No sites match "{siteSearch}".
                  </td>
                </tr>
              ) : (
                visibleRows.map((row) => {
                  const st = getStatusPill(row.status);
                  return (
                    <tr
                      key={row.siteId || row.siteName}
                      data-testid={`overview-site-row-${row.siteCode}`}
                      className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-black/[0.07] bg-black/[0.03] text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]">
                            <Building2 className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {row.siteName}
                            </div>
                            <div className="font-mono text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                              {row.siteCode}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3.5 text-center">
                        <span className={st.cls}>
                          <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                      </td>

                      <td className="px-3 py-3.5 text-center font-mono font-medium tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {row.billsCount}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        ₹{formatIndianMoney(row.totalExpense)}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono font-semibold tabular-nums text-[#146C2E] dark:text-[#30D158]">
                        ₹{formatIndianMoney(row.paidAmount)}
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono font-semibold tabular-nums">
                        <span
                          className={
                            row.pendingUdhaar > 0
                              ? 'text-[#B25E00] dark:text-[#FF9F0A]'
                              : 'text-[#6E6E73] dark:text-[#86868B]'
                          }
                        >
                          ₹{formatIndianMoney(row.pendingUdhaar)}
                        </span>
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono font-medium tabular-nums">
                        <span
                          className={
                            row.pettyCashBalance < 0
                              ? 'text-[#D70015] dark:text-[#FF453A]'
                              : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                          }
                        >
                          ₹{formatIndianMoney(row.pettyCashBalance)}
                        </span>
                      </td>

                      <td className="px-3 py-3.5 text-right font-mono tabular-nums text-[#6E6E73] dark:text-[#A1A1A6]">
                        {row.sharePercent.toFixed(1)}%
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {row.siteId && (
                            <button
                              type="button"
                              data-testid={`overview-open-profile-${row.siteCode}`}
                              onClick={() => onOpenSiteProfile(row.siteId!)}
                              className="inline-flex items-center gap-1 rounded-full border border-black/[0.09] bg-black/[0.03] px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap"
                            >
                              <span>Site Profile</span>
                              <ArrowUpRight className="h-3 w-3" />
                            </button>
                          )}

                          <button
                            type="button"
                            data-testid={`overview-open-register-${row.siteCode}`}
                            onClick={() => onOpenSiteRegister(row.siteName, row.siteId)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#1D1D1F] px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-black dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
                          >
                            <Receipt className="h-3 w-3" />
                            <span>Register</span>
                          </button>

                          <button
                            type="button"
                            data-testid={`overview-site-pdf-${row.siteCode}`}
                            onClick={() => onDownloadSingleSitePdf(row.siteName)}
                            title={`Download ${row.siteName} Expense Report PDF`}
                            className="inline-flex items-center gap-1 rounded-full border border-black/[0.09] bg-black/[0.03] px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap"
                          >
                            <FileText className="h-3 w-3" />
                            <span>Site PDF</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr
                data-testid="overview-grand-total-row"
                className="sticky bottom-0 border-t-2 border-black/[0.1] bg-[#F5F5F3]/95 font-semibold backdrop-blur-xl dark:border-white/[0.14] dark:bg-[#0D1310]/95"
              >
                <td className="px-5 py-3.5 text-[#1D1D1F] dark:text-[#F5F5F7]">
                  GRAND TOTAL ({visibleRows.length} {visibleRows.length === 1 ? 'SITE' : 'SITES'})
                </td>
                <td className="px-3 py-3.5 text-center text-[#6E6E73] dark:text-[#86868B]">—</td>
                <td className="px-3 py-3.5 text-center font-mono tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {footerTotals.bills}
                </td>
                <td className="px-3 py-3.5 text-right font-mono tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  ₹{formatIndianMoney(footerTotals.total)}
                </td>
                <td className="px-3 py-3.5 text-right font-mono tabular-nums text-[#146C2E] dark:text-[#30D158]">
                  ₹{formatIndianMoney(footerTotals.paid)}
                </td>
                <td className="px-3 py-3.5 text-right font-mono tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                  ₹{formatIndianMoney(footerTotals.pending)}
                </td>
                <td className="px-3 py-3.5 text-right font-mono tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  ₹{formatIndianMoney(footerTotals.petty)}
                </td>
                <td className="px-3 py-3.5 text-right font-mono tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  {footerTotals.total > 0 ? `${footerTotals.share.toFixed(1)}%` : '0.0%'}
                </td>
                <td className="px-5 py-3.5 text-right text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  {periodLabel}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
};
