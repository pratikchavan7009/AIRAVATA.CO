import { useEffect, useState } from 'react';
import {
  Archive,
  CalendarDays,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Printer,
  RotateCcw,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type { ProjectSettings } from '../../types/billing.ts';
import type { SiteProfile } from '../../types/sites.ts';
import {
  STANDARD_DESIGNATIONS,
  type AdvanceRecord,
  type AttendanceRecord,
  type AttendanceStatus,
  type PayType,
  type PaymentMode,
  type PaymentSettlement,
  type WorkerMonthlySummary,
  type WorkerProfile,
} from '../../types/workers.ts';
import {
  defaultOtRateForWorker,
  formatMonthLabel,
  formatRupeesCompact,
  getWorkerPrimarySiteId,
  maskAadhaar,
} from '../../utils/workerCalculator.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';
import { ModalPortal } from '../common/ModalPortal.tsx';
import { WorkerCalendarTab } from './WorkerCalendarTab.tsx';
import {
  PartialSalarySlipEngine,
  type SlipExportPayload,
} from './PartialSalarySlipModal.tsx';

export type WorkerHubTab = 'profile' | 'calendar' | 'slip';

interface WorkerDetailHubProps {
  worker: WorkerProfile;
  initialTab: WorkerHubTab;
  monthKey: string;
  onMonthKeyChange: (nextMonthKey: string) => void;
  summary: WorkerMonthlySummary;
  attendanceMap: Record<string, AttendanceRecord>;
  settings: ProjectSettings;
  sites?: SiteProfile[];
  fallbackSiteId?: string;
  onUpdateWorker: (updated: WorkerProfile) => void;
  onDeleteWorker: (workerId: string) => void;
  onUpdateAttendance: (
    workerId: string,
    isoDate: string,
    status: AttendanceStatus,
    otHours: number,
    note?: string
  ) => void;
  onAddAdvance: (advance: Omit<AdvanceRecord, 'id'>) => void;
  onDeleteAdvance: (advanceId: string) => void;
  onCreateSettlement: (params: {
    workerId: string;
    monthKey: string;
    selectedDates: string[];
    advanceDeducted: number;
    mode: PaymentMode;
    note?: string;
  }) => PaymentSettlement | null;
  onUndoSettlement: (settlementId: string) => void;
  onDownloadWorkerExcel: (worker: WorkerProfile, monthKey: string) => Promise<void> | void;
  onPrintWorkerMonthlyPdf: (worker: WorkerProfile, monthKey: string) => void;
  onPrintSlipPdf: (payload: SlipExportPayload) => void;
  onDownloadSlipExcel: (payload: SlipExportPayload) => Promise<void> | void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
  onClose: () => void;
}

interface PieSlice {
  label: string;
  value: number;
  color: string;
  darkTextClass: string;
}

function WorkerPaymentPieChart({ summary }: { summary: WorkerMonthlySummary }) {
  const netPositive = Math.max(0, summary.netPayable);
  const advanceVal = Math.max(0, summary.totalAdvance);
  const alreadyPaidVal = Math.max(0, summary.alreadyPaid);

  const slices: PieSlice[] = [
    {
      label: 'Net Payable',
      value: netPositive,
      color: '#108258',
      darkTextClass: 'text-[#0F6B48] dark:text-[#34D399]',
    },
    {
      label: 'Advance Paid',
      value: advanceVal,
      color: '#F59E0B',
      darkTextClass: 'text-[#B25E00] dark:text-[#FBBF24]',
    },
    ...(alreadyPaidVal > 0
      ? [
          {
            label: 'Already Paid',
            value: alreadyPaidVal,
            color: '#73827A',
            darkTextClass: 'text-[#121614] dark:text-[#D5DCD8]',
          },
        ]
      : []),
  ];

  const total = slices.reduce((sum, s) => sum + s.value, 0);
  const radius = 41;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div
      data-testid="worker-payment-pie-chart"
      className="flex flex-col items-center gap-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="relative h-32 w-32 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label="Advance Paid vs Net Payable breakdown">
          <circle
            cx="50"
            cy="50"
            r={radius}
            fill="none"
            stroke="currentColor"
            className="text-black/[0.08] dark:text-white/[0.08]"
            strokeWidth="11"
          />
          {total > 0 &&
            slices.map((slice) => {
              if (slice.value <= 0) return null;
              const fraction = slice.value / total;
              const dashLen = fraction * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += dashLen;
              return (
                <circle
                  key={slice.label}
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke={slice.color}
                  strokeWidth="11"
                  strokeDasharray={`${dashLen} ${circumference}`}
                  strokeDashoffset={dashOffset}
                />
              );
            })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <span className="text-[9px] font-medium text-[#6E6E73] dark:text-[#86868B]">
            Gross
          </span>
          <span className="max-w-full truncate font-mono text-[10px] font-bold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
            ₹{formatRupeesCompact(summary.grossEarned)}
          </span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2 text-xs">
        {slices.map((slice) => {
          const pct = total > 0 ? Math.round((slice.value / total) * 100) : 0;
          return (
            <div key={slice.label} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: slice.color }}
                />
                <span className="truncate text-[#6E6E73] dark:text-[#AEAEB2]">
                  {slice.label}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 font-mono tabular-nums">
                <span className={`font-semibold ${slice.darkTextClass}`}>
                  ₹{formatRupeesCompact(slice.value)}
                </span>
                <span className="text-[11px] text-[#86868B] dark:text-[#6E6E73]">
                  ({pct}%)
                </span>
              </div>
            </div>
          );
        })}
        {summary.netPayable < 0 && (
          <div className="border-t border-black/[0.06] pt-1.5 text-[11px] font-semibold text-[#D70015] dark:border-white/[0.08] dark:text-[#FF453A]">
            Over-advanced by ₹{formatRupeesCompact(Math.abs(summary.netPayable))}
          </div>
        )}
      </div>
    </div>
  );
}

export function WorkerDetailHub({
  worker,
  initialTab,
  monthKey,
  onMonthKeyChange,
  summary,
  attendanceMap,
  settings,
  sites = [],
  fallbackSiteId,
  onUpdateWorker,
  onDeleteWorker,
  onUpdateAttendance,
  onAddAdvance,
  onDeleteAdvance,
  onCreateSettlement,
  onUndoSettlement,
  onDownloadWorkerExcel,
  onPrintWorkerMonthlyPdf,
  onPrintSlipPdf,
  onDownloadSlipExcel,
  onNotify,
  onClose,
}: WorkerDetailHubProps) {
  const [activeTab, setActiveTab] = useState<WorkerHubTab>(initialTab);
  const [showAadhaar, setShowAadhaar] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isStandardRole = (STANDARD_DESIGNATIONS as readonly string[]).includes(worker.designation);
  const [customRoleMode, setCustomRoleMode] = useState(!isStandardRole);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, worker.id]);

  useEffect(() => {
    setConfirmDelete(false);
    setShowAadhaar(false);
    setCustomRoleMode(!(STANDARD_DESIGNATIONS as readonly string[]).includes(worker.designation));
  }, [worker.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const patchWorker = (patch: Partial<WorkerProfile>) => {
    onUpdateWorker({ ...worker, ...patch });
  };

  const handlePayTypeChange = (nextPayType: PayType) => {
    const nextDaily = nextPayType === 'DAILY_WAGE' && worker.dailyWageRate <= 0 ? 800 : worker.dailyWageRate;
    const nextMonthly =
      nextPayType === 'MONTHLY_SALARY' && worker.monthlySalary <= 0 ? 22000 : worker.monthlySalary;
    patchWorker({
      payType: nextPayType,
      dailyWageRate: nextDaily,
      monthlySalary: nextMonthly,
      otHourlyRate: defaultOtRateForWorker(nextPayType, nextDaily, nextMonthly),
    });
  };

  const inputCls =
    'mt-1.5 h-9 w-full rounded-xl border border-black/[0.1] bg-white/80 px-3 text-sm text-[#121614] transition-all focus:border-[#121614]/45 focus:ring-2 focus:ring-black/10 focus:outline-none dark:border-white/[0.11] dark:bg-[#080C0A] dark:text-[#F4F6F5] dark:focus:border-white/45 dark:focus:ring-white/15';

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
        role="dialog"
        aria-modal="true"
        aria-label={`${worker.name} — Worker Detail Hub`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="apple-modal-enter flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-[32px] border border-black/[0.09] bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/[0.11] dark:bg-[#111714]/95 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="ron-heading truncate text-xl font-normal tracking-[-0.02em] text-[#121614] dark:text-[#F4F6F5]">
                {worker.name}
              </h2>
              {!worker.active && (
                <span className="ron-pill-amber !py-0.5 !text-[10.5px]">
                  Archived
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#5C6660] dark:text-[#8E9B94]">
              {worker.designation} ·{' '}
              {worker.payType === 'MONTHLY_SALARY'
                ? `Monthly Salary ₹${formatRupeesCompact(worker.monthlySalary)}/mo`
                : `Daily Wage ₹${formatRupeesCompact(worker.dailyWageRate)}/day`}{' '}
              · {formatMonthLabel(monthKey)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onDownloadWorkerExcel(worker, monthKey)}
              data-testid="hub-download-worker-excel-btn"
              className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-black/[0.09] bg-black/[0.04] px-3.5 text-xs font-semibold text-[#121614] transition-all hover:bg-black/[0.08] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F4F6F5] dark:hover:bg-white/[0.14] whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#0F6B48] dark:text-[#34D399]" />
              <span className="hidden sm:inline">Monthly Excel (.xlsx)</span>
              <span className="sm:hidden">Excel</span>
            </button>
            <button
              type="button"
              onClick={() => onPrintWorkerMonthlyPdf(worker, monthKey)}
              data-testid="hub-download-worker-pdf-btn"
              className="inline-flex h-8.5 items-center gap-1.5 rounded-full border border-black/[0.09] bg-black/[0.04] px-3.5 text-xs font-semibold text-[#121614] transition-all hover:bg-black/[0.08] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F4F6F5] dark:hover:bg-white/[0.14] whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5 opacity-80" />
              <span className="hidden sm:inline">Monthly PDF (A4)</span>
              <span className="sm:hidden">PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close worker detail hub"
              data-testid="worker-hub-close-btn"
              className="inline-flex h-8.5 items-center gap-1 rounded-full border border-black/15 bg-black/[0.06] px-3 text-xs font-bold text-[#121614] transition-colors hover:bg-black/[0.12] dark:border-white/20 dark:bg-white/15 dark:text-white dark:hover:bg-white/25 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Upper Split: Left Navigation Buttons + Right Visual Pie Chart */}
          <div className="grid grid-cols-1 items-stretch gap-5 border-b border-black/[0.06] pb-5 md:grid-cols-12 dark:border-white/[0.08]">
            <div
              role="tablist"
              aria-label="Worker detail sections"
              className="flex flex-col justify-center gap-2 md:col-span-5"
            >
              {(
                [
                  {
                    id: 'profile',
                    label: 'Profile',
                    sub: 'Wage rates, bank, Aadhaar & contact details',
                    icon: User,
                  },
                  {
                    id: 'calendar',
                    label: 'Payment Data (Calendar & Advances)',
                    sub: 'Visual monthly grid, OT log & advance ledger',
                    icon: CalendarDays,
                  },
                  {
                    id: 'slip',
                    label: 'Salary Slip & Export',
                    sub: 'Unpaid worked dates & settlement preview',
                    icon: FileText,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex items-center gap-3 rounded-2xl border px-3.5 py-2.5 text-left transition-all duration-150 ${
                      active
                        ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white shadow-sm dark:border-white dark:bg-white dark:text-black'
                        : 'border-black/[0.07] bg-black/[0.02] text-[#1D1D1F] hover:bg-black/[0.05] dark:border-white/[0.08] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span
                      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                        active
                          ? 'bg-white/15 text-white dark:bg-black/10 dark:text-black'
                          : 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{tab.label}</div>
                      <div
                        className={`text-[11px] truncate ${
                          active
                            ? 'text-white/75 dark:text-black/65'
                            : 'text-[#6E6E73] dark:text-[#86868B]'
                        }`}
                      >
                        {tab.sub}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col justify-center rounded-[22px] border border-black/[0.07] bg-black/[0.025] p-4 md:col-span-7 dark:border-white/[0.08] dark:bg-[#080C0A]">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[#121614] dark:text-[#F4F6F5]">
                  {formatMonthLabel(monthKey)} · Payment Breakdown
                </h3>
                <span className="font-mono text-[11px] tabular-nums text-[#5C6660] dark:text-[#8E9B94]">
                  {summary.effectiveDays}d · {summary.totalOtHours}h OT
                </span>
              </div>
              <WorkerPaymentPieChart summary={summary} />
            </div>
          </div>

          {/* TAB 1: PROFILE */}
          {activeTab === 'profile' && (
            <div className="apple-fade-up space-y-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Full Name
                  </label>
                  <input
                    type="text"
                    aria-label="Worker full name"
                    value={worker.name}
                    onChange={(e) => patchWorker({ name: e.target.value })}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Designation
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <select
                      aria-label="Worker designation"
                      value={customRoleMode ? '__CUSTOM__' : worker.designation}
                      onChange={(e) => {
                        if (e.target.value === '__CUSTOM__') {
                          setCustomRoleMode(true);
                        } else {
                          setCustomRoleMode(false);
                          patchWorker({ designation: e.target.value });
                        }
                      }}
                      className="h-9 flex-1 rounded-xl border border-black/[0.12] bg-white px-2.5 text-sm text-[#1D1D1F] focus:border-black/40 focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                    >
                      {STANDARD_DESIGNATIONS.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                      <option value="__CUSTOM__">Custom role...</option>
                    </select>
                  </div>
                  {customRoleMode && (
                    <input
                      type="text"
                      aria-label="Custom designation"
                      value={worker.designation}
                      onChange={(e) => patchWorker({ designation: e.target.value })}
                      placeholder="Enter custom designation"
                      className="mt-2 h-8 w-full rounded-xl border border-black/[0.12] bg-white px-2.5 text-xs text-[#1D1D1F] focus:border-black/40 focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Pay Type
                  </label>
                  <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] p-1 dark:border-white/[0.10] dark:bg-[#0A0A0C]">
                    <button
                      type="button"
                      onClick={() => handlePayTypeChange('DAILY_WAGE')}
                      className={`h-7 rounded-full text-xs font-semibold transition-all ${
                        worker.payType === 'DAILY_WAGE'
                          ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                          : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                      }`}
                    >
                      Daily Wage
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePayTypeChange('MONTHLY_SALARY')}
                      className={`h-7 rounded-full text-xs font-semibold transition-all ${
                        worker.payType === 'MONTHLY_SALARY'
                          ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                          : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                      }`}
                    >
                      Monthly Salary
                    </button>
                  </div>
                </div>

                {sites.length > 0 && (
                  <div>
                    <label
                      htmlFor="worker-hub-assigned-site"
                      className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]"
                    >
                      Assigned Site
                    </label>
                    <select
                      id="worker-hub-assigned-site"
                      data-testid="worker-hub-assigned-site-select"
                      aria-label="Assigned site"
                      value={getWorkerPrimarySiteId(worker, fallbackSiteId)}
                      onChange={(e) => {
                        const nextSiteId = e.target.value;
                        patchWorker({ primarySiteId: nextSiteId, siteId: nextSiteId });
                        const siteName = sites.find((s) => s.id === nextSiteId)?.name || 'site';
                        onNotify(`Assigned ${worker.name} to ${siteName}`);
                      }}
                      className="mt-1.5 h-9 w-full rounded-xl border border-black/[0.12] bg-white px-2.5 text-sm text-[#1D1D1F] focus:border-black/40 focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                    >
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code} · {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {worker.payType === 'DAILY_WAGE' ? (
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Daily Wage Rate (₹ / day)
                    </label>
                    <WheelNumberInput
                      value={worker.dailyWageRate}
                      onChange={(val) => patchWorker({ dailyWageRate: val })}
                      step={50}
                      min={0}
                      max={100000}
                      prefix="₹"
                      ariaLabel="Daily wage rate"
                      className="mt-1.5 w-full"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Monthly Salary (₹ / month)
                    </label>
                    <WheelNumberInput
                      value={worker.monthlySalary}
                      onChange={(val) => patchWorker({ monthlySalary: val })}
                      step={500}
                      min={0}
                      max={500000}
                      prefix="₹"
                      ariaLabel="Monthly salary"
                      className="mt-1.5 w-full"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      OT Hourly Rate (₹ / hr)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        patchWorker({
                          otHourlyRate: defaultOtRateForWorker(
                            worker.payType,
                            worker.dailyWageRate,
                            worker.monthlySalary
                          ),
                        })
                      }
                      className="text-[11px] font-semibold text-[#0066CC] hover:underline dark:text-[#0A84FF]"
                    >
                      Auto default
                    </button>
                  </div>
                  <WheelNumberInput
                    value={worker.otHourlyRate}
                    onChange={(val) => patchWorker({ otHourlyRate: val })}
                    step={5}
                    min={0}
                    max={5000}
                    prefix="₹"
                    ariaLabel="OT hourly rate"
                    className="mt-1.5 w-full"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    aria-label="Phone number"
                    value={worker.phone}
                    onChange={(e) => patchWorker({ phone: e.target.value })}
                    placeholder="10-digit mobile number"
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Birthday
                  </label>
                  <input
                    type="date"
                    aria-label="Birthday"
                    value={worker.birthday}
                    onChange={(e) => patchWorker({ birthday: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Aadhaar Number
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowAadhaar((prev) => !prev)}
                      aria-label={showAadhaar ? 'Mask Aadhaar number' : 'Reveal Aadhaar number'}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0066CC] hover:underline dark:text-[#0A84FF]"
                    >
                      {showAadhaar ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      {showAadhaar ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  {showAadhaar ? (
                    <input
                      type="text"
                      aria-label="Aadhaar number"
                      value={worker.aadhaarNo}
                      onChange={(e) => patchWorker({ aadhaarNo: e.target.value })}
                      placeholder="12-digit Aadhaar"
                      className={`${inputCls} font-mono tabular-nums`}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowAadhaar(true)}
                      className="mt-1.5 flex h-9 w-full items-center justify-between rounded-xl border border-black/[0.12] bg-black/[0.03] px-3 font-mono text-sm tabular-nums text-[#1D1D1F] transition-colors hover:border-black/30 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:hover:border-white/30"
                    >
                      <span>{maskAadhaar(worker.aadhaarNo)}</span>
                      <span className="text-[11px] font-sans text-[#6E6E73] dark:text-[#86868B]">Tap to edit</span>
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    aria-label="Joining date"
                    value={worker.joiningDate}
                    onChange={(e) => patchWorker({ joiningDate: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Bank Account Number
                  </label>
                  <input
                    type="text"
                    aria-label="Bank account number"
                    value={worker.bankAccountNo}
                    onChange={(e) => patchWorker({ bankAccountNo: e.target.value })}
                    placeholder="Account number"
                    className={`${inputCls} font-mono tabular-nums`}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    IFSC Code / UPI ID
                  </label>
                  <input
                    type="text"
                    aria-label="IFSC or UPI ID"
                    value={worker.ifscOrUpi}
                    onChange={(e) => patchWorker({ ifscOrUpi: e.target.value })}
                    placeholder="e.g. SBIN0004120 / name@upi"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              {/* Monthly Salary Optional Calculation Rule */}
              {worker.payType === 'MONTHLY_SALARY' && (
                <label className="flex items-start gap-2.5 rounded-2xl border border-black/[0.07] bg-black/[0.02] px-4 py-3 text-xs dark:border-white/[0.08] dark:bg-[#0A0A0C]">
                  <input
                    type="checkbox"
                    checked={Boolean(worker.fixedMonthlySalaryUnlessAbsent)}
                    onChange={(e) =>
                      patchWorker({ fixedMonthlySalaryUnlessAbsent: e.target.checked })
                    }
                    className="mt-0.5 h-4 w-4 rounded border-black/25 accent-[#1D1D1F] dark:accent-white"
                  />
                  <div>
                    <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Fixed full month salary unless Absent deducted
                    </span>
                    <p className="mt-0.5 text-[#6E6E73] dark:text-[#86868B]">
                      When checked, monthly salary pays ₹{formatRupeesCompact(worker.monthlySalary)} minus only marked Absent (A) and Half-Day (HD) deductions instead of counting only marked Present days.
                    </p>
                  </div>
                </label>
              )}

              {/* Archive / Delete Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => patchWorker({ active: !worker.active })}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
                >
                  {worker.active ? (
                    <>
                      <Archive className="h-3.5 w-3.5" />
                      Archive Worker
                    </>
                  ) : (
                    <>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Restore to Active
                    </>
                  )}
                </button>

                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#FF453A]/35 bg-[#FF453A]/10 px-4 py-2 text-xs font-semibold text-[#D70015] transition-colors hover:bg-[#FF453A]/20 dark:border-[#FF453A]/40 dark:bg-[#FF453A]/15 dark:text-[#FF6961] dark:hover:bg-[#FF453A]/25"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Worker
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-[#D70015] dark:text-[#FF453A]">
                      Permanently remove worker & records?
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onDeleteWorker(worker.id);
                        onClose();
                      }}
                      className="rounded-full bg-[#FF453A] px-3.5 py-1.5 text-xs font-semibold text-white hover:brightness-95"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-full border border-black/[0.12] px-3 py-1.5 text-xs font-medium text-[#6E6E73] dark:border-white/[0.14] dark:text-[#86868B]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: PAYMENT DATA (CALENDAR & ADVANCES) */}
          {activeTab === 'calendar' && (
            <div className="apple-fade-up">
              <WorkerCalendarTab
                worker={worker}
                monthKey={monthKey}
                onMonthKeyChange={onMonthKeyChange}
                summary={summary}
                attendanceMap={attendanceMap}
                onUpdateAttendance={onUpdateAttendance}
                onAddAdvance={onAddAdvance}
                onDeleteAdvance={onDeleteAdvance}
              />
            </div>
          )}

          {/* TAB 3: SALARY SLIP & EXPORT (PARTIAL-DATE SETTLEMENT ENGINE) */}
          {activeTab === 'slip' && (
            <div className="apple-fade-up">
              <PartialSalarySlipEngine
                worker={worker}
                monthKey={monthKey}
                onMonthKeyChange={onMonthKeyChange}
                summary={summary}
                attendanceMap={attendanceMap}
                settings={settings}
                onCreateSettlement={onCreateSettlement}
                onUndoSettlement={onUndoSettlement}
                onPrintSlipPdf={onPrintSlipPdf}
                onDownloadSlipExcel={onDownloadSlipExcel}
                onNotify={onNotify}
              />
            </div>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
