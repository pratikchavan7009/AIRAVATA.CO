import React, { useMemo, useState } from 'react';
import type {
  CategoryBreakdownItem,
  DailySpendPoint,
} from '../../types/expenses.ts';
import { formatIndianMoney } from '../../utils/expenseCalculator.ts';
import { formatDateDDMMYYYY } from '../../utils/workerCalculator.ts';

interface CategoryDonutProps {
  items: CategoryBreakdownItem[];
  totalAmount: number;
  activeCategory: string;
  onSelectCategory: (category: string) => void;
}

const SLICE_PALETTE_LIGHT = [
  '#1D1D1F',
  '#48484A',
  '#6E6E73',
  '#8E8E93',
  '#AEAEB2',
  '#C7C7CC',
  '#3A3A3C',
  '#52525B',
];

const SLICE_PALETTE_DARK = [
  '#F5F5F7',
  '#D1D1D6',
  '#A1A1AA',
  '#71717A',
  '#52525B',
  '#3F3F46',
  '#E4E4E7',
  '#636366',
];

export const CategoryBreakdownDonutChart: React.FC<CategoryDonutProps> = ({
  items,
  totalAmount,
  activeCategory,
  onSelectCategory,
}) => {
  const [hoveredCategory, setHoveredCategory] = useState<string | null>(null);

  const radius = 64;
  const strokeWidth = 20;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    if (totalAmount <= 0 || items.length === 0) return [];
    let offset = 0;
    return items.map((item, idx) => {
      const fraction = item.total / totalAmount;
      const dashLen = Math.max(2, fraction * circumference);
      const seg = {
        ...item,
        dashLen,
        dashOffset: -offset,
        colorLight: SLICE_PALETTE_LIGHT[idx % SLICE_PALETTE_LIGHT.length],
        colorDark: SLICE_PALETTE_DARK[idx % SLICE_PALETTE_DARK.length],
      };
      offset += fraction * circumference;
      return seg;
    });
  }, [items, totalAmount, circumference]);

  const focusedItem = useMemo(() => {
    const key = hoveredCategory || (activeCategory !== 'ALL' ? activeCategory : null);
    if (!key) return null;
    return items.find((i) => i.category === key) || null;
  }, [hoveredCategory, activeCategory, items]);

  const handleToggle = (cat: string) => {
    onSelectCategory(activeCategory === cat ? 'ALL' : cat);
  };

  return (
    <div
      data-testid="expense-category-donut"
      className="flex h-full flex-col justify-between rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            Category Breakdown
          </h3>
          <p className="mt-0.5 text-[11.5px] text-[#6E6E73] dark:text-[#86868B]">
            Click any slice or category to filter the register
          </p>
        </div>
        {activeCategory !== 'ALL' && (
          <button
            type="button"
            onClick={() => onSelectCategory('ALL')}
            className="rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#0066CC] transition-colors hover:bg-[#0A84FF]/20 dark:text-[#0A84FF]"
          >
            Clear filter
          </button>
        )}
      </div>

      {segments.length === 0 ? (
        <div className="flex flex-1 items-center justify-center py-10 text-xs text-[#6E6E73] dark:text-[#86868B]">
          No expenses logged for this period yet.
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row">
          {/* Interactive SVG Donut */}
          <div className="relative h-44 w-44 shrink-0">
            <svg
              viewBox="0 0 180 180"
              className="h-full w-full -rotate-90"
              role="img"
              aria-label="Site expenses breakdown by category"
            >
              <circle
                cx="90"
                cy="90"
                r={radius}
                fill="none"
                strokeWidth={strokeWidth}
                className="stroke-black/[0.06] dark:stroke-white/[0.08]"
              />
              {segments.map((seg) => {
                const isSelected = activeCategory === seg.category;
                const isHovered = hoveredCategory === seg.category;
                const isDimmed =
                  (activeCategory !== 'ALL' && !isSelected) ||
                  (hoveredCategory !== null && !isHovered);
                const strokeColor =
                  isSelected || isHovered ? '#0A84FF' : undefined;

                return (
                  <g key={seg.category}>
                    {/* Light mode stroke */}
                    <circle
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={strokeColor || seg.colorLight}
                      strokeWidth={isSelected || isHovered ? strokeWidth + 3 : strokeWidth}
                      strokeDasharray={`${Math.max(1, seg.dashLen - 1.5)} ${circumference}`}
                      strokeDashoffset={seg.dashOffset}
                      className="cursor-pointer transition-all duration-200 dark:hidden"
                      style={{ opacity: isDimmed ? 0.35 : 1 }}
                      onMouseEnter={() => setHoveredCategory(seg.category)}
                      onMouseLeave={() => setHoveredCategory(null)}
                      onClick={() => handleToggle(seg.category)}
                    />
                    {/* Dark mode stroke */}
                    <circle
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={strokeColor || seg.colorDark}
                      strokeWidth={isSelected || isHovered ? strokeWidth + 3 : strokeWidth}
                      strokeDasharray={`${Math.max(1, seg.dashLen - 1.5)} ${circumference}`}
                      strokeDashoffset={seg.dashOffset}
                      className="hidden cursor-pointer transition-all duration-200 dark:block"
                      style={{ opacity: isDimmed ? 0.35 : 1 }}
                      onMouseEnter={() => setHoveredCategory(seg.category)}
                      onMouseLeave={() => setHoveredCategory(null)}
                      onClick={() => handleToggle(seg.category)}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Center Label */}
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
              <span className="max-w-[100px] truncate text-[10px] font-medium uppercase tracking-wide text-[#6E6E73] dark:text-[#86868B]">
                {focusedItem ? focusedItem.category : 'Total Spend'}
              </span>
              <span className="mt-0.5 font-mono text-sm font-semibold tracking-tight tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                ₹{formatIndianMoney(focusedItem ? focusedItem.total : totalAmount)}
              </span>
              {focusedItem && (
                <span className="mt-0.5 font-mono text-[10px] font-semibold text-[#0066CC] dark:text-[#0A84FF] tabular-nums">
                  {focusedItem.percent}% · {focusedItem.count}{' '}
                  {focusedItem.count === 1 ? 'bill' : 'bills'}
                </span>
              )}
            </div>
          </div>

          {/* Clickable Monochrome Legend */}
          <div className="w-full flex-1 space-y-1.5">
            {segments.slice(0, 7).map((seg) => {
              const isSelected = activeCategory === seg.category;
              const isHovered = hoveredCategory === seg.category;
              return (
                <button
                  key={seg.category}
                  type="button"
                  data-testid={`donut-category-${seg.category}`}
                  onMouseEnter={() => setHoveredCategory(seg.category)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  onClick={() => handleToggle(seg.category)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left text-xs transition-all ${
                    isSelected
                      ? 'bg-[#0A84FF]/12 text-[#0066CC] ring-1 ring-[#0A84FF]/30 dark:bg-[#0A84FF]/18 dark:text-[#0A84FF]'
                      : isHovered
                        ? 'bg-black/[0.04] dark:bg-white/[0.06]'
                        : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full dark:hidden"
                      style={{
                        backgroundColor: isSelected || isHovered ? '#0A84FF' : seg.colorLight,
                      }}
                    />
                    <span
                      className="hidden h-2.5 w-2.5 shrink-0 rounded-full dark:inline-block"
                      style={{
                        backgroundColor: isSelected || isHovered ? '#0A84FF' : seg.colorDark,
                      }}
                    />
                    <span className="truncate font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {seg.category}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] tabular-nums">
                    <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      ₹{formatIndianMoney(seg.total)}
                    </span>
                    <span className="w-9 text-right text-[#6E6E73] dark:text-[#86868B]">
                      {seg.percent}%
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface DailyTrendProps {
  points: DailySpendPoint[];
  periodLabel: string;
}

export const DailySpendingTrendBarChart: React.FC<DailyTrendProps> = ({
  points,
  periodLabel,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const maxTotal = useMemo(() => {
    const m = points.reduce((acc, p) => Math.max(acc, p.total), 0);
    return m > 0 ? m : 1000;
  }, [points]);

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const peakPoint = useMemo(() => {
    return points.reduce<DailySpendPoint | null>(
      (best, p) => (!best || p.total > best.total ? p : best),
      null
    );
  }, [points]);

  const chartWidth = 560;
  const chartHeight = 168;
  const padLeft = 46;
  const padRight = 10;
  const padTop = 14;
  const padBottom = 26;
  const innerW = chartWidth - padLeft - padRight;
  const innerH = chartHeight - padTop - padBottom;

  const yTicks = [0, 0.5, 1];
  const barStep = points.length > 0 ? innerW / points.length : innerW;
  const barWidth = Math.max(5, Math.min(20, barStep * 0.62));

  return (
    <div
      data-testid="expense-daily-trend-chart"
      className="flex h-full flex-col justify-between rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
            Daily Spending Trend
          </h3>
          <p className="mt-0.5 text-[11.5px] text-[#6E6E73] dark:text-[#86868B]">
            {periodLabel} · Paid vs. pending credit spikes
          </p>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#1D1D1F] dark:bg-[#F5F5F7]" />
            Paid
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[#FF9F0A]" />
            Pending
          </span>
        </div>
      </div>

      {/* Live Hover / Peak Readout Bar */}
      <div className="mt-3 flex min-h-[28px] items-center justify-between rounded-xl border border-black/[0.05] bg-black/[0.025] px-3 py-1.5 text-[11px] dark:border-white/[0.07] dark:bg-white/[0.03]">
        {activePoint ? (
          <>
            <span className="font-mono font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
              {formatDateDDMMYYYY(activePoint.date)} ({activePoint.count}{' '}
              {activePoint.count === 1 ? 'bill' : 'bills'})
            </span>
            <span className="flex items-center gap-3 font-mono tabular-nums">
              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Total ₹{formatIndianMoney(activePoint.total)}
              </span>
              {activePoint.pending > 0 && (
                <span className="text-[#B25E00] dark:text-[#FF9F0A]">
                  Pending ₹{formatIndianMoney(activePoint.pending)}
                </span>
              )}
            </span>
          </>
        ) : peakPoint && peakPoint.total > 0 ? (
          <>
            <span className="text-[#6E6E73] dark:text-[#86868B]">
              Hover bars for daily breakdown · Peak day:{' '}
              <strong className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">
                {formatDateDDMMYYYY(peakPoint.date)}
              </strong>
            </span>
            <span className="font-mono font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
              ₹{formatIndianMoney(peakPoint.total)}
            </span>
          </>
        ) : (
          <span className="text-[#6E6E73] dark:text-[#86868B]">
            No daily spending recorded in this period
          </span>
        )}
      </div>

      {/* Responsive SVG Bar Chart */}
      <div className="mt-3 w-full">
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="h-44 w-full overflow-visible"
          role="img"
          aria-label="Daily site spending trend bar chart"
        >
          {/* Horizontal Hairline Grid & Y Labels */}
          {yTicks.map((ratio) => {
            const y = padTop + innerH * (1 - ratio);
            const val = maxTotal * ratio;
            const formatted =
              val >= 1000
                ? `₹${(val / 1000).toFixed(val >= 10000 ? 0 : 1)}k`
                : `₹${Math.round(val)}`;
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  x2={chartWidth - padRight}
                  y1={y}
                  y2={y}
                  strokeDasharray={ratio === 0 ? undefined : '2 4'}
                  className="stroke-black/[0.08] dark:stroke-white/[0.08]"
                />
                <text
                  x={padLeft - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  className="fill-[#6E6E73] font-mono text-[9.5px] dark:fill-[#86868B]"
                >
                  {formatted}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {points.map((pt, idx) => {
            const cx = padLeft + idx * barStep + barStep / 2;
            const x = cx - barWidth / 2;
            const totalH = pt.total > 0 ? Math.max(3, (pt.total / maxTotal) * innerH) : 0;
            const paidH =
              pt.paid > 0 ? Math.max(2, (pt.paid / maxTotal) * innerH) : 0;
            const pendingH =
              pt.pending > 0 ? Math.max(2, totalH - paidH) : 0;
            const isHovered = hoveredIdx === idx;
            const showLabel =
              points.length <= 12 ||
              idx === 0 ||
              idx === points.length - 1 ||
              idx % 5 === 0 ||
              isHovered;

            return (
              <g
                key={pt.date}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              >
                {/* Invisible hover hit area */}
                <rect
                  x={padLeft + idx * barStep}
                  y={padTop}
                  width={barStep}
                  height={innerH + padBottom}
                  fill="transparent"
                />

                {/* Subtle empty-day tick */}
                {pt.total === 0 && (
                  <rect
                    x={x}
                    y={padTop + innerH - 2}
                    width={barWidth}
                    height={2}
                    rx={1}
                    className="fill-black/[0.06] dark:fill-white/[0.07]"
                  />
                )}

                {/* Paid Portion (Monochrome) */}
                {paidH > 0 && (
                  <rect
                    x={x}
                    y={padTop + innerH - paidH}
                    width={barWidth}
                    height={paidH}
                    rx={Math.min(4, barWidth / 2)}
                    className={
                      isHovered
                        ? 'fill-[#0A84FF] transition-all duration-150'
                        : 'fill-[#1D1D1F] transition-all duration-150 dark:fill-[#F5F5F7]'
                    }
                  />
                )}

                {/* Pending Credit Portion (Apple Amber Cap) */}
                {pendingH > 0 && (
                  <rect
                    x={x}
                    y={padTop + innerH - paidH - pendingH}
                    width={barWidth}
                    height={pendingH}
                    rx={Math.min(4, barWidth / 2)}
                    fill="#FF9F0A"
                    style={{ opacity: isHovered ? 1 : 0.88 }}
                    className="transition-all duration-150"
                  />
                )}

                {/* X-Axis Day Label */}
                {showLabel && (
                  <text
                    x={cx}
                    y={chartHeight - 6}
                    textAnchor="middle"
                    className={`font-mono text-[9.5px] ${
                      isHovered
                        ? 'fill-[#1D1D1F] font-semibold dark:fill-[#F5F5F7]'
                        : 'fill-[#6E6E73] dark:fill-[#86868B]'
                    }`}
                  >
                    {pt.dayLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
