import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSpreadsheet,
  FileText,
  Lock,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import type { ProjectSettings } from '../../types/billing.ts';
import type {
  AttendanceRecord,
  PaymentMode,
  PaymentSettlement,
  WorkerMonthlySummary,
  WorkerProfile,
} from '../../types/workers.ts';
import {
  MONTH_NAMES,
  computeSelectionSlipBreakdown,
  formatDateDDMMYYYY,
  formatDateRangeLabel,
  formatMonthKey,
  formatMonthLabel,
  formatRupeesCompact,
  formatWhatsAppWageSummary,
  getMonthCalendarGrid,
  makeAttendanceKey,
  parseMonthKey,
  shiftMonthKey,
} from '../../utils/workerCalculator.ts';
import { numberToIndianWords } from '../../utils/indianWords.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Bank'];

export interface SlipExportPayload {
  worker: WorkerProfile;
  monthKey: string;
  selectedDates: string[];
  advanceDeducted: number;
  mode: PaymentMode;
  note?: string;
  isDraft: boolean;
  remainingBalanceAfterSlip: number;
  allowAlreadyPaid?: boolean;
  batchLabel?: string;
  settlement?: PaymentSettlement;
}

export interface PartialSalarySlipEngineProps {
  worker: WorkerProfile;
  monthKey: string;
  onMonthKeyChange: (nextMonthKey: string) => void;
  summary: WorkerMonthlySummary;
  attendanceMap: Record<string, AttendanceRecord>;
  settings: ProjectSettings;
  onCreateSettlement: (params: {
    workerId: string;
    monthKey: string;
    selectedDates: string[];
    advanceDeducted: number;
    mode: PaymentMode;
    note?: string;
  }) => PaymentSettlement | null;
  onUndoSettlement: (settlementId: string) => void;
  onPrintSlipPdf: (payload: SlipExportPayload) => void;
  onDownloadSlipExcel: (payload: SlipExportPayload) => Promise<void> | void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

export function PartialSalarySlipEngine({
  worker,
  monthKey,
  onMonthKeyChange,
  summary,
  attendanceMap,
  settings,
  onCreateSettlement,
  onUndoSettlement,
  onPrintSlipPdf,
  onDownloadSlipExcel,
  onNotify,
}: PartialSalarySlipEngineProps) {
  const unpaidDateList = useMemo(
    () => summary.unpaidDates.map((u) => u.date),
    [summary.unpaidDates]
  );
  const unpaidDateSet = useMemo(() => new Set(unpaidDateList), [unpaidDateList]);

  const [selectedDates, setSelectedDates] = useState<string[]>(() => unpaidDateList);
  const [firstNCount, setFirstNCount] = useState<number>(() => unpaidDateList.length);
  const [advanceDeducted, setAdvanceDeducted] = useState<number>(() =>
    Math.round(summary.pendingAdvance)
  );
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [slipNote, setSlipNote] = useState<string>('');
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [busyExcel, setBusyExcel] = useState(false);
  const [confirmUndoId, setConfirmUndoId] = useState<string | null>(null);

  // Sync defaults cleanly when worker, month, or unpaid dates change (e.g., after a settlement or undo)
  const unpaidSignature = unpaidDateList.join(',');
  useEffect(() => {
    setSelectedDates(unpaidDateList);
    setFirstNCount(unpaidDateList.length);
    setAdvanceDeducted(Math.round(summary.pendingAdvance));
    setConfirmUndoId(null);
  }, [worker.id, monthKey, unpaidSignature, summary.pendingAdvance]);

  const { year, month } = parseMonthKey(monthKey);
  const calendarGrid = useMemo(() => getMonthCalendarGrid(year, month), [year, month]);

  const yearOptions = useMemo(() => {
    const cy = new Date().getFullYear();
    const arr: number[] = [];
    for (let y = cy - 3; y <= cy + 2; y++) arr.push(y);
    if (!arr.includes(year)) arr.push(year);
    return arr.sort((a, b) => a - b);
  }, [year]);

  const selectedSet = useMemo(() => new Set(selectedDates), [selectedDates]);

  const breakdown = useMemo(
    () =>
      computeSelectionSlipBreakdown(
        worker,
        monthKey,
        selectedDates,
        attendanceMap,
        advanceDeducted
      ),
    [worker, monthKey, selectedDates, attendanceMap, advanceDeducted]
  );

  const remainingBalanceAfterSlip = useMemo(
    () => summary.netPayable - breakdown.netPaid,
    [summary.netPayable, breakdown.netPaid]
  );

  const handleSelectAllUnpaid = () => {
    setSelectedDates(unpaidDateList);
    setFirstNCount(unpaidDateList.length);
  };

  const handleClearSelection = () => {
    setSelectedDates([]);
    setFirstNCount(0);
  };

  const handleFirstNChange = (n: number) => {
    const clamped = Math.max(0, Math.min(unpaidDateList.length, Math.round(n)));
    setFirstNCount(clamped);
    setSelectedDates(unpaidDateList.slice(0, clamped));
  };

  const handleToggleDate = (isoDate: string) => {
    if (!unpaidDateSet.has(isoDate)) return;
    setSelectedDates((prev) => {
      const exists = prev.includes(isoDate);
      const next = exists
        ? prev.filter((d) => d !== isoDate)
        : [...prev, isoDate].sort((a, b) => a.localeCompare(b));
      setFirstNCount(next.length);
      return next;
    });
  };

  const handleConfirmAndPdf = () => {
    if (breakdown.selectedDates.length === 0) {
      onNotify('Select at least one unpaid worked date first', 'error');
      return;
    }
    const created = onCreateSettlement({
      workerId: worker.id,
      monthKey,
      selectedDates: breakdown.selectedDates,
      advanceDeducted: breakdown.advanceDeducted,
      mode: paymentMode,
      note: slipNote,
    });
    if (!created) return;
    const batchNumber = summary.monthSettlements.length + 1;
    onPrintSlipPdf({
      worker,
      monthKey,
      selectedDates: created.paidDates,
      advanceDeducted: created.advanceDeducted,
      mode: created.mode,
      note: created.note,
      isDraft: false,
      remainingBalanceAfterSlip,
      allowAlreadyPaid: true,
      batchLabel: `Batch #${batchNumber}`,
      settlement: created,
    });
    setSlipNote('');
  };

  const handleConfirmAndExcel = async () => {
    if (breakdown.selectedDates.length === 0) {
      onNotify('Select at least one unpaid worked date first', 'error');
      return;
    }
    const created = onCreateSettlement({
      workerId: worker.id,
      monthKey,
      selectedDates: breakdown.selectedDates,
      advanceDeducted: breakdown.advanceDeducted,
      mode: paymentMode,
      note: slipNote,
    });
    if (!created) return;
    setBusyExcel(true);
    try {
      await onDownloadSlipExcel({
        worker,
        monthKey,
        selectedDates: created.paidDates,
        advanceDeducted: created.advanceDeducted,
        mode: created.mode,
        note: created.note,
        isDraft: false,
        remainingBalanceAfterSlip,
        allowAlreadyPaid: true,
      });
      setSlipNote('');
    } finally {
      setBusyExcel(false);
    }
  };

  const handleDraftPdf = () => {
    if (breakdown.selectedDates.length === 0) {
      onNotify('Select at least one unpaid worked date for draft slip', 'error');
      return;
    }
    onPrintSlipPdf({
      worker,
      monthKey,
      selectedDates: breakdown.selectedDates,
      advanceDeducted: breakdown.advanceDeducted,
      mode: paymentMode,
      note: slipNote,
      isDraft: true,
      remainingBalanceAfterSlip,
    });
  };

  const handleDraftExcel = async () => {
    if (breakdown.selectedDates.length === 0) {
      onNotify('Select at least one unpaid worked date for draft slip', 'error');
      return;
    }
    setBusyExcel(true);
    try {
      await onDownloadSlipExcel({
        worker,
        monthKey,
        selectedDates: breakdown.selectedDates,
        advanceDeducted: breakdown.advanceDeducted,
        mode: paymentMode,
        note: slipNote,
        isDraft: true,
        remainingBalanceAfterSlip,
      });
    } finally {
      setBusyExcel(false);
    }
  };

  const handleCopyWhatsApp = async () => {
    if (breakdown.selectedDates.length === 0) {
      onNotify('Select at least one unpaid worked date to copy summary', 'error');
      return;
    }
    const text = formatWhatsAppWageSummary({
      companyName: settings.contractorName || 'Airavata Builders & Contractors',
      worker,
      monthKey,
      breakdown,
      mode: paymentMode,
      remainingBalanceAfterSlip,
      isDraft: true,
      note: slipNote,
    });
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedWhatsApp(true);
      onNotify('WhatsApp wage summary copied to clipboard');
      window.setTimeout(() => setCopiedWhatsApp(false), 2200);
    } catch {
      onNotify('Could not access clipboard on this browser', 'error');
    }
  };

  const hasSelection = breakdown.selectedDates.length > 0;

  return (
    <div className="space-y-5" data-testid="partial-salary-slip-engine">
      {/* Month & Year Bar + Quick Selection Helpers */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-black/[0.02] px-4 py-3 dark:border-white/[0.08] dark:bg-[#0A0A0C]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous slip month"
            onClick={() => onMonthKeyChange(shiftMonthKey(monthKey, -1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.09] bg-white text-[#6E6E73] transition-colors hover:bg-black/[0.05] dark:border-white/[0.11] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <select
            aria-label="Salary slip month"
            value={month}
            onChange={(e) => onMonthKeyChange(formatMonthKey(year, Number(e.target.value)))}
            className="h-8 rounded-xl border border-black/[0.10] bg-white px-2.5 text-xs font-semibold text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#121214] dark:text-[#F5F5F7]"
          >
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            aria-label="Salary slip year"
            value={year}
            onChange={(e) => onMonthKeyChange(formatMonthKey(Number(e.target.value), month))}
            className="h-8 rounded-xl border border-black/[0.10] bg-white px-2.5 font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#121214] dark:text-[#F5F5F7]"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Next slip month"
            onClick={() => onMonthKeyChange(shiftMonthKey(monthKey, 1))}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.09] bg-white text-[#6E6E73] transition-colors hover:bg-black/[0.05] dark:border-white/[0.11] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Quick Selection Helpers */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
              First N Unpaid:
            </span>
            <WheelNumberInput
              value={firstNCount}
              onChange={handleFirstNChange}
              min={0}
              max={unpaidDateList.length}
              step={1}
              suffix={`/${unpaidDateList.length}`}
              ariaLabel="Select first N unpaid worked days"
              className="w-32"
            />
          </div>

          <button
            type="button"
            onClick={handleSelectAllUnpaid}
            disabled={unpaidDateList.length === 0}
            className="h-8 rounded-full border border-black/[0.10] bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white transition-all hover:bg-black disabled:opacity-40 dark:border-white/[0.14] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
          >
            Select All Unpaid ({unpaidDateList.length})
          </button>

          {selectedDates.length > 0 && (
            <button
              type="button"
              onClick={handleClearSelection}
              className="h-8 rounded-full border border-black/[0.10] bg-white px-3 text-xs font-medium text-[#6E6E73] hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12] dark:hover:text-[#F5F5F7]"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Main Two-Column Settlement Workspace */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* LEFT: Interactive Date-Selection Calendar */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Tap Unpaid Worked Dates to Include in This Slip
            </h3>
            <div className="flex flex-wrap items-center gap-2.5 text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#30D158]" /> Present
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#0A84FF]" /> Half Day
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#FF9F0A]" /> Present+OT
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="h-2.5 w-2.5 text-[#86868B]" /> PAID
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-black/[0.07] bg-white p-3.5 dark:border-white/[0.08] dark:bg-[#0A0A0C]">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10.5px] font-semibold text-[#6E6E73] dark:text-[#6E6E73]">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="py-1">
                  {wd}
                </div>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-7 gap-1.5">
              {calendarGrid.map((cell, idx) => {
                if (!cell.isoDate) {
                  return <div key={`empty-${idx}`} className="h-14 rounded-xl" />;
                }
                const iso = cell.isoDate;
                const rec = attendanceMap[makeAttendanceKey(worker.id, iso)];
                const isWorked = rec && (rec.status === 'P' || rec.status === 'HD');
                const isPaid = Boolean(isWorked && rec.paidBatchId);
                const isSelectable = Boolean(isWorked && !isPaid);
                const isSelected = selectedSet.has(iso);
                const ot = isWorked && rec.otHours > 0 ? rec.otHours : 0;

                let tileClass =
                  'border-black/[0.06] bg-black/[0.02] text-[#86868B] dark:border-white/[0.06] dark:bg-[#121214] dark:text-[#48484A]';

                if (isPaid) {
                  tileClass =
                    'border-[#30D158]/35 bg-[#30D158]/8 text-[#146C2E]/75 opacity-75 cursor-not-allowed dark:border-[#30D158]/30 dark:bg-[#30D158]/10 dark:text-[#30D158]/75';
                } else if (isSelectable) {
                  if (rec.status === 'P' && ot > 0) {
                    tileClass = isSelected
                      ? 'border-[#FF9F0A] bg-[#FF9F0A]/20 text-[#8C4700] ring-2 ring-[#FF9F0A]/60 dark:border-[#FF9F0A] dark:bg-[#FF9F0A]/22 dark:text-[#FFD166]'
                      : 'border-[#FF9F0A]/40 bg-[#FF9F0A]/10 text-[#9A4E00] hover:bg-[#FF9F0A]/18 dark:border-[#FF9F0A]/35 dark:bg-[#FF9F0A]/10 dark:text-[#FFD166]';
                  } else if (rec.status === 'P') {
                    tileClass = isSelected
                      ? 'border-[#30D158] bg-[#30D158]/20 text-[#146C2E] ring-2 ring-[#30D158]/60 dark:border-[#30D158] dark:bg-[#30D158]/22 dark:text-[#30D158]'
                      : 'border-[#30D158]/40 bg-[#30D158]/10 text-[#146C2E] hover:bg-[#30D158]/18 dark:border-[#30D158]/35 dark:bg-[#30D158]/10 dark:text-[#30D158]';
                  } else {
                    tileClass = isSelected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/20 text-[#0055B3] ring-2 ring-[#0A84FF]/60 dark:border-[#0A84FF] dark:bg-[#0A84FF]/22 dark:text-[#64B5FF]'
                      : 'border-[#0A84FF]/40 bg-[#0A84FF]/10 text-[#0066CC] hover:bg-[#0A84FF]/18 dark:border-[#0A84FF]/35 dark:bg-[#0A84FF]/10 dark:text-[#64B5FF]';
                  }
                } else if (rec?.status === 'A') {
                  tileClass =
                    'border-[#FF453A]/30 bg-[#FF453A]/8 text-[#D70015]/60 cursor-not-allowed dark:border-[#FF453A]/30 dark:bg-[#FF453A]/10 dark:text-[#FF453A]/60';
                }

                return (
                  <button
                    key={iso}
                    type="button"
                    disabled={!isSelectable}
                    data-testid={`slip-cal-day-${cell.dayNumber}`}
                    data-paid={isPaid ? 'true' : 'false'}
                    data-selected={isSelected ? 'true' : 'false'}
                    onClick={() => handleToggleDate(iso)}
                    title={
                      isPaid
                        ? `${formatDateDDMMYYYY(iso)} — Already Paid (locked)`
                        : isSelectable
                          ? `${formatDateDDMMYYYY(iso)} — Click to ${isSelected ? 'deselect' : 'select'}`
                          : `${formatDateDDMMYYYY(iso)} — ${rec?.status === 'A' ? 'Absent' : 'Not worked'}`
                    }
                    className={`relative flex h-14 flex-col items-center justify-between rounded-xl border p-1.5 text-left transition-all ${tileClass}`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-[11px] font-bold tabular-nums">
                        {cell.dayNumber}
                      </span>
                      {isPaid ? (
                        <CheckCircle2 className="h-3 w-3 text-[#146C2E] dark:text-[#30D158]" />
                      ) : isSelected ? (
                        <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#1D1D1F] text-white dark:bg-white dark:text-black">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      ) : null}
                    </div>
                    <div className="w-full truncate text-center font-mono text-[10px] font-bold">
                      {isPaid
                        ? 'PAID'
                        : isWorked
                          ? ot > 0
                            ? `${rec.status}+${ot}h`
                            : rec.status
                          : rec?.status === 'A'
                            ? 'A'
                            : '·'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT: Advance Deduction + Live Slip Preview + Action Buttons */}
        <div className="space-y-4 lg:col-span-5">
          {/* Advance Deduction Control */}
          {(() => {
            const fullPendingAmt = Math.max(0, Math.round(summary.pendingAdvance));
            const halfPendingAmt = Math.max(0, Math.round(summary.pendingAdvance / 2));
            const hasPendingAdvance = fullPendingAmt > 0;
            const carryForwardAdvance = Math.max(0, fullPendingAmt - advanceDeducted);

            const isFullActive = hasPendingAdvance && advanceDeducted === fullPendingAmt;
            const isHalfActive =
              hasPendingAdvance &&
              advanceDeducted === halfPendingAmt &&
              halfPendingAmt !== fullPendingAmt;
            const isZeroActive = advanceDeducted === 0;

            const activeBtnClass =
              'border-[#1D1D1F] bg-[#1D1D1F] text-white shadow-xs dark:border-white dark:bg-white dark:text-black';
            const inactiveBtnClass =
              'border-black/[0.10] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]';

            return (
              <div className="rounded-2xl border border-black/[0.07] bg-white p-4 dark:border-white/[0.08] dark:bg-[#0A0A0C]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Advance to Deduct on This Slip (₹)
                  </span>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                    Pending: ₹{formatRupeesCompact(summary.pendingAdvance)}
                  </span>
                </div>

                <div className="mt-2.5">
                  <WheelNumberInput
                    value={advanceDeducted}
                    onChange={(v) => setAdvanceDeducted(Math.max(0, v))}
                    step={100}
                    min={0}
                    max={Math.max(500000, summary.pendingAdvance)}
                    prefix="₹"
                    ariaLabel="Advance to deduct on this slip"
                    className="w-full"
                  />
                </div>

                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    data-testid="adv-preset-full"
                    aria-pressed={isFullActive}
                    disabled={!hasPendingAdvance}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setAdvanceDeducted(fullPendingAmt)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                      isFullActive ? activeBtnClass : inactiveBtnClass
                    }`}
                  >
                    {hasPendingAdvance
                      ? `Full Pending (₹${formatRupeesCompact(fullPendingAmt)})`
                      : 'Full Pending'}
                  </button>
                  <button
                    type="button"
                    data-testid="adv-preset-half"
                    aria-pressed={isHalfActive}
                    disabled={!hasPendingAdvance}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setAdvanceDeducted(halfPendingAmt)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
                      isHalfActive ? activeBtnClass : inactiveBtnClass
                    }`}
                  >
                    {hasPendingAdvance
                      ? `Half (₹${formatRupeesCompact(halfPendingAmt)})`
                      : 'Half'}
                  </button>
                  <button
                    type="button"
                    data-testid="adv-preset-zero"
                    aria-pressed={isZeroActive}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setAdvanceDeducted(0)}
                    className={`rounded-full border px-3 py-1 text-[11px] font-semibold transition-all ${
                      isZeroActive ? activeBtnClass : inactiveBtnClass
                    }`}
                  >
                    ₹0 (Carry Forward)
                  </button>
                </div>

                <div
                  data-testid="advance-deduction-hint"
                  className="mt-2.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]"
                >
                  {!hasPendingAdvance ? (
                    <span>No pending advance for {formatMonthLabel(monthKey)}.</span>
                  ) : carryForwardAdvance > 0 ? (
                    <span className="font-medium text-[#B25E00] dark:text-[#FF9F0A]">
                      Deducting ₹{formatRupeesCompact(advanceDeducted)} now · ₹
                      {formatRupeesCompact(carryForwardAdvance)} advance carried forward
                    </span>
                  ) : (
                    <span>
                      Full pending advance (₹{formatRupeesCompact(fullPendingAmt)}) adjusted on this
                      slip.
                    </span>
                  )}
                </div>
              </div>
            );
          })()}

          {/* Live Slip Preview Box */}
          <div
            data-testid="live-slip-preview"
            className="rounded-2xl border border-black/[0.07] bg-white p-4 space-y-3 dark:border-white/[0.08] dark:bg-[#0A0A0C]"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] pb-2 dark:border-white/[0.08]">
              <h4 className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                Live Slip Preview
              </h4>
              <span className="font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                {breakdown.presentCount}P + {breakdown.halfDayCount}HD = {breakdown.effectiveDays}d
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#6E6E73] dark:text-[#86868B]">
                <span>Selected Dates</span>
                <span className="font-mono font-medium text-[#1D1D1F] dark:text-[#F5F5F7] text-right">
                  {formatDateRangeLabel(breakdown.selectedDates)}
                </span>
              </div>
              <div className="flex justify-between text-[#6E6E73] dark:text-[#86868B]">
                <span>Selected Basic Wages ({breakdown.effectiveDays} eff. days)</span>
                <span className="font-mono tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  ₹{formatRupeesCompact(breakdown.wageAmount)}
                </span>
              </div>
              <div className="flex justify-between text-[#6E6E73] dark:text-[#86868B]">
                <span>Selected O/T Pay ({breakdown.otHours} hrs)</span>
                <span className="font-mono tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                  ₹{formatRupeesCompact(breakdown.otAmount)}
                </span>
              </div>
              <div className="flex justify-between text-[#B25E00] dark:text-[#FF9F0A]">
                <span>
                  Less: Advance Deducted
                  {summary.pendingAdvance > 0 && breakdown.advanceDeducted === 0
                    ? ' (Carried Forward)'
                    : ''}
                </span>
                <span
                  data-testid="slip-advance-deducted"
                  className="font-mono font-semibold tabular-nums"
                >
                  - ₹{formatRupeesCompact(breakdown.advanceDeducted)}
                </span>
              </div>
            </div>

            {/* Highlighted Net Payout */}
            <div className="rounded-xl border border-[#30D158]/35 bg-[#30D158]/10 p-3.5 dark:border-[#30D158]/35 dark:bg-[#30D158]/12">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold text-[#146C2E] dark:text-[#30D158]">
                  Net Payout This Slip
                </span>
                <span
                  data-testid="slip-net-payout"
                  className="font-mono text-lg font-bold tabular-nums text-[#146C2E] dark:text-[#30D158]"
                >
                  ₹{formatRupeesCompact(breakdown.netPaid)}
                </span>
              </div>
              <div className="mt-1 text-[11px] font-medium text-[#146C2E]/85 dark:text-[#30D158]/80">
                {numberToIndianWords(Math.max(0, breakdown.netPaid))}
              </div>
              <div className="mt-1.5 flex justify-between border-t border-[#30D158]/20 pt-1.5 text-[11px] text-[#146C2E]/80 dark:border-[#30D158]/20 dark:text-[#30D158]/75">
                {remainingBalanceAfterSlip < 0 ? (
                  <>
                    <span>Advance carried forward after slip:</span>
                    <span className="font-mono font-bold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                      ₹{formatRupeesCompact(Math.abs(remainingBalanceAfterSlip))}
                    </span>
                  </>
                ) : (
                  <>
                    <span>Remaining month balance after slip:</span>
                    <span className="font-mono font-bold tabular-nums">
                      ₹{formatRupeesCompact(remainingBalanceAfterSlip)}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Mode + Optional Note */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-[#6E6E73] dark:text-[#86868B]">
                  Payment Mode
                </label>
                <select
                  aria-label="Slip payment mode"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                  className="mt-1 h-8.5 w-full rounded-xl border border-black/[0.12] bg-white px-2.5 text-xs font-semibold text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#121214] dark:text-[#F5F5F7]"
                >
                  {PAYMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-7">
                <label className="block text-[11px] font-semibold text-[#6E6E73] dark:text-[#86868B]">
                  Note (optional)
                </label>
                <input
                  type="text"
                  aria-label="Slip payout note"
                  value={slipNote}
                  onChange={(e) => setSlipNote(e.target.value)}
                  placeholder="e.g., First 15 days part payout"
                  className="mt-1 h-8.5 w-full rounded-xl border border-black/[0.12] bg-white px-3 text-xs text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#121214] dark:text-[#F5F5F7]"
                />
              </div>
            </div>

            {/* Final Action Buttons */}
            <div className="space-y-2 pt-1">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!hasSelection}
                  onClick={handleConfirmAndPdf}
                  data-testid="confirm-payout-pdf-btn"
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#30D158] px-3.5 py-2 text-xs font-semibold text-black transition-all hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5 shrink-0" />
                  <span>Confirm &amp; Slip PDF</span>
                </button>
                <button
                  type="button"
                  disabled={!hasSelection || busyExcel}
                  onClick={handleConfirmAndExcel}
                  data-testid="confirm-payout-excel-btn"
                  className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 py-2 text-xs font-semibold text-white transition-all hover:bg-black disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  <span>Confirm &amp; Slip Excel</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!hasSelection}
                  onClick={handleDraftPdf}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-black/[0.10] bg-black/[0.03] px-3 py-1.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.08] disabled:opacity-40 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12] whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Draft Slip PDF</span>
                </button>
                <button
                  type="button"
                  disabled={!hasSelection || busyExcel}
                  onClick={handleDraftExcel}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-black/[0.10] bg-black/[0.03] px-3 py-1.5 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.08] disabled:opacity-40 dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12] whitespace-nowrap"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  <span>Draft Slip Excel</span>
                </button>
                <button
                  type="button"
                  disabled={!hasSelection}
                  onClick={handleCopyWhatsApp}
                  data-testid="copy-whatsapp-summary-btn"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-full border border-[#30D158]/40 bg-[#30D158]/10 px-3 py-1.5 text-[11px] font-semibold text-[#146C2E] hover:bg-[#30D158]/18 disabled:opacity-40 dark:border-[#30D158]/35 dark:bg-[#30D158]/12 dark:text-[#30D158] dark:hover:bg-[#30D158]/20 whitespace-nowrap"
                >
                  {copiedWhatsApp ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedWhatsApp ? 'Copied!' : 'Copy WhatsApp Summary'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Past Payout History List */}
      <div className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#0A0A0C]">
        <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
          <h4 className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            Settled Payout History — {formatMonthLabel(monthKey)} ({summary.monthSettlements.length})
          </h4>
          <span className="font-mono text-[11px] font-semibold tabular-nums text-[#1D1D1F] dark:text-[#D1D1D6]">
            Total Settled: ₹{formatRupeesCompact(summary.alreadyPaid)}
          </span>
        </div>

        {summary.monthSettlements.length === 0 ? (
          <div className="px-4 py-5 text-center text-xs text-[#6E6E73] dark:text-[#86868B]">
            No salary/wage batches settled yet for {formatMonthLabel(monthKey)}.
          </div>
        ) : (
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
            {summary.monthSettlements.map((st, idx) => {
              const batchLabel = `Batch #${idx + 1}`;
              const paidDateStr = formatDateDDMMYYYY(st.createdAt.slice(0, 10));
              const isConfirmingUndo = confirmUndoId === st.id;
              return (
                <div
                  key={st.id}
                  data-testid={`settlement-batch-${idx + 1}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {batchLabel}: {st.daysPaid} Days paid ₹{formatRupeesCompact(st.netPaid)} via{' '}
                        {st.mode} on {paidDateStr}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                      {formatDateRangeLabel(st.paidDates)}
                      {st.otHoursPaid > 0 ? ` · ${st.otHoursPaid}h OT` : ''}
                      {st.advanceDeducted > 0
                        ? ` · Advance Deducted ₹${formatRupeesCompact(st.advanceDeducted)}`
                        : ''}
                      {st.note ? ` · ${st.note}` : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      title={`Re-download ${batchLabel} Salary Slip PDF`}
                      onClick={() =>
                        onPrintSlipPdf({
                          worker,
                          monthKey,
                          selectedDates: st.paidDates,
                          advanceDeducted: st.advanceDeducted,
                          mode: st.mode,
                          note: st.note,
                          isDraft: false,
                          remainingBalanceAfterSlip: summary.netPayable,
                          allowAlreadyPaid: true,
                          batchLabel,
                          settlement: st,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-black/[0.10] bg-black/[0.03] px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
                    >
                      <Printer className="h-3 w-3" />
                      PDF
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDownloadSlipExcel({
                          worker,
                          monthKey,
                          selectedDates: st.paidDates,
                          advanceDeducted: st.advanceDeducted,
                          mode: st.mode,
                          note: st.note,
                          isDraft: false,
                          remainingBalanceAfterSlip: summary.netPayable,
                          allowAlreadyPaid: true,
                          batchLabel,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-black/[0.10] bg-black/[0.03] px-2.5 py-1 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
                    >
                      <FileSpreadsheet className="h-3 w-3" />
                      Excel
                    </button>

                    {!isConfirmingUndo ? (
                      <button
                        type="button"
                        data-testid={`undo-settlement-btn-${idx + 1}`}
                        onClick={() => setConfirmUndoId(st.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-[#FF453A]/35 bg-[#FF453A]/10 px-2.5 py-1 text-[11px] font-semibold text-[#D70015] hover:bg-[#FF453A]/18 dark:border-[#FF453A]/40 dark:bg-[#FF453A]/15 dark:text-[#FF6961] dark:hover:bg-[#FF453A]/25"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Undo
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          data-testid={`confirm-undo-settlement-btn-${idx + 1}`}
                          onClick={() => {
                            onUndoSettlement(st.id);
                            setConfirmUndoId(null);
                          }}
                          className="rounded-full bg-[#FF453A] px-2.5 py-1 text-[11px] font-semibold text-white hover:brightness-95"
                        >
                          Confirm Reverse
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmUndoId(null)}
                          className="rounded-full border border-black/[0.12] px-2.5 py-1 text-[11px] text-[#6E6E73] dark:border-white/[0.14] dark:text-[#86868B]"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

interface PartialSalarySlipModalProps extends PartialSalarySlipEngineProps {
  onClose: () => void;
}

export function PartialSalarySlipModal({
  onClose,
  ...engineProps
}: PartialSalarySlipModalProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label={`Salary Slip & Partial Settlement — ${engineProps.worker.name}`}
    >
      <div className="apple-modal-enter flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white/95 shadow-2xl backdrop-blur-2xl dark:border-white/[0.10] dark:bg-[#121214]/95 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        <div className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold tracking-[-0.015em] text-[#1D1D1F] dark:text-[#F5F5F7]">
              Salary Slip & Partial Settlement · {engineProps.worker.name}
            </h2>
            <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
              {engineProps.worker.designation} · {formatMonthLabel(engineProps.monthKey)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close salary slip modal"
            className="inline-flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] transition-all hover:bg-black/[0.09] hover:text-[#1D1D1F] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#86868B] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <PartialSalarySlipEngine {...engineProps} />
        </div>
      </div>
    </div>
  );
}
