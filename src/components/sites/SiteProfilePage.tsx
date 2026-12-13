import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Building2,
  Camera,
  CheckCircle2,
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
  classes: string;
} {
  if (status === 'ACTIVE') {
    return {
      label: 'Active',
      dot: 'bg-[#30D158]',
      classes:
        'border-[#30D158]/30 bg-[#30D158]/10 text-[#146C2E] dark:text-[#30D158]',
    };
  }
  if (status === 'ON_HOLD') {
    return {
      label: 'On Hold',
      dot: 'bg-[#FF9F0A]',
      classes:
        'border-[#FF9F0A]/30 bg-[#FF9F0A]/10 text-[#B25E00] dark:text-[#FF9F0A]',
    };
  }
  return {
    label: 'Completed',
    dot: 'bg-[#86868B]',
    classes:
      'border-black/[0.1] bg-black/[0.04] text-[#6E6E73] dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-[#86868B]',
  };
}

function getBillStatusClasses(status: RaBillStatus): string {
  switch (status) {
    case 'PAID':
      return 'border-[#30D158]/30 bg-[#30D158]/10 text-[#146C2E] dark:text-[#30D158]';
    case 'CERTIFIED':
      return 'border-[#0A84FF]/30 bg-[#0A84FF]/10 text-[#0066CC] dark:text-[#0A84FF]';
    case 'SUBMITTED':
      return 'border-[#FF9F0A]/30 bg-[#FF9F0A]/10 text-[#B25E00] dark:text-[#FF9F0A]';
    default:
      return 'border-black/[0.1] bg-black/[0.04] text-[#6E6E73] dark:border-white/[0.12] dark:bg-white/[0.07] dark:text-[#A1A1A6]';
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

  const coverFileRef = useRef<HTMLInputElement | null>(null);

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
    'mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]';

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
      className="mx-auto max-w-[1680px] space-y-6 p-5 sm:p-6"
      data-testid="site-profile-page"
    >
      {/* 1. COMPACT MULTI-SITE PORTFOLIO STRIP */}
      <section className="rounded-3xl border border-black/[0.06] bg-white/90 px-5 py-3.5 shadow-[0_2px_16px_rgba(0,0,0,0.03)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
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
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-all active:scale-[0.98] ${
                    isSelected
                      ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                      : 'border border-black/[0.08] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.1] dark:bg-white/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.11]'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${badge.dot}`} />
                  <span>{site.name}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      isSelected
                        ? 'text-white/75 dark:text-black/65'
                        : 'text-[#6E6E73] dark:text-[#86868B]'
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
            className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add New Site</span>
          </button>
        </div>
      </section>

      {/* 2. APPLE MONOCHROME HERO BANNER (rounded-3xl) */}
      <section className="relative overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 p-6 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <SitePhotoBackdrop
          variant="billing"
          customPhotoUrl={activeSite.coverPhotoDataUrl || customPhotoUrl}
          className="rounded-3xl"
        />

        <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${activeStatus.classes}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${activeStatus.dot}`} />
                {activeStatus.label}
              </span>
              <span className="rounded-full border border-black/[0.08] bg-black/[0.05] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#1D1D1F] dark:border-white/[0.12] dark:bg-white/[0.09] dark:text-[#F5F5F7]">
                {activeSite.code}
              </span>
              <span className="rounded-full border border-black/[0.08] bg-white/80 px-2.5 py-0.5 font-mono text-[11px] text-[#6E6E73] dark:border-white/[0.1] dark:bg-black/45 dark:text-[#A1A1A6]">
                WO {activeSite.workOrderNo}
              </span>
              <span
                data-testid="vault-storage-indicator"
                className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/80 px-2.5 py-0.5 font-mono text-[11px] tabular-nums text-[#1D1D1F] dark:border-white/[0.12] dark:bg-black/50 dark:text-[#F5F5F7]"
              >
                <HardDrive className="h-3 w-3 text-[#6E6E73] dark:text-[#86868B]" />
                <span>
                  Vault Storage:{' '}
                  <strong>
                    {vaultLoading ? '...' : formatBytesHuman(vaultSummary.totalBytes)}
                  </strong>{' '}
                  offline
                  {vaultSummary.totalFiles > 0 ? ` · ${vaultSummary.totalFiles} files` : ''}
                </span>
              </span>
            </div>

            <h1
              data-testid="active-site-profile-name"
              className="text-2xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] sm:text-3xl"
            >
              {activeSite.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6E6E73] dark:text-[#A1A1A6]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                <Building2 className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#86868B]" />
                {activeSite.clientName}
              </span>
              {activeSite.address && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" />
                  {activeSite.address}
                </span>
              )}
            </div>
          </div>

          {/* Right Hero Action Buttons */}
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="download-site-profile-pdf-btn"
              onClick={handleDownloadSiteProfilePdf}
              title={`Download ${activeSite.name} Executive Site Profile Report (A4 Portrait PDF)`}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Download Site Profile PDF</span>
            </button>

            <button
              type="button"
              onClick={() => coverFileRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-white/90 px-3.5 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] dark:border-white/[0.14] dark:bg-white/[0.1] dark:text-[#F5F5F7] dark:hover:bg-white/[0.16]"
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
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-white/90 px-3.5 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] dark:border-white/[0.14] dark:bg-white/[0.1] dark:text-[#F5F5F7] dark:hover:bg-white/[0.16]"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>Edit Site Info</span>
            </button>

            {confirmDeleteSiteId === activeSite.id ? (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#FF453A]/40 bg-[#FF453A]/15 px-2.5 py-1">
                <button
                  type="button"
                  onClick={handleConfirmDeleteSite}
                  className="rounded-full bg-[#FF453A] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Confirm Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSiteId(null)}
                  className="px-2 py-1 text-[11px] font-medium text-[#1D1D1F] dark:text-[#F5F5F7]"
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
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#FF453A]/25 bg-[#FF453A]/[0.07] px-3.5 text-xs font-semibold text-[#C62828] transition-all hover:bg-[#FF453A]/[0.14] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#FF453A]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete Site</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 3. TOP 4 CROSS-MODULE LIVE KPI CARDS */}
      <section
        data-testid="site-profile-kpi-grid"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Total RA Billed */}
        <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#6E6E73] dark:text-[#86868B]">
              1. Total RA Billed ({raBillTotals.count}{' '}
              {raBillTotals.count === 1 ? 'Bill' : 'Bills'})
            </span>
            <span className="h-2 w-2 rounded-full bg-[#0A84FF]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#0066CC] dark:text-[#0A84FF]">
            ₹{formatIndianMoney(raBillTotals.netPayable)}
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
            Gross ₹{formatIndianMoney(raBillTotals.grossInclGst)} · Recd ₹
            {formatIndianMoney(raBillTotals.received)} · Bal ₹
            {formatIndianMoney(raBillTotals.balanceDue)}
          </div>
        </div>

        {/* KPI 2: Manpower & Payroll Cost */}
        <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#6E6E73] dark:text-[#86868B]">
              2. Manpower &amp; Payroll Cost
            </span>
            <span className="h-2 w-2 rounded-full bg-[#1D1D1F] dark:bg-white" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
            ₹{formatIndianMoney(manpowerTotals.allTimeCost)}
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
            {manpowerTotals.workerCount}{' '}
            {manpowerTotals.workerCount === 1 ? 'worker' : 'workers'} assigned · Advances ₹
            {formatIndianMoney(manpowerTotals.allTimeAdvances)}
          </div>
        </div>

        {/* KPI 3: Total Site Expenses */}
        <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#6E6E73] dark:text-[#86868B]">
              3. Total Site Expenses ({expenseTotals.count})
            </span>
            <span className="h-2 w-2 rounded-full bg-[#FF9F0A]" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
            ₹{formatIndianMoney(expenseTotals.total)}
          </div>
          <div className="mt-1.5 font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
            Paid ₹{formatIndianMoney(expenseTotals.paid)} · Udhaar ₹
            {formatIndianMoney(expenseTotals.pending)}
          </div>
        </div>

        {/* KPI 4: Site Net Cashflow / Margin */}
        <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#6E6E73] dark:text-[#86868B]">
              4. Site Net Cashflow / Margin
            </span>
            <span
              className={`h-2 w-2 rounded-full ${
                siteCashflow.netMargin >= 0 ? 'bg-[#30D158]' : 'bg-[#FF453A]'
              }`}
            />
          </div>
          <div
            className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
              siteCashflow.netMargin >= 0
                ? 'text-[#146C2E] dark:text-[#30D158]'
                : 'text-[#C62828] dark:text-[#FF453A]'
            }`}
          >
            {siteCashflow.netMargin < 0 ? '-' : ''}₹
            {formatIndianMoney(Math.abs(siteCashflow.netMargin))}
          </div>
          {/* Visual Proportion Bar: Manpower | Expenses | Net Margin */}
          <div className="mt-2.5 flex h-1.5 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
            <div
              title={`Manpower: ₹${formatIndianMoney(siteCashflow.manpowerCost)}`}
              className="h-full bg-[#1D1D1F] dark:bg-white/80"
              style={{ width: `${siteCashflow.manpowerPct.toFixed(1)}%` }}
            />
            <div
              title={`Expenses: ₹${formatIndianMoney(siteCashflow.expensesCost)}`}
              className="h-full bg-[#FF9F0A]"
              style={{ width: `${siteCashflow.expensePct.toFixed(1)}%` }}
            />
            <div
              title={`Margin: ₹${formatIndianMoney(siteCashflow.netMargin)}`}
              className="h-full bg-[#30D158]"
              style={{ width: `${siteCashflow.marginPct.toFixed(1)}%` }}
            />
          </div>
          <div className="mt-1.5 font-mono text-[10.5px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
            Billed − Payroll − Expenses
          </div>
        </div>
      </section>

      {/* 4. APPLE SEGMENTED 7-TAB NAVIGATION BAR */}
      <nav
        role="tablist"
        aria-label="Master Site Profile sections"
        className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-black/[0.06] bg-white/80 p-1.5 shadow-[0_2px_14px_rgba(0,0,0,0.03)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80"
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
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                isActive
                  ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                  : 'text-[#6E6E73] hover:bg-black/[0.04] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:bg-white/[0.06] dark:hover:text-[#F5F5F7]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    isActive
                      ? 'bg-white/20 text-white dark:bg-black/15 dark:text-black'
                      : 'bg-black/[0.06] text-[#6E6E73] dark:bg-white/[0.08] dark:text-[#86868B]'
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
            className="space-y-5 rounded-3xl border border-black/[0.06] bg-white/90 p-6 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 xl:col-span-8"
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
            <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80">
              <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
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
            <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80">
              <div className="flex items-center justify-between">
                <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
                  Offline IndexedDB Document Vault
                </p>
                <span className="font-mono text-[11px] font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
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
          className="overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
            <div>
              <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
                Linked Running Account Bills · {activeSite.name}
              </p>
              <h3 className="mt-0.5 text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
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
          className="space-y-4 overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
            <div>
              <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
                Assigned Site Workforce · {activeSite.name}
              </p>
              <h3 className="mt-0.5 text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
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
          <section className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#6E6E73] dark:text-[#86868B]">
                  Linked Expense Summary · {activeSite.name}
                </p>
                <h3 className="mt-0.5 text-base font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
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
          <section className="overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-black/[0.06] bg-[#F5F5F7] text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#161618] dark:text-[#86868B]">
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
