import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  Calendar,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  IndianRupee,
  Printer,
  Search,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { ProjectSettings } from '../../types/billing.ts';
import {
  STANDARD_DESIGNATIONS,
  type AdvanceRecord,
  type AttendanceStatus,
  type PayType,
  type PaymentMode,
  type PaymentSettlement,
  type WorkerMonthlySummary,
  type WorkerProfile,
  type WorkforceData,
} from '../../types/workers.ts';
import {
  applyCreateSettlement,
  applyUndoSettlement,
  computeDashboardMetrics,
  computeWorkerMonthlySummary,
  defaultOtRateForWorker,
  filterWorkforceForSite,
  formatDateDDMMYYYY,
  formatMonthLabel,
  formatRupeesCompact,
  getMonthCalendarGrid,
  getMonthKey,
  getTodayIsoDate,
  getWorkerPrimarySiteId,
  isWorkerRelevantToSiteOnDate,
  makeAttendanceKey,
  parseIsoDate,
  shiftIsoDate,
  shiftMonthKey,
} from '../../utils/workerCalculator.ts';
import { validateImportedWorkforceJson } from '../../utils/workerStorage.ts';
import {
  downloadMasterPayrollExcel,
  downloadWorkerMonthlyExcel,
  downloadWorkerSalarySlipExcel,
} from '../../services/billingApi.ts';
import { saveBlobFile } from '../../utils/fileDownload.ts';
import { useSiteContext } from '../../context/SiteContext.tsx';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';
import { ModalPortal } from '../common/ModalPortal.tsx';
import { WorkforcePulseWireframe } from '../ui/ArchitecturalWireframes.tsx';
import { TelemetryStatusDot } from '../ui/TelemetryPrimitives.tsx';
import { WorkerAttendanceCard } from './WorkerAttendanceCard.tsx';
import { WorkerDetailHub, type WorkerHubTab } from './WorkerDetailHub.tsx';
import { PaymentDashboardPage } from './PaymentDashboardPage.tsx';
import {
  PartialSalarySlipModal,
  type SlipExportPayload,
} from './PartialSalarySlipModal.tsx';
import {
  exportAttendanceMusterPdf,
  exportPaymentDashboardPdf,
  exportSalarySlipPdf,
  exportWorkerMonthlyPdf,
} from '../../utils/workerPdfExporter.ts';

interface WorkersModuleProps {
  activeView: 'workers' | 'payroll_dashboard';
  data: WorkforceData;
  settings: ProjectSettings;
  customPhotoUrl?: string | null;
  onDataChange: React.Dispatch<React.SetStateAction<WorkforceData>>;
  onSwitchView: (view: 'workers' | 'payroll_dashboard') => void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const PAYMENT_MODES: PaymentMode[] = ['Cash', 'UPI', 'Bank'];

export function WorkersModule({
  activeView,
  data,
  settings,
  customPhotoUrl: _customPhotoUrl,
  onDataChange,
  onSwitchView,
  onNotify,
}: WorkersModuleProps) {
  const {
    sites,
    activeSite,
    activeSiteId,
    viewAllSitesOverview,
    setViewAllSitesOverview,
  } = useSiteContext();

  const primarySiteId = sites[0]?.id;
  const siteScope: 'active' | 'all' = viewAllSitesOverview ? 'all' : 'active';
  const siteById = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);

  // Always defaults to today's actual system date when opened
  const [globalDate, setGlobalDate] = useState<string>(() => getTodayIsoDate());
  const [perWorkerDates, setPerWorkerDates] = useState<Record<string, string>>({});
  const [globalPickerOpen, setGlobalPickerOpen] = useState(false);
  const [globalPickerMonth, setGlobalPickerMonth] = useState(() => getTodayIsoDate().slice(0, 7));

  // Search & filters
  const [searchQuery, setSearchQuery] = useState('');
  const [designationFilter, setDesignationFilter] = useState<string>('ALL');
  const [payTypeFilter, setPayTypeFilter] = useState<'ALL' | PayType>('ALL');
  const [showArchived, setShowArchived] = useState(false);

  // Dashboard month selector
  const [dashboardMonthKey, setDashboardMonthKey] = useState<string>(() =>
    getMonthKey(getTodayIsoDate())
  );

  // Backup/Restore menu
  const [backupMenuOpen, setBackupMenuOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const backupMenuRef = useRef<HTMLDivElement | null>(null);

  // Global Date Bar wheel + touch refs
  const globalDateBarRef = useRef<HTMLDivElement | null>(null);
  const globalPickerRef = useRef<HTMLDivElement | null>(null);
  const latestGlobalDateRef = useRef(globalDate);
  const globalTouchRef = useRef<{ active: boolean; startX: number; startY: number; lastSteps: number }>({
    active: false,
    startX: 0,
    startY: 0,
    lastSteps: 0,
  });

  // Worker Detail Hub state
  const [hubState, setHubState] = useState<{
    workerId: string;
    initialTab: WorkerHubTab;
    monthKey: string;
  } | null>(null);

  // Direct Pay Slip Modal state (from Dashboard Quick Action)
  const [slipModalState, setSlipModalState] = useState<{
    workerId: string;
    monthKey: string;
  } | null>(null);

  // Excel loading state
  const [isExportingMasterExcel, setIsExportingMasterExcel] = useState(false);

  // Add Worker modal state
  const [addWorkerOpen, setAddWorkerOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRoleSelect, setNewRoleSelect] = useState<string>('Carpenter');
  const [newCustomRole, setNewCustomRole] = useState('');
  const [newPayType, setNewPayType] = useState<PayType>('DAILY_WAGE');
  const [newDailyRate, setNewDailyRate] = useState<number>(800);
  const [newMonthlySalary, setNewMonthlySalary] = useState<number>(22000);
  const [newOtRate, setNewOtRate] = useState<number>(100);
  const [newPhone, setNewPhone] = useState('');
  const [newAssignedSiteId, setNewAssignedSiteId] = useState<string>(() => activeSiteId);

  // Quick Advance modal state
  const [quickAdvTarget, setQuickAdvTarget] = useState<{
    workerId: string;
    date: string;
  } | null>(null);
  const [quickAdvAmount, setQuickAdvAmount] = useState<number>(500);
  const [quickAdvMode, setQuickAdvMode] = useState<PaymentMode>('Cash');
  const [quickAdvNote, setQuickAdvNote] = useState('');

  useEffect(() => {
    latestGlobalDateRef.current = globalDate;
    setGlobalPickerMonth(globalDate.slice(0, 7));
  }, [globalDate]);

  // Close popovers on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (
        globalPickerOpen &&
        globalPickerRef.current &&
        !globalPickerRef.current.contains(e.target as Node) &&
        globalDateBarRef.current &&
        !globalDateBarRef.current.contains(e.target as Node)
      ) {
        setGlobalPickerOpen(false);
      }
      if (
        backupMenuOpen &&
        backupMenuRef.current &&
        !backupMenuRef.current.contains(e.target as Node)
      ) {
        setBackupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [globalPickerOpen, backupMenuOpen]);

  const applyGlobalDate = (nextIso: string) => {
    latestGlobalDateRef.current = nextIso;
    setGlobalDate(nextIso);
    // Reset individual overrides so stepping global date steps all cards cleanly
    setPerWorkerDates({});
  };

  // Non-passive mouse wheel listener on Global Date Bar
  useEffect(() => {
    const el = globalDateBarRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1 && Math.abs(e.deltaX) < 1) return;
      e.preventDefault();
      e.stopPropagation();
      const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
      const delta = dominant < 0 ? 1 : -1;
      applyGlobalDate(shiftIsoDate(latestGlobalDateRef.current, delta));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const handleGlobalTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    globalTouchRef.current = { active: true, startX: t.clientX, startY: t.clientY, lastSteps: 0 };
  };

  const handleGlobalTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = globalTouchRef.current;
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
      applyGlobalDate(shiftIsoDate(latestGlobalDateRef.current, diff));
    }
  };

  const handleGlobalTouchEnd = () => {
    globalTouchRef.current.active = false;
  };

  // Unique designations present in workforce + standard list
  const designationOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_DESIGNATIONS);
    for (const w of data.workers) {
      if (w.designation) set.add(w.designation);
    }
    return Array.from(set);
  }, [data.workers]);

  // Site-scoped workforce slice (strictly activeSiteId when Active Site mode is selected)
  const scopedWorkforce = useMemo(() => {
    if (siteScope === 'all') return data;
    return filterWorkforceForSite(data, activeSiteId, primarySiteId);
  }, [data, siteScope, activeSiteId, primarySiteId]);

  const filteredWorkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return data.workers.filter((w) => {
      if (!showArchived && !w.active) return false;
      if (siteScope === 'active') {
        const cDate = perWorkerDates[w.id] || globalDate;
        if (
          !isWorkerRelevantToSiteOnDate(
            w,
            data.attendance,
            activeSiteId,
            cDate,
            primarySiteId
          )
        ) {
          return false;
        }
      }
      if (designationFilter !== 'ALL' && w.designation !== designationFilter) return false;
      if (payTypeFilter !== 'ALL' && w.payType !== payTypeFilter) return false;
      if (q && !w.name.toLowerCase().includes(q) && !w.designation.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [
    data.workers,
    data.attendance,
    siteScope,
    activeSiteId,
    primarySiteId,
    perWorkerDates,
    globalDate,
    searchQuery,
    designationFilter,
    payTypeFilter,
    showArchived,
  ]);

  // Compute monthly summary for each visible card (based on that card's date month & site scope)
  const cardSummaries = useMemo(() => {
    const map = new Map<string, WorkerMonthlySummary>();
    for (const w of data.workers) {
      const cDate = perWorkerDates[w.id] || globalDate;
      const mKey = getMonthKey(cDate);
      map.set(
        w.id,
        computeWorkerMonthlySummary(
          w,
          mKey,
          scopedWorkforce.attendance,
          scopedWorkforce.advances,
          scopedWorkforce.settlements
        )
      );
    }
    return map;
  }, [data.workers, scopedWorkforce, perWorkerDates, globalDate]);

  // Today's quick attendance count for the globalDate (respecting siteScope)
  const globalDateStats = useMemo(() => {
    let present = 0;
    let halfDay = 0;
    let absent = 0;
    let otCount = 0;
    let activeCount = 0;
    for (const w of data.workers) {
      if (!w.active) continue;
      if (
        siteScope === 'active' &&
        !isWorkerRelevantToSiteOnDate(w, data.attendance, activeSiteId, globalDate, primarySiteId)
      ) {
        continue;
      }
      activeCount += 1;
      const rec = scopedWorkforce.attendance[makeAttendanceKey(w.id, globalDate)];
      if (rec?.status === 'P') present += 1;
      else if (rec?.status === 'HD') halfDay += 1;
      else if (rec?.status === 'A') absent += 1;
      if ((rec?.otHours || 0) > 0) otCount += 1;
    }
    return { activeCount, present, halfDay, absent, otCount };
  }, [
    data.workers,
    data.attendance,
    scopedWorkforce.attendance,
    siteScope,
    activeSiteId,
    primarySiteId,
    globalDate,
  ]);

  // Full Dashboard Metrics (5 KPIs + Charts + Prior Carry-Forward, scoped to Active Site or All Sites)
  const dashboardMetrics = useMemo(() => {
    const visibleWorkers = scopedWorkforce.workers.filter((w) => showArchived || w.active);
    return computeDashboardMetrics(
      visibleWorkers,
      dashboardMonthKey,
      scopedWorkforce.attendance,
      scopedWorkforce.advances,
      scopedWorkforce.settlements
    );
  }, [scopedWorkforce, dashboardMonthKey, showArchived]);

  // Active hub worker + summary
  const hubWorker = hubState
    ? data.workers.find((w) => w.id === hubState.workerId) || null
    : null;
  const hubSummary = useMemo(() => {
    if (!hubWorker || !hubState) return null;
    return computeWorkerMonthlySummary(
      hubWorker,
      hubState.monthKey,
      data.attendance,
      data.advances,
      data.settlements
    );
  }, [hubWorker, hubState, data.attendance, data.advances, data.settlements]);

  // Active direct Pay Slip modal worker + summary
  const slipModalWorker = slipModalState
    ? data.workers.find((w) => w.id === slipModalState.workerId) || null
    : null;
  const slipModalSummary = useMemo(() => {
    if (!slipModalWorker || !slipModalState) return null;
    return computeWorkerMonthlySummary(
      slipModalWorker,
      slipModalState.monthKey,
      data.attendance,
      data.advances,
      data.settlements
    );
  }, [slipModalWorker, slipModalState, data.attendance, data.advances, data.settlements]);

  // Mutations
  const handleUpdateAttendance = (
    workerId: string,
    isoDate: string,
    status: AttendanceStatus,
    otHours: number,
    note?: string
  ) => {
    const key = makeAttendanceKey(workerId, isoDate);
    onDataChange((prev) => {
      const existing = prev.attendance[key];
      if (existing?.paidBatchId) return prev; // Paid date is locked
      const worker = prev.workers.find((w) => w.id === workerId);
      const fallbackRecSite =
        existing?.siteId ||
        (siteScope === 'active'
          ? activeSiteId
          : worker
            ? getWorkerPrimarySiteId(worker, primarySiteId)
            : activeSiteId);
      const nextAttendance = { ...prev.attendance };
      if (status === 'NONE' && otHours <= 0 && !note?.trim()) {
        delete nextAttendance[key];
      } else {
        nextAttendance[key] = {
          workerId,
          date: isoDate,
          status,
          otHours: status === 'A' || status === 'NONE' ? 0 : Math.max(0, otHours),
          note: note !== undefined ? note : existing?.note,
          siteId: fallbackRecSite,
        };
      }
      return { ...prev, attendance: nextAttendance };
    });
  };

  const handleChangeDaySite = (workerId: string, isoDate: string, nextSiteId: string) => {
    const key = makeAttendanceKey(workerId, isoDate);
    const worker = data.workers.find((w) => w.id === workerId);
    const targetSite = siteById.get(nextSiteId);
    onDataChange((prev) => {
      const existing = prev.attendance[key];
      if (existing?.paidBatchId) return prev;
      return {
        ...prev,
        attendance: {
          ...prev.attendance,
          [key]: {
            workerId,
            date: isoDate,
            status: existing?.status ?? 'P',
            otHours: existing?.otHours ?? 0,
            note: existing?.note,
            siteId: nextSiteId,
          },
        },
      };
    });
    if (worker && targetSite) {
      onNotify(
        `Assigned ${worker.name} to ${targetSite.name} for ${formatDateDDMMYYYY(isoDate)}`
      );
    }
  };

  const handleMarkAllPresent = () => {
    onDataChange((prev) => {
      const nextAttendance = { ...prev.attendance };
      let marked = 0;
      for (const w of prev.workers) {
        if (!w.active) continue;
        if (
          siteScope === 'active' &&
          !isWorkerRelevantToSiteOnDate(w, prev.attendance, activeSiteId, globalDate, primarySiteId)
        ) {
          continue;
        }
        const key = makeAttendanceKey(w.id, globalDate);
        const existing = nextAttendance[key];
        if (existing?.paidBatchId) continue;
        nextAttendance[key] = {
          workerId: w.id,
          date: globalDate,
          status: 'P',
          otHours: existing?.status === 'A' ? 0 : existing?.otHours ?? 0,
          note: existing?.note,
          siteId:
            existing?.siteId ||
            (siteScope === 'active'
              ? activeSiteId
              : getWorkerPrimarySiteId(w, primarySiteId)),
        };
        marked += 1;
      }
      if (marked > 0) {
        const scopeText = siteScope === 'active' ? ` at ${activeSite.name}` : '';
        onNotify(
          `Marked ${marked} active workers Present${scopeText} for ${formatDateDDMMYYYY(globalDate)}`
        );
      }
      return { ...prev, attendance: nextAttendance };
    });
  };

  const handleAddAdvance = (advance: Omit<AdvanceRecord, 'id'>) => {
    const worker = data.workers.find((w) => w.id === advance.workerId);
    const resolvedSiteId =
      advance.siteId ||
      (siteScope === 'active'
        ? activeSiteId
        : worker
          ? getWorkerPrimarySiteId(worker, primarySiteId)
          : activeSiteId);
    const record: AdvanceRecord = {
      ...advance,
      siteId: resolvedSiteId,
      id: `adv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    onDataChange((prev) => ({
      ...prev,
      advances: [record, ...prev.advances],
    }));
    onNotify(
      `Logged ₹${formatRupeesCompact(advance.amount)} advance for ${worker?.name || 'worker'}`
    );
  };

  const handleDeleteAdvance = (advanceId: string) => {
    onDataChange((prev) => ({
      ...prev,
      advances: prev.advances.filter((a) => a.id !== advanceId),
    }));
    onNotify('Removed advance entry');
  };

  const handleUpdateWorker = (updated: WorkerProfile) => {
    onDataChange((prev) => ({
      ...prev,
      workers: prev.workers.map((w) => (w.id === updated.id ? updated : w)),
    }));
  };

  const handleDeleteWorker = (workerId: string) => {
    const target = data.workers.find((w) => w.id === workerId);
    onDataChange((prev) => {
      const nextAttendance: WorkforceData['attendance'] = {};
      for (const [k, rec] of Object.entries(prev.attendance)) {
        if (rec.workerId !== workerId) nextAttendance[k] = rec;
      }
      return {
        ...prev,
        workers: prev.workers.filter((w) => w.id !== workerId),
        attendance: nextAttendance,
        advances: prev.advances.filter((a) => a.workerId !== workerId),
        settlements: prev.settlements.filter((s) => s.workerId !== workerId),
      };
    });
    onNotify(`Deleted ${target?.name || 'worker'} and associated records`);
  };

  const handleCreateWorker = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newName.trim();
    if (!cleanName) {
      onNotify('Please enter worker name', 'error');
      return;
    }
    const designation =
      newRoleSelect === '__CUSTOM__'
        ? newCustomRole.trim() || 'Worker'
        : newRoleSelect;
    const assignedSite = newAssignedSiteId || activeSiteId || primarySiteId;
    const assignedSiteObj = assignedSite ? siteById.get(assignedSite) : undefined;
    const worker: WorkerProfile = {
      id: `wrk-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: cleanName,
      designation,
      payType: newPayType,
      dailyWageRate: newPayType === 'DAILY_WAGE' ? newDailyRate : 0,
      monthlySalary: newPayType === 'MONTHLY_SALARY' ? newMonthlySalary : 0,
      otHourlyRate: newOtRate,
      fixedMonthlySalaryUnlessAbsent: false,
      phone: newPhone.trim(),
      birthday: '',
      aadhaarNo: '',
      bankAccountNo: '',
      ifscOrUpi: '',
      joiningDate: getTodayIsoDate(),
      active: true,
      primarySiteId: assignedSite,
      siteId: assignedSite,
    };
    onDataChange((prev) => ({
      ...prev,
      workers: [...prev.workers, worker],
    }));
    setAddWorkerOpen(false);
    setNewName('');
    setNewPhone('');
    setNewCustomRole('');
    onNotify(
      `Added ${worker.name} (${worker.designation})${assignedSiteObj ? ` · ${assignedSiteObj.name}` : ''}`
    );
  };

  // JSON Backup & Restore
  const handleDownloadBackup = () => {
    try {
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      saveBlobFile(blob, `airavata_workforce_backup_${getTodayIsoDate()}.json`, {
        extension: '.json',
      });
      setBackupMenuOpen(false);
      onNotify('Downloaded Workforce JSON backup');
    } catch {
      onNotify('Failed to download backup file', 'error');
    }
  };

  const handleRestoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const restored = validateImportedWorkforceJson(text);
      onDataChange(restored);
      setBackupMenuOpen(false);
      onNotify(`Restored ${restored.workers.length} workers from backup`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Invalid workforce backup file',
        'error'
      );
    }
  };

  // Partial-Date Settlement & Undo handlers
  const handleCreateSettlement = (params: {
    workerId: string;
    monthKey: string;
    selectedDates: string[];
    advanceDeducted: number;
    mode: PaymentMode;
    note?: string;
  }): PaymentSettlement | null => {
    const result = applyCreateSettlement(data, params);
    if (!result.settlement) {
      onNotify('Select at least one unpaid worked date to settle', 'error');
      return null;
    }
    onDataChange(result.nextData);
    const worker = data.workers.find((w) => w.id === params.workerId);
    onNotify(
      `Settled ${result.settlement.daysPaid} days (₹${formatRupeesCompact(result.settlement.netPaid)}) for ${worker?.name || 'worker'}`
    );
    return result.settlement;
  };

  const handleUndoSettlement = (settlementId: string) => {
    onDataChange((prev) => applyUndoSettlement(prev, settlementId));
    onNotify('Reversed settlement batch — dates unlocked as unpaid');
  };

  // Linked ExcelJS Export Handlers
  const handleDownloadMasterExcel = async () => {
    setIsExportingMasterExcel(true);
    try {
      await downloadMasterPayrollExcel({
        data: scopedWorkforce,
        monthKey: dashboardMonthKey,
        settings:
          siteScope === 'active'
            ? { ...settings, projectName: activeSite.name }
            : { ...settings, projectName: `${settings.projectName} (All Sites)` },
        includeArchived: showArchived,
      });
      onNotify(`Downloaded Airavata_Payroll_${dashboardMonthKey}.xlsx`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to export master payroll Excel',
        'error'
      );
    } finally {
      setIsExportingMasterExcel(false);
    }
  };

  const handleDownloadWorkerExcel = async (worker: WorkerProfile, monthKey: string) => {
    try {
      await downloadWorkerMonthlyExcel({
        worker,
        data,
        monthKey,
        settings,
      });
      onNotify(`Downloaded ${worker.name} monthly payroll Excel (.xlsx)`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to export worker monthly Excel',
        'error'
      );
    }
  };

  const handleDownloadSlipExcel = async (payload: SlipExportPayload) => {
    try {
      await downloadWorkerSalarySlipExcel({
        worker: payload.worker,
        monthKey: payload.monthKey,
        selectedDates: payload.selectedDates,
        attendanceMap: data.attendance,
        advanceDeducted: payload.advanceDeducted,
        mode: payload.mode,
        note: payload.note,
        isDraft: payload.isDraft,
        remainingBalanceAfterSlip: payload.remainingBalanceAfterSlip,
        settings,
        allowAlreadyPaid: payload.allowAlreadyPaid,
      });
      onNotify(
        `${payload.isDraft ? 'Draft' : 'Settled'} Salary Slip Excel (.xlsx) downloaded for ${payload.worker.name}`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to export salary slip Excel',
        'error'
      );
    }
  };

  // Client-Ready jsPDF Direct Download Handlers
  const handleDownloadAttendancePdf = () => {
    try {
      const targetWorkers = scopedWorkforce.workers.filter((w) => showArchived || w.active);
      const filename = exportAttendanceMusterPdf(
        targetWorkers,
        scopedWorkforce.attendance,
        getMonthKey(globalDate),
        siteScope === 'active'
          ? { ...settings, projectName: activeSite.name }
          : { ...settings, projectName: `${settings.projectName} (All Sites)` }
      );
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? `PDF export failed: ${err.message}` : 'Failed to generate Attendance PDF',
        'error'
      );
    }
  };

  const handleDownloadDashboardPdf = () => {
    try {
      const filename = exportPaymentDashboardPdf(
        dashboardMetrics,
        dashboardMonthKey,
        siteScope === 'active'
          ? { ...settings, projectName: activeSite.name }
          : { ...settings, projectName: `${settings.projectName} (All Sites)` }
      );
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? `PDF export failed: ${err.message}` : 'Failed to generate Payment Dashboard PDF',
        'error'
      );
    }
  };

  const handleDownloadWorkerMonthlyPdf = (worker: WorkerProfile, monthKey: string) => {
    try {
      const filename = exportWorkerMonthlyPdf(
        worker,
        data.attendance,
        data.advances,
        data.settlements,
        monthKey,
        settings
      );
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? `PDF export failed: ${err.message}` : 'Failed to generate Worker Monthly PDF',
        'error'
      );
    }
  };

  const handleDownloadSlipPdf = (payload: SlipExportPayload) => {
    try {
      const filename = exportSalarySlipPdf(
        payload.worker,
        {
          ...(payload.settlement ?? {}),
          monthKey: payload.monthKey,
          selectedDates: payload.selectedDates,
          paidDates: payload.settlement?.paidDates ?? payload.selectedDates,
          attendanceMap: data.attendance,
          advanceDeducted: payload.advanceDeducted,
          mode: payload.mode,
          note: payload.note,
          isDraft: payload.isDraft,
          remainingBalanceAfterSlip: payload.remainingBalanceAfterSlip,
          allowAlreadyPaid: payload.allowAlreadyPaid,
          batchLabel: payload.batchLabel,
        },
        settings
      );
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? `PDF export failed: ${err.message}` : 'Failed to generate Salary Slip PDF',
        'error'
      );
    }
  };

  const globalPickerGrid = useMemo(() => {
    const { year, month } = parseIsoDate(`${globalPickerMonth}-01`);
    return getMonthCalendarGrid(year, month);
  }, [globalPickerMonth]);

  const archivedCount = useMemo(
    () => data.workers.filter((w) => !w.active).length,
    [data.workers]
  );

  const quickAdvWorker = quickAdvTarget
    ? data.workers.find((w) => w.id === quickAdvTarget.workerId) || null
    : null;

  return (
    <>
    <main className="worker-screen-app mx-auto max-w-[1680px] space-y-6 p-5 pb-24 sm:p-6 sm:pb-24">
      {/* RonDesignLab 2-Column Smoky-Glass Workforce Telemetry Hero */}
      <section className="ron-glass-card relative overflow-hidden p-5 sm:p-7">
        <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          {/* Left Column: Telemetry Header, KV Metrics & Quick Actions */}
          <div className="flex flex-col justify-between gap-5 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-[11px] font-semibold tracking-[0.14em] uppercase text-[#5C6660] dark:text-[#8E9B94]">
                  {activeView === 'workers'
                    ? `Workforce Telemetry · ${siteScope === 'active' ? activeSite.name : 'All Sites'}`
                    : `Payroll Telemetry · ${siteScope === 'active' ? activeSite.name : 'All Sites'}`}
                </span>
                <TelemetryStatusDot
                  tone={
                    activeView === 'workers'
                      ? globalDateStats.present + globalDateStats.halfDay > 0
                        ? 'emerald'
                        : 'amber'
                      : dashboardMetrics.totalPayable > 0
                        ? 'amber'
                        : 'emerald'
                  }
                  label={
                    activeView === 'workers'
                      ? `${globalDateStats.present + globalDateStats.halfDay}/${globalDateStats.activeCount} On-Site`
                      : `${dashboardMetrics.paidPercent}% Disbursed`
                  }
                />
              </div>

              <h1 className="ron-heading mt-2.5 text-2xl font-normal tracking-[-0.025em] text-[#121614] sm:text-[30px] sm:leading-[1.15] dark:text-[#F4F6F5]">
                {activeView === 'workers'
                  ? 'Workers & Daily Attendance'
                  : siteScope === 'active'
                    ? `Payment Dashboard — ${activeSite.name}`
                    : 'Payment Dashboard — All Sites'}
              </h1>

              <p className="mt-1.5 text-xs text-[#5C6660] sm:text-[13px] dark:text-[#8E9B94]">
                {activeView === 'workers'
                  ? `${globalDateStats.activeCount} active staff${siteScope === 'active' ? ` at ${activeSite.name}` : ' across all sites'} · Logged for ${formatDateDDMMYYYY(globalDate)}`
                  : `${siteScope === 'active' ? activeSite.name : 'All-sites'} payroll ledger & settlement telemetry for ${formatMonthLabel(dashboardMonthKey)}`}
              </p>

              {/* Key-Value Telemetry Strip */}
              <div className="mt-5 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
                {activeView === 'workers' ? (
                  <>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Present Full Day</span>
                      <span className="ron-kv-value font-mono text-[#0F6B48] dark:text-[#34D399]">
                        {globalDateStats.present} / {globalDateStats.activeCount}
                      </span>
                    </div>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Half Day (0.5)</span>
                      <span className="ron-kv-value font-mono text-[#0066CC] dark:text-[#64B5FF]">
                        {globalDateStats.halfDay}
                      </span>
                    </div>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Overtime Active</span>
                      <span className="ron-kv-value font-mono text-[#B25E00] dark:text-[#FBBF24]">
                        {globalDateStats.otCount} staff
                      </span>
                    </div>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Absent / Unmarked</span>
                      <span
                        className={`ron-kv-value font-mono ${
                          globalDateStats.absent > 0
                            ? 'text-[#BE123C] dark:text-[#FB7185]'
                            : ''
                        }`}
                      >
                        {globalDateStats.absent}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Grand Gross Earned</span>
                      <span className="ron-kv-value font-mono">
                        ₹{formatRupeesCompact(dashboardMetrics.grandGrossEarned)}
                      </span>
                    </div>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Net Balance Payable</span>
                      <span className="ron-kv-value font-mono text-[#0F6B48] dark:text-[#34D399]">
                        ₹{formatRupeesCompact(dashboardMetrics.totalPayable)}
                      </span>
                    </div>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Disbursement Ratio</span>
                      <span className="ron-kv-value font-mono">
                        {dashboardMetrics.paidPercent}% paid · {dashboardMetrics.unpaidPercent}% open
                      </span>
                    </div>
                    <div className="ron-kv-row">
                      <span className="ron-kv-label">Prior Carry-Forward</span>
                      <span
                        className={`ron-kv-value font-mono ${
                          dashboardMetrics.allTimePriorCarryForward > 0
                            ? 'text-[#B25E00] dark:text-[#FBBF24]'
                            : ''
                        }`}
                      >
                        ₹{formatRupeesCompact(dashboardMetrics.allTimePriorCarryForward)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Hero Action Controls */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {/* Sub-view Switcher (shown on small screens where top bar links collapse) */}
              <div className="inline-flex items-center rounded-full border border-black/[0.08] bg-black/[0.04] p-0.5 text-xs font-semibold md:hidden dark:border-white/[0.1] dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => onSwitchView('workers')}
                  className={`rounded-full px-3 py-1.5 transition-all whitespace-nowrap ${
                    activeView === 'workers'
                      ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-black'
                      : 'text-[#5C6660] hover:text-[#121614] dark:text-[#8E9B94] dark:hover:text-[#F4F6F5]'
                  }`}
                >
                  Daily Attendance
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchView('payroll_dashboard')}
                  className={`rounded-full px-3 py-1.5 transition-all whitespace-nowrap ${
                    activeView === 'payroll_dashboard'
                      ? 'bg-[#121614] text-white shadow-xs dark:bg-white dark:text-black'
                      : 'text-[#5C6660] hover:text-[#121614] dark:text-[#8E9B94] dark:hover:text-[#F4F6F5]'
                  }`}
                >
                  Payment Dashboard
                </button>
              </div>

              {/* Attendance Muster Roll PDF Button (Workers Attendance View) */}
              {activeView === 'workers' && (
                <button
                  type="button"
                  data-testid="download-attendance-pdf-btn"
                  onClick={handleDownloadAttendancePdf}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.09] bg-white/75 px-3.5 text-xs font-semibold text-[#121614] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#F4F6F5] dark:hover:bg-white/[0.13] whitespace-nowrap"
                >
                  <Printer className="h-3.5 w-3.5 text-[#5C6660] dark:text-[#8E9B94]" />
                  <span>Attendance Sheet PDF (A4 Landscape)</span>
                </button>
              )}

              {/* Backup / Restore Workforce Data (JSON) */}
              <div ref={backupMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setBackupMenuOpen((prev) => !prev)}
                  aria-expanded={backupMenuOpen}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.09] bg-white/75 px-3.5 text-xs font-semibold text-[#121614] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#F4F6F5] dark:hover:bg-white/[0.13] whitespace-nowrap"
                >
                  <Database className="h-3.5 w-3.5 text-[#5C6660] dark:text-[#8E9B94]" />
                  <span>Backup / Restore JSON</span>
                </button>

                {backupMenuOpen && (
                  <div className="apple-modal-enter absolute left-0 top-11 z-40 w-64 rounded-2xl border border-black/[0.09] bg-white/95 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.16)] backdrop-blur-2xl sm:left-auto sm:right-0 dark:border-white/[0.12] dark:bg-[#111714]/95 dark:shadow-[0_16px_48px_rgba(0,0,0,0.7)]">
                    <button
                      type="button"
                      onClick={handleDownloadBackup}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#121614] transition-colors hover:bg-black/[0.05] dark:text-[#F4F6F5] dark:hover:bg-white/[0.08]"
                    >
                      <Download className="h-3.5 w-3.5 text-[#0F6B48] dark:text-[#34D399]" />
                      Download Workforce Backup (.json)
                    </button>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#121614] transition-colors hover:bg-black/[0.05] dark:text-[#F4F6F5] dark:hover:bg-white/[0.08]"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#0066CC] dark:text-[#64B5FF]" />
                      Restore from JSON Backup...
                    </button>
                  </div>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json,.json"
                  onChange={handleRestoreBackupFile}
                  className="hidden"
                />
              </div>
            </div>
          </div>

          {/* Right Column: Live WorkforcePulseWireframe Telemetry Panel */}
          <div className="flex flex-col justify-between rounded-[22px] border border-black/[0.07] bg-black/[0.025] p-4 lg:col-span-5 dark:border-white/[0.08] dark:bg-[#080C0A]/75">
            <div className="flex items-center justify-between gap-2 text-[10px] font-semibold tracking-[0.12em] uppercase text-[#5C6660] dark:text-[#8E9B94]">
              <span>LIVE HEADCOUNT PULSE</span>
              <span className="font-mono tabular-nums text-[#121614] dark:text-[#F4F6F5]">
                {activeView === 'workers'
                  ? formatDateDDMMYYYY(globalDate)
                  : formatMonthLabel(dashboardMonthKey)}
              </span>
            </div>
            <div className="my-2 flex flex-1 items-center justify-center">
              <WorkforcePulseWireframe
                presentCount={globalDateStats.present + globalDateStats.halfDay}
                otCount={globalDateStats.otCount}
                absentCount={globalDateStats.absent}
                className="h-36 w-full max-w-[340px]"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 text-[10.5px] font-mono tabular-nums text-[#5C6660] dark:border-white/[0.07] dark:text-[#8E9B94]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#108258] dark:bg-[#34D399]" />
                {globalDateStats.present + globalDateStats.halfDay} Active
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#D97706] dark:bg-[#FBBF24]" />
                {globalDateStats.otCount} OT
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#E11D48] dark:bg-[#FB7185]" />
                {globalDateStats.absent} Absent
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ==================================================================== */}
      {/* VIEW 1: WORKERS DAILY ATTENDANCE                                     */}
      {/* ==================================================================== */}
      {activeView === 'workers' && (
        <div className="space-y-5">
          {/* Top Action Bar */}
          <div className="ron-glass-card relative z-10 flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
            {/* Left: Global Date Bar + Today Button */}
            <div className="relative flex flex-wrap items-center gap-2">
              <div
                ref={globalDateBarRef}
                onTouchStart={handleGlobalTouchStart}
                onTouchMove={handleGlobalTouchMove}
                onTouchEnd={handleGlobalTouchEnd}
                title="Scroll mouse wheel or swipe to step date, or click to pick from calendar"
                className="inline-flex h-9 items-center rounded-full border border-black/[0.09] bg-black/[0.03] font-mono text-sm font-semibold tabular-nums text-[#121614] select-none touch-none dark:border-white/[0.12] dark:bg-[#080C0A] dark:text-[#F4F6F5]"
              >
                <button
                  type="button"
                  aria-label="Previous day"
                  onClick={() => applyGlobalDate(shiftIsoDate(globalDate, -1))}
                  className="inline-flex h-full items-center px-2.5 text-[#5C6660] transition-colors hover:text-[#121614] dark:text-[#8E9B94] dark:hover:text-[#F4F6F5]"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Global attendance date ${formatDateDDMMYYYY(globalDate)}`}
                  aria-expanded={globalPickerOpen}
                  onClick={() => setGlobalPickerOpen((prev) => !prev)}
                  className="inline-flex h-full items-center gap-2 px-2.5 transition-opacity hover:opacity-75 whitespace-nowrap"
                >
                  <Calendar className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#86868B]" />
                  <span>{formatDateDDMMYYYY(globalDate)}</span>
                </button>
                <button
                  type="button"
                  aria-label="Next day"
                  onClick={() => applyGlobalDate(shiftIsoDate(globalDate, 1))}
                  className="inline-flex h-full items-center px-2.5 text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => applyGlobalDate(getTodayIsoDate())}
                className="inline-flex h-9 items-center rounded-full border border-black/[0.08] bg-black/[0.04] px-3.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap"
              >
                Today
              </button>

              {/* Global Calendar Picker Popover */}
              {globalPickerOpen && (
                <div
                  ref={globalPickerRef}
                  className="apple-modal-enter absolute left-0 top-11 z-40 w-68 rounded-2xl border border-black/[0.08] bg-white/95 p-3.5 shadow-[0_16px_48px_rgba(0,0,0,0.16)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#161618]/95 dark:shadow-[0_16px_48px_rgba(0,0,0,0.7)]"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <button
                      type="button"
                      aria-label="Previous calendar month"
                      onClick={() => setGlobalPickerMonth((k) => shiftMonthKey(k, -1))}
                      className="rounded-full p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <span className="text-xs font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {formatMonthLabel(globalPickerMonth)}
                    </span>
                    <button
                      type="button"
                      aria-label="Next calendar month"
                      onClick={() => setGlobalPickerMonth((k) => shiftMonthKey(k, 1))}
                      className="rounded-full p-1.5 text-[#6E6E73] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-7 gap-0.5 text-center text-[10px] font-medium uppercase text-[#6E6E73] dark:text-[#86868B]">
                    {WEEKDAYS.map((d) => (
                      <span key={d} className="py-1">
                        {d}
                      </span>
                    ))}
                  </div>
                  <div className="mt-1 grid grid-cols-7 gap-1">
                    {globalPickerGrid.map((cell, idx) => {
                      if (!cell.isoDate) return <span key={idx} />;
                      const isSel = cell.isoDate === globalDate;
                      const isToday = cell.isoDate === getTodayIsoDate();
                      return (
                        <button
                          key={cell.isoDate}
                          type="button"
                          onClick={() => {
                            applyGlobalDate(cell.isoDate!);
                            setGlobalPickerOpen(false);
                          }}
                          className={`h-8 rounded-xl font-mono text-[11px] tabular-nums transition-all ${
                            isSel
                              ? 'bg-[#1D1D1F] font-semibold text-white dark:bg-white dark:text-black'
                              : isToday
                              ? 'border border-[#1D1D1F]/40 font-semibold text-[#1D1D1F] dark:border-white/40 dark:text-[#F5F5F7]'
                              : 'text-[#1D1D1F]/80 hover:bg-black/[0.06] dark:text-[#F5F5F7]/80 dark:hover:bg-white/[0.08]'
                          }`}
                        >
                          {cell.dayNumber}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Center: Site Scope Segmented Pill + Search & Filters */}
            <div className="flex flex-1 flex-wrap items-center justify-start gap-2 lg:justify-center">
              {/* Apple Segmented Pill: Active Site vs All Sites */}
              <div
                role="group"
                aria-label="Attendance site scope"
                className="inline-flex h-9 items-center rounded-full border border-black/[0.08] bg-black/[0.04] p-0.5 text-[11px] font-semibold dark:border-white/[0.1] dark:bg-white/[0.06]"
              >
                <button
                  type="button"
                  data-testid="workers-site-scope-active"
                  onClick={() => setViewAllSitesOverview(false)}
                  className={`inline-flex h-full items-center gap-1.5 rounded-full px-3 transition-all whitespace-nowrap ${
                    siteScope === 'active'
                      ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  <Building2 className="h-3 w-3 shrink-0" />
                  <span className="max-w-[140px] truncate">Active Site ({activeSite.name})</span>
                </button>
                <button
                  type="button"
                  data-testid="workers-site-scope-all"
                  onClick={() => setViewAllSitesOverview(true)}
                  className={`inline-flex h-full items-center rounded-full px-3 transition-all whitespace-nowrap ${
                    siteScope === 'all'
                      ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                      : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  All Sites
                </button>
              </div>

              <div className="relative min-w-[160px] max-w-xs flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#86868B]" />
                <input
                  type="search"
                  aria-label="Search workers by name"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search worker name..."
                  className="h-9 w-full rounded-xl border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50"
                />
              </div>

              <select
                aria-label="Filter by designation"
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

              <select
                aria-label="Filter by pay type"
                value={payTypeFilter}
                onChange={(e) => setPayTypeFilter(e.target.value as 'ALL' | PayType)}
                className="h-9 rounded-xl border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
              >
                <option value="ALL">All Pay Types</option>
                <option value="DAILY_WAGE">Daily Wage</option>
                <option value="MONTHLY_SALARY">Monthly Salary</option>
              </select>

              {archivedCount > 0 && (
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.06] bg-black/[0.03] px-3 py-1.5 text-xs font-medium text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.05] dark:text-[#86868B]">
                  <input
                    type="checkbox"
                    checked={showArchived}
                    onChange={(e) => setShowArchived(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-neutral-400 accent-[#1D1D1F] dark:accent-white"
                  />
                  <span>Archived ({archivedCount})</span>
                </label>
              )}
            </div>

            {/* Right: Mark All Present + Add Worker */}
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMarkAllPresent}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#30D158]/30 bg-[#30D158]/[0.1] px-3.5 text-xs font-semibold text-[#146C2E] transition-all hover:bg-[#30D158]/[0.18] active:scale-[0.98] dark:border-[#30D158]/30 dark:bg-[#30D158]/[0.14] dark:text-[#30D158] dark:hover:bg-[#30D158]/[0.24] whitespace-nowrap"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>Mark All Present (Today)</span>
              </button>

              <button
                type="button"
                data-testid="open-add-worker-btn"
                onClick={() => {
                  setNewAssignedSiteId(activeSiteId);
                  setAddWorkerOpen(true);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>+ Add Worker</span>
              </button>
            </div>
          </div>

          {/* Worker Attendance Cards Grid */}
          {filteredWorkers.length === 0 ? (
            <div className="ron-glass-card px-6 py-14 text-center">
              <Users className="mx-auto h-9 w-9 text-[#6E6E73]/40 dark:text-[#86868B]/40" />
              <p className="mt-3 text-sm font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                {siteScope === 'active'
                  ? `No workers assigned to ${activeSite.name} yet`
                  : 'No matching workers found'}
              </p>
              <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#86868B]">
                {siteScope === 'active'
                  ? 'Add a worker directly to this site, or switch to All Sites to transfer existing workers.'
                  : 'Adjust your search or filters, or add a new worker to start logging daily attendance.'}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {siteScope === 'active' && (
                  <button
                    type="button"
                    onClick={() => setViewAllSitesOverview(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.1] bg-black/[0.04] px-4 py-2.5 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
                  >
                    View All Sites Workforce
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setNewAssignedSiteId(activeSiteId);
                    setAddWorkerOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {siteScope === 'active' ? `Add Worker to ${activeSite.name}` : 'Add First Worker'}
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              {filteredWorkers.map((worker) => {
                const cDate = perWorkerDates[worker.id] || globalDate;
                const rec = data.attendance[makeAttendanceKey(worker.id, cDate)];
                const workerPrimaryId = getWorkerPrimarySiteId(worker, primarySiteId);
                const workerPrimarySite = workerPrimaryId ? siteById.get(workerPrimaryId) : undefined;
                const daySiteId = rec?.siteId || workerPrimaryId;
                const summary =
                  cardSummaries.get(worker.id) ||
                  computeWorkerMonthlySummary(
                    worker,
                    getMonthKey(cDate),
                    scopedWorkforce.attendance,
                    scopedWorkforce.advances,
                    scopedWorkforce.settlements
                  );
                return (
                  <WorkerAttendanceCard
                    key={worker.id}
                    worker={worker}
                    cardDate={cDate}
                    globalDate={globalDate}
                    record={rec}
                    attendanceMap={data.attendance}
                    summary={summary}
                    sites={sites}
                    primarySite={workerPrimarySite}
                    daySiteId={daySiteId}
                    showSiteBadge={siteScope === 'all'}
                    onChangeDaySite={handleChangeDaySite}
                    onCardDateChange={(wId, nextIso) =>
                      setPerWorkerDates((prev) => ({ ...prev, [wId]: nextIso }))
                    }
                    onUpdateAttendance={(wId, iso, st, ot) =>
                      handleUpdateAttendance(wId, iso, st, ot)
                    }
                    onOpenHub={(wId, initialTab = 'calendar') =>
                      setHubState({
                        workerId: wId,
                        initialTab,
                        monthKey: getMonthKey(perWorkerDates[wId] || globalDate),
                      })
                    }
                    onQuickAdvance={(wId, iso) => {
                      setQuickAdvTarget({ workerId: wId, date: iso });
                      setQuickAdvAmount(500);
                      setQuickAdvMode('Cash');
                      setQuickAdvNote('');
                    }}
                  />
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: PAYMENT DASHBOARD (ALL WORKERS — FULL PART 2 DASHBOARD)      */}
      {/* ==================================================================== */}
      {activeView === 'payroll_dashboard' && (
        <PaymentDashboardPage
          monthKey={dashboardMonthKey}
          onMonthKeyChange={setDashboardMonthKey}
          metrics={dashboardMetrics}
          showArchived={showArchived}
          archivedCount={archivedCount}
          onShowArchivedChange={setShowArchived}
          activeSiteName={activeSite.name}
          siteScope={siteScope}
          onSiteScopeChange={(nextScope) => setViewAllSitesOverview(nextScope === 'all')}
          sites={sites}
          fallbackSiteId={primarySiteId}
          onOpenWorkerCalendar={(workerId) =>
            setHubState({
              workerId,
              initialTab: 'calendar',
              monthKey: dashboardMonthKey,
            })
          }
          onOpenWorkerPaySlip={(workerId) =>
            setSlipModalState({
              workerId,
              monthKey: dashboardMonthKey,
            })
          }
          onDownloadMasterExcel={handleDownloadMasterExcel}
          onPrintDashboardPdf={handleDownloadDashboardPdf}
          onDownloadWorkerExcel={(worker) =>
            handleDownloadWorkerExcel(worker, dashboardMonthKey)
          }
          onPrintWorkerMonthlyPdf={(worker) =>
            handleDownloadWorkerMonthlyPdf(worker, dashboardMonthKey)
          }
          isExportingMasterExcel={isExportingMasterExcel}
        />
      )}

      {/* ==================================================================== */}
      {/* ADD WORKER MODAL                                                     */}
      {/* ==================================================================== */}
      {addWorkerOpen && (
        <ModalPortal onClose={() => setAddWorkerOpen(false)}>
          <div
            className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-md dark:bg-black/75"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label="Add New Worker"
            onClick={(e) => {
              if (e.target === e.currentTarget) setAddWorkerOpen(false);
            }}
          >
            <form
            onSubmit={handleCreateWorker}
            className="apple-modal-enter w-full max-w-lg overflow-hidden rounded-[30px] border border-black/[0.09] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.25)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#111714]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <h2 className="ron-heading text-lg font-normal tracking-[-0.02em] text-[#121614] dark:text-[#F4F6F5]">
                Add New Worker
              </h2>
              <button
                type="button"
                aria-label="Close add worker modal"
                onClick={() => setAddWorkerOpen(false)}
                className="ron-icon-btn h-8 w-8"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Worker Name *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    aria-label="New worker name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g., Prakash Yadav"
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Designation
                  </label>
                  <select
                    aria-label="New worker designation"
                    value={newRoleSelect}
                    onChange={(e) => setNewRoleSelect(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 text-sm text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                  >
                    {STANDARD_DESIGNATIONS.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                    <option value="__CUSTOM__">Custom role...</option>
                  </select>
                  {newRoleSelect === '__CUSTOM__' && (
                    <input
                      type="text"
                      value={newCustomRole}
                      onChange={(e) => setNewCustomRole(e.target.value)}
                      placeholder="Enter custom role"
                      className="mt-2 h-9 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                    />
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Pay Type
                </label>
                <div className="mt-1.5 grid grid-cols-2 gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] p-1 dark:border-white/[0.1] dark:bg-white/[0.05]">
                  <button
                    type="button"
                    onClick={() => {
                      setNewPayType('DAILY_WAGE');
                      setNewOtRate(defaultOtRateForWorker('DAILY_WAGE', newDailyRate, newMonthlySalary));
                    }}
                    className={`h-8 rounded-full text-xs font-semibold transition-all ${
                      newPayType === 'DAILY_WAGE'
                        ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    Daily Wage
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewPayType('MONTHLY_SALARY');
                      setNewOtRate(
                        defaultOtRateForWorker('MONTHLY_SALARY', newDailyRate, newMonthlySalary)
                      );
                    }}
                    className={`h-8 rounded-full text-xs font-semibold transition-all ${
                      newPayType === 'MONTHLY_SALARY'
                        ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    Monthly Salary
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {newPayType === 'DAILY_WAGE' ? (
                  <div>
                    <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                      Daily Wage (₹ / day)
                    </label>
                    <WheelNumberInput
                      value={newDailyRate}
                      onChange={(val) => {
                        setNewDailyRate(val);
                        setNewOtRate(defaultOtRateForWorker('DAILY_WAGE', val, newMonthlySalary));
                      }}
                      step={50}
                      min={0}
                      max={100000}
                      prefix="₹"
                      ariaLabel="New worker daily wage"
                      className="mt-1.5 w-full"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                      Monthly Salary (₹ / mo)
                    </label>
                    <WheelNumberInput
                      value={newMonthlySalary}
                      onChange={(val) => {
                        setNewMonthlySalary(val);
                        setNewOtRate(defaultOtRateForWorker('MONTHLY_SALARY', newDailyRate, val));
                      }}
                      step={500}
                      min={0}
                      max={500000}
                      prefix="₹"
                      ariaLabel="New worker monthly salary"
                      className="mt-1.5 w-full"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    OT Hourly Rate (₹ / hr)
                  </label>
                  <WheelNumberInput
                    value={newOtRate}
                    onChange={setNewOtRate}
                    step={5}
                    min={0}
                    max={5000}
                    prefix="₹"
                    ariaLabel="New worker OT hourly rate"
                    className="mt-1.5 w-full"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Assigned Site
                  </label>
                  <select
                    aria-label="New worker assigned site"
                    data-testid="add-worker-site-select"
                    value={newAssignedSiteId}
                    onChange={(e) => setNewAssignedSiteId(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 text-sm text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                  >
                    {sites.map((site) => (
                      <option key={site.id} value={site.id}>
                        {site.name} ({site.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Phone Number (optional)
                  </label>
                  <input
                    type="tel"
                    aria-label="New worker phone"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 font-mono text-sm tabular-nums text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setAddWorkerOpen(false)}
                className="rounded-full border border-black/[0.1] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
              >
                Save Worker
              </button>
            </div>
          </form>
          </div>
        </ModalPortal>
      )}

      {/* ==================================================================== */}
      {/* QUICK ADVANCE MODAL                                                  */}
      {/* ==================================================================== */}
      {quickAdvTarget && quickAdvWorker && (
        <ModalPortal onClose={() => setQuickAdvTarget(null)}>
          <div
            className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-md dark:bg-black/75"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            aria-label={`Give Advance to ${quickAdvWorker.name}`}
            onClick={(e) => {
              if (e.target === e.currentTarget) setQuickAdvTarget(null);
            }}
          >
          <div className="apple-modal-enter w-full max-w-md overflow-hidden rounded-[30px] border border-black/[0.09] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.25)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#111714]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div>
                <h2 className="ron-heading text-lg font-normal tracking-[-0.02em] text-[#121614] dark:text-[#F4F6F5]">
                  Give Advance · {quickAdvWorker.name}
                </h2>
                <p className="text-xs text-[#5C6660] dark:text-[#8E9B94]">
                  {quickAdvWorker.designation}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close advance modal"
                onClick={() => setQuickAdvTarget(null)}
                className="ron-icon-btn h-8 w-8"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              <div>
                <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Advance Amount (₹)
                </label>
                <WheelNumberInput
                  value={quickAdvAmount}
                  onChange={setQuickAdvAmount}
                  step={100}
                  min={50}
                  max={500000}
                  prefix="₹"
                  tone="amber"
                  ariaLabel="Quick advance amount"
                  className="mt-1.5 w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Date
                  </label>
                  <input
                    type="date"
                    aria-label="Quick advance date"
                    value={quickAdvTarget.date}
                    onChange={(e) =>
                      setQuickAdvTarget((prev) =>
                        prev ? { ...prev, date: e.target.value } : null
                      )
                    }
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 font-mono text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Mode
                  </label>
                  <select
                    aria-label="Quick advance payment mode"
                    value={quickAdvMode}
                    onChange={(e) => setQuickAdvMode(e.target.value as PaymentMode)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 text-xs font-medium text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                  >
                    {PAYMENT_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium tracking-[0.03em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Note
                </label>
                <input
                  type="text"
                  aria-label="Quick advance note"
                  value={quickAdvNote}
                  onChange={(e) => setQuickAdvNote(e.target.value)}
                  placeholder="e.g., Weekly kharchi, UPI transfer"
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setQuickAdvTarget(null)}
                className="rounded-full border border-black/[0.1] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={quickAdvAmount <= 0}
                onClick={() => {
                  handleAddAdvance({
                    workerId: quickAdvTarget.workerId,
                    date: quickAdvTarget.date,
                    amount: quickAdvAmount,
                    mode: quickAdvMode,
                    note:
                      quickAdvNote.trim() ||
                      `Advance on ${formatDateDDMMYYYY(quickAdvTarget.date)}`,
                  });
                  setQuickAdvTarget(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
              >
                <IndianRupee className="h-3.5 w-3.5" />
                Save Advance
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* ==================================================================== */}
      {/* WORKER DETAIL HUB                                                    */}
      {/* ==================================================================== */}
      {hubState && hubWorker && hubSummary && (
        <WorkerDetailHub
          worker={hubWorker}
          initialTab={hubState.initialTab}
          monthKey={hubState.monthKey}
          onMonthKeyChange={(nextKey) =>
            setHubState((prev) => (prev ? { ...prev, monthKey: nextKey } : null))
          }
          summary={hubSummary}
          attendanceMap={data.attendance}
          settings={settings}
          sites={sites}
          fallbackSiteId={primarySiteId}
          onUpdateWorker={handleUpdateWorker}
          onDeleteWorker={handleDeleteWorker}
          onUpdateAttendance={handleUpdateAttendance}
          onAddAdvance={handleAddAdvance}
          onDeleteAdvance={handleDeleteAdvance}
          onCreateSettlement={handleCreateSettlement}
          onUndoSettlement={handleUndoSettlement}
          onDownloadWorkerExcel={handleDownloadWorkerExcel}
          onPrintWorkerMonthlyPdf={handleDownloadWorkerMonthlyPdf}
          onPrintSlipPdf={handleDownloadSlipPdf}
          onDownloadSlipExcel={handleDownloadSlipExcel}
          onNotify={onNotify}
          onClose={() => setHubState(null)}
        />
      )}

      {/* ==================================================================== */}
      {/* DIRECT PARTIAL SALARY SLIP MODAL (FROM DASHBOARD QUICK ACTION)       */}
      {/* ==================================================================== */}
      {slipModalState && slipModalWorker && slipModalSummary && (
        <PartialSalarySlipModal
          worker={slipModalWorker}
          monthKey={slipModalState.monthKey}
          onMonthKeyChange={(nextKey) =>
            setSlipModalState((prev) => (prev ? { ...prev, monthKey: nextKey } : null))
          }
          summary={slipModalSummary}
          attendanceMap={data.attendance}
          settings={settings}
          onCreateSettlement={handleCreateSettlement}
          onUndoSettlement={handleUndoSettlement}
          onPrintSlipPdf={handleDownloadSlipPdf}
          onDownloadSlipExcel={handleDownloadSlipExcel}
          onNotify={onNotify}
          onClose={() => setSlipModalState(null)}
        />
      )}
    </main>
    </>
  );
}
