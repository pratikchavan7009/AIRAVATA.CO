import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Plus,
  Receipt,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type { BillingSummary, ProjectSettings } from '../../types/billing.ts';
import type { WorkforceData } from '../../types/workers.ts';
import {
  STANDARD_EXPENSE_CATEGORIES,
  type ExpensePaymentMode,
  type SiteExpense,
  type SiteExpensesData,
  type VendorSettlement,
} from '../../types/expenses.ts';
import type { VendorDeleteMode, VendorProfile } from '../../types/vendors.ts';
import type { UpsertVendorInput } from '../../utils/vendorStorage.ts';
import {
  computeCategoryBreakdown,
  computeDailySpendTrend,
  computeExpenseKpis,
  computeSiteCashflowSnapshot,
  filterExpenses,
  formatIndianMoney,
  getExpenseDisplayStatus,
  getExpensePaidAmount,
  getExpensePendingAmount,
  normalizeExpenseRecord,
} from '../../utils/expenseCalculator.ts';
import { validateImportedExpensesJson } from '../../utils/expenseStorage.ts';
import {
  downloadAllSitesExpensesExcel,
  downloadSiteExpensesExcel,
} from '../../utils/expenseExcelExporter.ts';
import {
  exportAllSitesExpensesPdf,
  exportSiteExpensesPdf,
  exportVendorStatementPdf,
} from '../../utils/expensePdfExporter.ts';
import {
  computeDashboardMetrics,
  formatDateDDMMYYYY,
  formatMonthKey,
  formatMonthLabel,
  getMonthKey,
  getTodayIsoDate,
  parseMonthKey,
  shiftMonthKey,
} from '../../utils/workerCalculator.ts';
import { SitePhotoBackdrop } from '../common/SitePhotoBackdrop.tsx';
import { AllSitesExpensesOverviewTab } from './AllSitesExpensesOverviewTab.tsx';
import {
  CategoryBreakdownDonutChart,
  DailySpendingTrendBarChart,
} from './ExpenseCharts.tsx';
import {
  ExpenseAiScanModal,
  ExpenseQuickAddModal,
} from './ExpenseQuickAddModal.tsx';
import { SiteCashflowCard } from './SiteCashflowCard.tsx';
import { VendorAndPettyCashTab } from './VendorAndPettyCashTab.tsx';
import { useSiteContext } from '../../context/SiteContext.tsx';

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

interface SiteExpensesModuleProps {
  data: SiteExpensesData;
  vendors: VendorProfile[];
  settings: ProjectSettings;
  billingSummary: BillingSummary;
  workforceData: WorkforceData;
  customPhotoUrl?: string | null;
  onDataChange: React.Dispatch<React.SetStateAction<SiteExpensesData>>;
  onUpsertVendor: (input: UpsertVendorInput) => VendorProfile;
  onDeleteVendor: (
    target: { vendorId?: string; vendorName: string },
    mode: VendorDeleteMode
  ) => void;
  onOpenSiteProfile?: (siteId: string) => void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

export const SiteExpensesModule: React.FC<SiteExpensesModuleProps> = ({
  data,
  vendors,
  settings,
  billingSummary,
  workforceData,
  customPhotoUrl,
  onDataChange,
  onUpsertVendor,
  onDeleteVendor,
  onOpenSiteProfile,
  onNotify,
}) => {
  const {
    sites,
    activeSite,
    setActiveSiteId,
    viewAllSitesOverview,
    setViewAllSitesOverview,
  } = useSiteContext();

  const defaultSiteName = activeSite?.name || settings.projectName || 'ALIBAUG T2';

  // Period & Site Filters (synced with Global Site Bar)
  const [monthKey, setMonthKey] = useState<string>(() => getMonthKey(getTodayIsoDate()));
  const [allMonths, setAllMonths] = useState<boolean>(false);
  const [siteFilter, setSiteFilter] = useState<string>(() =>
    viewAllSitesOverview ? 'ALL' : defaultSiteName
  );

  useEffect(() => {
    setSiteFilter(viewAllSitesOverview ? 'ALL' : activeSite.name);
  }, [activeSite.id, activeSite.name, viewAllSitesOverview]);

  // Sub-tab: Overview (All Sites) is the main default dashboard tab
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'register' | 'vendors_petty'>(
    'overview'
  );

  // Register Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'PENDING'>('ALL');
  const [modeFilter, setModeFilter] = useState<'ALL' | ExpensePaymentMode>('ALL');

  // Modals, Export States & Popovers
  const [quickAddOpen, setQuickAddOpen] = useState<boolean>(false);
  const [editingExpense, setEditingExpense] = useState<SiteExpense | null>(null);
  const [aiScanOpen, setAiScanOpen] = useState<boolean>(false);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  const [isExportingAllSitesExcel, setIsExportingAllSitesExcel] = useState<boolean>(false);
  const [zoomedReceipt, setZoomedReceipt] = useState<{
    src: string;
    title: string;
    vendor: string;
  } | null>(null);
  const [backupMenuOpen, setBackupMenuOpen] = useState<boolean>(false);

  const backupMenuRef = useRef<HTMLDivElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!backupMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (backupMenuRef.current && !backupMenuRef.current.contains(e.target as Node)) {
        setBackupMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [backupMenuOpen]);

  useEffect(() => {
    if (!zoomedReceipt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomedReceipt(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zoomedReceipt]);

  const { year, month } = parseMonthKey(monthKey);
  const yearOptions = useMemo(() => {
    const base = new Date().getFullYear();
    const set = new Set<number>([base - 1, base, base + 1, year]);
    for (const exp of data.expenses) {
      const y = Number(exp.date.slice(0, 4));
      if (y > 2000) set.add(y);
    }
    return Array.from(set).sort((a, b) => a - b);
  }, [data.expenses, year]);

  const siteOptions = useMemo(() => {
    const set = new Set<string>();
    for (const s of sites) {
      if (s.name.trim()) set.add(s.name.trim());
    }
    if (defaultSiteName.trim()) set.add(defaultSiteName.trim());
    for (const exp of data.expenses) {
      if (exp.siteName.trim()) set.add(exp.siteName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sites, data.expenses, defaultSiteName]);

  const vendorSuggestions = useMemo(() => {
    const set = new Set<string>();
    for (const v of vendors) {
      if (v.name.trim()) set.add(v.name.trim());
    }
    for (const exp of data.expenses) {
      if (exp.vendorName.trim()) set.add(exp.vendorName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [vendors, data.expenses]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>(STANDARD_EXPENSE_CATEGORIES);
    for (const exp of data.expenses) {
      if (exp.category.trim()) set.add(exp.category.trim());
    }
    return Array.from(set);
  }, [data.expenses]);

  // Period + Site scoped expenses (feeds KPIs & Charts so Donut stays interactive across categories)
  const periodSiteExpenses = useMemo(() => {
    return filterExpenses(data.expenses, {
      monthKey,
      allMonths,
      siteName: siteFilter,
      searchQuery: '',
      category: 'ALL',
      status: 'ALL',
      paymentMode: 'ALL',
    });
  }, [data.expenses, monthKey, allMonths, siteFilter]);

  // Fully filtered expenses for Register Table
  const filteredExpenses = useMemo(() => {
    return filterExpenses(data.expenses, {
      monthKey,
      allMonths,
      siteName: siteFilter,
      searchQuery,
      category: categoryFilter,
      status: statusFilter,
      paymentMode: modeFilter,
    });
  }, [
    data.expenses,
    monthKey,
    allMonths,
    siteFilter,
    searchQuery,
    categoryFilter,
    statusFilter,
    modeFilter,
  ]);

  const kpis = useMemo(
    () => computeExpenseKpis(periodSiteExpenses, data.vendorSettlements),
    [periodSiteExpenses, data.vendorSettlements]
  );
  const categoryBreakdown = useMemo(
    () => computeCategoryBreakdown(periodSiteExpenses),
    [periodSiteExpenses]
  );
  const dailyTrend = useMemo(
    () => computeDailySpendTrend(periodSiteExpenses, monthKey, allMonths),
    [periodSiteExpenses, monthKey, allMonths]
  );

  // Read-only Combined Site Cashflow & Margin Snapshot (syncs RA Billing + Workers + Site Expenses)
  const cashflowSnapshot = useMemo(() => {
    const workerMetrics = computeDashboardMetrics(
      workforceData.workers,
      monthKey,
      workforceData.attendance,
      workforceData.advances,
      workforceData.settlements
    );
    const raNet = billingSummary.deductionsEnabled
      ? billingSummary.netPayableAfterDeductions
      : billingSummary.currTotal;
    return computeSiteCashflowSnapshot({
      periodLabel: allMonths ? 'All Months' : formatMonthLabel(monthKey),
      raBillNo: settings.raBillNo || 'Current RA Bill',
      raBillGross: billingSummary.currTotal,
      raBillNetReceivable: raNet,
      workersEarnedTotal: workerMetrics.grandGrossEarned,
      workersAdvancesTotal: workerMetrics.totalAdvancePaid,
      workersPaidOutTotal: workerMetrics.totalAlreadyPaid,
      siteExpensesTotal: kpis.totalExpenses,
      siteExpensesPaid: kpis.paidOutTotal,
      siteExpensesPending: kpis.pendingUdhaarTotal,
    });
  }, [workforceData, monthKey, allMonths, billingSummary, settings.raBillNo, kpis]);

  const filteredTotals = useMemo(() => {
    let amount = 0;
    let paid = 0;
    let pending = 0;
    for (const exp of filteredExpenses) {
      amount += exp.amount;
      paid += getExpensePaidAmount(exp);
      pending += getExpensePendingAmount(exp);
    }
    return { amount, paid, pending };
  }, [filteredExpenses]);

  const resolveSiteIdForName = (siteName: string): string => {
    const normalized = siteName.trim().toLowerCase();
    const matched = sites.find(
      (s) =>
        s.name.trim().toLowerCase() === normalized ||
        s.code.trim().toLowerCase() === normalized
    );
    return matched ? matched.id : activeSite.id;
  };

  // CRUD Handlers
  const handleSaveExpense = (expense: SiteExpense, isEdit: boolean) => {
    const stamped: SiteExpense = {
      ...expense,
      siteId: expense.siteId || resolveSiteIdForName(expense.siteName),
    };
    onDataChange((prev) => ({
      ...prev,
      expenses: isEdit
        ? prev.expenses.map((e) => (e.id === stamped.id ? stamped : e))
        : [stamped, ...prev.expenses],
    }));
    onNotify(
      isEdit
        ? `Updated "${stamped.title}" (₹${formatIndianMoney(stamped.amount)})`
        : `Added "${stamped.title}" (₹${formatIndianMoney(stamped.amount)})`
    );
  };

  const handleSaveBatchExpenses = (batch: SiteExpense[]) => {
    if (batch.length === 0) return;
    const stampedBatch = batch.map((exp) => ({
      ...exp,
      siteId: exp.siteId || resolveSiteIdForName(exp.siteName),
    }));
    onDataChange((prev) => ({
      ...prev,
      expenses: [...stampedBatch, ...prev.expenses],
    }));
    onNotify(
      `Saved ${stampedBatch.length} AI-scanned ${stampedBatch.length === 1 ? 'expense' : 'expenses'} to register`
    );
  };

  const handleMarkPaid = (exp: SiteExpense) => {
    const updated = normalizeExpenseRecord({
      ...exp,
      paymentStatus: 'PAID',
      paidAmount: exp.amount,
      paymentMode: exp.paymentMode === 'Credit' ? 'UPI' : exp.paymentMode,
    });
    onDataChange((prev) => ({
      ...prev,
      expenses: prev.expenses.map((item) => (item.id === exp.id ? updated : item)),
    }));
    onNotify(`Marked "${exp.title}" as Paid (₹${formatIndianMoney(exp.amount)})`);
  };

  const handleDuplicate = (exp: SiteExpense) => {
    const copy: SiteExpense = normalizeExpenseRecord({
      ...exp,
      id: `exp-dup-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      date: getTodayIsoDate(),
      billNo: exp.billNo ? `${exp.billNo}-COPY` : undefined,
    });
    onDataChange((prev) => ({
      ...prev,
      expenses: [copy, ...prev.expenses],
    }));
    onNotify(`Duplicated "${exp.title}" for today`);
  };

  const handleDelete = (exp: SiteExpense) => {
    onDataChange((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((item) => item.id !== exp.id),
    }));
    onNotify(`Deleted "${exp.title}"`);
  };

  const handleDownloadBackup = () => {
    setBackupMenuOpen(false);
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Airavata_Site_Expenses_Backup_${getTodayIsoDate()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Downloaded Site Expenses JSON backup');
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setBackupMenuOpen(false);
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateImportedExpensesJson(parsed);
      if (!validated) {
        onNotify('Invalid Site Expenses backup JSON file.', 'error');
        return;
      }
      onDataChange(validated);
      onNotify(`Restored ${validated.expenses.length} site expenses from backup`);
    } catch {
      onNotify('Could not read or parse the selected JSON backup.', 'error');
    }
  };

  const handleDownloadExpensesExcel = async () => {
    setIsExportingExcel(true);
    try {
      const filename = await downloadSiteExpensesExcel({
        data,
        periodExpenses: periodSiteExpenses,
        settings,
        monthKey,
        allMonths,
        siteFilter,
      });
      onNotify(`Excel Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to export Site Expenses Excel.',
        'error'
      );
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleDownloadExpensesPdf = () => {
    try {
      const filename = exportSiteExpensesPdf({
        data,
        periodExpenses: periodSiteExpenses,
        settings,
        monthKey,
        allMonths,
        siteFilter,
      });
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate Site Expenses PDF.',
        'error'
      );
    }
  };

  const handleDownloadAllSitesExcel = async () => {
    setIsExportingAllSitesExcel(true);
    try {
      const filename = await downloadAllSitesExpensesExcel({
        sites,
        data,
        settings,
        monthKey,
        allMonths,
      });
      onNotify(`Excel Downloaded: ${filename} (4 linked sheets)`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to export All-Sites Expenses Excel.',
        'error'
      );
    } finally {
      setIsExportingAllSitesExcel(false);
    }
  };

  const handleDownloadAllSitesPdf = () => {
    try {
      const filename = exportAllSitesExpensesPdf({
        sites,
        data,
        settings,
        monthKey,
        allMonths,
      });
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate All-Sites Expenses PDF.',
        'error'
      );
    }
  };

  const handleDownloadSingleSitePdf = (targetSiteName: string) => {
    try {
      const singleSiteExpenses = filterExpenses(data.expenses, {
        monthKey,
        allMonths,
        siteName: targetSiteName,
        searchQuery: '',
        category: 'ALL',
        status: 'ALL',
        paymentMode: 'ALL',
      });
      const filename = exportSiteExpensesPdf({
        data,
        periodExpenses: singleSiteExpenses,
        settings,
        monthKey,
        allMonths,
        siteFilter: targetSiteName,
      });
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate site expense PDF.',
        'error'
      );
    }
  };

  const handleOpenSiteRegister = (targetSiteName: string, targetSiteId?: string) => {
    if (targetSiteId) {
      setActiveSiteId(targetSiteId);
    }
    setViewAllSitesOverview(false);
    setSiteFilter(targetSiteName);
    setActiveSubTab('register');
  };

  const handleOpenSiteProfileFromOverview = (targetSiteId: string) => {
    setActiveSiteId(targetSiteId);
    if (onOpenSiteProfile) {
      onOpenSiteProfile(targetSiteId);
    }
  };

  const handleExportVendorPdf = (params: {
    vendorName: string;
    bills: SiteExpense[];
    settlements: VendorSettlement[];
    periodLabel: string;
  }) => {
    try {
      const filename = exportVendorStatementPdf({
        vendorName: params.vendorName,
        bills: params.bills,
        settlements: params.settlements,
        settings,
        monthKey,
        allMonths,
        periodLabel: params.periodLabel,
        siteLabel: activeSiteSubtitle,
      });
      onNotify(`PDF Downloaded: ${filename}`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate Vendor Statement PDF.',
        'error'
      );
    }
  };

  const periodLabel = allMonths ? 'All Months' : formatMonthLabel(monthKey);
  const activeSiteSubtitle = siteFilter === 'ALL' ? defaultSiteName : siteFilter;
  const hasActiveRegisterFilters =
    Boolean(searchQuery.trim()) ||
    categoryFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    modeFilter !== 'ALL';

  return (
    <main
      className="mx-auto max-w-[1680px] space-y-6 p-5 sm:p-6"
      data-testid="site-expenses-module"
    >
      {/* 1. APPLE MONOCHROME HERO STRIP */}
      <section className="apple-fade-up relative z-20 rounded-3xl border border-black/[0.06] bg-white/90 px-6 py-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <SitePhotoBackdrop
          variant="workforce"
          customPhotoUrl={customPhotoUrl}
          className="rounded-3xl"
        />

        <div className="relative z-10 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          {/* Title & Active Site Subtitle */}
          <div className="min-w-0">
            <div className="text-[11px] font-medium tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
              Construction Site Accounts · Vouchers &amp; Udhaar
            </div>
            <h1 className="mt-1 text-xl font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7] sm:text-2xl">
              Site Expenses
            </h1>
            <p className="mt-0.5 truncate text-xs text-[#6E6E73] dark:text-[#86868B] sm:text-[13px]">
              {activeSubTab === 'overview'
                ? `All Construction Sites (${sites.length}) · ${periodLabel}`
                : `${activeSiteSubtitle} · ${periodLabel} · ${kpis.expenseCount} ${
                    kpis.expenseCount === 1 ? 'entry' : 'entries'
                  }`}
            </p>
          </div>

          {/* Right Controls: Period + Site Filter + Primary CTAs + Exports + Backup */}
          <div className="flex flex-wrap items-center gap-2 xl:justify-end">
            {activeSubTab !== 'overview' && (
              <>
                {/* Month / Year Selector */}
                <div className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-white/80 p-1 backdrop-blur-xl dark:border-white/[0.1] dark:bg-black/50">
                  <button
                    type="button"
                    disabled={allMonths}
                    aria-label="Previous expense month"
                    onClick={() => setMonthKey((k) => shiftMonthKey(k, -1))}
                    className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#1D1D1F] transition-colors hover:bg-black/[0.07] disabled:opacity-35 dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <select
                    aria-label="Expense month"
                    disabled={allMonths}
                    value={month}
                    onChange={(e) => setMonthKey(formatMonthKey(year, Number(e.target.value)))}
                    className="h-7.5 rounded-xl bg-transparent px-1.5 text-xs font-semibold text-[#1D1D1F] focus:outline-none disabled:opacity-45 dark:bg-[#121214] dark:text-[#F5F5F7]"
                  >
                    {MONTH_NAMES.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Expense year"
                    disabled={allMonths}
                    value={year}
                    onChange={(e) => setMonthKey(formatMonthKey(Number(e.target.value), month))}
                    className="h-7.5 rounded-xl bg-transparent px-1.5 font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] focus:outline-none disabled:opacity-45 dark:bg-[#121214] dark:text-[#F5F5F7]"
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
                    aria-label="Next expense month"
                    onClick={() => setMonthKey((k) => shiftMonthKey(k, 1))}
                    className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#1D1D1F] transition-colors hover:bg-black/[0.07] disabled:opacity-35 dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* All Months Toggle */}
                <button
                  type="button"
                  aria-pressed={allMonths}
                  onClick={() => setAllMonths((prev) => !prev)}
                  className={`inline-flex h-9 items-center rounded-full px-3.5 text-xs font-semibold transition-all active:scale-[0.98] whitespace-nowrap ${
                    allMonths
                      ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                      : 'border border-black/[0.08] bg-white/80 text-[#1D1D1F] backdrop-blur-xl hover:bg-white dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]'
                  }`}
                >
                  All Months
                </button>

                {/* Site Filter Dropdown */}
                <select
                  aria-label="Filter expenses by site"
                  value={siteFilter}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSiteFilter(next);
                    if (next === 'ALL') {
                      setViewAllSitesOverview(true);
                    } else if (next === activeSite.name) {
                      setViewAllSitesOverview(false);
                    }
                  }}
                  className="h-9 rounded-full border border-black/[0.08] bg-white/85 px-3.5 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C]/90 dark:text-[#F5F5F7]"
                >
                  <option value="ALL">All Sites ({siteOptions.length})</option>
                  {siteOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </>
            )}

            {/* AI Scan Bill Glass Pill */}
            <button
              type="button"
              data-testid="open-ai-scan-btn"
              onClick={() => setAiScanOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.1] bg-white/85 px-3.5 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] dark:border-white/[0.14] dark:bg-white/[0.09] dark:text-[#F5F5F7] dark:hover:bg-white/[0.16] whitespace-nowrap"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>AI Scan Bill</span>
            </button>

            {/* + Add Expense Solid Apple Primary CTA */}
            <button
              type="button"
              data-testid="open-add-expense-btn"
              onClick={() => {
                setEditingExpense(null);
                setQuickAddOpen(true);
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Expense</span>
            </button>

            {activeSubTab !== 'overview' && (
              <>
                {/* Download Expenses PDF */}
                <button
                  type="button"
                  data-testid="download-expenses-pdf-btn"
                  onClick={handleDownloadExpensesPdf}
                  title="Download Monthly Site Expenses Report PDF (A4 Landscape)"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/85 px-3.5 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Download Expenses PDF</span>
                </button>

                {/* Download Expenses Excel (.xlsx) */}
                <button
                  type="button"
                  data-testid="download-expenses-excel-btn"
                  disabled={isExportingExcel}
                  onClick={handleDownloadExpensesExcel}
                  title="Download 3-Tab Cross-Linked Site Expenses Workbook (.xlsx)"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/85 px-3.5 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] disabled:opacity-50 dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap"
                >
                  {isExportingExcel ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                  )}
                  <span>Download Expenses Excel (.xlsx)</span>
                </button>
              </>
            )}

            {/* Backup / Restore JSON */}
            <div ref={backupMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setBackupMenuOpen((prev) => !prev)}
                aria-expanded={backupMenuOpen}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/[0.08] bg-white/80 px-3 text-xs font-semibold text-[#1D1D1F] backdrop-blur-xl transition-all hover:bg-white active:scale-[0.98] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap"
              >
                <Database className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#86868B]" />
                <span>JSON</span>
              </button>

              {backupMenuOpen && (
                <div className="apple-modal-enter absolute right-0 top-11 z-40 w-64 rounded-2xl border border-black/[0.08] bg-white/95 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.16)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#161618]/95 dark:shadow-[0_16px_48px_rgba(0,0,0,0.7)]">
                  <button
                    type="button"
                    onClick={handleDownloadBackup}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                  >
                    <Download className="h-3.5 w-3.5 text-[#146C2E] dark:text-[#30D158]" />
                    Download Expenses Backup (.json)
                  </button>
                  <button
                    type="button"
                    onClick={() => restoreInputRef.current?.click()}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                  >
                    <Upload className="h-3.5 w-3.5 text-[#0066CC] dark:text-[#0A84FF]" />
                    Restore from JSON Backup...
                  </button>
                </div>
              )}
              <input
                ref={restoreInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleRestoreFile}
                className="hidden"
              />
            </div>
          </div>
        </div>
      </section>

      {/* 2. CLEAN 3-TAB APPLE SEGMENTED CONTROL + SITE SCOPE PILL */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Site Expenses views"
          className="inline-flex flex-wrap items-center gap-1 rounded-full border border-black/[0.07] bg-black/[0.04] p-1 text-xs font-semibold dark:border-white/[0.09] dark:bg-white/[0.06]"
        >
          <button
            type="button"
            role="tab"
            data-testid="expenses-tab-overview"
            aria-selected={activeSubTab === 'overview'}
            onClick={() => setActiveSubTab('overview')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-all whitespace-nowrap ${
              activeSubTab === 'overview'
                ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Overview (All Sites)</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="expenses-tab-register"
            aria-selected={activeSubTab === 'register'}
            onClick={() => setActiveSubTab('register')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-all whitespace-nowrap ${
              activeSubTab === 'register'
                ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <Receipt className="h-3.5 w-3.5" />
            <span>Expense Register</span>
          </button>

          <button
            type="button"
            role="tab"
            data-testid="expenses-tab-vendors"
            aria-selected={activeSubTab === 'vendors_petty'}
            onClick={() => setActiveSubTab('vendors_petty')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-all whitespace-nowrap ${
              activeSubTab === 'vendors_petty'
                ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            <span>Vendors &amp; Petty Cash</span>
            {kpis.pendingCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                  activeSubTab === 'vendors_petty'
                    ? 'bg-white/20 text-white dark:bg-black/15 dark:text-black'
                    : 'bg-[#FF9F0A]/20 text-[#B25E00] dark:text-[#FF9F0A]'
                }`}
              >
                {kpis.pendingCount}
              </span>
            )}
          </button>
        </div>

        {/* Active Site vs All Sites Segmented Scope Pill for Register & Vendors tabs */}
        <div className="flex flex-wrap items-center gap-2">
          {activeSubTab !== 'overview' && (
            <div
              role="group"
              aria-label="Site expenses scope toggle"
              className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.08] bg-black/[0.04] p-0.5 text-xs font-semibold dark:border-white/[0.1] dark:bg-white/[0.06]"
            >
              <button
                type="button"
                data-testid="expenses-site-scope-active"
                onClick={() => {
                  setViewAllSitesOverview(false);
                  setSiteFilter(activeSite.name);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                  siteFilter !== 'ALL'
                    ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                <Building2 className="h-3 w-3" />
                <span className="max-w-[140px] truncate">
                  Active Site ({activeSite.name})
                </span>
              </button>
              <button
                type="button"
                data-testid="expenses-site-scope-all"
                onClick={() => {
                  setViewAllSitesOverview(true);
                  setSiteFilter('ALL');
                }}
                className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                  siteFilter === 'ALL'
                    ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                All Sites
              </button>
            </div>
          )}

          {activeSubTab === 'register' && hasActiveRegisterFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategoryFilter('ALL');
                setStatusFilter('ALL');
                setModeFilter('ALL');
              }}
              className="rounded-full border border-black/[0.08] bg-black/[0.04] px-3 py-1.5 text-xs font-medium text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
            >
              Reset all filters
            </button>
          )}
        </div>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: OVERVIEW (ALL SITES) — CONSOLIDATED MULTI-SITE ANALYTICS      */}
      {/* ==================================================================== */}
      {activeSubTab === 'overview' && (
        <AllSitesExpensesOverviewTab
          sites={sites}
          data={data}
          monthKey={monthKey}
          allMonths={allMonths}
          yearOptions={yearOptions}
          isExportingAllSitesExcel={isExportingAllSitesExcel}
          onMonthKeyChange={setMonthKey}
          onAllMonthsChange={setAllMonths}
          onOpenSiteProfile={handleOpenSiteProfileFromOverview}
          onOpenSiteRegister={handleOpenSiteRegister}
          onDownloadSingleSitePdf={handleDownloadSingleSitePdf}
          onDownloadAllSitesExcel={handleDownloadAllSitesExcel}
          onDownloadAllSitesPdf={handleDownloadAllSitesPdf}
        />
      )}

      {/* SINGLE-SITE / SCOPED CASHFLOW & 4 KPI CARDS (FOR REGISTER & VENDORS) */}
      {activeSubTab !== 'overview' && (
        <>
          <SiteCashflowCard snapshot={cashflowSnapshot} />

          <section
            data-testid="expenses-kpi-grid"
            className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
          >
            {/* KPI 1: Total Site Expenses */}
            <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <div className="text-[11px] font-medium tracking-[0.05em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                1. Total Site Expenses
              </div>
              <div
                data-testid="kpi-total-expenses"
                className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]"
              >
                ₹{formatIndianMoney(kpis.totalExpenses)}
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#6E6E73] dark:text-[#86868B]">
                {periodLabel} · {kpis.expenseCount}{' '}
                {kpis.expenseCount === 1 ? 'expense recorded' : 'expenses recorded'}
              </div>
            </div>

            {/* KPI 2: Paid Out */}
            <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium tracking-[0.05em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  2. Paid Out
                </span>
                <span className="h-2 w-2 rounded-full bg-[#30D158]" />
              </div>
              <div
                data-testid="kpi-paid-out"
                className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#146C2E] dark:text-[#30D158]"
              >
                ₹{formatIndianMoney(kpis.paidOutTotal)}
              </div>
              <div className="mt-1.5 truncate font-mono text-[11px] text-[#6E6E73] dark:text-[#86868B] tabular-nums">
                Cash ₹{formatIndianMoney(kpis.paidCash)} · UPI ₹{formatIndianMoney(kpis.paidUpi)} · Bank ₹
                {formatIndianMoney(kpis.paidBank)}
              </div>
            </div>

            {/* KPI 3: Pending Udhaar / Credit */}
            <div
              className={`rounded-3xl border p-5 backdrop-blur-2xl ${
                kpis.pendingUdhaarTotal > 0
                  ? 'border-[#FF9F0A]/25 bg-[#FF9F0A]/[0.05] dark:border-[#FF9F0A]/25 dark:bg-[#FF9F0A]/[0.07]'
                  : 'border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium tracking-[0.05em] uppercase text-[#B25E00] dark:text-[#FF9F0A]">
                  3. Pending Udhaar / Credit
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${
                    kpis.pendingUdhaarTotal > 0 ? 'bg-[#FF9F0A]' : 'bg-[#6E6E73]/40'
                  }`}
                />
              </div>
              <div
                data-testid="kpi-pending-udhaar"
                className={`mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                  kpis.pendingUdhaarTotal > 0
                    ? 'text-[#B25E00] dark:text-[#FF9F0A]'
                    : 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                }`}
              >
                ₹{formatIndianMoney(kpis.pendingUdhaarTotal)}
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#6E6E73] dark:text-[#86868B]">
                {kpis.pendingCount} unpaid {kpis.pendingCount === 1 ? 'bill' : 'bills'}
                {kpis.partialCount > 0 ? ` (${kpis.partialCount} partial)` : ''}
              </div>
            </div>

            {/* KPI 4: GST Input Credit (ITC) Tracked */}
            <div className="rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium tracking-[0.05em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  4. GST Input Credit (ITC)
                </span>
                <span className="h-2 w-2 rounded-full bg-[#0A84FF]" />
              </div>
              <div
                data-testid="kpi-gst-itc"
                className="mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums text-[#0066CC] dark:text-[#0A84FF]"
              >
                ₹{formatIndianMoney(kpis.gstItcTotal)}
              </div>
              <div className="mt-1.5 text-[11.5px] text-[#6E6E73] dark:text-[#86868B]">
                Tracked across {kpis.gstBillsCount} GST{' '}
                {kpis.gstBillsCount === 1 ? 'tax invoice' : 'tax invoices'} for CA filing
              </div>
            </div>
          </section>
        </>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: EXPENSE REGISTER (CHARTS + FILTER BAR + HIGH-DENSITY TABLE)   */}
      {/* ==================================================================== */}
      {activeSubTab === 'register' && (
        <div className="space-y-6">
          {/* Interactive Monochrome SVG Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <CategoryBreakdownDonutChart
                items={categoryBreakdown}
                totalAmount={kpis.totalExpenses}
                activeCategory={categoryFilter}
                onSelectCategory={setCategoryFilter}
              />
            </div>
            <div className="lg:col-span-7">
              <DailySpendingTrendBarChart
                points={dailyTrend}
                periodLabel={periodLabel}
              />
            </div>
          </div>

          {/* Searchable High-Density Register Card */}
          <section className="overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            {/* Filter Toolbar */}
            <div className="space-y-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Search Input */}
                <div className="relative min-w-[220px] flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#86868B]" />
                  <input
                    type="search"
                    aria-label="Search site expenses"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, vendor, bill no., or note..."
                    className="h-9 w-full rounded-xl border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                  />
                </div>

                {/* Status Filter Segmented Pill + Payment Mode Dropdown */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.06] bg-black/[0.04] p-0.5 text-[11px] font-semibold dark:border-white/[0.09] dark:bg-white/[0.05]">
                    {(
                      [
                        { id: 'ALL', label: 'All' },
                        { id: 'PAID', label: 'Paid' },
                        { id: 'PENDING', label: 'Pending Udhaar' },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setStatusFilter(st.id)}
                        className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                          statusFilter === st.id
                            ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                            : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Filter by payment mode"
                    value={modeFilter}
                    onChange={(e) =>
                      setModeFilter(e.target.value as 'ALL' | ExpensePaymentMode)
                    }
                    className="h-8.5 rounded-xl border border-black/[0.08] bg-white px-3 text-xs font-medium text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                  >
                    <option value="ALL">All Modes</option>
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank">Bank</option>
                    <option value="Credit">Credit</option>
                  </select>
                </div>
              </div>

              {/* Category Pill Strip */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('ALL')}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-all ${
                    categoryFilter === 'ALL'
                      ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                      : 'border border-black/[0.07] bg-black/[0.025] text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                  }`}
                >
                  All Categories
                </button>
                {categoryOptions.map((cat) => {
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(active ? 'ALL' : cat)}
                      className={`rounded-full px-3 py-1 text-[11px] font-medium transition-all ${
                        active
                          ? 'bg-[#0A84FF] text-white'
                          : 'border border-black/[0.07] bg-black/[0.025] text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.08] dark:bg-white/[0.04] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                      }`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Scrollable High-Density Table with Sticky Footer */}
            <div className="max-h-[700px] overflow-auto">
              <table className="w-full min-w-[960px] text-left text-xs">
                <thead className="sticky top-0 z-10 border-b border-black/[0.06] bg-[#F5F5F7] text-[10.5px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#161618] dark:text-[#86868B]">
                  <tr>
                    <th className="px-5 py-3.5">Date</th>
                    <th className="px-3.5 py-3.5">Item &amp; Category</th>
                    <th className="px-3.5 py-3.5">Vendor / Paid By</th>
                    <th className="px-3.5 py-3.5 text-right">Qty / Rate</th>
                    <th className="px-3.5 py-3.5 text-center">Mode</th>
                    <th className="px-3.5 py-3.5 text-center">Status</th>
                    <th className="px-3.5 py-3.5 text-right">Amount (₹)</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {filteredExpenses.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-6 py-14 text-center text-[#6E6E73] dark:text-[#86868B]"
                      >
                        <Receipt className="mx-auto h-8 w-8 opacity-30" />
                        <p className="mt-2.5 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          No site expenses match your filters
                        </p>
                        <p className="mt-1 text-xs">
                          Try clearing filters or click &ldquo;Add Expense&rdquo; / &ldquo;AI Scan Bill&rdquo; to log a new voucher.
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredExpenses.map((exp) => {
                      const displayStatus = getExpenseDisplayStatus(exp);
                      const paidAmt = getExpensePaidAmount(exp);
                      const pendingAmt = getExpensePendingAmount(exp);

                      return (
                        <tr
                          key={exp.id}
                          data-testid={`expense-row-${exp.id}`}
                          className="group transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                        >
                          {/* Date */}
                          <td className="px-5 py-3.5 align-top font-mono text-[11.5px] tabular-nums text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
                            <div>{formatDateDDMMYYYY(exp.date)}</div>
                            {exp.billNo && (
                              <div className="mt-0.5 text-[10px] opacity-75">
                                #{exp.billNo}
                              </div>
                            )}
                          </td>

                          {/* Item & Category */}
                          <td className="px-3.5 py-3.5 align-top">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingExpense(exp);
                                setQuickAddOpen(true);
                              }}
                              className="text-left text-[13px] font-semibold tracking-tight text-[#1D1D1F] transition-opacity hover:opacity-70 hover:underline dark:text-[#F5F5F7]"
                            >
                              {exp.title}
                            </button>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <span className="inline-flex rounded-full border border-black/[0.07] bg-black/[0.035] px-2.5 py-0.5 text-[10.5px] font-medium text-[#1D1D1F]/80 dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]/85">
                                {exp.category}
                              </span>
                              {exp.hasGst && (
                                <span className="inline-flex rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#0066CC] dark:text-[#0A84FF]">
                                  GST {exp.gstPercent ?? 18}% · ITC ₹
                                  {formatIndianMoney(exp.gstAmount ?? 0)}
                                </span>
                              )}
                              {exp.receiptThumbDataUrl && (
                                <button
                                  type="button"
                                  aria-label={`View receipt photo for ${exp.title}`}
                                  onClick={() =>
                                    setZoomedReceipt({
                                      src: exp.receiptThumbDataUrl!,
                                      title: exp.title,
                                      vendor: exp.vendorName,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.04] px-2 py-0.5 text-[10px] font-medium text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7]"
                                >
                                  <ImageIcon className="h-2.5 w-2.5" />
                                  Bill
                                </button>
                              )}
                            </div>
                            {exp.note && (
                              <p className="mt-1 line-clamp-1 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                                {exp.note}
                              </p>
                            )}
                          </td>

                          {/* Vendor / Paid By */}
                          <td className="px-3.5 py-3.5 align-top">
                            <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {exp.vendorName}
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                              By {exp.paidBy} · {exp.siteName}
                            </div>
                          </td>

                          {/* Qty / Rate */}
                          <td className="px-3.5 py-3.5 align-top text-right font-mono text-[11.5px] tabular-nums text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
                            {exp.qty && exp.qty > 0 ? (
                              <>
                                <div className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {exp.qty} {exp.unit || ''}
                                </div>
                                {exp.unitRate && exp.unitRate > 0 && (
                                  <div className="text-[10.5px]">
                                    @ ₹{formatIndianMoney(exp.unitRate)}
                                  </div>
                                )}
                              </>
                            ) : (
                              <span>—</span>
                            )}
                          </td>

                          {/* Mode */}
                          <td className="px-3.5 py-3.5 align-top text-center">
                            <span className="inline-flex rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 text-[11px] font-medium text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]">
                              {exp.paymentMode}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="px-3.5 py-3.5 align-top text-center">
                            {displayStatus === 'PAID' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#146C2E] dark:text-[#30D158]">
                                Paid
                              </span>
                            )}
                            {displayStatus === 'PARTIAL' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9F0A]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#B25E00] dark:text-[#FF9F0A]">
                                Partial
                              </span>
                            )}
                            {displayStatus === 'PENDING' && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FF453A]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#D70015] dark:text-[#FF453A]">
                                Pending
                              </span>
                            )}
                          </td>

                          {/* Amount */}
                          <td className="px-3.5 py-3.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                              ₹{formatIndianMoney(exp.amount)}
                            </div>
                            {pendingAmt > 0 && (
                              <div className="mt-0.5 text-[10.5px] font-medium text-[#B25E00] dark:text-[#FF9F0A]">
                                {paidAmt > 0
                                  ? `Paid ₹${formatIndianMoney(paidAmt)} · Due ₹${formatIndianMoney(pendingAmt)}`
                                  : `Due ₹${formatIndianMoney(pendingAmt)}`}
                              </div>
                            )}
                          </td>

                          {/* Row Actions */}
                          <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              {pendingAmt > 0 && (
                                <button
                                  type="button"
                                  data-testid={`mark-paid-btn-${exp.id}`}
                                  onClick={() => handleMarkPaid(exp)}
                                  title="Mark full amount as Paid"
                                  className="inline-flex items-center gap-1 rounded-full bg-[#30D158]/15 px-2.5 py-1 text-[11px] font-semibold text-[#146C2E] transition-colors hover:bg-[#30D158]/25 dark:text-[#30D158]"
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  Mark Paid
                                </button>
                              )}

                              <button
                                type="button"
                                aria-label={`Edit ${exp.title}`}
                                title="Edit expense"
                                onClick={() => {
                                  setEditingExpense(exp);
                                  setQuickAddOpen(true);
                                }}
                                className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#6E6E73] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:bg-white/[0.1] dark:hover:text-[#F5F5F7]"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                aria-label={`Duplicate ${exp.title}`}
                                title="Duplicate for today"
                                onClick={() => handleDuplicate(exp)}
                                className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#6E6E73] transition-colors hover:bg-black/[0.06] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:bg-white/[0.1] dark:hover:text-[#F5F5F7]"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </button>

                              <button
                                type="button"
                                aria-label={`Delete ${exp.title}`}
                                title="Delete expense"
                                onClick={() => handleDelete(exp)}
                                className="inline-flex h-7.5 w-7.5 items-center justify-center rounded-full text-[#6E6E73] transition-colors hover:bg-[#FF453A]/15 hover:text-[#D70015] dark:text-[#86868B] dark:hover:text-[#FF453A]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>

                {/* Sticky Footer Row */}
                <tfoot className="sticky bottom-0 z-10 border-t border-black/[0.1] bg-[#F5F5F7] font-semibold text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#161618] dark:text-[#F5F5F7]">
                  <tr>
                    <td colSpan={3} className="px-5 py-3.5 text-xs tracking-wide uppercase whitespace-nowrap">
                      Filtered Total ({filteredExpenses.length}{' '}
                      {filteredExpenses.length === 1 ? 'bill' : 'bills'})
                    </td>
                    <td colSpan={3} className="px-3.5 py-3.5 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                      <span className="text-[#146C2E] dark:text-[#30D158]">
                        Paid ₹{formatIndianMoney(filteredTotals.paid)}
                      </span>
                      <span className="mx-2 text-[#6E6E73]">·</span>
                      <span className="text-[#B25E00] dark:text-[#FF9F0A]">
                        Pending ₹{formatIndianMoney(filteredTotals.pending)}
                      </span>
                    </td>
                    <td className="px-3.5 py-3.5 text-right font-mono text-sm tabular-nums whitespace-nowrap">
                      ₹{formatIndianMoney(filteredTotals.amount)}
                    </td>
                    <td className="px-5 py-3.5 text-right text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
                      {periodLabel}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: VENDORS (UDHAAR / PAYABLES) & SITE PETTY CASH BOOK            */}
      {/* ==================================================================== */}
      {activeSubTab === 'vendors_petty' && (
        <VendorAndPettyCashTab
          data={data}
          periodExpenses={periodSiteExpenses}
          vendors={vendors}
          settings={settings}
          monthKey={monthKey}
          allMonths={allMonths}
          siteFilter={siteFilter}
          defaultSiteName={defaultSiteName}
          periodLabel={periodLabel}
          onDataChange={onDataChange}
          onUpsertVendor={onUpsertVendor}
          onDeleteVendor={onDeleteVendor}
          onExportVendorPdf={handleExportVendorPdf}
          onNotify={onNotify}
        />
      )}

      {/* ==================================================================== */}
      {/* MODALS: QUICK ADD / EDIT, AI SCANNER, RECEIPT LIGHTBOX               */}
      {/* ==================================================================== */}
      <ExpenseQuickAddModal
        isOpen={quickAddOpen}
        editingExpense={editingExpense}
        defaultSiteName={siteFilter === 'ALL' ? defaultSiteName : siteFilter}
        vendorSuggestions={vendorSuggestions}
        siteSuggestions={siteOptions}
        vendors={vendors}
        onQuickAddVendor={onUpsertVendor}
        onSave={handleSaveExpense}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingExpense(null);
        }}
      />

      <ExpenseAiScanModal
        isOpen={aiScanOpen}
        defaultSiteName={siteFilter === 'ALL' ? defaultSiteName : siteFilter}
        onSaveBatch={handleSaveBatchExpenses}
        onSwitchToManual={() => {
          setEditingExpense(null);
          setQuickAddOpen(true);
        }}
        onClose={() => setAiScanOpen(false)}
      />

      {/* Zoomed Receipt Lightbox */}
      {zoomedReceipt && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-label={`Receipt photo for ${zoomedReceipt.title}`}
          onClick={() => setZoomedReceipt(null)}
        >
          <div
            className="apple-modal-enter relative max-h-[90vh] max-w-xl overflow-hidden rounded-3xl border border-white/[0.14] bg-[#141416] p-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#F5F5F7]">
                  {zoomedReceipt.title}
                </h3>
                <p className="text-xs text-[#86868B]">{zoomedReceipt.vendor}</p>
              </div>
              <button
                type="button"
                aria-label="Close receipt preview"
                onClick={() => setZoomedReceipt(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.1] text-[#F5F5F7] hover:bg-white/[0.2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={zoomedReceipt.src}
              alt={`Receipt for ${zoomedReceipt.title}`}
              className="max-h-[75vh] w-full rounded-2xl object-contain"
            />
          </div>
        </div>
      )}
    </main>
  );
};
