import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  IndianRupee,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AdvanceRecord,
  AttendanceRecord,
  AttendanceStatus,
  PaymentMode,
  WorkerMonthlySummary,
  WorkerProfile,
} from '../../types/workers.ts';
import {
  MONTH_NAMES,
  formatDateDDMMYYYY,
  formatMonthKey,
  formatRupeesCompact,
  getMonthCalendarGrid,
  getTodayIsoDate,
  makeAttendanceKey,
  parseMonthKey,
  shiftMonthKey,
} from '../../utils/workerCalculator.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';

interface WorkerCalendarTabProps {
  worker: WorkerProfile;
  monthKey: string;
  onMonthKeyChange: (nextMonthKey: string) => void;
  summary: WorkerMonthlySummary;
  attendanceMap: Record<string, AttendanceRecord>;
  onUpdateAttendance: (
    workerId: string,
    isoDate: string,
    status: AttendanceStatus,
    otHours: number,
    note?: string
  ) => void;
  onAddAdvance: (advance: Omit<AdvanceRecord, 'id'>) => void;
  onDeleteAdvance: (advanceId: string) => void;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Bank'];

export function WorkerCalendarTab({
  worker,
  monthKey,
  onMonthKeyChange,
  summary,
  attendanceMap,
  onUpdateAttendance,
  onAddAdvance,
  onDeleteAdvance,
}: WorkerCalendarTabProps) {
  const calendarSectionRef = useRef<HTMLDivElement | null>(null);
  const dayEditorRef = useRef<HTMLDivElement | null>(null);
  const [calendarHighlighted, setCalendarHighlighted] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  useEffect(() => {
    if (selectedDate && dayEditorRef.current) {
      dayEditorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [selectedDate]);

  // Quick Advance inside selected date editor
  const [dayAdvAmount, setDayAdvAmount] = useState<number>(500);
  const [dayAdvMode, setDayAdvMode] = useState<PaymentMode>('Cash');
  const [dayAdvNote, setDayAdvNote] = useState<string>('');
  const [showDayAdvanceForm, setShowDayAdvanceForm] = useState(false);

  // Month-level "+ Give Advance" form
  const [showNewAdvance, setShowNewAdvance] = useState(false);
  const [newAdvDate, setNewAdvDate] = useState<string>(getTodayIsoDate());
  const [newAdvAmount, setNewAdvAmount] = useState<number>(1000);
  const [newAdvMode, setNewAdvMode] = useState<PaymentMode>('Cash');
  const [newAdvNote, setNewAdvNote] = useState<string>('');

  const { year, month } = parseMonthKey(monthKey);
  const grid = useMemo(() => getMonthCalendarGrid(year, month), [year, month]);

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const list: number[] = [];
    for (let y = currentYear - 3; y <= currentYear + 2; y++) {
      list.push(y);
    }
    if (!list.includes(year)) list.push(year);
    return list.sort((a, b) => a - b);
  }, [year]);

  const advancesByDate = useMemo(() => {
    const map = new Map<string, AdvanceRecord[]>();
    for (const adv of summary.monthAdvances) {
      const existing = map.get(adv.date) || [];
      existing.push(adv);
      map.set(adv.date, existing);
    }
    return map;
  }, [summary.monthAdvances]);

  const selectedRecord = selectedDate
    ? attendanceMap[makeAttendanceKey(worker.id, selectedDate)]
    : undefined;
  const selectedStatus: AttendanceStatus = selectedRecord?.status ?? 'NONE';
  const selectedOt = selectedRecord?.otHours ?? 0;
  const selectedNote = selectedRecord?.note ?? '';
  const selectedPaidLocked = Boolean(selectedRecord?.paidBatchId);

  const handleHighlightCalendar = () => {
    calendarSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setCalendarHighlighted(true);
    window.setTimeout(() => setCalendarHighlighted(false), 1200);
  };

  const handleLogDayAdvance = () => {
    if (!selectedDate || dayAdvAmount <= 0) return;
    onAddAdvance({
      workerId: worker.id,
      date: selectedDate,
      amount: dayAdvAmount,
      mode: dayAdvMode,
      note: dayAdvNote.trim() || `Advance on ${formatDateDDMMYYYY(selectedDate)}`,
    });
    setDayAdvAmount(500);
    setDayAdvNote('');
    setShowDayAdvanceForm(false);
  };

  const handleCreateMonthAdvance = () => {
    if (newAdvAmount <= 0 || !newAdvDate) return;
    onAddAdvance({
      workerId: worker.id,
      date: newAdvDate,
      amount: newAdvAmount,
      mode: newAdvMode,
      note: newAdvNote.trim() || 'Site advance',
    });
    setNewAdvAmount(1000);
    setNewAdvNote('');
    setShowNewAdvance(false);
  };

  return (
    <div className="space-y-5">
      {/* Month & Year Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-label="Previous month"
            onClick={() => {
              onMonthKeyChange(shiftMonthKey(monthKey, -1));
              setSelectedDate(null);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.09] bg-black/[0.03] text-[#6E6E73] transition-colors hover:bg-black/[0.08] hover:text-[#1D1D1F] dark:border-white/[0.11] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12] dark:hover:text-[#F5F5F7]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <select
            aria-label="Select month"
            value={month}
            onChange={(e) => {
              onMonthKeyChange(formatMonthKey(year, Number(e.target.value)));
              setSelectedDate(null);
            }}
            className="h-8 rounded-xl border border-black/[0.10] bg-white px-2.5 text-xs font-semibold text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
          >
            {MONTH_NAMES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>

          <select
            aria-label="Select year"
            value={year}
            onChange={(e) => {
              onMonthKeyChange(formatMonthKey(Number(e.target.value), month));
              setSelectedDate(null);
            }}
            className="h-8 rounded-xl border border-black/[0.10] bg-white px-2.5 font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
          >
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>

          <button
            type="button"
            aria-label="Next month"
            onClick={() => {
              onMonthKeyChange(shiftMonthKey(monthKey, 1));
              setSelectedDate(null);
            }}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.09] bg-black/[0.03] text-[#6E6E73] transition-colors hover:bg-black/[0.08] hover:text-[#1D1D1F] dark:border-white/[0.11] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12] dark:hover:text-[#F5F5F7]"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
          <span>
            <strong className="text-[#146C2E] dark:text-[#30D158]">Green</strong> Present
          </span>
          <span>
            <strong className="text-[#B25E00] dark:text-[#FF9F0A]">Amber</strong> P + OT
          </span>
          <span>
            <strong className="text-[#0066CC] dark:text-[#0A84FF]">Blue</strong> Half Day
          </span>
          <span>
            <strong className="text-[#D70015] dark:text-[#FF453A]">Red</strong> Absent
          </span>
          <span>
            <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">₹</strong> Advance
          </span>
        </div>
      </div>

      {/* 6-Metric Summary KPI Strip */}
      <div className="grid grid-cols-2 divide-x divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.07] bg-black/[0.02] sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0 dark:divide-white/[0.08] dark:border-white/[0.08] dark:bg-[#0A0A0C]">
        <button
          type="button"
          onClick={handleHighlightCalendar}
          title="Click to jump to calendar"
          className="px-3.5 py-3 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
        >
          <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">Effective Days</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#0066CC] dark:text-[#0A84FF]">
            {summary.effectiveDays}{' '}
            <span className="text-[11px] font-normal text-[#6E6E73] dark:text-[#86868B]">
              ({summary.presentCount}P · {summary.halfDayCount}HD)
            </span>
          </div>
        </button>

        <div className="px-3.5 py-3">
          <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">Total O/T Hrs</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
            {summary.totalOtHours} hr
          </div>
        </div>

        <div className="px-3.5 py-3">
          <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">Gross Earned</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
            ₹{formatRupeesCompact(summary.grossEarned)}
          </div>
        </div>

        <div className="px-3.5 py-3">
          <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">Advance Paid</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
            ₹{formatRupeesCompact(summary.totalAdvance)}
          </div>
        </div>

        <div className="px-3.5 py-3">
          <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">Already Paid</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#1D1D1F] dark:text-[#D1D1D6]">
            ₹{formatRupeesCompact(summary.alreadyPaid)}
          </div>
        </div>

        <div className="bg-[#30D158]/10 px-3.5 py-3 dark:bg-[#30D158]/12">
          <div className="text-[11px] font-semibold text-[#146C2E] dark:text-[#30D158]">
            Net Balance Payable
          </div>
          <div
            className={`mt-0.5 font-mono text-sm font-bold tabular-nums ${
              summary.netPayable < 0
                ? 'text-[#D70015] dark:text-[#FF453A]'
                : 'text-[#146C2E] dark:text-[#30D158]'
            }`}
          >
            ₹{formatRupeesCompact(summary.netPayable)}
          </div>
        </div>
      </div>

      {/* Full-Month Visual Calendar */}
      <div
        ref={calendarSectionRef}
        className={`rounded-2xl border p-3.5 transition-shadow ${
          calendarHighlighted
            ? 'border-[#0A84FF] ring-2 ring-[#0A84FF]/35'
            : 'border-black/[0.07] dark:border-white/[0.08]'
        } bg-white dark:bg-[#0A0A0C]`}
      >
        <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-[#6E6E73] dark:text-[#86868B]">
          {WEEKDAY_LABELS.map((day) => (
            <div key={day} className="py-1">
              {day}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1.5">
          {grid.map((cell, idx) => {
            if (!cell.isoDate) {
              return <div key={`empty-${idx}`} className="h-14 rounded-xl bg-black/[0.02] dark:bg-white/[0.02]" />;
            }

            const rec = attendanceMap[makeAttendanceKey(worker.id, cell.isoDate)];
            const st: AttendanceStatus = rec?.status ?? 'NONE';
            const ot = rec?.otHours ?? 0;
            const isPaid = Boolean(rec?.paidBatchId);
            const dayAdvs = advancesByDate.get(cell.isoDate) || [];
            const isSelected = selectedDate === cell.isoDate;

            let cellStyle =
              'border-black/[0.07] bg-white text-[#1D1D1F] hover:border-black/25 dark:border-white/[0.07] dark:bg-[#121214] dark:text-[#F5F5F7] dark:hover:border-white/25';
            let statusLabel = '';

            if (st === 'P' && ot > 0) {
              cellStyle =
                'border-[#FF9F0A]/45 bg-[#FF9F0A]/12 text-[#8C4700] hover:border-[#FF9F0A] dark:border-[#FF9F0A]/50 dark:bg-[#FF9F0A]/15 dark:text-[#FFD166]';
              statusLabel = `P +${ot}h`;
            } else if (st === 'P') {
              cellStyle =
                'border-[#30D158]/40 bg-[#30D158]/10 text-[#146C2E] hover:border-[#30D158] dark:border-[#30D158]/45 dark:bg-[#30D158]/14 dark:text-[#30D158]';
              statusLabel = 'P';
            } else if (st === 'HD') {
              cellStyle =
                'border-[#0A84FF]/40 bg-[#0A84FF]/10 text-[#0066CC] hover:border-[#0A84FF] dark:border-[#0A84FF]/45 dark:bg-[#0A84FF]/15 dark:text-[#64B5FF]';
              statusLabel = ot > 0 ? `HD +${ot}h` : 'HD';
            } else if (st === 'A') {
              cellStyle =
                'border-[#FF453A]/35 bg-[#FF453A]/10 text-[#B31919] hover:border-[#FF453A] dark:border-[#FF453A]/45 dark:bg-[#FF453A]/15 dark:text-[#FF6961]';
              statusLabel = 'A';
            }

            return (
              <button
                key={cell.isoDate}
                type="button"
                aria-label={`${formatDateDDMMYYYY(cell.isoDate)} ${statusLabel || 'Unmarked'}`}
                onClick={() => {
                  setSelectedDate(cell.isoDate);
                  setShowDayAdvanceForm(false);
                }}
                className={`relative flex h-14 flex-col justify-between rounded-xl border p-1.5 text-left transition-all ${cellStyle} ${
                  isPaid ? 'ring-2 ring-[#30D158]/70' : ''
                } ${
                  isSelected
                    ? 'ring-2 ring-[#1D1D1F] dark:ring-white shadow-sm'
                    : ''
                }`}
              >
                <div className="flex items-start justify-between gap-0.5">
                  <span className="font-mono text-xs font-bold tabular-nums leading-none">
                    {cell.dayNumber}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {dayAdvs.length > 0 && (
                      <span
                        title={`Advance: ₹${formatRupeesCompact(
                          dayAdvs.reduce((s, a) => s + a.amount, 0)
                        )}`}
                        className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#1D1D1F] text-[9px] font-bold text-white dark:bg-[#FF9F0A] dark:text-black"
                      >
                        ₹
                      </span>
                    )}
                    {isPaid && (
                      <CheckCircle2
                        aria-label="Paid date"
                        className="h-3.5 w-3.5 text-[#146C2E] dark:text-[#30D158]"
                      />
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1">
                  {statusLabel ? (
                    <span
                      className={`truncate font-mono text-[10px] font-bold leading-none ${
                        st === 'HD' && ot > 0
                          ? 'text-[#B25E00] dark:text-[#FF9F0A]'
                          : ''
                      }`}
                    >
                      {statusLabel}
                    </span>
                  ) : (
                    <span className="text-[10px] opacity-30">—</span>
                  )}
                  {isPaid && (
                    <span className="text-[9px] font-bold tracking-tight text-[#146C2E] dark:text-[#30D158]">
                      PAID
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Inline Selected-Date Editor */}
        {selectedDate && (
          <div
            ref={dayEditorRef}
            data-testid="calendar-day-editor"
            className="apple-fade-up mt-3.5 rounded-2xl border border-black/[0.10] bg-black/[0.02] p-4 dark:border-white/[0.12] dark:bg-[#121214]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5 dark:border-white/[0.08]">
              <div>
                <h4 className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Edit Date: {formatDateDDMMYYYY(selectedDate)}
                </h4>
                {selectedPaidLocked && (
                  <p className="text-[11px] font-medium text-[#146C2E] dark:text-[#30D158]">
                    Settled & locked in a payment slip.
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close day editor"
                onClick={() => setSelectedDate(null)}
                className="rounded-full p-1 text-[#6E6E73] hover:bg-black/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.10]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              {/* Status selector buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { key: 'P', label: 'Present (P)', activeCls: 'border-[#30D158] bg-[#30D158] text-black' },
                    { key: 'HD', label: 'Half Day (HD)', activeCls: 'border-[#0A84FF] bg-[#0A84FF] text-white' },
                    { key: 'A', label: 'Absent (A)', activeCls: 'border-[#FF453A] bg-[#FF453A] text-white' },
                    { key: 'NONE', label: 'Clear', activeCls: 'border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-black' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={selectedPaidLocked}
                    onClick={() =>
                      onUpdateAttendance(
                        worker.id,
                        selectedDate,
                        opt.key,
                        opt.key === 'A' || opt.key === 'NONE' ? 0 : selectedOt,
                        selectedNote
                      )
                    }
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-45 ${
                      selectedStatus === opt.key
                        ? opt.activeCls
                        : 'border-black/[0.10] bg-white text-[#1D1D1F] hover:bg-black/[0.04] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* OT Hours */}
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-medium text-[#6E6E73] dark:text-[#86868B]">
                  O/T hrs
                </span>
                <WheelNumberInput
                  value={selectedOt}
                  onChange={(val) => {
                    const nextSt: AttendanceStatus =
                      val > 0 && (selectedStatus === 'NONE' || selectedStatus === 'A')
                        ? 'P'
                        : selectedStatus;
                    onUpdateAttendance(worker.id, selectedDate, nextSt, val, selectedNote);
                  }}
                  step={0.5}
                  min={0}
                  max={16}
                  compact
                  disabled={selectedPaidLocked}
                  tone={selectedOt > 0 ? 'amber' : 'default'}
                  ariaLabel="Selected date overtime hours"
                  className="w-[106px]"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowDayAdvanceForm((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[#FF9F0A]/45 bg-[#FF9F0A]/12 px-3 text-xs font-semibold text-[#9A4E00] transition-colors hover:bg-[#FF9F0A]/20 dark:border-[#FF9F0A]/45 dark:bg-[#FF9F0A]/15 dark:text-[#FFD166]"
              >
                <IndianRupee className="h-3 w-3" />
                Log Advance on Date
              </button>
            </div>

            {/* Note field */}
            <div className="mt-3">
              <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                Site Note (optional)
              </label>
              <input
                type="text"
                disabled={selectedPaidLocked}
                value={selectedNote}
                placeholder="e.g., Shuttering pour, night shift, half-day leave..."
                onChange={(e) =>
                  onUpdateAttendance(
                    worker.id,
                    selectedDate,
                    selectedStatus,
                    selectedOt,
                    e.target.value
                  )
                }
                className="mt-1 h-8.5 w-full rounded-xl border border-black/[0.12] bg-white px-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-black/40 focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
              />
            </div>

            {/* Inline Quick Advance on this specific date */}
            {showDayAdvanceForm && (
              <div className="mt-3 flex flex-wrap items-end gap-2.5 border-t border-black/[0.06] pt-3 dark:border-white/[0.08]">
                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    Amount (₹)
                  </label>
                  <WheelNumberInput
                    value={dayAdvAmount}
                    onChange={setDayAdvAmount}
                    step={100}
                    min={50}
                    max={500000}
                    prefix="₹"
                    compact
                    ariaLabel="Advance amount for date"
                    className="mt-1 w-36"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    Mode
                  </label>
                  <select
                    aria-label="Advance payment mode"
                    value={dayAdvMode}
                    onChange={(e) => setDayAdvMode(e.target.value as PaymentMode)}
                    className="mt-1 h-8 rounded-xl border border-black/[0.12] bg-white px-2.5 text-xs font-medium text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[160px] flex-1">
                  <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    Note
                  </label>
                  <input
                    type="text"
                    value={dayAdvNote}
                    onChange={(e) => setDayAdvNote(e.target.value)}
                    placeholder="Reason / remark"
                    className="mt-1 h-8 w-full rounded-xl border border-black/[0.12] bg-white px-2.5 text-xs text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleLogDayAdvance}
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-black dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
                >
                  Save Advance
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Advance History List for Selected Month */}
      <div className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white dark:border-white/[0.08] dark:bg-[#0A0A0C]">
        <div className="flex items-center justify-between border-b border-black/[0.06] px-4 py-3 dark:border-white/[0.08]">
          <div>
            <h4 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Advance History ({MONTH_NAMES[month - 1]} {year})
            </h4>
            <p className="text-xs text-[#6E6E73] dark:text-[#86868B]">
              {summary.monthAdvances.length} {summary.monthAdvances.length === 1 ? 'entry' : 'entries'} · Total ₹{formatRupeesCompact(summary.totalAdvance)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setNewAdvDate(
                selectedDate || `${monthKey}-${String(Math.min(new Date().getDate(), summary.daysInMonth)).padStart(2, '0')}`
              );
              setShowNewAdvance((prev) => !prev);
            }}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-black dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
          >
            <Plus className="h-3.5 w-3.5" />
            Give Advance
          </button>
        </div>

        {showNewAdvance && (
          <div className="flex flex-wrap items-end gap-3 border-b border-black/[0.06] bg-black/[0.02] px-4 py-3.5 dark:border-white/[0.08] dark:bg-[#121214]">
            <div>
              <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                Date
              </label>
              <input
                type="date"
                aria-label="New advance date"
                value={newAdvDate}
                onChange={(e) => setNewAdvDate(e.target.value)}
                className="mt-1 h-9 rounded-xl border border-black/[0.12] bg-white px-2.5 font-mono text-xs text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                Amount (₹)
              </label>
              <WheelNumberInput
                value={newAdvAmount}
                onChange={setNewAdvAmount}
                step={100}
                min={50}
                max={500000}
                prefix="₹"
                ariaLabel="New advance amount"
                className="mt-1 w-40"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                Mode
              </label>
              <select
                aria-label="New advance mode"
                value={newAdvMode}
                onChange={(e) => setNewAdvMode(e.target.value as PaymentMode)}
                className="mt-1 h-9 rounded-xl border border-black/[0.12] bg-white px-2.5 text-xs font-medium text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
              >
                {PAYMENT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="min-w-[160px] flex-1">
              <label className="block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                Note
              </label>
              <input
                type="text"
                value={newAdvNote}
                onChange={(e) => setNewAdvNote(e.target.value)}
                placeholder="e.g., Weekly kharchi, travel..."
                className="mt-1 h-9 w-full rounded-xl border border-black/[0.12] bg-white px-3 text-xs text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCreateMonthAdvance}
                className="inline-flex h-9 items-center rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-black dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => setShowNewAdvance(false)}
                className="inline-flex h-9 items-center rounded-full border border-black/[0.12] px-3.5 text-xs font-medium text-[#6E6E73] hover:bg-black/[0.04] dark:border-white/[0.14] dark:text-[#86868B] dark:hover:bg-white/[0.08]"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {summary.monthAdvances.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[#6E6E73] dark:text-[#86868B]">
            No advances logged for {MONTH_NAMES[month - 1]} {year}.
          </div>
        ) : (
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
            {summary.monthAdvances.map((adv) => (
              <div
                key={adv.id}
                className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {formatDateDDMMYYYY(adv.date)}
                    </span>
                    <span aria-hidden="true" className="text-black/20 dark:text-white/20">
                      ·
                    </span>
                    <span className="font-medium text-[#6E6E73] dark:text-[#86868B]">
                      {adv.mode}
                    </span>
                  </div>
                  {adv.note && (
                    <p className="mt-0.5 truncate text-[#6E6E73] dark:text-[#86868B]">
                      {adv.note}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-bold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                    ₹{formatRupeesCompact(adv.amount)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete advance of ₹${adv.amount} on ${formatDateDDMMYYYY(adv.date)}`}
                    onClick={() => onDeleteAdvance(adv.id)}
                    className="rounded-full p-1.5 text-[#86868B] transition-colors hover:bg-[#FF453A]/10 hover:text-[#D70015] dark:hover:bg-[#FF453A]/15 dark:hover:text-[#FF453A]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
