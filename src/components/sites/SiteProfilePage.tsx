import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  HardDrive,
  Info,
  Layers,
  MapPin,
  Plus,
  Receipt,
  Save,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import type { SiteExpense, SiteExpensesData } from '../../types/expenses.ts';
import type { VendorProfile } from '../../types/vendors.ts';
import type { UpsertVendorInput } from '../../utils/vendorStorage.ts';
import type {
  RaBillStatus,
  RaBillType,
  SavedRaBill,
  SiteProfile,
  SiteStatus,
} from '../../types/sites.ts';
import type {
  SiteDrawingMeta,
  SiteItrMeta,
  SitePhotoMeta,
  VaultItemMeta,
} from '../../types/siteVault.ts';
import type { AppModule, WorkforceData } from '../../types/workers.ts';
import { useSiteContext } from '../../context/SiteContext.tsx';
import {
  compressReceiptImageToDataUrl,
  computeCategoryBreakdown,
  formatIndianMoney,
  getExpenseDisplayStatus,
  getExpensePaidAmount,
  getExpensePendingAmount,
} from '../../utils/expenseCalculator.ts';
import {
  computeSiteVaultSummary,
  deleteAllVaultItemsForSite,
  formatBytesHuman,
  listVaultMetaBySite,
} from '../../utils/siteVaultDb.ts';
import {
  computeWorkerMonthlySummary,
  filterWorkforceForSite,
  formatDateDDMMYYYY,
  formatMonthLabel,
  getMonthKey,
  getTodayIsoDate,
  getWorkerPrimarySiteId,
} from '../../utils/workerCalculator.ts';
import { exportSiteProfileExecutivePdf } from '../../utils/siteProfilePdfExporter.ts';
import { SitePhotoBackdrop } from '../common/SitePhotoBackdrop.tsx';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';
import { ExpenseQuickAddModal } from '../expenses/ExpenseQuickAddModal.tsx';
import {
  SiteFootprintGrid,
  TowerElevationWireframe,
} from '../ui/ArchitecturalWireframes.tsx';
import { TelemetryStatusDot } from '../ui/TelemetryPrimitives.tsx';
import { SiteProfilePhotosTab } from './SiteProfilePhotosTab.tsx';
import { SiteProfileItrTab } from './SiteProfileItrTab.tsx';
import { SiteProfileDrawingsTab } from './SiteProfileDrawingsTab.tsx';

export type SiteProfileTabId =
  | 'overview'
  | 'ra_bills'
  | 'manpower'
  | 'expenses'
  | 'photos'
  | 'itr'
  | 'drawings';

interface SiteProfilePageProps {
  workforceData: WorkforceData;
  onWorkforceDataChange: React.Dispatch<React.SetStateAction<WorkforceData>>;
  siteExpensesData: SiteExpensesData;
  onSiteExpensesDataChange: React.Dispatch<React.SetStateAction<SiteExpensesData>>;
  vendors?: VendorProfile[];
  onQuickAddVendor?: (input: UpsertVendorInput) => VendorProfile;
  contractorSettings?: {
    contractorName?: string;
    contractorGstin?: string;
    signatory?: string;
  };
  customPhotoUrl?: string | null;
  onEditSite: (site: SiteProfile) => void;
  onOpenAddSite: () => void;
  onOpenBillInBilling: (bill: SavedRaBill) => void;
  onCreateNextBill: (billType: RaBillType) => void;
  onNavigateModule: (module: AppModule) => void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

function getSiteStatusBadge(status: SiteStatus): {
  label: string;
  dot: string;
  pillClass: string;
  tone: 'emerald' | 'amber' | 'neutral';
} {
  if (status === 'ACTIVE') {
    return {
      label: 'ACTIVE',
      dot: 'bg-[#17805A] dark:bg-[#34D399]',
      pillClass: 'ron-pill-emerald',
      tone: 'emerald',
    };
  }
  if (status === 'ON_HOLD') {
    return {
      label: 'ON HOLD',
      dot: 'bg-[#B45309] dark:bg-[#FBBF24]',
      pillClass: 'ron-pill-amber',
      tone: 'amber',
    };
  }
  return {
    label: 'COMPLETED',
    dot: 'bg-[#5F6964] dark:bg-[#8B9490]',
    pillClass: 'ron-pill-neutral',
    tone: 'neutral',
  };
}

function getBillStatusClasses(status: RaBillStatus): string {
  switch (status) {
    case 'PAID':
      return 'border-[#108258]/30 bg-[#108258]/10 text-[#0F6B48] dark:border-[#34D399]/30 dark:bg-[#34D399]/14 dark:text-[#6EE7B7]';
    case 'CERTIFIED':
      return 'border-black/[0.12] bg-black/[0.05] text-[#121614] dark:border-white/[0.18] dark:bg-white/[0.1] dark:text-[#F3F5F4]';
    case 'SUBMITTED':
      return 'border-[#B45309]/30 bg-[#B45309]/10 text-[#9A4A0A] dark:border-[#FBBF24]/30 dark:bg-[#FBBF24]/14 dark:text-[#FCD34D]';
    default:
      return 'border-black/[0.1] bg-black/[0.04] text-[#5F6964] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#A1AAA5]';
  }
}

export const SiteProfilePage: React.FC<SiteProfilePageProps> = ({
  workforceData,
  onWorkforceDataChange,
  siteExpensesData,
  onSiteExpensesDataChange,
  vendors = [],
  onQuickAddVendor,
  contractorSettings,
  customPhotoUrl,
  onEditSite,
  onOpenAddSite,
  onOpenBillInBilling,
  onCreateNextBill,
  onNavigateModule,
  onNotify,
}) => {
  const {
    sites,
    activeSite,
    setActiveSiteId,
    updateSite,
    deleteSite,
    siteBills,
    activeSiteBills,
    activeBillId,
    updateBillMeta,
    deleteBill,
    setViewAllSitesOverview,
  } = useSiteContext();

  const [activeTab, setActiveTab] = useState<SiteProfileTabId>('overview');
  const [vaultItems, setVaultItems] = useState<VaultItemMeta[]>([]);
  const [vaultLoading, setVaultLoading] = useState<boolean>(false);
  const [confirmDeleteSiteId, setConfirmDeleteSiteId] = useState<string | null>(null);
  const [confirmDeleteBillId, setConfirmDeleteBillId] = useState<string | null>(null);
  const [quickAddExpenseOpen, setQuickAddExpenseOpen] = useState<boolean>(false);
  const [manpowerScope, setManpowerScope] = useState<'MONTH' | 'ALL_TIME'>('ALL_TIME');
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  const coverFileRef = useRef<HTMLInputElement | null>(null);

  const handleCopyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    setCopiedToken(key);
    window.setTimeout(() => {
      setCopiedToken((prev) => (prev === key ? null : prev));
    }, 1500);
  };

  // Inline editable Site Info form state (synced whenever activeSite changes)
  const [infoForm, setInfoForm] = useState({
    name: activeSite.name,
    code: activeSite.code,
    address: activeSite.address,
    clientName: activeSite.clientName,
    clientGstin: activeSite.clientGstin || '',
    workOrderNo: activeSite.workOrderNo,
    workOrderValue: activeSite.workOrderValue,
    workDescription: activeSite.workDescription,
    siteEngineer: activeSite.siteEngineer,
    startDate: activeSite.startDate,
    expectedEndDate: activeSite.expectedEndDate || '',
    status: activeSite.status,
    notes: activeSite.notes || '',
  });

  useEffect(() => {
    setInfoForm({
      name: activeSite.name,
      code: activeSite.code,
      address: activeSite.address,
      clientName: activeSite.clientName,
      clientGstin: activeSite.clientGstin || '',
      workOrderNo: activeSite.workOrderNo,
      workOrderValue: activeSite.workOrderValue,
      workDescription: activeSite.workDescription,
      siteEngineer: activeSite.siteEngineer,
      startDate: activeSite.startDate,
      expectedEndDate: activeSite.expectedEndDate || '',
      status: activeSite.status,
      notes: activeSite.notes || '',
    });
    setConfirmDeleteSiteId(null);
    setConfirmDeleteBillId(null);
  }, [activeSite]);

  // Load IndexedDB Vault Metadata for the active site (lightweight & lag-free)
  const refreshVault = useCallback(async () => {
    setVaultLoading(true);
    try {
      const items = await listVaultMetaBySite(activeSite.id);
      setVaultItems(items);
    } catch {
      setVaultItems([]);
    } finally {
      setVaultLoading(false);
    }
  }, [activeSite.id]);

  useEffect(() => {
    void refreshVault();
  }, [refreshVault]);

  const vaultSummary = useMemo(
    () => computeSiteVaultSummary(vaultItems),
    [vaultItems]
  );

  const sitePhotos = useMemo(
    () => vaultItems.filter((i): i is SitePhotoMeta => i.category === 'PHOTO'),
    [vaultItems]
  );
  const siteItrs = useMemo(
    () => vaultItems.filter((i): i is SiteItrMeta => i.category === 'ITR'),
    [vaultItems]
  );
  const siteDrawings = useMemo(
    () => vaultItems.filter((i): i is SiteDrawingMeta => i.category === 'DRAWING'),
    [vaultItems]
  );

  // -------------------------------------------------------------------------
  // 1. LIVE RA BILLS METRICS FOR THIS SITE
  // -------------------------------------------------------------------------
  const raBillTotals = useMemo(() => {
    let taxable = 0;
    let gst = 0;
    let grossInclGst = 0;
    let retention = 0;
    let tds = 0;
    let netPayable = 0;
    let received = 0;
    for (const bill of activeSiteBills) {
      taxable += bill.cachedTotals.grossTaxable;
      gst += bill.cachedTotals.gstAmount;
      grossInclGst += bill.cachedTotals.totalInclGst;
      retention += bill.cachedTotals.retentionAmount;
      tds += bill.cachedTotals.tdsAmount;
      netPayable += bill.cachedTotals.netPayable;
      received += bill.receivedAmount || 0;
    }
    return {
      count: activeSiteBills.length,
      taxable,
      gst,
      grossInclGst,
      retention,
      tds,
      netPayable,
      received,
      balanceDue: Math.max(0, netPayable - received),
    };
  }, [activeSiteBills]);

  // -------------------------------------------------------------------------
  // 2. LIVE MANPOWER & PAYROLL METRICS FOR THIS SITE
  // -------------------------------------------------------------------------
  const primarySiteId = sites[0]?.id;
  const currentMonthKey = useMemo(() => getMonthKey(getTodayIsoDate()), []);

  const scopedSiteWorkforce = useMemo(
    () => filterWorkforceForSite(workforceData, activeSite.id, primarySiteId),
    [workforceData, activeSite.id, primarySiteId]
  );

  const siteWorkers = scopedSiteWorkforce.workers;

  const allAttendanceMonthKeys = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    for (const rec of Object.values(scopedSiteWorkforce.attendance)) {
      if (rec.date && rec.date.length >= 7) set.add(rec.date.slice(0, 7));
    }
    for (const adv of scopedSiteWorkforce.advances) {
      if (adv.date && adv.date.length >= 7) set.add(adv.date.slice(0, 7));
    }
    for (const st of scopedSiteWorkforce.settlements) {
      if (st.monthKey) set.add(st.monthKey);
    }
    return Array.from(set).sort();
  }, [scopedSiteWorkforce, currentMonthKey]);

  const manpowerRows = useMemo(() => {
    const monthList =
      manpowerScope === 'MONTH' ? [currentMonthKey] : allAttendanceMonthKeys;

    return siteWorkers.map((worker) => {
      let effectiveDays = 0;
      let totalOtHours = 0;
      let grossEarned = 0;
      let totalAdvance = 0;
      let alreadyPaid = 0;
      let netPayable = 0;

      for (const mk of monthList) {
        const sum = computeWorkerMonthlySummary(
          worker,
          mk,
          scopedSiteWorkforce.attendance,
          scopedSiteWorkforce.advances,
          scopedSiteWorkforce.settlements
        );
        effectiveDays += sum.effectiveDays;
        totalOtHours += sum.totalOtHours;
        grossEarned += sum.grossEarned;
        totalAdvance += sum.totalAdvance;
        alreadyPaid += sum.alreadyPaid;
        netPayable += sum.netPayable;
      }

      return {
        worker,
        effectiveDays,
        totalOtHours,
        grossEarned,
        totalAdvance,
        alreadyPaid,
        netPayable,
      };
    });
  }, [
    siteWorkers,
    manpowerScope,
    currentMonthKey,
    allAttendanceMonthKeys,
    scopedSiteWorkforce,
  ]);

  const manpowerTotals = useMemo(() => {
    let grossEarned = 0;
    let totalAdvance = 0;
    let alreadyPaid = 0;
    let netPayable = 0;
    let effectiveDays = 0;
    let totalOtHours = 0;

    for (const r of manpowerRows) {
      grossEarned += r.grossEarned;
      totalAdvance += r.totalAdvance;
      alreadyPaid += r.alreadyPaid;
      netPayable += r.netPayable;
      effectiveDays += r.effectiveDays;
      totalOtHours += r.totalOtHours;
    }

    // All-time total manpower cost for Hero KPI (always consistent regardless of sub-tab filter)
    let allTimeCost = 0;
    let allTimeAdvances = 0;
    for (const worker of siteWorkers) {
      for (const mk of allAttendanceMonthKeys) {
        const s = computeWorkerMonthlySummary(
          worker,
          mk,
          scopedSiteWorkforce.attendance,
          scopedSiteWorkforce.advances,
          scopedSiteWorkforce.settlements
        );
        allTimeCost += s.grossEarned;
        allTimeAdvances += s.totalAdvance;
      }
    }

    return {
      workerCount: siteWorkers.length,
      activeWorkerCount: siteWorkers.filter((w) => w.active).length,
      effectiveDays,
      totalOtHours,
      grossEarned,
      totalAdvance,
      alreadyPaid,
      netPayable,
      allTimeCost,
      allTimeAdvances,
    };
  }, [manpowerRows, siteWorkers, allAttendanceMonthKeys, scopedSiteWorkforce]);

  // -------------------------------------------------------------------------
  // 3. LIVE SITE EXPENSES METRICS FOR THIS SITE
  // -------------------------------------------------------------------------
  const siteExpenses = useMemo(() => {
    const activeNameLower = activeSite.name.trim().toLowerCase();
    return siteExpensesData.expenses
      .filter(
        (exp) =>
          exp.siteId === activeSite.id ||
          exp.siteName.trim().toLowerCase() === activeNameLower
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [siteExpensesData.expenses, activeSite.id, activeSite.name]);

  const expenseTotals = useMemo(() => {
    let total = 0;
    let paid = 0;
    let pending = 0;
    for (const exp of siteExpenses) {
      total += exp.amount;
      paid += getExpensePaidAmount(exp);
      pending += getExpensePendingAmount(exp);
    }
    return {
      count: siteExpenses.length,
      total,
      paid,
      pending,
      categories: computeCategoryBreakdown(siteExpenses),
    };
  }, [siteExpenses]);

  // -------------------------------------------------------------------------
  // 4. SITE NET CASHFLOW / MARGIN (KPI #4)
  // -------------------------------------------------------------------------
  const siteCashflow = useMemo(() => {
    const billed = raBillTotals.netPayable;
    const manpowerCost = manpowerTotals.allTimeCost;
    const expensesCost = expenseTotals.total;
    const totalCost = manpowerCost + expensesCost;
    const netMargin = billed - totalCost;
    const denom = Math.max(billed, totalCost, 1);
    const manpowerPct = Math.min(100, (manpowerCost / denom) * 100);
    const expensePct = Math.min(100 - manpowerPct, (expensesCost / denom) * 100);
    const marginPct = netMargin > 0 ? Math.max(0, 100 - manpowerPct - expensePct) : 0;

    return {
      billed,
      manpowerCost,
      expensesCost,
      totalCost,
      netMargin,
      manpowerPct,
      expensePct,
      marginPct,
    };
  }, [raBillTotals.netPayable, manpowerTotals.allTimeCost, expenseTotals.total]);

  // -------------------------------------------------------------------------
  // HANDLERS
  // -------------------------------------------------------------------------
  const handleDownloadSiteProfilePdf = () => {
    try {
      const filename = exportSiteProfileExecutivePdf({
        site: activeSite,
        contractorName: contractorSettings?.contractorName || 'SS Construction',
        contractorGstin: contractorSettings?.contractorGstin || '-',
        signatory: contractorSettings?.signatory || 'Ashok Chavan',
        raBills: activeSiteBills,
        expenses: siteExpenses,
        manpowerRows,
        manpowerAllTimeCost: manpowerTotals.allTimeCost,
        photos: sitePhotos,
        itrs: siteItrs,
        drawings: siteDrawings,
        totalVaultBytes: vaultSummary.totalBytes,
      });
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate Site Profile Executive PDF.',
        'error'
      );
    }
  };

  const handleCoverPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressReceiptImageToDataUrl(file, 1100, 0.78);
      updateSite(activeSite.id, { coverPhotoDataUrl: dataUrl });
      onNotify(`Updated cover photo for ${activeSite.name}`);
    } catch {
      onNotify('Could not process selected cover photo.', 'error');
    }
  };

  const handleSaveInlineInfo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!infoForm.name.trim()) {
      onNotify('Site Name cannot be empty.', 'error');
      return;
    }
    updateSite(activeSite.id, {
      name: infoForm.name.trim(),
      code: infoForm.code.trim().toUpperCase() || activeSite.code,
      address: infoForm.address.trim(),
      clientName: infoForm.clientName.trim(),
      clientGstin: infoForm.clientGstin.trim() || undefined,
      workOrderNo: infoForm.workOrderNo.trim(),
      workOrderValue: Math.max(0, Number(infoForm.workOrderValue) || 0),
      workDescription: infoForm.workDescription.trim(),
      siteEngineer: infoForm.siteEngineer.trim(),
      startDate: infoForm.startDate || activeSite.startDate,
      expectedEndDate: infoForm.expectedEndDate || undefined,
      status: infoForm.status,
      notes: infoForm.notes.trim() || undefined,
    });
    onNotify(`Saved site profile changes for "${infoForm.name.trim()}"`);
  };

  const handleConfirmDeleteSite = async () => {
    const targetId = activeSite.id;
    const targetName = activeSite.name;
    const res = deleteSite(targetId);
    setConfirmDeleteSiteId(null);
    if (!res.ok) {
      onNotify(res.reason || 'Could not delete site.', 'error');
      return;
    }
    try {
      await deleteAllVaultItemsForSite(targetId);
    } catch {
      // Non-fatal cleanup error
    }
    onNotify(`Deleted site "${targetName}" and cleaned up its offline vault`);
  };

  const handleConfirmDeleteBill = (bill: SavedRaBill) => {
    const res = deleteBill(bill.id);
    setConfirmDeleteBillId(null);
    if (!res.ok) {
      onNotify(res.reason || 'Could not delete bill.', 'error');
      return;
    }
    onNotify(`Removed ${bill.billNumber} from ${activeSite.name}`);
  };

  const handleAssignWorkerSite = (workerId: string, nextSiteId: string) => {
    onWorkforceDataChange((prev) => ({
      ...prev,
      workers: prev.workers.map((w) =>
        w.id === workerId
          ? { ...w, primarySiteId: nextSiteId, siteId: nextSiteId }
          : w
      ),
    }));
    const targetSite = sites.find((s) => s.id === nextSiteId);
    onNotify(
      targetSite
        ? `Assigned worker to ${targetSite.name} (${targetSite.code})`
        : 'Updated worker site assignment'
    );
  };

  const handleSaveQuickExpense = (expense: SiteExpense, isEdit: boolean) => {
    const stamped: SiteExpense = {
      ...expense,
      siteId: activeSite.id,
      siteName: activeSite.name,
    };
    onSiteExpensesDataChange((prev) => ({
      ...prev,
      expenses: isEdit
        ? prev.expenses.map((e) => (e.id === stamped.id ? stamped : e))
        : [stamped, ...prev.expenses],
    }));
    onNotify(
      `Added "${stamped.title}" (₹${formatIndianMoney(stamped.amount)}) to ${activeSite.name}`
    );
  };

  const activeStatus = getSiteStatusBadge(activeSite.status);

  const vendorSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const v of vendors) {
      if (v.name.trim()) set.add(v.name.trim());
    }
    for (const exp of siteExpensesData.expenses) {
      if (exp.vendorName.trim()) set.add(exp.vendorName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [vendors, siteExpensesData.expenses]);

  const inputClass =
    'mt-1.5 h-10 w-full rounded-xl border border-black/[0.09] bg-black/[0.03] px-3.5 text-xs text-[#121614] placeholder:text-[#5F6964]/70 focus:border-[#121614] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-[#F3F5F4] dark:focus:border-white/40 dark:focus:bg-[#131816]';

  // Wireframe telemetry ratios
  const woProgressPct =
    activeSite.workOrderValue > 0
      ? Math.min(100, Math.max(0, (raBillTotals.netPayable / activeSite.workOrderValue) * 100))
      : raBillTotals.netPayable > 0
      ? 62
      : 0;
  const udhaarRatioPct =
    expenseTotals.total > 0
      ? Math.min(100, (expenseTotals.pending / expenseTotals.total) * 100)
      : 0;
  const hasHighUdhaar = expenseTotals.pending > 25000 || udhaarRatioPct >= 45;
  const footprintStatus: 'active' | 'pending' | 'alert' =
    siteCashflow.netMargin < 0
      ? 'alert'
      : hasHighUdhaar || activeSite.status === 'ON_HOLD'
      ? 'pending'
      : 'active';

  const tabs: Array<{
    id: SiteProfileTabId;
    label: string;
    icon: typeof Info;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Site Info & Overview', icon: Info },
    { id: 'ra_bills', label: 'RA Bills', icon: FileSpreadsheet, badge: activeSiteBills.length },
    { id: 'manpower', label: 'Manpower & Payroll', icon: Users, badge: siteWorkers.length },
    { id: 'expenses', label: 'Site Expenses', icon: Receipt, badge: siteExpenses.length },
    { id: 'photos', label: 'Photos', icon: Camera, badge: vaultSummary.photoCount },
    { id: 'itr', label: 'ITR Vault', icon: FileText, badge: vaultSummary.itrCount },
    { id: 'drawings', label: 'Drawings', icon: Layers, badge: vaultSummary.drawingCount },
  ];

  return (
    <main
      className="mx-auto max-w-[1680px] space-y-6 px-4 pt-5 pb-24 sm:px-6"
      data-testid="site-profile-page"
    >
      {/* 1. COMPACT MULTI-SITE PORTFOLIO STRIP */}
      <section className="ron-glass-card px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
              Sites ({sites.length})
            </span>
            {sites.map((site) => {
              const isSelected = site.id === activeSite.id;
              const badge = getSiteStatusBadge(site.status);
              const countBills = siteBills.filter((b) => b.siteId === site.id).length;
              return (
                <button
                  key={site.id}
                  type="button"
                  data-testid={`site-chip-${site.code}`}
                  onClick={() => {
                    if (!isSelected) {
                      setActiveSiteId(site.id);
                      onNotify(`Switched active site to ${site.name} (${site.code})`);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all active:scale-[0.97] ${
                    isSelected
                      ? 'bg-[#121614] text-white shadow-[0_6px_18px_rgba(18,22,20,0.22)] dark:bg-white dark:text-[#050706] dark:shadow-[0_6px_18px_rgba(255,255,255,0.14)]'
                      : 'border border-black/[0.08] bg-black/[0.03] text-[#121614] hover:bg-black/[0.07] dark:border-white/[0.11] dark:bg-white/[0.05] dark:text-[#E6ECE9] dark:hover:bg-white/[0.11]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                  <span>{site.name}</span>
                  <span
                    className={`font-mono text-[10px] tabular-nums ${
                      isSelected
                        ? 'text-white/75 dark:text-[#050706]/65'
                        : 'text-[#5F6964] dark:text-[#8B9490]'
                    }`}
                  >
                    {countBills}B
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="hub-add-site-btn"
            onClick={onOpenAddSite}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#121614] px-4 text-xs font-medium text-white shadow-sm transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E6ECE9] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add New Site</span>
          </button>
        </div>
      </section>

      {/* 2. RONDESIGNLAB 2-COLUMN HERO TELEMETRY CARD */}
      <section className="ron-glass-card relative overflow-hidden p-6 sm:p-7">
        {(activeSite.coverPhotoDataUrl || customPhotoUrl) && (
          <SitePhotoBackdrop
            variant="billing"
            customPhotoUrl={activeSite.coverPhotoDataUrl || customPhotoUrl}
            className="rounded-[28px] opacity-35 dark:opacity-25"
          />
        )}

        <div className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* Left Column: Site Identity, Copyable Codes, Status Pill & Telemetry KV Rows */}
          <div className="flex flex-col justify-between lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className={activeStatus.pillClass}>
                  <span className={`h-1.5 w-1.5 rounded-full ${activeStatus.dot}`} />
                  <span>{activeStatus.label}</span>
                </span>
                <TelemetryStatusDot
                  label={`WO ${woProgressPct.toFixed(0)}% CERTIFIED`}
                  tone={hasHighUdhaar ? 'amber' : 'emerald'}
                  variant="signal"
                />
              </div>

              <h1
                data-testid="active-site-profile-name"
                className="ron-heading mt-3 text-3xl font-light tracking-[-0.025em] text-[#121614] dark:text-[#F3F5F4] sm:text-[36px] sm:leading-[1.12]"
              >
                {activeSite.name}
              </h1>

              {/* Monospace Copyable Site Code & WO No. */}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopyText('code', activeSite.code)}
                  title={`Copy site code ${activeSite.code}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-black/[0.04] px-2.5 py-1 font-mono text-[11px] text-[#121614] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#E6ECE9] dark:hover:bg-white/[0.12]"
                >
                  <span>{activeSite.code}</span>
                  {copiedToken === 'code' ? (
                    <Check className="h-3 w-3 text-[#0F6B48] dark:text-[#34D399]" />
                  ) : (
                    <Copy className="h-3 w-3 opacity-65" />
                  )}
                </button>

                {activeSite.workOrderNo && (
                  <button
                    type="button"
                    onClick={() => handleCopyText('wo', activeSite.workOrderNo)}
                    title={`Copy Work Order ${activeSite.workOrderNo}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-black/[0.04] px-2.5 py-1 font-mono text-[11px] text-[#5F6964] transition-colors hover:bg-black/[0.08] hover:text-[#121614] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#A1AAA5] dark:hover:bg-white/[0.12] dark:hover:text-white"
                  >
                    <span>WO {activeSite.workOrderNo}</span>
                    {copiedToken === 'wo' ? (
                      <Check className="h-3 w-3 text-[#0F6B48] dark:text-[#34D399]" />
                    ) : (
                      <Copy className="h-3 w-3 opacity-65" />
                    )}
                  </button>
                )}
              </div>

              {/* Clean Key-Value Telemetry Rows */}
              <div className="mt-5 border-t border-black/[0.06] pt-1 dark:border-white/[0.08]">
                <div className="ron-kv-row">
                  <span className="ron-kv-label inline-flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 opacity-70" />
                    Client
                  </span>
                  <span className="ron-kv-value truncate max-w-[68%]">{activeSite.clientName}</span>
                </div>
                <div className="ron-kv-row">
                  <span className="ron-kv-label">Work Order Value</span>
                  <span className="ron-kv-value font-mono">
                    ₹{formatIndianMoney(activeSite.workOrderValue)}
                  </span>
                </div>
                <div className="ron-kv-row">
                  <span className="ron-kv-label">Site Engineer</span>
                  <span className="ron-kv-value">{activeSite.siteEngineer || 'Unassigned'}</span>
                </div>
                <div className="ron-kv-row" data-testid="vault-storage-indicator">
                  <span className="ron-kv-label inline-flex items-center gap-1.5">
                    <HardDrive className="h-3.5 w-3.5 opacity-70" />
                    Offline Vault Storage
                  </span>
                  <span className="ron-kv-value font-mono text-[13px]">
                    {vaultLoading ? '...' : formatBytesHuman(vaultSummary.totalBytes)} offline
                    {vaultSummary.totalFiles > 0 ? ` · ${vaultSummary.totalFiles} files` : ''}
                  </span>
                </div>
              </div>
            </div>

            {/* Cleanly Accessible Site Action Toolbar */}
            <div className="mt-5 flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => coverFileRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-black/[0.04] px-3.5 text-xs font-medium text-[#121614] backdrop-blur-xl transition-all hover:bg-black/[0.08] active:scale-[0.97] dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-[#F3F5F4] dark:hover:bg-white/[0.14]"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Upload Cover Photo</span>
              </button>
              <input
                ref={coverFileRef}
                type="file"
                accept="image/*"
                onChange={handleCoverPhotoUpload}
                className="hidden"
              />

              <button
                type="button"
                data-testid="edit-active-site-btn"
                onClick={() => onEditSite(activeSite)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-black/[0.04] px-3.5 text-xs font-medium text-[#121614] backdrop-blur-xl transition-all hover:bg-black/[0.08] active:scale-[0.97] dark:border-white/[0.14] dark:bg-white/[0.07] dark:text-[#F3F5F4] dark:hover:bg-white/[0.14]"
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>Edit Site Info</span>
              </button>

              {confirmDeleteSiteId === activeSite.id ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[#C82829]/35 bg-[#C82829]/12 px-2.5 py-1 dark:border-[#FB7185]/40 dark:bg-[#FB7185]/15">
                  <button
                    type="button"
                    onClick={handleConfirmDeleteSite}
                    className="rounded-full bg-[#C82829] px-2.5 py-1 text-[11px] font-medium text-white dark:bg-[#FB7185] dark:text-[#050706]"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteSiteId(null)}
                    className="px-2 py-1 text-[11px] font-medium text-[#121614] dark:text-[#F3F5F4]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={sites.length <= 1}
                  title={
                    sites.length <= 1
                      ? 'Cannot delete the last remaining site'
                      : `Delete ${activeSite.name}`
                  }
                  onClick={() => setConfirmDeleteSiteId(activeSite.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#C82829]/25 bg-[#C82829]/[0.07] px-3.5 text-xs font-medium text-[#B42324] transition-all hover:bg-[#C82829]/[0.14] disabled:cursor-not-allowed disabled:opacity-40 dark:border-[#FB7185]/28 dark:bg-[#FB7185]/10 dark:text-[#FDA4AF]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete Site</span>
                </button>
              )}
            </div>
          </div>

          {/* Right Column: Embedded TowerElevationWireframe + SiteFootprintGrid + Download Site PDF Pill */}
          <div className="relative flex flex-col justify-between overflow-hidden rounded-[22px] border border-black/[0.07] bg-black/[0.025] p-4 dark:border-white/[0.09] dark:bg-black/35 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.09em] text-[#5F6964] dark:text-[#8B9490]">
                ELEVATION TELEMETRY · {activeSite.code}
              </span>
              <span
                className={
                  hasHighUdhaar ? 'ron-pill-amber' : 'ron-pill-emerald'
                }
              >
                {woProgressPct.toFixed(0)}% Billed
              </span>
            </div>

            <div className="my-2 grid grid-cols-1 items-center gap-3 sm:grid-cols-12">
              <div className="sm:col-span-7">
                <TowerElevationWireframe
                  certifiedPercent={woProgressPct}
                  pendingPercent={hasHighUdhaar ? Math.max(18, udhaarRatioPct) : 14}
                  alertFlag={siteCashflow.netMargin < 0}
                  className="max-h-[196px]"
                />
              </div>
              <div className="rounded-[18px] border border-black/[0.06] bg-white/55 p-2.5 dark:border-white/[0.08] dark:bg-white/[0.03] sm:col-span-5">
                <SiteFootprintGrid
                  status={footprintStatus}
                  label={activeSite.code}
                  className="max-h-[118px]"
                />
                {activeSite.address && (
                  <p className="mt-1.5 flex items-start gap-1 text-[10.5px] leading-snug text-[#5F6964] dark:text-[#98A29D]">
                    <MapPin className="mt-0.5 h-3 w-3 shrink-0 opacity-75" />
                    <span className="line-clamp-2">{activeSite.address}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Bottom-right Floating Glass Pill: Download Site PDF ↗ */}
            <div className="mt-2 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
              <span className="font-mono text-[10.5px] tabular-nums text-[#5F6964] dark:text-[#8B9490]">
                {raBillTotals.count} RA · {manpowerTotals.workerCount} Staff · {expenseTotals.count} Vch
              </span>
              <button
                type="button"
                data-testid="download-site-profile-pdf-btn"
                onClick={handleDownloadSiteProfilePdf}
                title={`Download ${activeSite.name} Executive Site Profile Report (A4 Portrait PDF)`}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#121614] px-4 text-xs font-medium text-white shadow-[0_8px_22px_rgba(18,22,20,0.22)] transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E6ECE9] whitespace-nowrap"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Download Site PDF</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. TOP 4 CROSS-MODULE FINANCIAL TELEMETRY CARDS */}
      <section
        data-testid="site-profile-kpi-grid"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Total RA Billed */}
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5F6964] dark:text-[#8B9490]">
                Total RA Billed
              </span>
              <span className="ron-pill-emerald">
                {raBillTotals.count} {raBillTotals.count === 1 ? 'Bill' : 'Bills'}
              </span>
            </div>
            <div className="ron-heading mt-3 text-[26px] font-light tracking-[-0.02em] tabular-nums text-[#121614] dark:text-[#F3F5F4]">
              ₹{formatIndianMoney(raBillTotals.netPayable)}
            </div>
            <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#5F6964] dark:text-[#8B9490]">
              Recd ₹{formatIndianMoney(raBillTotals.received)} · Bal ₹
              {formatIndianMoney(raBillTotals.balanceDue)}
            </div>
          </div>
          <div className="mt-4 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#17805A] dark:bg-[#34D399]"
              style={{ width: `${Math.min(100, woProgressPct).toFixed(1)}%` }}
            />
          </div>
        </div>

        {/* KPI 2: Manpower Cost */}
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5F6964] dark:text-[#8B9490]">
                Manpower Cost
              </span>
              <span className="ron-pill-neutral">
                {manpowerTotals.workerCount}{' '}
                {manpowerTotals.workerCount === 1 ? 'Worker' : 'Workers'}
              </span>
            </div>
            <div className="ron-heading mt-3 text-[26px] font-light tracking-[-0.02em] tabular-nums text-[#121614] dark:text-[#F3F5F4]">
              ₹{formatIndianMoney(manpowerTotals.allTimeCost)}
            </div>
            <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#5F6964] dark:text-[#8B9490]">
              Advances ₹{formatIndianMoney(manpowerTotals.allTimeAdvances)} ·{' '}
              {manpowerTotals.activeWorkerCount} active
            </div>
          </div>
          <div className="mt-4 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#121614]/70 dark:bg-white/65"
              style={{ width: `${Math.min(100, siteCashflow.manpowerPct).toFixed(1)}%` }}
            />
          </div>
        </div>

        {/* KPI 3: Site Expenses */}
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5F6964] dark:text-[#8B9490]">
                Site Expenses
              </span>
              <span className={expenseTotals.pending > 0 ? 'ron-pill-amber' : 'ron-pill-emerald'}>
                {expenseTotals.count} Vouchers
              </span>
            </div>
            <div className="ron-heading mt-3 text-[26px] font-light tracking-[-0.02em] tabular-nums text-[#121614] dark:text-[#F3F5F4]">
              ₹{formatIndianMoney(expenseTotals.total)}
            </div>
            <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#5F6964] dark:text-[#8B9490]">
              Paid ₹{formatIndianMoney(expenseTotals.paid)} · Udhaar ₹
              {formatIndianMoney(expenseTotals.pending)}
            </div>
          </div>
          <div className="mt-4 h-[2px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-[#B45309] dark:bg-[#FBBF24]"
              style={{
                width: `${
                  expenseTotals.total > 0
                    ? Math.min(100, (expenseTotals.paid / expenseTotals.total) * 100).toFixed(1)
                    : '0'
                }%`,
              }}
            />
          </div>
        </div>

        {/* KPI 4: Net Site Margin */}
        <div className="ron-glass-card flex flex-col justify-between p-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#5F6964] dark:text-[#8B9490]">
                Net Site Margin
              </span>
              <span
                className={
                  siteCashflow.netMargin >= 0 ? 'ron-pill-emerald' : 'ron-pill-crimson'
                }
              >
                {siteCashflow.netMargin >= 0 ? 'Surplus' : 'Deficit'}
              </span>
            </div>
            <div
              className={`ron-heading mt-3 text-[26px] font-light tracking-[-0.02em] tabular-nums ${
                siteCashflow.netMargin >= 0
                  ? 'text-[#0F6B48] dark:text-[#6EE7B7]'
                  : 'text-[#B42324] dark:text-[#FDA4AF]'
              }`}
            >
              {siteCashflow.netMargin < 0 ? '-' : ''}₹
              {formatIndianMoney(Math.abs(siteCashflow.netMargin))}
            </div>
            <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#5F6964] dark:text-[#8B9490]">
              Billed − Payroll − Expenses
            </div>
          </div>
          {/* Faint bottom proportion hairline */}
          <div className="mt-4 flex h-[2px] w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              title={`Manpower: ₹${formatIndianMoney(siteCashflow.manpowerCost)}`}
              className="h-full bg-[#121614]/70 dark:bg-white/75"
              style={{ width: `${siteCashflow.manpowerPct.toFixed(1)}%` }}
            />
            <div
              title={`Expenses: ₹${formatIndianMoney(siteCashflow.expensesCost)}`}
              className="h-full bg-[#B45309] dark:bg-[#FBBF24]"
              style={{ width: `${siteCashflow.expensePct.toFixed(1)}%` }}
            />
            <div
              title={`Margin: ₹${formatIndianMoney(siteCashflow.netMargin)}`}
              className="h-full bg-[#17805A] dark:bg-[#34D399]"
              style={{ width: `${siteCashflow.marginPct.toFixed(1)}%` }}
            />
          </div>
        </div>
      </section>

      {/* 4. FROSTED-GLASS SEGMENTED 7-TAB CAPSULE */}
      <nav
        role="tablist"
        aria-label="Master Site Profile sections"
        className="ron-glass-card flex flex-wrap items-center gap-1.5 rounded-[24px] p-1.5"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`site-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-all active:scale-[0.97] whitespace-nowrap ${
                isActive
                  ? 'bg-[#121614] text-white shadow-[0_6px_18px_rgba(18,22,20,0.22)] dark:bg-white dark:text-[#050706] dark:shadow-[0_6px_18px_rgba(255,255,255,0.16)]'
                  : 'text-[#5F6964] hover:bg-black/[0.05] hover:text-[#121614] dark:text-[#98A29D] dark:hover:bg-white/[0.08] dark:hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white dark:bg-[#050706]/12 dark:text-[#050706]'
                      : 'bg-black/[0.06] text-[#5F6964] dark:bg-white/[0.08] dark:text-[#98A29D]'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* ==================================================================== */}
      {/* TAB 1: SITE INFO & OVERVIEW (INLINE EDIT + QUICK JUMP CARDS)         */}
      {/* ==================================================================== */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12" data-testid="site-overview-panel">
          {/* Left 8 cols: Full Inline-Editable Site Profile Form */}
          <form
            onSubmit={handleSaveInlineInfo}
            className="ron-glass-card space-y-5 p-6 xl:col-span-8"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] pb-4 dark:border-white/[0.08]">
              <div>
                <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
                  Master Contract Metadata
                </p>
                <h2 className="mt-0.5 text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Site Info &amp; Work Order Settings
                </h2>
              </div>
              <button
                type="submit"
                data-testid="inline-save-site-btn"
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save Changes</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Site / Project Name
                </label>
                <input
                  type="text"
                  aria-label="Inline Site Name"
                  value={infoForm.name}
                  onChange={(e) => setInfoForm((f) => ({ ...f, name: e.target.value }))}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Short Code
                </label>
                <input
                  type="text"
                  aria-label="Inline Site Code"
                  value={infoForm.code}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))
                  }
                  className={`${inputClass} font-mono uppercase`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Client / Buyer Name
                </label>
                <input
                  type="text"
                  value={infoForm.clientName}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, clientName: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Client GSTIN
                </label>
                <input
                  type="text"
                  value={infoForm.clientGstin}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, clientGstin: e.target.value }))
                  }
                  className={`${inputClass} font-mono uppercase`}
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                Site Address / Location
              </label>
              <input
                type="text"
                value={infoForm.address}
                onChange={(e) => setInfoForm((f) => ({ ...f, address: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Work Order No.
                </label>
                <input
                  type="text"
                  value={infoForm.workOrderNo}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, workOrderNo: e.target.value }))
                  }
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Work Order Value (₹)
                </label>
                <div className="mt-1.5">
                  <WheelNumberInput
                    ariaLabel="Work Order Value"
                    value={infoForm.workOrderValue}
                    min={0}
                    step={50000}
                    onChange={(v) => setInfoForm((f) => ({ ...f, workOrderValue: v }))}
                    className="h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Site Status
                </label>
                <select
                  aria-label="Site Status"
                  value={infoForm.status}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, status: e.target.value as SiteStatus }))
                  }
                  className={inputClass}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="ON_HOLD">On Hold</option>
                  <option value="COMPLETED">Completed</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                Work Description / Scope
              </label>
              <input
                type="text"
                value={infoForm.workDescription}
                onChange={(e) =>
                  setInfoForm((f) => ({ ...f, workDescription: e.target.value }))
                }
                className={inputClass}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Site Engineer / In-Charge
                </label>
                <input
                  type="text"
                  value={infoForm.siteEngineer}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, siteEngineer: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Start Date
                </label>
                <input
                  type="date"
                  value={infoForm.startDate}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, startDate: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                  Target Completion
                </label>
                <input
                  type="date"
                  value={infoForm.expectedEndDate}
                  onChange={(e) =>
                    setInfoForm((f) => ({ ...f, expectedEndDate: e.target.value }))
                  }
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]">
                Site Notes &amp; Handover Terms
              </label>
              <textarea
                rows={2}
                value={infoForm.notes}
                onChange={(e) => setInfoForm((f) => ({ ...f, notes: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] p-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
              />
            </div>
          </form>

          {/* Right 4 cols: Site Activity Quick Cards */}
          <div className="space-y-4 xl:col-span-4">
            <div className="ron-glass-card p-5">
              <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
                Site Activity Quick Links
              </p>
              <div className="mt-3.5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => onNavigateModule('billing')}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-black/[0.02] p-3.5 text-left transition-all hover:border-black/[0.18] hover:bg-black/[0.04] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-white/[0.18]"
                >
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.09] dark:text-[#F5F5F7]">
                      <FileSpreadsheet className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        RA Billing &amp; BBS Workspace
                      </div>
                      <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                        {raBillTotals.count} saved {raBillTotals.count === 1 ? 'bill' : 'bills'} · ₹
                        {formatIndianMoney(raBillTotals.netPayable)}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-[#6E6E73] dark:text-[#86868B]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setViewAllSitesOverview(false);
                    onNavigateModule('workers');
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-black/[0.02] p-3.5 text-left transition-all hover:border-black/[0.18] hover:bg-black/[0.04] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-white/[0.18]"
                >
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.09] dark:text-[#F5F5F7]">
                      <Users className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        Daily Attendance &amp; Workers
                      </div>
                      <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                        {manpowerTotals.activeWorkerCount} active workers assigned to {activeSite.code}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-[#6E6E73] dark:text-[#86868B]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setViewAllSitesOverview(false);
                    onNavigateModule('site_expenses');
                  }}
                  className="flex w-full items-center justify-between gap-3 rounded-2xl border border-black/[0.07] bg-black/[0.02] p-3.5 text-left transition-all hover:border-black/[0.18] hover:bg-black/[0.04] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:border-white/[0.18]"
                >
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-black/[0.06] text-[#1D1D1F] dark:bg-white/[0.09] dark:text-[#F5F5F7]">
                      <Receipt className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        Site Expenses &amp; Udhaar Register
                      </div>
                      <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                        {expenseTotals.count} vouchers · ₹{formatIndianMoney(expenseTotals.pending)} pending
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-[#6E6E73] dark:text-[#86868B]" />
                </button>
              </div>
            </div>

            {/* Offline IndexedDB Vault Quick Summary Card */}
            <div className="ron-glass-card p-5">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
                  Offline IndexedDB Document Vault
                </p>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#121614] dark:text-[#F3F5F4]">
                  {formatBytesHuman(vaultSummary.totalBytes)}
                </span>
              </div>
              <div className="mt-3.5 grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('photos')}
                  className="rounded-2xl border border-black/[0.07] bg-black/[0.025] p-3 text-left transition-colors hover:bg-black/[0.06] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                >
                  <Camera className="h-4 w-4 text-[#6E6E73] dark:text-[#86868B]" />
                  <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {vaultSummary.photoCount}
                  </div>
                  <div className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">Photos</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('itr')}
                  className="rounded-2xl border border-black/[0.07] bg-black/[0.025] p-3 text-left transition-colors hover:bg-black/[0.06] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                >
                  <FileText className="h-4 w-4 text-[#6E6E73] dark:text-[#86868B]" />
                  <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {vaultSummary.itrCount}
                  </div>
                  <div className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">ITR PDFs</div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('drawings')}
                  className="rounded-2xl border border-black/[0.07] bg-black/[0.025] p-3 text-left transition-colors hover:bg-black/[0.06] dark:border-white/[0.08] dark:bg-white/[0.03] dark:hover:bg-white/[0.07]"
                >
                  <Layers className="h-4 w-4 text-[#6E6E73] dark:text-[#86868B]" />
                  <div className="mt-2 font-mono text-lg font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {vaultSummary.drawingCount}
                  </div>
                  <div className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">Drawings</div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: RA BILLS LEDGER (FULL TAX/GST/RET/TDS/RECEIVED/BALANCE)       */}
      {/* ==================================================================== */}
      {activeTab === 'ra_bills' && (
        <section
          data-testid="site-ra-bills-panel"
          className="ron-table-surface overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.07]">
            <div>
              <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
                Linked Running Account Bills · {activeSite.name}
              </p>
              <h3 className="ron-heading mt-0.5 text-lg font-light text-[#121614] dark:text-[#F3F5F4]">
                RA Bills Ledger ({activeSiteBills.length})
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="hub-create-next-ra-btn"
                onClick={() => onCreateNextBill('RA')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Create Next RA Bill (Carryover)</span>
              </button>
              <button
                type="button"
                data-testid="hub-create-final-bill-btn"
                onClick={() => onCreateNextBill('FINAL')}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-black/[0.03] px-3.5 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                <span>Final Bill</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1160px] text-left text-xs">
              <thead className="border-b border-black/[0.06] bg-[#F5F5F7] text-[10px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#161618] dark:text-[#86868B]">
                <tr>
                  <th className="px-5 py-3.5">Bill No. / Type</th>
                  <th className="px-3 py-3.5">Date &amp; Invoice</th>
                  <th className="px-3 py-3.5 text-right">Taxable</th>
                  <th className="px-3 py-3.5 text-right">GST</th>
                  <th className="px-3 py-3.5 text-right">Retention</th>
                  <th className="px-3 py-3.5 text-right">TDS</th>
                  <th className="px-3 py-3.5 text-right">Net Payable</th>
                  <th className="px-3 py-3.5">Status</th>
                  <th className="px-3 py-3.5 text-right">Received (₹)</th>
                  <th className="px-3 py-3.5 text-right">Balance Due</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {activeSiteBills.map((bill) => {
                  const isCurrent = bill.id === activeBillId;
                  const balance = Math.max(
                    0,
                    bill.cachedTotals.netPayable - (bill.receivedAmount || 0)
                  );
                  return (
                    <tr
                      key={bill.id}
                      data-testid={`site-bill-row-${bill.billNumber}`}
                      className={
                        isCurrent
                          ? 'bg-black/[0.025] dark:bg-white/[0.04]'
                          : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.025]'
                      }
                    >
                      <td className="px-5 py-3.5 align-middle whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {bill.billNumber}
                          </span>
                          <span className="rounded-full border border-black/[0.08] bg-black/[0.04] px-2 py-0.5 text-[9.5px] font-semibold uppercase text-[#6E6E73] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#A1A1A6]">
                            {bill.billType}
                          </span>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#1D1D1F] px-2 py-0.5 text-[9.5px] font-semibold text-white dark:bg-white dark:text-black">
                              <CheckCircle2 className="h-2.5 w-2.5" />
                              Loaded
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3.5 align-middle font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
                        <div>{bill.billDate}</div>
                        <div className="text-[10px] opacity-80">{bill.invoiceNo}</div>
                      </td>
                      <td className="px-3 py-3.5 align-middle text-right font-mono tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        ₹{formatIndianMoney(bill.cachedTotals.grossTaxable)}
                      </td>
                      <td className="px-3 py-3.5 align-middle text-right font-mono tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                        ₹{formatIndianMoney(bill.cachedTotals.gstAmount)}
                      </td>
                      <td className="px-3 py-3.5 align-middle text-right font-mono tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                        {bill.cachedTotals.retentionAmount > 0
                          ? `-₹${formatIndianMoney(bill.cachedTotals.retentionAmount)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-3.5 align-middle text-right font-mono tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                        {bill.cachedTotals.tdsAmount > 0
                          ? `-₹${formatIndianMoney(bill.cachedTotals.tdsAmount)}`
                          : '—'}
                      </td>
                      <td className="px-3 py-3.5 align-middle text-right font-mono font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        ₹{formatIndianMoney(bill.cachedTotals.netPayable)}
                      </td>
                      <td className="px-3 py-3.5 align-middle">
                        <select
                          aria-label={`Status for ${bill.billNumber}`}
                          value={bill.status}
                          onChange={(e) =>
                            updateBillMeta(bill.id, {
                              status: e.target.value as RaBillStatus,
                            })
                          }
                          className={`h-8 rounded-full border px-2.5 text-[11px] font-semibold focus:outline-none dark:bg-[#141416] ${getBillStatusClasses(
                            bill.status
                          )}`}
                        >
                          <option value="DRAFT">Draft</option>
                          <option value="SUBMITTED">Submitted</option>
                          <option value="CERTIFIED">Certified</option>
                          <option value="PAID">Paid</option>
                        </select>
                      </td>
                      <td className="px-3 py-3.5 align-middle text-right">
                        <div className="ml-auto w-28">
                          <WheelNumberInput
                            ariaLabel={`Received amount for ${bill.billNumber}`}
                            value={bill.receivedAmount || 0}
                            min={0}
                            step={5000}
                            onChange={(val) =>
                              updateBillMeta(bill.id, {
                                receivedAmount: Math.max(0, val),
                              })
                            }
                            className="h-8 w-full rounded-xl border border-black/[0.08] bg-black/[0.025] px-2 text-right font-mono text-xs font-semibold tabular-nums text-[#146C2E] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#30D158] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3.5 align-middle text-right font-mono font-semibold tabular-nums">
                        <span
                          className={
                            balance > 0
                              ? 'text-[#B25E00] dark:text-[#FF9F0A]'
                              : 'text-[#146C2E] dark:text-[#30D158]'
                          }
                        >
                          ₹{formatIndianMoney(balance)}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 align-middle text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenBillInBilling(bill)}
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1D1D1F] px-3 text-[11px] font-semibold text-white hover:bg-black dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
                          >
                            <span>Open in RA Billing</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                          {confirmDeleteBillId === bill.id ? (
                            <div className="inline-flex items-center gap-1 rounded-full border border-[#FF453A]/35 bg-[#FF453A]/10 px-2 py-0.5">
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteBill(bill)}
                                className="text-[10.5px] font-semibold text-[#C62828] dark:text-[#FF453A]"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteBillId(null)}
                                className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={activeSiteBills.length <= 1}
                              aria-label={`Delete ${bill.billNumber}`}
                              onClick={() => setConfirmDeleteBillId(bill.id)}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] text-[#6E6E73] hover:border-[#FF453A]/40 hover:bg-[#FF453A]/10 hover:text-[#FF453A] disabled:opacity-35 dark:border-white/[0.1] dark:text-[#86868B]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-black/[0.08] bg-[#F5F5F7]/85 font-mono text-xs font-semibold tabular-nums dark:border-white/[0.1] dark:bg-[#161618]/90">
                <tr>
                  <td
                    colSpan={2}
                    className="px-5 py-3.5 font-sans text-xs uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                  >
                    Grand Total ({raBillTotals.count}{' '}
                    {raBillTotals.count === 1 ? 'Bill' : 'Bills'})
                  </td>
                  <td className="px-3 py-3.5 text-right text-[#1D1D1F] dark:text-[#F5F5F7]">
                    ₹{formatIndianMoney(raBillTotals.taxable)}
                  </td>
                  <td className="px-3 py-3.5 text-right text-[#6E6E73] dark:text-[#86868B]">
                    ₹{formatIndianMoney(raBillTotals.gst)}
                  </td>
                  <td className="px-3 py-3.5 text-right text-[#6E6E73] dark:text-[#86868B]">
                    {raBillTotals.retention > 0
                      ? `-₹${formatIndianMoney(raBillTotals.retention)}`
                      : '—'}
                  </td>
                  <td className="px-3 py-3.5 text-right text-[#6E6E73] dark:text-[#86868B]">
                    {raBillTotals.tds > 0 ? `-₹${formatIndianMoney(raBillTotals.tds)}` : '—'}
                  </td>
                  <td className="px-3 py-3.5 text-right text-[#0066CC] dark:text-[#0A84FF]">
                    ₹{formatIndianMoney(raBillTotals.netPayable)}
                  </td>
                  <td className="px-3 py-3.5" />
                  <td className="px-3 py-3.5 text-right text-[#146C2E] dark:text-[#30D158]">
                    ₹{formatIndianMoney(raBillTotals.received)}
                  </td>
                  <td className="px-3 py-3.5 text-right text-[#B25E00] dark:text-[#FF9F0A]">
                    ₹{formatIndianMoney(raBillTotals.balanceDue)}
                  </td>
                  <td className="px-5 py-3.5" />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* TAB 3: MANPOWER & PAYROLL (LIVE LINKED SITE WORKERS)                 */}
      {/* ==================================================================== */}
      {activeTab === 'manpower' && (
        <section
          data-testid="site-manpower-panel"
          className="ron-table-surface space-y-4 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.07]">
            <div>
              <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
                Assigned Site Workforce · {activeSite.name}
              </p>
              <h3 className="ron-heading mt-0.5 text-lg font-light text-[#121614] dark:text-[#F3F5F4]">
                Manpower &amp; Payroll Summary ({manpowerRows.length} workers)
              </h3>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-black/[0.07] bg-black/[0.04] p-0.5 text-[11px] font-semibold dark:border-white/[0.09] dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setManpowerScope('ALL_TIME')}
                  className={`rounded-full px-3 py-1 ${
                    manpowerScope === 'ALL_TIME'
                      ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                      : 'text-[#6E6E73] dark:text-[#86868B]'
                  }`}
                >
                  All-Time
                </button>
                <button
                  type="button"
                  onClick={() => setManpowerScope('MONTH')}
                  className={`rounded-full px-3 py-1 ${
                    manpowerScope === 'MONTH'
                      ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                      : 'text-[#6E6E73] dark:text-[#86868B]'
                  }`}
                >
                  {formatMonthLabel(currentMonthKey)}
                </button>
              </div>

              <button
                type="button"
                data-testid="site-profile-open-attendance-btn"
                onClick={() => {
                  setActiveSiteId(activeSite.id);
                  setViewAllSitesOverview(false);
                  onNavigateModule('workers');
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white hover:bg-black dark:bg-white dark:text-black"
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Open Daily Attendance (This Site)</span>
              </button>

              <button
                type="button"
                data-testid="site-profile-open-payroll-btn"
                onClick={() => {
                  setActiveSiteId(activeSite.id);
                  setViewAllSitesOverview(false);
                  onNavigateModule('payroll_dashboard');
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-black/[0.03] px-3.5 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                <span>Open Payment Dashboard (This Site)</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-xs">
              <thead className="border-b border-black/[0.06] bg-[#F5F5F7] text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#161618] dark:text-[#86868B]">
                <tr>
                  <th className="px-6 py-3.5">Worker &amp; Designation</th>
                  <th className="px-3.5 py-3.5">Rate</th>
                  <th className="px-3.5 py-3.5 text-right">Days Worked</th>
                  <th className="px-3.5 py-3.5 text-right">OT Hrs</th>
                  <th className="px-3.5 py-3.5 text-right">Earned (₹)</th>
                  <th className="px-3.5 py-3.5 text-right">Advances</th>
                  <th className="px-3.5 py-3.5 text-right">Paid</th>
                  <th className="px-3.5 py-3.5 text-right">Pending Payable</th>
                  <th className="px-6 py-3.5 text-right">Assigned Site</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {manpowerRows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-6 py-12 text-center text-[#6E6E73] dark:text-[#86868B]"
                    >
                      <Users className="mx-auto h-8 w-8 opacity-35" />
                      <p className="mt-2.5 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                        No workers assigned to {activeSite.name} yet
                      </p>
                      <p className="mt-1 text-xs">
                        Assign workers from another site below or add new workers in Daily Attendance.
                      </p>
                    </td>
                  </tr>
                ) : (
                  manpowerRows.map((row) => (
                    <tr
                      key={row.worker.id}
                      className="hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
                    >
                      <td className="px-6 py-3.5">
                        <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {row.worker.name}
                        </div>
                        <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                          {row.worker.designation} ·{' '}
                          {row.worker.payType === 'DAILY_WAGE' ? 'Daily Wage' : 'Monthly Staff'}
                        </div>
                      </td>
                      <td className="px-3.5 py-3.5 font-mono text-xs tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                        {row.worker.payType === 'DAILY_WAGE'
                          ? `₹${formatIndianMoney(row.worker.dailyWageRate)}/day`
                          : `₹${formatIndianMoney(row.worker.monthlySalary)}/mo`}
                      </td>
                      <td className="px-3.5 py-3.5 text-right font-mono tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        {row.effectiveDays.toFixed(1)}
                      </td>
                      <td className="px-3.5 py-3.5 text-right font-mono tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                        {row.totalOtHours.toFixed(1)}h
                      </td>
                      <td className="px-3.5 py-3.5 text-right font-mono font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                        ₹{formatIndianMoney(row.grossEarned)}
                      </td>
                      <td className="px-3.5 py-3.5 text-right font-mono tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
                        ₹{formatIndianMoney(row.totalAdvance)}
                      </td>
                      <td className="px-3.5 py-3.5 text-right font-mono tabular-nums text-[#146C2E] dark:text-[#30D158]">
                        ₹{formatIndianMoney(row.alreadyPaid)}
                      </td>
                      <td className="px-3.5 py-3.5 text-right font-mono font-semibold tabular-nums text-[#0066CC] dark:text-[#0A84FF]">
                        ₹{formatIndianMoney(row.netPayable)}
                      </td>
                      <td className="px-6 py-3.5 text-right">
                        <select
                          aria-label={`Assign site for ${row.worker.name}`}
                          value={getWorkerPrimarySiteId(row.worker, primarySiteId) || activeSite.id}
                          onChange={(e) =>
                            handleAssignWorkerSite(row.worker.id, e.target.value)
                          }
                          className="h-8 rounded-full border border-black/[0.08] bg-white px-2.5 text-[11px] font-medium text-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                        >
                          {sites.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.code} · {s.name}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              {manpowerRows.length > 0 && (
                <tfoot className="border-t border-black/[0.08] bg-[#F5F5F7]/85 font-mono text-xs font-semibold tabular-nums dark:border-white/[0.1] dark:bg-[#161618]/90">
                  <tr>
                    <td
                      colSpan={2}
                      className="px-6 py-3.5 font-sans text-xs uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
                    >
                      Site Manpower Total
                    </td>
                    <td className="px-3.5 py-3.5 text-right text-[#1D1D1F] dark:text-[#F5F5F7]">
                      {manpowerTotals.effectiveDays.toFixed(1)}
                    </td>
                    <td className="px-3.5 py-3.5 text-right text-[#6E6E73] dark:text-[#86868B]">
                      {manpowerTotals.totalOtHours.toFixed(1)}h
                    </td>
                    <td className="px-3.5 py-3.5 text-right text-[#1D1D1F] dark:text-[#F5F5F7]">
                      ₹{formatIndianMoney(manpowerTotals.grossEarned)}
                    </td>
                    <td className="px-3.5 py-3.5 text-right text-[#B25E00] dark:text-[#FF9F0A]">
                      ₹{formatIndianMoney(manpowerTotals.totalAdvance)}
                    </td>
                    <td className="px-3.5 py-3.5 text-right text-[#146C2E] dark:text-[#30D158]">
                      ₹{formatIndianMoney(manpowerTotals.alreadyPaid)}
                    </td>
                    <td className="px-3.5 py-3.5 text-right text-[#0066CC] dark:text-[#0A84FF]">
                      ₹{formatIndianMoney(manpowerTotals.netPayable)}
                    </td>
                    <td className="px-6 py-3.5" />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </section>
      )}

      {/* ==================================================================== */}
      {/* TAB 4: SITE EXPENSES (CATEGORY BREAKDOWN + RECENT VOUCHERS)          */}
      {/* ==================================================================== */}
      {activeTab === 'expenses' && (
        <div className="space-y-5" data-testid="site-expenses-panel">
          {/* Category Breakdown Strip */}
          <section className="ron-glass-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#5F6964] dark:text-[#8B9490]">
                  Linked Expense Summary · {activeSite.name}
                </p>
                <h3 className="ron-heading mt-0.5 text-lg font-light text-[#121614] dark:text-[#F3F5F4]">
                  Category Spend Breakdown ({expenseTotals.count} vouchers)
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="profile-add-expense-btn"
                  onClick={() => setQuickAddExpenseOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white hover:bg-black dark:bg-white dark:text-black"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Expense for This Site</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewAllSitesOverview(false);
                    onNavigateModule('site_expenses');
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-black/[0.03] px-3.5 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.14] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
                >
                  <span>Open Full Expenses Register (This Site)</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {expenseTotals.categories.length > 0 && (
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {expenseTotals.categories.slice(0, 5).map((cat) => (
                  <div
                    key={cat.category}
                    className="rounded-2xl border border-black/[0.06] bg-black/[0.02] p-3 dark:border-white/[0.08] dark:bg-white/[0.03]"
                  >
                    <div className="truncate text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                      {cat.category}
                    </div>
                    <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                      ₹{formatIndianMoney(cat.total)}
                    </div>
                    <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                      <div
                        className="h-full rounded-full bg-[#1D1D1F] dark:bg-white"
                        style={{ width: `${Math.min(100, cat.percent).toFixed(1)}%` }}
                      />
                    </div>
                    <div className="mt-1 font-mono text-[10px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                      {cat.percent.toFixed(1)}% · {cat.count} bills
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Recent Expenses Table */}
          <section className="ron-table-surface overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-black/[0.025] text-[10.5px] font-medium uppercase tracking-[0.05em] text-[#5F6964] dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-[#8B9490]">
                  <tr>
                    <th className="px-5 py-3.5">Date</th>
                    <th className="px-3.5 py-3.5">Expense &amp; Category</th>
                    <th className="px-3.5 py-3.5">Vendor / Paid By</th>
                    <th className="px-3.5 py-3.5 text-center">Mode</th>
                    <th className="px-3.5 py-3.5 text-center">Status</th>
                    <th className="px-5 py-3.5 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {siteExpenses.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-6 py-12 text-center text-[#6E6E73] dark:text-[#86868B]"
                      >
                        <Receipt className="mx-auto h-8 w-8 opacity-35" />
                        <p className="mt-2.5 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          No site expenses recorded for {activeSite.name} yet
                        </p>
                      </td>
                    </tr>
                  ) : (
                    siteExpenses.slice(0, 15).map((exp) => {
                      const status = getExpenseDisplayStatus(exp);
                      const pending = getExpensePendingAmount(exp);
                      return (
                        <tr
                          key={exp.id}
                          className="hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
                        >
                          <td className="px-5 py-3.5 font-mono text-[11.5px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                            {formatDateDDMMYYYY(exp.date)}
                          </td>
                          <td className="px-3.5 py-3.5">
                            <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {exp.title}
                            </div>
                            <span className="mt-0.5 inline-flex rounded-full border border-black/[0.07] bg-black/[0.03] px-2 py-0.5 text-[10px] text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#86868B]">
                              {exp.category}
                            </span>
                          </td>
                          <td className="px-3.5 py-3.5">
                            <div className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {exp.vendorName}
                            </div>
                            <div className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                              By {exp.paidBy}
                            </div>
                          </td>
                          <td className="px-3.5 py-3.5 text-center font-medium text-[#6E6E73] dark:text-[#86868B]">
                            {exp.paymentMode}
                          </td>
                          <td className="px-3.5 py-3.5 text-center">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                status === 'PAID'
                                  ? 'border-[#30D158]/30 bg-[#30D158]/10 text-[#146C2E] dark:text-[#30D158]'
                                  : 'border-[#FF9F0A]/30 bg-[#FF9F0A]/10 text-[#B25E00] dark:text-[#FF9F0A]'
                              }`}
                            >
                              {status === 'PAID'
                                ? 'Paid'
                                : `Pending ₹${formatIndianMoney(pending)}`}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right font-mono font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                            ₹{formatIndianMoney(exp.amount)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 5: SITE PROGRESS PHOTOS VAULT (INDEXEDDB)                        */}
      {/* ==================================================================== */}
      {activeTab === 'photos' && (
        <SiteProfilePhotosTab
          site={activeSite}
          photos={sitePhotos}
          onRefreshVault={refreshVault}
          onNotify={onNotify}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB 6: ITR (INSPECTION & TEST REQUEST) PDF VAULT (INDEXEDDB)         */}
      {/* ==================================================================== */}
      {activeTab === 'itr' && (
        <SiteProfileItrTab
          site={activeSite}
          itrs={siteItrs}
          onRefreshVault={refreshVault}
          onNotify={onNotify}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB 7: DRAWINGS VAULT — PDF, IMAGES & AUTOCAD .DWG/.DXF (INDEXEDDB)  */}
      {/* ==================================================================== */}
      {activeTab === 'drawings' && (
        <SiteProfileDrawingsTab
          site={activeSite}
          drawings={siteDrawings}
          onRefreshVault={refreshVault}
          onNotify={onNotify}
        />
      )}

      {/* In-Place Quick Add Expense Modal pre-bound to THIS Site */}
      <ExpenseQuickAddModal
        isOpen={quickAddExpenseOpen}
        editingExpense={null}
        defaultSiteName={activeSite.name}
        vendorSuggestions={vendorSuggestions}
        siteSuggestions={sites.map((s) => s.name)}
        vendors={vendors}
        onQuickAddVendor={onQuickAddVendor}
        onSave={handleSaveQuickExpense}
        onClose={() => setQuickAddExpenseOpen(false)}
      />
    </main>
  );
};
