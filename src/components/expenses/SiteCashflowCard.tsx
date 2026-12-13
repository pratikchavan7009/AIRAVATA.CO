import React, { useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  HardHat,
  Receipt,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import type { SiteCashflowSnapshot } from '../../types/expenses.ts';
import { formatIndianMoney } from '../../utils/expenseCalculator.ts';

interface SiteCashflowCardProps {
  snapshot: SiteCashflowSnapshot;
}

export const SiteCashflowCard: React.FC<SiteCashflowCardProps> = ({ snapshot }) => {
  const [expanded, setExpanded] = useState<boolean>(false);

  const isPositiveMargin = snapshot.estimatedNetMargin >= 0;
  const referenceRevenue =
    snapshot.raBillNetReceivable > 0 ? snapshot.raBillNetReceivable : snapshot.raBillGross;
  const denom = Math.max(1, referenceRevenue, snapshot.totalSiteCost);
  const workersPct = Math.min(100, Math.round((snapshot.workersOutflowTotal / denom) * 1000) / 10);
  const expensesPct = Math.min(
    Math.max(0, 100 - workersPct),
    Math.round((snapshot.siteExpensesTotal / denom) * 1000) / 10
  );
  const marginPctBar = isPositiveMargin
    ? Math.max(0, Math.round((100 - workersPct - expensesPct) * 10) / 10)
    : 0;

  return (
    <section
      data-testid="site-cashflow-card"
      className="overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
    >
      {/* Compact Collapsible Summary Bar */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        data-testid="toggle-cashflow-snapshot"
        className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-left transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl border border-black/[0.07] bg-black/[0.03] text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-[#F5F5F7]">
            <Activity className="h-4 w-4" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] sm:text-sm">
                Site Cashflow &amp; Profit Snapshot
              </span>
              <span className="rounded-full border border-black/[0.07] bg-black/[0.035] px-2 py-0.5 text-[10px] font-medium text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#86868B]">
                Live Read-Only Sync · {snapshot.periodLabel}
              </span>
            </div>
          </div>
        </div>

        {/* Inline Compact Numbers */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-xs tabular-nums">
          <div>
            <span className="mr-1.5 font-sans text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
              RA Bill:
            </span>
            <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              ₹{formatIndianMoney(referenceRevenue)}
            </span>
          </div>
          <div>
            <span className="mr-1.5 font-sans text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
              Site Cost:
            </span>
            <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              ₹{formatIndianMoney(snapshot.totalSiteCost)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span className="mr-1 font-sans text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
              Est. Margin:
            </span>
            <span
              className={`font-semibold ${
                isPositiveMargin
                  ? 'text-[#146C2E] dark:text-[#30D158]'
                  : 'text-[#D70015] dark:text-[#FF453A]'
              }`}
            >
              {isPositiveMargin ? '' : '-'}₹
              {formatIndianMoney(Math.abs(snapshot.estimatedNetMargin))}
            </span>
            <span
              className={`ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                isPositiveMargin
                  ? 'bg-[#30D158]/15 text-[#146C2E] dark:text-[#30D158]'
                  : 'bg-[#FF453A]/15 text-[#D70015] dark:text-[#FF453A]'
              }`}
            >
              {snapshot.marginPercent}%
            </span>
          </div>
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.03] text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#86868B]">
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </span>
        </div>
      </button>

      {/* Expanded Detail Panel */}
      {expanded && (
        <div
          data-testid="cashflow-expanded-body"
          className="border-t border-black/[0.06] px-5 py-5 dark:border-white/[0.08]"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* 1. RA Bill Receivable */}
            <div className="rounded-2xl border border-black/[0.06] bg-black/[0.02] p-4 dark:border-white/[0.08] dark:bg-[#0A0A0C]">
              <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                <span>RA Bill Receivable</span>
                <Receipt className="h-3.5 w-3.5" />
              </div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                ₹{formatIndianMoney(referenceRevenue)}
              </div>
              <div className="mt-1 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                {snapshot.raBillNo || 'Current Bill'} · Gross ₹
                {formatIndianMoney(snapshot.raBillGross)}
              </div>
            </div>

            {/* 2. Workers Payroll Outflow */}
            <div className="rounded-2xl border border-black/[0.06] bg-black/[0.02] p-4 dark:border-white/[0.08] dark:bg-[#0A0A0C]">
              <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                <span>Workers Wages &amp; Advances</span>
                <HardHat className="h-3.5 w-3.5" />
              </div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                ₹{formatIndianMoney(snapshot.workersOutflowTotal)}
              </div>
              <div className="mt-1 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                Earned ₹{formatIndianMoney(snapshot.workersEarnedTotal)} · Adv ₹
                {formatIndianMoney(snapshot.workersAdvancesTotal)}
              </div>
            </div>

            {/* 3. Site Expenses */}
            <div className="rounded-2xl border border-black/[0.06] bg-black/[0.02] p-4 dark:border-white/[0.08] dark:bg-[#0A0A0C]">
              <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                <span>Site Expenses</span>
                <span className="font-mono text-[10px] text-[#6E6E73] dark:text-[#86868B]">
                  {snapshot.periodLabel}
                </span>
              </div>
              <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                ₹{formatIndianMoney(snapshot.siteExpensesTotal)}
              </div>
              <div className="mt-1 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                Paid ₹{formatIndianMoney(snapshot.siteExpensesPaid)} · Udhaar ₹
                {formatIndianMoney(snapshot.siteExpensesPending)}
              </div>
            </div>

            {/* 4. Estimated Net Site Margin */}
            <div
              className={`rounded-2xl border p-4 ${
                isPositiveMargin
                  ? 'border-[#30D158]/25 bg-[#30D158]/[0.05] dark:border-[#30D158]/25 dark:bg-[#30D158]/[0.06]'
                  : 'border-[#FF453A]/25 bg-[#FF453A]/[0.05] dark:border-[#FF453A]/25 dark:bg-[#FF453A]/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between text-[10.5px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                <span>Est. Net Site Margin</span>
                {isPositiveMargin ? (
                  <TrendingUp className="h-3.5 w-3.5 text-[#146C2E] dark:text-[#30D158]" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5 text-[#D70015] dark:text-[#FF453A]" />
                )}
              </div>
              <div
                className={`mt-2 font-mono text-lg font-semibold tabular-nums ${
                  isPositiveMargin
                    ? 'text-[#146C2E] dark:text-[#30D158]'
                    : 'text-[#D70015] dark:text-[#FF453A]'
                }`}
              >
                {isPositiveMargin ? '' : '-'}₹
                {formatIndianMoney(Math.abs(snapshot.estimatedNetMargin))}
              </div>
              <div className="mt-1 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                Total Site Cost ₹{formatIndianMoney(snapshot.totalSiteCost)} (
                {snapshot.costRatioPercent}% of RA Bill)
              </div>
            </div>
          </div>

          {/* Horizontal Proportion Bar */}
          <div className="mt-4">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#1D1D1F] dark:bg-white" />
                  Workers Payroll ({workersPct}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#86868B] dark:bg-[#6E6E73]" />
                  Site Expenses ({expensesPct}%)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isPositiveMargin ? 'bg-[#30D158]' : 'bg-[#FF453A]'
                    }`}
                  />
                  {isPositiveMargin ? `Net Margin (${marginPctBar}%)` : 'Cost Exceeds RA Bill'}
                </span>
              </div>
              <span className="font-mono text-[10.5px] tabular-nums">
                RA Bill Value = 100%
              </span>
            </div>

            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
              {workersPct > 0 && (
                <div
                  style={{ width: `${workersPct}%` }}
                  className="h-full bg-[#1D1D1F] transition-all duration-300 dark:bg-white"
                  title={`Workers Payroll: ₹${formatIndianMoney(snapshot.workersOutflowTotal)}`}
                />
              )}
              {expensesPct > 0 && (
                <div
                  style={{ width: `${expensesPct}%` }}
                  className="h-full bg-[#86868B] transition-all duration-300 dark:bg-[#6E6E73]"
                  title={`Site Expenses: ₹${formatIndianMoney(snapshot.siteExpensesTotal)}`}
                />
              )}
              {isPositiveMargin && marginPctBar > 0 && (
                <div
                  style={{ width: `${marginPctBar}%` }}
                  className="h-full bg-[#30D158] transition-all duration-300"
                  title={`Estimated Net Margin: ₹${formatIndianMoney(snapshot.estimatedNetMargin)}`}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
