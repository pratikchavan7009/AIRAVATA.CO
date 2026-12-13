import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  IndianRupee,
  MoreVertical,
  RotateCcw,
} from 'lucide-react';
import type { SiteProfile } from '../../types/sites.ts';
import type {
  AttendanceRecord,
  AttendanceStatus,
  WorkerMonthlySummary,
  WorkerProfile,
} from '../../types/workers.ts';
import {
  formatDateDDMMYYYY,
  formatMonthKey,
  formatMonthLabel,
  formatRupeesCompact,
  getMonthCalendarGrid,
  getTodayIsoDate,
  makeAttendanceKey,
  parseIsoDate,
  shiftIsoDate,
  shiftMonthKey,
} from '../../utils/workerCalculator.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';

interface WorkerAttendanceCardProps {
  worker: WorkerProfile;
  cardDate: string; // YYYY-MM-DD (defaults to globalDate, individually steppable)
  globalDate: string;
  record: AttendanceRecord | undefined;
  attendanceMap: Record<string, AttendanceRecord>;
  summary: WorkerMonthlySummary;
  sites?: SiteProfile[];
  primarySite?: SiteProfile;
  daySiteId?: string;
  showSiteBadge?: boolean;
  onCardDateChange: (workerId: string, nextIsoDate: string) => void;
  onUpdateAttendance: (
    workerId: string,
    isoDate: string,
    status: AttendanceStatus,
    otHours: number
  ) => void;
  onChangeDaySite?: (workerId: string, isoDate: string, nextSiteId: string) => void;
  onOpenHub: (workerId: string, initialTab?: 'profile' | 'calendar' | 'slip') => void;
  onQuickAdvance: (workerId: string, isoDate: string) => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function WorkerAttendanceCard({
  worker,
  cardDate,
  globalDate,
  record,
  attendanceMap,
  summary,
  sites = [],
  primarySite,
  daySiteId,
  showSiteBadge = false,
  onCardDateChange,
  onUpdateAttendance,
  onChangeDaySite,
  onOpenHub,
  onQuickAdvance,
}: WorkerAttendanceCardProps) {
  const datePillRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const latestDateRef = useRef(cardDate);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMonthKey, setPickerMonthKey] = useState(cardDate.slice(0, 7));

  const touchRef = useRef<{ active: boolean; startX: number; startY: number; lastSteps: number }>({
    active: false,
    startX: 0,
    startY: 0,
    lastSteps: 0,
  });

  useEffect(() => {
    latestDateRef.current = cardDate;
    setPickerMonthKey(cardDate.slice(0, 7));
  }, [cardDate]);

  // Close per-worker date popover on outside click
  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node) &&
        datePillRef.current &&
        !datePillRef.current.contains(e.target as Node)
      ) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pickerOpen]);

  // Non-passive mouse wheel listener on per-worker Date Pill
  useEffect(() => {
    const el = datePillRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1 && Math.abs(e.deltaX) < 1) return;
      e.preventDefault();
      e.stopPropagation();
      const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
      const delta = dominant < 0 ? 1 : -1;
      const next = shiftIsoDate(latestDateRef.current, delta);
      latestDateRef.current = next;
      onCardDateChange(worker.id, next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [worker.id, onCardDateChange]);

  const status: AttendanceStatus = record?.status ?? 'NONE';
  const otHours = record?.otHours ?? 0;
  const isPaidLocked = Boolean(record?.paidBatchId);
  const isCustomDate = cardDate !== globalDate;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchRef.current = { active: true, startX: t.clientX, startY: t.clientY, lastSteps: 0 };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = touchRef.current;
    if (!st.active || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.startX;
    const dy = st.startY - t.clientY;
    if (Math.abs(dx) < 14 && Math.abs(dy) < 14) return;
    const dominant = Math.abs(dx) >= Math.abs(dy) ? dx : dy;
    const steps = Math.trunc(dominant / 22);
    if (steps !== st.lastSteps) {
      const diff = steps - st.lastSteps;
      st.lastSteps = steps;
      const next = shiftIsoDate(latestDateRef.current, diff);
      latestDateRef.current = next;
      onCardDateChange(worker.id, next);
    }
  };

  const handleTouchEnd = () => {
    touchRef.current.active = false;
  };

  const handleClickP = () => {
    if (isPaidLocked) return;
    if (status === 'P') {
      // Clicking P again cycles to Half Day (0.5)
      onUpdateAttendance(worker.id, cardDate, 'HD', otHours);
    } else {
      // From NONE, A, or HD -> Present (1.0)
      onUpdateAttendance(worker.id, cardDate, 'P', otHours);
    }
  };

  const handleClickA = () => {
    if (isPaidLocked) return;
    // Absent clears OT hours to 0
    onUpdateAttendance(worker.id, cardDate, 'A', 0);
  };

  const handleOtChange = (nextOt: number) => {
    if (isPaidLocked) return;
    const safeOt = Math.max(0, nextOt);
    const nextStatus: AttendanceStatus =
      safeOt > 0 && (status === 'NONE' || status === 'A') ? 'P' : status;
    onUpdateAttendance(worker.id, cardDate, nextStatus, safeOt);
  };

  const pickerGrid = useMemo(() => {
    const { year, month } = parseIsoDate(`${pickerMonthKey}-01`);
    return getMonthCalendarGrid(year, month);
  }, [pickerMonthKey]);

  const payRateText =
    worker.payType === 'MONTHLY_SALARY'
      ? `₹${formatRupeesCompact(worker.monthlySalary)}/mo`
      : `₹${formatRupeesCompact(worker.dailyWageRate)}/day`;

  return (
    <article
      data-testid={`worker-card-${worker.id}`}
      className="relative rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl transition-all duration-200 hover:-translate-y-[1px] hover:border-black/[0.14] dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] dark:hover:border-white/[0.18]"
    >
      {/* Top Row: Clickable Worker Name + Per-Worker Date Pill + Three-Dot Menu */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-black/[0.06] px-5 py-3.5 dark:border-white/[0.08]">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenHub(worker.id, 'calendar')}
              className="truncate text-left text-[15px] font-semibold tracking-[-0.015em] text-[#1D1D1F] transition-colors hover:opacity-75 focus-visible:outline-none focus-visible:underline dark:text-[#F5F5F7]"
            >
              {worker.name}
            </button>
            {showSiteBadge && primarySite && (
              <span
                data-testid={`worker-site-badge-${worker.id}`}
                className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] px-2 py-0.5 text-[10px] font-semibold tracking-tight text-[#1D1D1F] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7]"
              >
                <Building2 className="h-2.5 w-2.5 text-[#6E6E73] dark:text-[#86868B]" />
                <span className="max-w-[130px] truncate">{primarySite.name}</span>
              </span>
            )}
            {primarySite && daySiteId && daySiteId !== primarySite.id && (
              <span className="rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0066CC] dark:text-[#0A84FF]">
                Shifted today
              </span>
            )}
            {!worker.active && (
              <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]">
                Archived
              </span>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
            <span>{worker.designation}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums text-[#1D1D1F]/80 dark:text-[#F5F5F7]/80">
              {payRateText}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">OT ₹{formatRupeesCompact(worker.otHourlyRate)}/hr</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* Interactive Per-Worker Date Pill (Wheel + Touch Swipe + Calendar Popup) */}
          <div
            ref={datePillRef}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            title="Scroll wheel or swipe to change this worker's date, or click to pick from calendar"
            className={`inline-flex items-center rounded-xl border text-xs font-mono tabular-nums select-none touch-none transition-colors ${
              isCustomDate
                ? 'border-[#0A84FF]/60 bg-[#0A84FF]/10 text-[#0066CC] dark:border-[#0A84FF]/60 dark:bg-[#0A84FF]/15 dark:text-[#64B5FF]'
                : 'border-black/[0.09] bg-black/[0.03] text-[#1D1D1F] dark:border-white/[0.11] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]'
            }`}
          >
            <button
              type="button"
              aria-label={`Previous date for ${worker.name}`}
              onClick={() => onCardDateChange(worker.id, shiftIsoDate(cardDate, -1))}
              className="px-1.5 py-1.5 text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={`Select date for ${worker.name}: ${formatDateDDMMYYYY(cardDate)}`}
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-1 py-1.5 font-medium transition-opacity hover:opacity-75 whitespace-nowrap"
            >
              <Calendar className="h-3 w-3 opacity-75" />
              <span>{formatDateDDMMYYYY(cardDate)}</span>
            </button>
            <button
              type="button"
              aria-label={`Next date for ${worker.name}`}
              onClick={() => onCardDateChange(worker.id, shiftIsoDate(cardDate, 1))}
              className="px-1.5 py-1.5 text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Three-dot Menu Button -> Opens Worker Detail Hub */}
          <button
            type="button"
            onClick={() => onOpenHub(worker.id, 'profile')}
            aria-label={`Open detail hub for ${worker.name}`}
            title="Worker Profile, Calendar & Advances"
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.03] text-[#6E6E73] transition-all hover:bg-black/[0.08] hover:text-[#1D1D1F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/25 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12] dark:hover:text-[#F5F5F7] dark:focus-visible:ring-white/30"
          >
            <MoreVertical className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Per-Worker Mini Calendar Popover */}
      {pickerOpen && (
        <div
          ref={popoverRef}
          className="apple-modal-enter absolute right-4 top-14 z-30 w-64 rounded-2xl border border-black/[0.08] bg-white/95 p-3 shadow-2xl backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#161618]/95"
        >
          <div className="mb-2 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setPickerMonthKey((k) => shiftMonthKey(k, -1))}
              className="rounded-full p-1 text-[#6E6E73] hover:bg-black/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.08]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              {formatMonthLabel(pickerMonthKey)}
            </span>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setPickerMonthKey((k) => shiftMonthKey(k, 1))}
              className="rounded-full p-1 text-[#6E6E73] hover:bg-black/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.08]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-semibold text-[#6E6E73] dark:text-[#6E6E73]">
            {WEEKDAYS.map((d) => (
              <span key={d} className="py-1">
                {d}
              </span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {pickerGrid.map((cell, idx) => {
              if (!cell.isoDate) return <span key={idx} />;
              const dayRec = attendanceMap[makeAttendanceKey(worker.id, cell.isoDate)];
              const isSelected = cell.isoDate === cardDate;
              let statusTint = 'text-[#1D1D1F] hover:bg-black/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]';
              if (dayRec?.status === 'P' && (dayRec.otHours || 0) > 0) {
                statusTint = 'bg-[#FF9F0A]/15 text-[#9A4E00] dark:bg-[#FF9F0A]/20 dark:text-[#FFD166]';
              } else if (dayRec?.status === 'P') {
                statusTint = 'bg-[#30D158]/15 text-[#146C2E] dark:bg-[#30D158]/20 dark:text-[#30D158]';
              } else if (dayRec?.status === 'HD') {
                statusTint = 'bg-[#0A84FF]/15 text-[#0066CC] dark:bg-[#0A84FF]/20 dark:text-[#64B5FF]';
              } else if (dayRec?.status === 'A') {
                statusTint = 'bg-[#FF453A]/15 text-[#B31919] dark:bg-[#FF453A]/20 dark:text-[#FF6961]';
              }
              return (
                <button
                  key={cell.isoDate}
                  type="button"
                  onClick={() => {
                    onCardDateChange(worker.id, cell.isoDate!);
                    setPickerOpen(false);
                  }}
                  className={`h-7 rounded-lg text-[11px] font-mono tabular-nums transition-colors ${statusTint} ${
                    isSelected ? 'ring-2 ring-[#1D1D1F] font-bold dark:ring-white' : ''
                  }`}
                >
                  {cell.dayNumber}
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 flex items-center justify-between border-t border-black/[0.06] pt-2 text-[11px] dark:border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                const today = getTodayIsoDate();
                setPickerMonthKey(formatMonthKey(parseIsoDate(today).year, parseIsoDate(today).month));
                onCardDateChange(worker.id, today);
                setPickerOpen(false);
              }}
              className="font-semibold text-[#1D1D1F] hover:underline dark:text-[#F5F5F7]"
            >
              Jump to Today
            </button>
            {isCustomDate && (
              <button
                type="button"
                onClick={() => {
                  onCardDateChange(worker.id, globalDate);
                  setPickerOpen(false);
                }}
                className="inline-flex items-center gap-1 font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
              >
                <RotateCcw className="h-3 w-3" />
                Sync Date
              </button>
            )}
          </div>
        </div>
      )}

      {/* Second Row: [P / HD] + [A] + [O/T hr] + [+ Advance] */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* [P] / [HD / ½] Toggle Button */}
          <button
            type="button"
            disabled={isPaidLocked}
            onClick={handleClickP}
            aria-label={
              status === 'P'
                ? `${worker.name} Present — click again for Half Day`
                : status === 'HD'
                ? `${worker.name} Half Day — click again for Present`
                : `Mark ${worker.name} Present`
            }
            aria-pressed={status === 'P' || status === 'HD'}
            title="Click once for Present (1.0), click again for Half Day (0.5)"
            className={`inline-flex h-9 min-w-[70px] items-center justify-center rounded-full border px-3.5 text-xs font-semibold tracking-wide transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#30D158]/50 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap ${
              status === 'P'
                ? 'border-[#30D158] bg-[#30D158] text-black shadow-sm hover:brightness-95'
                : status === 'HD'
                ? 'border-[#0A84FF] bg-[#0A84FF] text-white shadow-sm hover:brightness-95'
                : 'border-black/[0.12] bg-black/[0.03] text-[#1D1D1F] hover:border-[#30D158]/70 hover:text-[#146C2E] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:border-[#30D158]/70 dark:hover:text-[#30D158]'
            }`}
          >
            {status === 'HD' ? 'HD / ½' : 'P'}
          </button>

          {/* [A] Absent Button */}
          <button
            type="button"
            disabled={isPaidLocked}
            onClick={handleClickA}
            aria-label={`Mark ${worker.name} Absent`}
            aria-pressed={status === 'A'}
            title="Mark Absent (clears O/T hrs to 0)"
            className={`inline-flex h-9 min-w-[46px] items-center justify-center rounded-full border px-3.5 text-xs font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF453A]/50 disabled:cursor-not-allowed disabled:opacity-55 whitespace-nowrap ${
              status === 'A'
                ? 'border-[#FF453A] bg-[#FF453A] text-white shadow-sm hover:brightness-95'
                : 'border-black/[0.12] bg-black/[0.03] text-[#1D1D1F] hover:border-[#FF453A]/70 hover:text-[#B31919] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:border-[#FF453A]/70 dark:hover:text-[#FF453A]'
            }`}
          >
            A
          </button>

          {/* O/T hr WheelNumberInput */}
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
              O/T hr
            </span>
            <WheelNumberInput
              value={otHours}
              onChange={handleOtChange}
              step={0.5}
              min={0}
              max={16}
              compact
              disabled={isPaidLocked}
              tone={otHours > 0 ? 'amber' : 'default'}
              ariaLabel={`Overtime hours for ${worker.name}`}
              className="w-[104px]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {sites.length > 1 && onChangeDaySite && (
            <select
              aria-label={`Site for ${worker.name} on ${formatDateDDMMYYYY(cardDate)}`}
              data-testid={`worker-day-site-select-${worker.id}`}
              disabled={isPaidLocked}
              value={daySiteId || primarySite?.id || sites[0]?.id || ''}
              onChange={(e) => onChangeDaySite(worker.id, cardDate, e.target.value)}
              title="Change which site this worker worked at for this date"
              className={`h-8 max-w-[148px] rounded-full border px-2.5 text-[11px] font-semibold transition-colors focus:outline-none disabled:cursor-not-allowed disabled:opacity-55 ${
                primarySite && daySiteId && daySiteId !== primarySite.id
                  ? 'border-[#0A84FF]/40 bg-[#0A84FF]/10 text-[#0066CC] dark:border-[#0A84FF]/40 dark:bg-[#0A84FF]/15 dark:text-[#64B5FF]'
                  : 'border-black/[0.09] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.11] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]'
              }`}
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          )}
          {isPaidLocked && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/15 px-2.5 py-1 text-[11px] font-semibold text-[#146C2E] dark:text-[#30D158]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              PAID
            </span>
          )}
          <button
            type="button"
            onClick={() => onQuickAdvance(worker.id, cardDate)}
            aria-label={`Give advance to ${worker.name}`}
            className="inline-flex h-8 items-center gap-1 rounded-full border border-black/[0.09] bg-black/[0.04] px-3 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/25 dark:border-white/[0.11] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] dark:focus-visible:ring-white/30 whitespace-nowrap"
          >
            <IndianRupee className="h-3 w-3" />
            <span>+ Advance</span>
          </button>
        </div>
      </div>

      {/* Live Month-To-Date Footer Strip */}
      <div className="grid grid-cols-5 divide-x divide-black/[0.06] overflow-hidden rounded-b-3xl border-t border-black/[0.06] bg-black/[0.02] px-2 py-2.5 text-center dark:divide-white/[0.07] dark:border-white/[0.07] dark:bg-[#0A0A0C]/70">
        <div className="px-1">
          <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#86868B]">Days</div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
            {summary.effectiveDays}
          </div>
        </div>
        <div className="px-1">
          <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#86868B]">OT Hrs</div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
            {summary.totalOtHours}h
          </div>
        </div>
        <div className="px-1">
          <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#86868B]">Earned</div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
            ₹{formatRupeesCompact(summary.grossEarned)}
          </div>
        </div>
        <div className="px-1">
          <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#86868B]">Advance</div>
          <div className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
            ₹{formatRupeesCompact(summary.totalAdvance)}
          </div>
        </div>
        <div className="px-1">
          <div className="text-[10px] font-medium text-[#6E6E73] dark:text-[#86868B]">Net Payable</div>
          <div
            className={`mt-0.5 font-mono text-xs font-bold tabular-nums ${
              summary.netPayable < 0
                ? 'text-[#D70015] dark:text-[#FF453A]'
                : 'text-[#146C2E] dark:text-[#30D158]'
            }`}
          >
            ₹{formatRupeesCompact(summary.netPayable)}
          </div>
        </div>
      </div>
    </article>
  );
}
