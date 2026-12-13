import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  FileText,
  IndianRupee,
  Phone,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { ProjectSettings } from '../../types/billing.ts';
import type {
  PettyCashEntry,
  SettlementPaymentMode,
  SiteExpense,
  SiteExpensesData,
  VendorSettlement,
} from '../../types/expenses.ts';
import type {
  VendorDeleteMode,
  VendorMasterLedgerSummary,
  VendorProfile,
} from '../../types/vendors.ts';
import {
  applyVendorSettlement,
  buildPettyCashLedger,
  formatIndianMoney,
  formatVendorWhatsAppLedger,
  getExpenseDisplayStatus,
  getExpensePaidAmount,
  getExpensePendingAmount,
  roundMoney,
} from '../../utils/expenseCalculator.ts';
import {
  computeUnallocatedSettlementAmount,
  computeVendorMasterSummaries,
  normalizeVendorKey,
  type UpsertVendorInput,
} from '../../utils/vendorStorage.ts';
import { formatDateDDMMYYYY, getTodayIsoDate } from '../../utils/workerCalculator.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';
import { VendorFormModal } from './VendorFormModal.tsx';

interface VendorAndPettyCashTabProps {
  data: SiteExpensesData;
  periodExpenses: SiteExpense[];
  vendors: VendorProfile[];
  settings: ProjectSettings;
  monthKey: string;
  allMonths: boolean;
  siteFilter: string;
  defaultSiteName: string;
  periodLabel: string;
  onDataChange: React.Dispatch<React.SetStateAction<SiteExpensesData>>;
  onUpsertVendor: (input: UpsertVendorInput) => VendorProfile;
  onDeleteVendor: (
    target: { vendorId?: string; vendorName: string },
    mode: VendorDeleteMode
  ) => void;
  onExportVendorPdf: (params: {
    vendorName: string;
    bills: SiteExpense[];
    settlements: VendorSettlement[];
    periodLabel: string;
  }) => void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

const SETTLEMENT_MODES: SettlementPaymentMode[] = ['Cash', 'UPI', 'Bank'];

export const VendorAndPettyCashTab: React.FC<VendorAndPettyCashTabProps> = ({
  data,
  periodExpenses,
  vendors,
  settings,
  monthKey,
  allMonths,
  siteFilter,
  defaultSiteName,
  periodLabel,
  onDataChange,
  onUpsertVendor,
  onDeleteVendor,
  onExportVendorPdf,
  onNotify,
}) => {
  const [vendorScope, setVendorScope] = useState<'period' | 'all_time_pending'>('period');
  const [vendorSearch, setVendorSearch] = useState<string>('');
  const [expandedVendorKey, setExpandedVendorKey] = useState<string | null>(null);

  // Vendor Master Add / Edit / Safe Delete State
  const [vendorFormOpen, setVendorFormOpen] = useState<boolean>(false);
  const [editingVendor, setEditingVendor] = useState<VendorProfile | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{
    vendorId?: string;
    vendorName: string;
    allTimeBillCount: number;
    allTimePendingBalance: number;
  } | null>(null);

  // Settle Vendor Modal State
  const [settlingVendorName, setSettlingVendorName] = useState<string | null>(null);
  const [settleAmount, setSettleAmount] = useState<number>(0);
  const [settleDate, setSettleDate] = useState<string>(() => getTodayIsoDate());
  const [settleMode, setSettleMode] = useState<SettlementPaymentMode>('Cash');
  const [settleNote, setSettleNote] = useState<string>('');
  const [allocationMode, setAllocationMode] = useState<'fifo' | 'manual'>('fifo');
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);

  // Add Petty Cash Modal State
  const [pettyModalOpen, setPettyModalOpen] = useState<boolean>(false);
  const [pcType, setPcType] = useState<'CASH_IN' | 'CASH_RETURN'>('CASH_IN');
  const [pcAmount, setPcAmount] = useState<number>(10000);
  const [pcDate, setPcDate] = useState<string>(() => getTodayIsoDate());
  const [pcPerson, setPcPerson] = useState<string>('Supervisor Mahesh');
  const [pcMode, setPcMode] = useState<SettlementPaymentMode>('Cash');
  const [pcSiteName, setPcSiteName] = useState<string>(defaultSiteName);
  const [pcNote, setPcNote] = useState<string>('');

  // Site-filtered all-time expenses (so All-Time Pending Dues respects site filter if one is active)
  const siteScopedAllExpenses = useMemo(() => {
    if (siteFilter === 'ALL') return data.expenses;
    return data.expenses.filter(
      (e) => e.siteName.trim().toLowerCase() === siteFilter.trim().toLowerCase()
    );
  }, [data.expenses, siteFilter]);

  const activeVendorSourceExpenses = useMemo(() => {
    if (vendorScope === 'all_time_pending') {
      return siteScopedAllExpenses.filter((e) => getExpensePendingAmount(e) > 0);
    }
    return periodExpenses;
  }, [vendorScope, siteScopedAllExpenses, periodExpenses]);

  const vendorSummaries = useMemo(() => {
    const all = computeVendorMasterSummaries({
      vendors,
      expenses: activeVendorSourceExpenses,
      settlements: data.vendorSettlements,
      onlyWithPending: vendorScope === 'all_time_pending',
      includeZeroBillProfiles: true,
    });
    const q = vendorSearch.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (v) =>
        v.vendorName.toLowerCase().includes(q) ||
        (v.tradeCategory && v.tradeCategory.toLowerCase().includes(q)) ||
        (v.profile?.phone && v.profile.phone.toLowerCase().includes(q)) ||
        (v.profile?.gstin && v.profile.gstin.toLowerCase().includes(q))
    );
  }, [vendors, activeVendorSourceExpenses, data.vendorSettlements, vendorScope, vendorSearch]);

  const totalPendingUdhaar = useMemo(
    () => roundMoney(vendorSummaries.reduce((sum, v) => sum + v.pendingBalance, 0)),
    [vendorSummaries]
  );

  // Full all-time pending bills for the vendor currently open in Settle Modal
  const settlingVendorPendingBills = useMemo(() => {
    if (!settlingVendorName) return [];
    const key = normalizeVendorKey(settlingVendorName);
    return siteScopedAllExpenses
      .filter((e) => normalizeVendorKey(e.vendorName) === key && getExpensePendingAmount(e) > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [settlingVendorName, siteScopedAllExpenses]);

  const settlingVendorRemainingOpening = useMemo(() => {
    if (!settlingVendorName) return 0;
    const key = normalizeVendorKey(settlingVendorName);
    const profile = vendors.find((v) => normalizeVendorKey(v.name) === key);
    const opening = profile ? Math.max(0, roundMoney(profile.openingUdhaar || 0)) : 0;
    if (opening <= 0) return 0;
    const unalloc = roundMoney(
      data.vendorSettlements
        .filter((s) => normalizeVendorKey(s.vendorName) === key)
        .reduce((sum, s) => sum + computeUnallocatedSettlementAmount(s), 0)
    );
    return Math.max(0, roundMoney(opening - unalloc));
  }, [settlingVendorName, vendors, data.vendorSettlements]);

  const settlingVendorMaxDue = useMemo(
    () =>
      roundMoney(
        settlingVendorRemainingOpening +
          settlingVendorPendingBills.reduce((s, b) => s + getExpensePendingAmount(b), 0)
      ),
    [settlingVendorRemainingOpening, settlingVendorPendingBills]
  );

  // Live preview of FIFO or manual bill allocation inside Settle Modal
  const settlePreviewAllocations = useMemo(() => {
    const targetBills =
      allocationMode === 'manual' && selectedBillIds.length > 0
        ? settlingVendorPendingBills.filter((b) => selectedBillIds.includes(b.id))
        : settlingVendorPendingBills;
    let rem = Math.max(0, roundMoney(settleAmount));
    const map = new Map<string, { applied: number; remainingAfter: number }>();
    for (const bill of targetBills) {
      const due = getExpensePendingAmount(bill);
      const apply = roundMoney(Math.min(rem, due));
      map.set(bill.id, {
        applied: apply,
        remainingAfter: roundMoney(due - apply),
      });
      rem = roundMoney(rem - apply);
    }
    return map;
  }, [settlingVendorPendingBills, allocationMode, selectedBillIds, settleAmount]);

  // Petty Cash Running-Balance Ledger
  const pettyCashLedger = useMemo(
    () =>
      buildPettyCashLedger(data, {
        monthKey,
        allMonths,
        siteName: siteFilter,
      }),
    [data, monthKey, allMonths, siteFilter]
  );

  const openSettleModal = (vendorName: string) => {
    const key = normalizeVendorKey(vendorName);
    const pendingBills = siteScopedAllExpenses
      .filter((e) => normalizeVendorKey(e.vendorName) === key && getExpensePendingAmount(e) > 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const profile = vendors.find((v) => normalizeVendorKey(v.name) === key);
    const opening = profile ? Math.max(0, roundMoney(profile.openingUdhaar || 0)) : 0;
    const unalloc = roundMoney(
      data.vendorSettlements
        .filter((s) => normalizeVendorKey(s.vendorName) === key)
        .reduce((sum, s) => sum + computeUnallocatedSettlementAmount(s), 0)
    );
    const remainingOpening = Math.max(0, roundMoney(opening - unalloc));
    const totalDue = roundMoney(
      remainingOpening + pendingBills.reduce((s, b) => s + getExpensePendingAmount(b), 0)
    );
    setSettlingVendorName(vendorName);
    setSettleAmount(totalDue);
    setSettleDate(getTodayIsoDate());
    setSettleMode('Cash');
    setSettleNote('');
    setAllocationMode('fifo');
    setSelectedBillIds(pendingBills.map((b) => b.id));
  };

  const openEditVendorModal = (vendorSummary: VendorMasterLedgerSummary) => {
    if (vendorSummary.profile) {
      setEditingVendor(vendorSummary.profile);
    } else {
      // Unregistered legacy vendor from expenses -> open pre-filled to promote to Vendor Master
      setEditingVendor({
        id: '',
        name: vendorSummary.vendorName,
        tradeCategory: vendorSummary.tradeCategory || 'Materials',
        openingUdhaar: 0,
        createdAt: new Date().toISOString(),
      });
    }
    setVendorFormOpen(true);
  };

  const openDeleteVendorDialog = (vendorSummary: VendorMasterLedgerSummary) => {
    const key = normalizeVendorKey(vendorSummary.vendorName);
    const allTimeBills = data.expenses.filter(
      (e) => normalizeVendorKey(e.vendorName) === key
    );
    const billsPending = roundMoney(
      allTimeBills.reduce((sum, e) => sum + getExpensePendingAmount(e), 0)
    );
    const unalloc = roundMoney(
      data.vendorSettlements
        .filter((s) => normalizeVendorKey(s.vendorName) === key)
        .reduce((sum, s) => sum + computeUnallocatedSettlementAmount(s), 0)
    );
    const allTimePending = Math.max(
      0,
      roundMoney(vendorSummary.openingUdhaar + billsPending - unalloc)
    );
    setDeleteTarget({
      vendorId: vendorSummary.profile?.id,
      vendorName: vendorSummary.vendorName,
      allTimeBillCount: allTimeBills.length,
      allTimePendingBalance: allTimePending,
    });
  };

  const handleToggleBillSelection = (billId: string) => {
    setSelectedBillIds((prev) => {
      const exists = prev.includes(billId);
      const next = exists ? prev.filter((id) => id !== billId) : [...prev, billId];
      const nextSum = roundMoney(
        settlingVendorPendingBills
          .filter((b) => next.includes(b.id))
          .reduce((s, b) => s + getExpensePendingAmount(b), 0)
      );
      setSettleAmount(nextSum);
      return next;
    });
  };

  const handleConfirmVendorSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingVendorName) return;
    if (settleAmount <= 0) {
      onNotify('Enter a settlement amount greater than ₹0.', 'error');
      return;
    }
    if (
      allocationMode === 'manual' &&
      settlingVendorPendingBills.length > 0 &&
      selectedBillIds.length === 0
    ) {
      onNotify('Select at least one pending bill to settle.', 'error');
      return;
    }

    const result = applyVendorSettlement(data, {
      vendorName: settlingVendorName,
      amount: settleAmount,
      date: settleDate || getTodayIsoDate(),
      mode: settleMode,
      note: settleNote,
      selectedExpenseIds: allocationMode === 'manual' ? selectedBillIds : undefined,
      allowUnallocatedOverflow: settlingVendorRemainingOpening > 0,
    });

    onDataChange(result.nextData);
    const billSuffix =
      result.allocations.length > 0
        ? ` (${result.allocations.length} ${result.allocations.length === 1 ? 'bill' : 'bills'} updated)`
        : ' (applied to opening Udhaar)';
    onNotify(
      `Settled ₹${formatIndianMoney(result.settlement.amount)} to ${settlingVendorName} via ${settleMode}${billSuffix}`
    );
    setSettlingVendorName(null);
  };

  const handleCopyWhatsApp = async (vendorName: string) => {
    const key = vendorName.trim().toLowerCase();
    const bills = activeVendorSourceExpenses.filter(
      (e) => e.vendorName.trim().toLowerCase() === key
    );
    const settlements = data.vendorSettlements.filter(
      (s) => s.vendorName.trim().toLowerCase() === key
    );
    const summary = vendorSummaries.find((v) => v.vendorName.trim().toLowerCase() === key);
    if (!summary) return;

    const text = formatVendorWhatsAppLedger({
      contractorName: settings.contractorName || 'SS Construction',
      projectName: siteFilter === 'ALL' ? settings.projectName : siteFilter,
      periodLabel: vendorScope === 'all_time_pending' ? 'All-Time Pending Dues' : periodLabel,
      vendor: summary,
      bills,
      settlements,
    });

    try {
      await navigator.clipboard.writeText(text);
      onNotify(`Copied WhatsApp ledger for ${vendorName}`);
    } catch {
      onNotify(`Prepared ledger for ${vendorName} (clipboard blocked in preview)`, 'error');
    }
  };

  const handleAddPettyCash = (e: React.FormEvent) => {
    e.preventDefault();
    if (pcAmount <= 0) {
      onNotify('Enter a cash amount greater than ₹0.', 'error');
      return;
    }
    const newEntry: PettyCashEntry = {
      id: `pc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: pcDate || getTodayIsoDate(),
      siteName: pcSiteName.trim() || defaultSiteName,
      type: pcType,
      amount: roundMoney(pcAmount),
      givenToOrBy: pcPerson.trim() || 'Site Supervisor',
      mode: pcMode,
      note:
        pcNote.trim() ||
        (pcType === 'CASH_IN' ? 'Site imprest cash given' : 'Surplus cash returned to office'),
    };
    onDataChange((prev) => ({
      ...prev,
      pettyCash: [newEntry, ...prev.pettyCash],
    }));
    onNotify(
      pcType === 'CASH_IN'
        ? `Added +₹${formatIndianMoney(newEntry.amount)} to Site Petty Cash`
        : `Logged -₹${formatIndianMoney(newEntry.amount)} Cash Return`
    );
    setPettyModalOpen(false);
    setPcNote('');
  };

  const handleDeletePettyCashEntry = (entryId: string) => {
    onDataChange((prev) => ({
      ...prev,
      pettyCash: prev.pettyCash.filter((p) => p.id !== entryId),
    }));
    onNotify('Removed petty cash float entry');
  };

  return (
    <div
      data-testid="vendors-petty-tab"
      className="grid grid-cols-1 gap-6 xl:grid-cols-12"
    >
      {/* ================================================================== */}
      {/* PANEL A: VENDOR PAYABLES (UDHAAR LEDGER)                           */}
      {/* ================================================================== */}
      <section className="flex flex-col rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl sm:p-6 xl:col-span-7 dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
              Vendor Payables (Udhaar Ledger)
            </h2>
            <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
              {vendorScope === 'all_time_pending'
                ? 'Showing all-time unpaid supplier bills across every month'
                : `Supplier dues & settlements for ${periodLabel}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Selected Period vs All-Time Pending Dues Toggle */}
            <div className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.07] bg-black/[0.04] p-0.5 text-[11px] font-semibold dark:border-white/[0.09] dark:bg-white/[0.06]">
              <button
                type="button"
                onClick={() => setVendorScope('period')}
                className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                  vendorScope === 'period'
                    ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                Selected Period
              </button>
              <button
                type="button"
                data-testid="toggle-all-time-dues"
                onClick={() => setVendorScope('all_time_pending')}
                className={`rounded-full px-3 py-1 transition-all whitespace-nowrap ${
                  vendorScope === 'all_time_pending'
                    ? 'bg-[#FF9F0A] text-black shadow-xs'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                All-Time Pending Dues
              </button>
            </div>

            {/* + Add Vendor Apple Primary Pill */}
            <button
              type="button"
              data-testid="open-add-vendor-btn"
              onClick={() => {
                setEditingVendor(null);
                setVendorFormOpen(true);
              }}
              className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Vendor</span>
            </button>
          </div>
        </div>

        {/* Search + Total Pending Strip */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#86868B]" />
            <input
              type="search"
              aria-label="Search suppliers"
              value={vendorSearch}
              onChange={(e) => setVendorSearch(e.target.value)}
              placeholder="Search supplier / vendor..."
              className="h-9 w-full rounded-xl border border-black/[0.08] bg-black/[0.03] pl-8.5 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50 dark:focus:bg-[#141416]"
            />
          </div>

          <div className="flex items-center gap-3 rounded-2xl border border-black/[0.06] bg-black/[0.025] px-3.5 py-2 text-xs dark:border-white/[0.08] dark:bg-[#0A0A0C]">
            <span className="text-[#6E6E73] dark:text-[#86868B]">
              {vendorSummaries.length}{' '}
              {vendorSummaries.length === 1 ? 'supplier' : 'suppliers'}
            </span>
            <span className="text-black/15 dark:text-white/15">|</span>
            <span className="font-mono font-semibold tabular-nums text-[#B25E00] dark:text-[#FF9F0A]">
              Udhaar: ₹{formatIndianMoney(totalPendingUdhaar)}
            </span>
          </div>
        </div>

        {/* Vendor Cards List */}
        <div className="mt-4 space-y-2.5">
          {vendorSummaries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-black/[0.1] py-12 text-center text-xs text-[#6E6E73] dark:border-white/[0.12] dark:text-[#86868B]">
              {vendorScope === 'all_time_pending'
                ? 'All supplier accounts are settled — ₹0 pending Udhaar!'
                : 'No vendor expenses recorded for this period yet.'}
            </div>
          ) : (
            vendorSummaries.map((vendor) => {
              const vKey = normalizeVendorKey(vendor.vendorName);
              const vSlug = vKey.replace(/\s+/g, '-');
              const isExpanded = expandedVendorKey === vKey;
              const vendorBills = activeVendorSourceExpenses
                .filter((e) => normalizeVendorKey(e.vendorName) === vKey)
                .sort((a, b) => b.date.localeCompare(a.date));
              const vendorSettlements = data.vendorSettlements
                .filter((s) => normalizeVendorKey(s.vendorName) === vKey)
                .sort((a, b) => b.date.localeCompare(a.date));

              return (
                <div
                  key={vKey}
                  data-testid={`vendor-card-${vSlug}`}
                  className={`overflow-hidden rounded-2xl border transition-all ${
                    vendor.pendingBalance > 0
                      ? 'border-[#FF9F0A]/25 bg-[#FF9F0A]/[0.03] dark:border-[#FF9F0A]/25 dark:bg-[#FF9F0A]/[0.04]'
                      : 'border-black/[0.06] bg-black/[0.015] dark:border-white/[0.08] dark:bg-white/[0.02]'
                  }`}
                >
                  {/* Vendor Summary Row */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
                    <button
                      type="button"
                      onClick={() => setExpandedVendorKey(isExpanded ? null : vKey)}
                      className="flex min-w-[200px] flex-1 items-center gap-2.5 text-left"
                    >
                      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#6E6E73] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#86868B]">
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {vendor.vendorName}
                          </span>
                          {vendor.tradeCategory && (
                            <span className="rounded-full border border-black/[0.08] bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[#1D1D1F]/80 dark:border-white/[0.1] dark:bg-white/[0.07] dark:text-[#E5E5EA]">
                              {vendor.tradeCategory}
                            </span>
                          )}
                          <span className="rounded-full border border-black/[0.07] bg-black/[0.04] px-2 py-0.5 text-[10px] font-medium text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-[#86868B]">
                            {vendor.totalBillsCount}{' '}
                            {vendor.totalBillsCount === 1 ? 'bill' : 'bills'}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] tabular-nums text-[#6E6E73] dark:text-[#86868B]">
                          {vendor.openingUdhaar > 0 && (
                            <span className="text-[#B25E00] dark:text-[#FF9F0A]">
                              Opening ₹{formatIndianMoney(vendor.openingUdhaar)}
                            </span>
                          )}
                          <span>Billed ₹{formatIndianMoney(vendor.totalBilled)}</span>
                          <span className="text-[#146C2E] dark:text-[#30D158]">
                            Paid ₹{formatIndianMoney(vendor.totalPaid)}
                          </span>
                        </div>
                      </div>
                    </button>

                    {/* Right: Pending Balance + Actions */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div className="mr-1 text-right font-mono tabular-nums">
                        {vendor.pendingBalance > 0 ? (
                          <>
                            <div
                              data-testid={`vendor-pending-${vSlug}`}
                              className="text-sm font-semibold text-[#B25E00] dark:text-[#FF9F0A]"
                            >
                              ₹{formatIndianMoney(vendor.pendingBalance)}
                            </div>
                            <div className="text-[10px] font-medium text-[#D70015] dark:text-[#FF453A]">
                              {vendor.pendingBillsCount > 0
                                ? `${vendor.pendingBillsCount} pending Udhaar`
                                : 'Opening Udhaar'}
                            </div>
                          </>
                        ) : (
                          <span className="inline-flex rounded-full bg-[#30D158]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#146C2E] dark:text-[#30D158]">
                            Settled
                          </span>
                        )}
                      </div>

                      {vendor.pendingBalance > 0 && (
                        <button
                          type="button"
                          onClick={() => openSettleModal(vendor.vendorName)}
                          className="inline-flex h-8 items-center gap-1 rounded-full bg-[#1D1D1F] px-3 text-[11px] font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
                        >
                          <IndianRupee className="h-3 w-3" />
                          <span>Settle / Pay</span>
                        </button>
                      )}

                      <button
                        type="button"
                        title="Download individual Vendor Statement PDF"
                        onClick={() =>
                          onExportVendorPdf({
                            vendorName: vendor.vendorName,
                            bills: vendorBills,
                            settlements: vendorSettlements,
                            periodLabel:
                              vendorScope === 'all_time_pending'
                                ? 'All-Time Pending Dues'
                                : periodLabel,
                          })
                        }
                        className="inline-flex h-8 items-center gap-1 rounded-full border border-black/[0.08] bg-white px-2.5 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.05] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12] whitespace-nowrap"
                      >
                        <FileText className="h-3 w-3" />
                        <span>PDF</span>
                      </button>

                      <button
                        type="button"
                        title="Copy WhatsApp Ledger summary"
                        aria-label={`Copy WhatsApp ledger for ${vendor.vendorName}`}
                        onClick={() => handleCopyWhatsApp(vendor.vendorName)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12] dark:hover:text-[#F5F5F7]"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        data-testid={`edit-vendor-btn-${vSlug}`}
                        title={`Edit ${vendor.vendorName}`}
                        aria-label={`Edit vendor ${vendor.vendorName}`}
                        onClick={() => openEditVendorModal(vendor)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:bg-white/[0.12] dark:hover:text-[#F5F5F7]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>

                      <button
                        type="button"
                        data-testid={`delete-vendor-btn-${vSlug}`}
                        title={`Delete ${vendor.vendorName}`}
                        aria-label={`Delete vendor ${vendor.vendorName}`}
                        onClick={() => openDeleteVendorDialog(vendor)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-white text-[#6E6E73] transition-colors hover:border-[#FF453A]/35 hover:bg-[#FF453A]/15 hover:text-[#D70015] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#86868B] dark:hover:border-[#FF453A]/40 dark:hover:bg-[#FF453A]/20 dark:hover:text-[#FF453A]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Expanded Profile Details, Itemized Bills & Settlement History */}
                  {isExpanded && (
                    <div className="border-t border-black/[0.06] bg-white/70 px-4 py-3.5 dark:border-white/[0.08] dark:bg-black/35">
                      {vendor.profile &&
                        (vendor.profile.phone ||
                          vendor.profile.gstin ||
                          vendor.profile.bankOrUpi ||
                          vendor.profile.address ||
                          vendor.profile.notes) && (
                          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-black/[0.05] bg-black/[0.02] px-3 py-2 text-[11px] text-[#6E6E73] dark:border-white/[0.07] dark:bg-white/[0.03] dark:text-[#86868B]">
                            {vendor.profile.phone && (
                              <span className="inline-flex items-center gap-1 font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">
                                <Phone className="h-3 w-3 text-[#6E6E73]" />
                                {vendor.profile.phone}
                              </span>
                            )}
                            {vendor.profile.gstin && (
                              <span className="font-mono">GSTIN: {vendor.profile.gstin}</span>
                            )}
                            {vendor.profile.bankOrUpi && (
                              <span>UPI/Bank: {vendor.profile.bankOrUpi}</span>
                            )}
                            {vendor.profile.address && (
                              <span>{vendor.profile.address}</span>
                            )}
                            {vendor.profile.notes && (
                              <span className="italic">{vendor.profile.notes}</span>
                            )}
                          </div>
                        )}

                      <div className="text-[10.5px] font-semibold tracking-[0.05em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                        Itemized Bills ({vendorBills.length})
                      </div>
                      <div className="mt-2 divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                        {vendorBills.map((bill) => {
                          const paid = getExpensePaidAmount(bill);
                          const due = getExpensePendingAmount(bill);
                          const st = getExpenseDisplayStatus(bill);
                          return (
                            <div
                              key={bill.id}
                              className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                  {bill.title}
                                  {bill.billNo && (
                                    <span className="ml-1.5 font-mono text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                                      #{bill.billNo}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                                  {formatDateDDMMYYYY(bill.date)} · {bill.category} ·{' '}
                                  {bill.siteName}
                                </div>
                              </div>
                              <div className="flex items-center gap-3 font-mono tabular-nums">
                                <div className="text-right">
                                  <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                    ₹{formatIndianMoney(bill.amount)}
                                  </div>
                                  {due > 0 && (
                                    <div className="text-[10px] text-[#B25E00] dark:text-[#FF9F0A]">
                                      Paid ₹{formatIndianMoney(paid)} · Due ₹
                                      {formatIndianMoney(due)}
                                    </div>
                                  )}
                                </div>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                    st === 'PAID'
                                      ? 'bg-[#30D158]/15 text-[#146C2E] dark:text-[#30D158]'
                                      : st === 'PARTIAL'
                                        ? 'bg-[#FF9F0A]/15 text-[#B25E00] dark:text-[#FF9F0A]'
                                        : 'bg-[#FF453A]/15 text-[#D70015] dark:text-[#FF453A]'
                                  }`}
                                >
                                  {st === 'PAID' ? 'Paid' : st === 'PARTIAL' ? 'Partial' : 'Pending'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Settlement History */}
                      <div className="mt-4 border-t border-black/[0.06] pt-3 dark:border-white/[0.07]">
                        <div className="text-[10.5px] font-semibold tracking-[0.05em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                          Settlement History ({vendorSettlements.length})
                        </div>
                        {vendorSettlements.length === 0 ? (
                          <p className="mt-1.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                            No ledger settlements logged for this supplier yet.
                          </p>
                        ) : (
                          <div className="mt-2 space-y-1.5">
                            {vendorSettlements.map((s) => (
                              <div
                                key={s.id}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-black/[0.05] bg-black/[0.02] px-3 py-2 text-xs dark:border-white/[0.07] dark:bg-white/[0.03]"
                              >
                                <div>
                                  <span className="font-mono text-[11px] font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                    {formatDateDDMMYYYY(s.date)}
                                  </span>
                                  <span className="mx-1.5 text-[#6E6E73]">·</span>
                                  <span className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                                    {s.mode}
                                  </span>
                                  <span className="ml-1.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                                    ({s.linkedExpenseIds.length || 1}{' '}
                                    {s.linkedExpenseIds.length === 1 ? 'bill' : 'bills'})
                                  </span>
                                  {s.note && (
                                    <div className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                                      {s.note}
                                    </div>
                                  )}
                                </div>
                                <span className="font-mono font-semibold tabular-nums text-[#146C2E] dark:text-[#30D158]">
                                  Paid ₹{formatIndianMoney(s.amount)}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* ================================================================== */}
      {/* PANEL B: SITE PETTY CASH / CASH-IN-HAND BOOK                       */}
      {/* ================================================================== */}
      <section className="flex flex-col rounded-3xl border border-black/[0.06] bg-white/90 p-5 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl sm:p-6 xl:col-span-5 dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
              Site Petty Cash Book
            </h2>
            <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
              Cash-in-hand imprest &amp; running balance ({periodLabel})
            </p>
          </div>
          <button
            type="button"
            data-testid="open-add-petty-cash-btn"
            onClick={() => {
              setPcType('CASH_IN');
              setPcAmount(10000);
              setPcDate(getTodayIsoDate());
              setPcSiteName(siteFilter === 'ALL' ? defaultSiteName : siteFilter);
              setPettyModalOpen(true);
            }}
            className="inline-flex h-8.5 items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Site Cash / Imprest</span>
          </button>
        </div>

        {/* Live Cash-in-Hand KPI Strip */}
        <div className="mt-4 rounded-2xl border border-black/[0.07] bg-black/[0.025] p-4 dark:border-white/[0.09] dark:bg-[#0A0A0C]">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <div className="text-[10.5px] font-semibold tracking-[0.05em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Current Cash-in-Hand Balance
              </div>
              <div
                data-testid="petty-cash-balance"
                className={`mt-1 font-mono text-2xl font-semibold tracking-tight tabular-nums ${
                  pettyCashLedger.balanceInHand >= 0
                    ? 'text-[#146C2E] dark:text-[#30D158]'
                    : 'text-[#D70015] dark:text-[#FF453A]'
                }`}
              >
                {pettyCashLedger.balanceInHand < 0 ? '-' : ''}₹
                {formatIndianMoney(Math.abs(pettyCashLedger.balanceInHand))}
              </div>
            </div>
            <Wallet className="h-5 w-5 text-[#6E6E73] dark:text-[#86868B]" />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-black/[0.06] pt-3 font-mono text-xs tabular-nums dark:border-white/[0.08]">
            <div>
              <span className="block text-[10px] font-sans uppercase text-[#6E6E73] dark:text-[#86868B]">
                Cash Given In (Inflow)
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#146C2E] dark:text-[#30D158]">
                <ArrowDownLeft className="h-3 w-3" />+₹
                {formatIndianMoney(pettyCashLedger.totalCashIn)}
              </span>
            </div>
            <div>
              <span className="block text-[10px] font-sans uppercase text-[#6E6E73] dark:text-[#86868B]">
                Cash Spent &amp; Settled
              </span>
              <span className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#D70015] dark:text-[#FF453A]">
                <ArrowUpRight className="h-3 w-3" />-₹
                {formatIndianMoney(pettyCashLedger.totalCashOut)}
              </span>
            </div>
          </div>
        </div>

        {/* Chronological Running-Balance Table */}
        <div className="mt-4 overflow-hidden rounded-2xl border border-black/[0.06] dark:border-white/[0.08]">
          <div className="max-h-[460px] overflow-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead className="sticky top-0 z-10 border-b border-black/[0.06] bg-[#F5F5F7] text-[10px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:border-white/[0.08] dark:bg-[#161618] dark:text-[#86868B]">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-2.5 py-2.5">Particulars</th>
                  <th className="px-2.5 py-2.5 text-right">In / Out</th>
                  <th className="px-3 py-2.5 text-right">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                {pettyCashLedger.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-10 text-center text-xs text-[#6E6E73] dark:text-[#86868B]"
                    >
                      No cash inflows or cash-mode expenses in this period yet.
                    </td>
                  </tr>
                ) : (
                  pettyCashLedger.rows.map((row) => {
                    const isCashIn = row.cashIn > 0;
                    const isManualFloat =
                      row.kind === 'CASH_IN' || row.kind === 'CASH_RETURN';
                    return (
                      <tr
                        key={row.id}
                        className="transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.025]"
                      >
                        <td className="px-3 py-2.5 align-top font-mono text-[11px] tabular-nums whitespace-nowrap text-[#6E6E73] dark:text-[#86868B]">
                          {formatDateDDMMYYYY(row.date)}
                        </td>
                        <td className="px-2.5 py-2.5 align-top">
                          <div className="font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                            {row.particulars}
                          </div>
                          <div className="mt-0.5 text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                            {row.partyOrPerson}
                            {row.note ? ` · ${row.note}` : ''}
                          </div>
                        </td>
                        <td className="px-2.5 py-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                          {isCashIn ? (
                            <span className="font-semibold text-[#146C2E] dark:text-[#30D158]">
                              +₹{formatIndianMoney(row.cashIn)}
                            </span>
                          ) : (
                            <span className="font-semibold text-[#D70015] dark:text-[#FF453A]">
                              -₹{formatIndianMoney(row.cashOut)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 align-top text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={`font-semibold ${
                                row.runningBalance >= 0
                                  ? 'text-[#1D1D1F] dark:text-[#F5F5F7]'
                                  : 'text-[#D70015] dark:text-[#FF453A]'
                              }`}
                            >
                              {row.runningBalance < 0 ? '-' : ''}₹
                              {formatIndianMoney(Math.abs(row.runningBalance))}
                            </span>
                            {isManualFloat && (
                              <button
                                type="button"
                                aria-label="Delete cash float entry"
                                title="Remove float entry"
                                onClick={() => handleDeletePettyCashEntry(row.sourceId)}
                                className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[#6E6E73] transition-colors hover:bg-[#FF453A]/15 hover:text-[#D70015] dark:text-[#86868B] dark:hover:text-[#FF453A]"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ================================================================== */}
      {/* MODAL 1: SETTLE / PAY VENDOR (FIFO OR MANUAL BILL SELECTION)       */}
      {/* ================================================================== */}
      {settlingVendorName && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label={`Settle vendor ${settlingVendorName}`}
        >
          <form
            onSubmit={handleConfirmVendorSettlement}
            className="apple-modal-enter flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#141416]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div>
                <h3 className="text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Settle / Pay Vendor
                </h3>
                <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
                  {settlingVendorName} · Pending Udhaar{' '}
                  <span className="font-mono font-semibold text-[#B25E00] dark:text-[#FF9F0A]">
                    ₹{formatIndianMoney(settlingVendorMaxDue)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close settle vendor modal"
                onClick={() => setSettlingVendorName(null)}
                className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] hover:bg-black/[0.09] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#86868B] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
              {/* Amount + Quick Fill Pills */}
              <div className="rounded-2xl border border-black/[0.06] bg-black/[0.02] p-4 dark:border-white/[0.08] dark:bg-white/[0.025]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Payment Amount (₹) *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSettleAmount(settlingVendorMaxDue)}
                      className="rounded-full border border-black/[0.08] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1D1D1F] hover:bg-black/[0.05] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7]"
                    >
                      Full (₹{formatIndianMoney(settlingVendorMaxDue)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettleAmount(roundMoney(settlingVendorMaxDue / 2))}
                      className="rounded-full border border-black/[0.08] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1D1D1F] hover:bg-black/[0.05] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7]"
                    >
                      50%
                    </button>
                  </div>
                </div>
                <div className="mt-2">
                  <WheelNumberInput
                    value={settleAmount}
                    onChange={(v) => setSettleAmount(Math.max(0, roundMoney(v)))}
                    min={0}
                    max={settlingVendorMaxDue}
                    step={500}
                    prefix="₹"
                    ariaLabel="Vendor settlement amount"
                    tone="emerald"
                  />
                </div>
              </div>

              {/* Date + Mode */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Settlement Date
                  </label>
                  <input
                    type="date"
                    value={settleDate}
                    onChange={(e) => setSettleDate(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 font-mono text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Payment Mode
                  </label>
                  <div className="mt-1.5 flex items-center gap-1.5">
                    {SETTLEMENT_MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSettleMode(m)}
                        className={`h-10 flex-1 rounded-xl text-xs font-semibold transition-all ${
                          settleMode === m
                            ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                            : 'border border-black/[0.08] bg-black/[0.025] text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.04] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Allocation Strategy: FIFO vs Manual Selection */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Bill Allocation ({settlingVendorPendingBills.length} pending)
                  </span>
                  <div className="inline-flex rounded-full border border-black/[0.07] bg-black/[0.04] p-0.5 text-[10.5px] font-semibold dark:border-white/[0.09] dark:bg-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => setAllocationMode('fifo')}
                      className={`rounded-full px-2.5 py-0.5 ${
                        allocationMode === 'fifo'
                          ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                          : 'text-[#6E6E73] dark:text-[#86868B]'
                      }`}
                    >
                      Auto FIFO (Oldest First)
                    </button>
                    <button
                      type="button"
                      onClick={() => setAllocationMode('manual')}
                      className={`rounded-full px-2.5 py-0.5 ${
                        allocationMode === 'manual'
                          ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                          : 'text-[#6E6E73] dark:text-[#86868B]'
                      }`}
                    >
                      Select Specific Bills
                    </button>
                  </div>
                </div>

                <div className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-2xl border border-black/[0.07] bg-black/[0.02] p-2.5 dark:border-white/[0.08] dark:bg-[#0A0A0C]">
                  {settlingVendorPendingBills.map((bill) => {
                    const due = getExpensePendingAmount(bill);
                    const preview = settlePreviewAllocations.get(bill.id);
                    const checked =
                      allocationMode === 'fifo' || selectedBillIds.includes(bill.id);
                    return (
                      <label
                        key={bill.id}
                        className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 text-xs transition-colors ${
                          checked
                            ? 'bg-white dark:bg-white/[0.06]'
                            : 'opacity-50 hover:opacity-80'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {allocationMode === 'manual' && (
                            <input
                              type="checkbox"
                              checked={selectedBillIds.includes(bill.id)}
                              onChange={() => handleToggleBillSelection(bill.id)}
                              className="h-4 w-4 rounded accent-[#1D1D1F] dark:accent-white"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {bill.title}
                            </div>
                            <div className="text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                              {formatDateDDMMYYYY(bill.date)} · Due ₹{formatIndianMoney(due)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right font-mono text-[11px] tabular-nums shrink-0">
                          {preview && preview.applied > 0 ? (
                            <>
                              <div className="font-semibold text-[#146C2E] dark:text-[#30D158]">
                                Pay ₹{formatIndianMoney(preview.applied)}
                              </div>
                              <div className="text-[10px] text-[#6E6E73] dark:text-[#86868B]">
                                {preview.remainingAfter <= 0
                                  ? 'Will mark PAID'
                                  : `Rem ₹${formatIndianMoney(preview.remainingAfter)}`}
                              </div>
                            </>
                          ) : (
                            <span className="text-[#6E6E73] dark:text-[#86868B]">—</span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Note */}
              <div>
                <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Reference / Note (Optional)
                </label>
                <input
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  placeholder="e.g., UTR ref / Paid to shop counter in cash"
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                />
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div className="text-xs text-[#6E6E73] dark:text-[#86868B]">
                {settleMode === 'Cash'
                  ? 'Will auto-deduct from Site Petty Cash Book'
                  : `Logged under ${settleMode} vendor settlements`}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSettlingVendorName(null)}
                  className="rounded-full border border-black/[0.08] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
                >
                  Confirm Payment (₹{formatIndianMoney(settleAmount)})
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 2: ADD SITE CASH / IMPREST ENTRY                             */}
      {/* ================================================================== */}
      {pettyModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label="Add Site Cash or Imprest"
        >
          <form
            onSubmit={handleAddPettyCash}
            className="apple-modal-enter flex w-full max-w-md flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#141416]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
          >
            <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div>
                <h3 className="text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Add Site Cash / Imprest
                </h3>
                <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
                  Record cash float handed to supervisor or returned to office
                </p>
              </div>
              <button
                type="button"
                aria-label="Close petty cash modal"
                onClick={() => setPettyModalOpen(false)}
                className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] hover:bg-black/[0.09] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#86868B] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              {/* Type Toggle */}
              <div className="grid grid-cols-2 gap-1.5 rounded-full border border-black/[0.07] bg-black/[0.04] p-1 text-xs font-semibold dark:border-white/[0.09] dark:bg-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setPcType('CASH_IN')}
                  className={`rounded-full py-1.5 transition-all ${
                    pcType === 'CASH_IN'
                      ? 'bg-[#30D158] text-black'
                      : 'text-[#6E6E73] dark:text-[#86868B]'
                  }`}
                >
                  + Cash Given to Site
                </button>
                <button
                  type="button"
                  onClick={() => setPcType('CASH_RETURN')}
                  className={`rounded-full py-1.5 transition-all ${
                    pcType === 'CASH_RETURN'
                      ? 'bg-[#FF453A] text-white'
                      : 'text-[#6E6E73] dark:text-[#86868B]'
                  }`}
                >
                  - Cash Returned
                </button>
              </div>

              {/* Amount */}
              <div>
                <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Amount (₹) *
                </label>
                <div className="mt-1.5">
                  <WheelNumberInput
                    value={pcAmount}
                    onChange={(v) => setPcAmount(Math.max(0, roundMoney(v)))}
                    min={0}
                    step={1000}
                    prefix="₹"
                    ariaLabel="Petty cash amount"
                  />
                </div>
              </div>

              {/* Date + Mode */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Date
                  </label>
                  <input
                    type="date"
                    value={pcDate}
                    onChange={(e) => setPcDate(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 font-mono text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Transfer Mode
                  </label>
                  <select
                    value={pcMode}
                    onChange={(e) => setPcMode(e.target.value as SettlementPaymentMode)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 text-xs font-medium text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank">Bank</option>
                  </select>
                </div>
              </div>

              {/* Supervisor / Person + Site */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Given To / Supervisor
                  </label>
                  <input
                    type="text"
                    value={pcPerson}
                    onChange={(e) => setPcPerson(e.target.value)}
                    placeholder="e.g., Supervisor Mahesh"
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Site Name
                  </label>
                  <input
                    type="text"
                    value={pcSiteName}
                    onChange={(e) => setPcSiteName(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                  />
                </div>
              </div>

              {/* Note */}
              <div>
                <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Note / Purpose
                </label>
                <input
                  type="text"
                  value={pcNote}
                  onChange={(e) => setPcNote(e.target.value)}
                  placeholder="e.g., Weekly site petty cash refill"
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50 dark:focus:bg-[#141416]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setPettyModalOpen(false)}
                className="rounded-full border border-black/[0.08] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
              >
                Save Cash Entry
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL 3: ADD / EDIT VENDOR MASTER PROFILE                          */}
      {/* ================================================================== */}
      <VendorFormModal
        isOpen={vendorFormOpen}
        editingVendor={editingVendor && editingVendor.id ? editingVendor : null}
        existingVendors={vendors}
        initialName={editingVendor && !editingVendor.id ? editingVendor.name : ''}
        onSave={(input) => {
          onUpsertVendor(input);
          setVendorFormOpen(false);
          setEditingVendor(null);
        }}
        onClose={() => {
          setVendorFormOpen(false);
          setEditingVendor(null);
        }}
      />

      {/* ================================================================== */}
      {/* MODAL 4: SAFE DELETE VENDOR CONFIRMATION DIALOG                    */}
      {/* ================================================================== */}
      {deleteTarget && (
        <div
          data-testid="delete-vendor-confirm-modal"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
          role="dialog"
          aria-modal="true"
          aria-label={`Delete vendor ${deleteTarget.vendorName}`}
        >
          <div className="apple-modal-enter w-full max-w-md overflow-hidden rounded-3xl border border-black/[0.08] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#141416]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
            <div className="flex items-start justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-[#FF453A]/15 text-[#D70015] dark:text-[#FF453A]">
                  <AlertTriangle className="h-4.5 w-4.5" />
                </span>
                <div>
                  <h3 className="text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Delete Vendor
                  </h3>
                  <p className="text-xs text-[#6E6E73] dark:text-[#86868B]">
                    {deleteTarget.vendorName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close delete vendor confirmation"
                onClick={() => setDeleteTarget(null)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] hover:bg-black/[0.09] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#86868B] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-5">
              {deleteTarget.allTimeBillCount === 0 &&
              deleteTarget.allTimePendingBalance <= 0 ? (
                <p className="text-xs leading-relaxed text-[#6E6E73] dark:text-[#86868B]">
                  <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                    {deleteTarget.vendorName}
                  </strong>{' '}
                  has no linked bills or pending Udhaar. Removing this vendor will delete it
                  from your Vendor Master directory immediately.
                </p>
              ) : (
                <>
                  <div className="rounded-2xl border border-[#FF9F0A]/30 bg-[#FF9F0A]/[0.07] p-3.5 text-xs">
                    <div className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                      Linked History Detected
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11.5px] tabular-nums">
                      <span className="text-[#6E6E73] dark:text-[#A1A1A6]">
                        Linked Bills:{' '}
                        <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                          {deleteTarget.allTimeBillCount}
                        </strong>
                      </span>
                      <span className="text-[#B25E00] dark:text-[#FF9F0A]">
                        Pending Udhaar: ₹
                        {formatIndianMoney(deleteTarget.allTimePendingBalance)}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-[#6E6E73] dark:text-[#86868B]">
                    Choose whether to keep past expense bills intact for your accounts, or
                    permanently erase the vendor together with all linked bills and settlements.
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-col gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
              {deleteTarget.allTimeBillCount === 0 &&
              deleteTarget.allTimePendingBalance <= 0 ? (
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    className="rounded-full border border-black/[0.08] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    data-testid="delete-vendor-confirm-btn"
                    onClick={() => {
                      onDeleteVendor(
                        {
                          vendorId: deleteTarget.vendorId,
                          vendorName: deleteTarget.vendorName,
                        },
                        'PROFILE_ONLY'
                      );
                      setDeleteTarget(null);
                    }}
                    className="rounded-full bg-[#FF453A] px-5 py-2 text-xs font-semibold text-white transition-all hover:bg-[#D70015] active:scale-[0.98]"
                  >
                    Delete Vendor
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="delete-vendor-profile-only-btn"
                    onClick={() => {
                      onDeleteVendor(
                        {
                          vendorId: deleteTarget.vendorId,
                          vendorName: deleteTarget.vendorName,
                        },
                        'PROFILE_ONLY'
                      );
                      setDeleteTarget(null);
                    }}
                    className="w-full rounded-full border border-black/[0.12] bg-black/[0.04] px-4 py-2.5 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.14] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
                  >
                    Delete Vendor Profile Only (Keep {deleteTarget.allTimeBillCount} Past{' '}
                    {deleteTarget.allTimeBillCount === 1 ? 'Bill' : 'Bills'})
                  </button>
                  <button
                    type="button"
                    data-testid="delete-vendor-with-bills-btn"
                    onClick={() => {
                      onDeleteVendor(
                        {
                          vendorId: deleteTarget.vendorId,
                          vendorName: deleteTarget.vendorName,
                        },
                        'WITH_LINKED_BILLS'
                      );
                      setDeleteTarget(null);
                    }}
                    className="w-full rounded-full bg-[#FF453A] px-4 py-2.5 text-xs font-semibold text-white transition-all hover:bg-[#D70015] active:scale-[0.98]"
                  >
                    Delete Vendor &amp; All Linked Bills ({deleteTarget.allTimeBillCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(null)}
                    className="w-full rounded-full py-2 text-xs font-medium text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
                  >
                    Cancel
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
