import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  EXPENSE_UNITS,
  GST_RATES,
  STANDARD_EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type ExpensePaymentMode,
  type ParsedExpenseDraft,
  type SiteExpense,
} from '../../types/expenses.ts';
import type { VendorProfile } from '../../types/vendors.ts';
import { normalizeVendorKey, type UpsertVendorInput } from '../../utils/vendorStorage.ts';
import {
  compressReceiptImageToDataUrl,
  computeExpenseGstBreakdown,
  formatIndianMoney,
  normalizeExpenseRecord,
  roundMoney,
} from '../../utils/expenseCalculator.ts';
import {
  formatDateDDMMYYYY,
  getTodayIsoDate,
  shiftIsoDate,
} from '../../utils/workerCalculator.ts';
import { parseSiteExpensesWithGemini } from '../../services/expenseAiParser.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';
import { ModalPortal } from '../common/ModalPortal.tsx';
import { VendorFormModal } from './VendorFormModal.tsx';

const PAYMENT_MODES: ExpensePaymentMode[] = ['Cash', 'UPI', 'Bank', 'Credit'];

interface ExpenseQuickAddModalProps {
  isOpen: boolean;
  editingExpense: SiteExpense | null;
  defaultSiteName: string;
  vendorSuggestions: string[];
  siteSuggestions: string[];
  vendors?: VendorProfile[];
  onQuickAddVendor?: (input: UpsertVendorInput) => VendorProfile;
  onSave: (expense: SiteExpense, isEdit: boolean) => void;
  onClose: () => void;
}

export const ExpenseQuickAddModal: React.FC<ExpenseQuickAddModalProps> = ({
  isOpen,
  editingExpense,
  defaultSiteName,
  vendorSuggestions,
  siteSuggestions,
  vendors = [],
  onQuickAddVendor,
  onSave,
  onClose,
}) => {
  const [date, setDate] = useState<string>(() => getTodayIsoDate());
  const [siteName, setSiteName] = useState<string>(defaultSiteName || 'ALIBAUG T2');
  const [category, setCategory] = useState<ExpenseCategory>('Materials');
  const [title, setTitle] = useState<string>('');
  const [vendorName, setVendorName] = useState<string>('');
  const [useCustomVendor, setUseCustomVendor] = useState<boolean>(false);
  const [inlineVendorModalOpen, setInlineVendorModalOpen] = useState<boolean>(false);
  const [billNo, setBillNo] = useState<string>('');
  const [qty, setQty] = useState<number>(0);
  const [unit, setUnit] = useState<string>('Nos');
  const [unitRate, setUnitRate] = useState<number>(0);
  const [amount, setAmount] = useState<number>(0);
  const [hasGst, setHasGst] = useState<boolean>(false);
  const [gstPercent, setGstPercent] = useState<number>(18);
  const [isPendingCredit, setIsPendingCredit] = useState<boolean>(false);
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [paymentMode, setPaymentMode] = useState<ExpensePaymentMode>('Cash');
  const [paidBy, setPaidBy] = useState<string>('Self');
  const [note, setNote] = useState<string>('');
  const [receiptThumbDataUrl, setReceiptThumbDataUrl] = useState<string | undefined>(
    undefined
  );
  const [compressingImg, setCompressingImg] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  const sortedVendors = useMemo(
    () => [...vendors].sort((a, b) => a.name.localeCompare(b.name)),
    [vendors]
  );

  const matchedVendor = useMemo(() => {
    const key = normalizeVendorKey(vendorName);
    if (!key) return null;
    return sortedVendors.find((v) => normalizeVendorKey(v.name) === key) || null;
  }, [vendorName, sortedVendors]);

  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const dateWheelRef = useRef<HTMLDivElement | null>(null);
  const latestDateRef = useRef(date);
  latestDateRef.current = date;

  useEffect(() => {
    if (!isOpen) return;
    setFormError(null);
    if (editingExpense) {
      setDate(editingExpense.date || getTodayIsoDate());
      setSiteName(editingExpense.siteName || defaultSiteName || 'ALIBAUG T2');
      setCategory(editingExpense.category || 'Materials');
      setTitle(editingExpense.title || '');
      const existingVendor = editingExpense.vendorName || '';
      setVendorName(existingVendor);
      const isInMaster = vendors.some(
        (v) => normalizeVendorKey(v.name) === normalizeVendorKey(existingVendor)
      );
      setUseCustomVendor(Boolean(existingVendor) && !isInMaster);
      setBillNo(editingExpense.billNo || '');
      setQty(editingExpense.qty ?? 0);
      setUnit(editingExpense.unit || 'Nos');
      setUnitRate(editingExpense.unitRate ?? 0);
      setAmount(editingExpense.amount || 0);
      setHasGst(Boolean(editingExpense.hasGst));
      setGstPercent(editingExpense.gstPercent ?? 18);
      const pending = editingExpense.paymentStatus === 'PENDING';
      setIsPendingCredit(pending);
      setPaidAmount(pending ? editingExpense.paidAmount : editingExpense.amount);
      setPaymentMode(editingExpense.paymentMode || (pending ? 'Credit' : 'Cash'));
      setPaidBy(editingExpense.paidBy || 'Self');
      setNote(editingExpense.note || '');
      setReceiptThumbDataUrl(editingExpense.receiptThumbDataUrl);
    } else {
      setDate(getTodayIsoDate());
      setSiteName(defaultSiteName || 'ALIBAUG T2');
      setCategory('Materials');
      setTitle('');
      setVendorName('');
      setUseCustomVendor(vendors.length === 0);
      setBillNo('');
      setQty(0);
      setUnit('Nos');
      setUnitRate(0);
      setAmount(0);
      setHasGst(false);
      setGstPercent(18);
      setIsPendingCredit(false);
      setPaidAmount(0);
      setPaymentMode('Cash');
      setPaidBy('Self');
      setNote('');
      setReceiptThumbDataUrl(undefined);
    }
    setInlineVendorModalOpen(false);
  }, [isOpen, editingExpense, defaultSiteName]);

  // Escape to close (ignore when nested inline VendorFormModal is open)
  useEffect(() => {
    if (!isOpen || inlineVendorModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, inlineVendorModalOpen, onClose]);

  // Wheel stepping on Date Bar
  useEffect(() => {
    if (!isOpen) return;
    const el = dateWheelRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1 : -1;
      setDate(shiftIsoDate(latestDateRef.current, delta));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isOpen]);

  const handleQtyChange = (nextQty: number) => {
    setQty(nextQty);
    if (nextQty > 0 && unitRate > 0) {
      setAmount(roundMoney(nextQty * unitRate));
    }
  };

  const handleRateChange = (nextRate: number) => {
    setUnitRate(nextRate);
    if (qty > 0 && nextRate > 0) {
      setAmount(roundMoney(qty * nextRate));
    }
  };

  const handleModeClick = (mode: ExpensePaymentMode) => {
    setPaymentMode(mode);
    if (mode === 'Credit') {
      setIsPendingCredit(true);
    } else if (isPendingCredit && paidAmount === 0) {
      // Switching to Cash/UPI/Bank while 0 paid means user wants Paid
      setIsPendingCredit(false);
    }
  };

  const handleTogglePending = (nextPending: boolean) => {
    setIsPendingCredit(nextPending);
    if (nextPending) {
      setPaymentMode('Credit');
      setPaidAmount(0);
    } else {
      if (paymentMode === 'Credit') setPaymentMode('Cash');
      setPaidAmount(amount);
    }
  };

  const handleReceiptChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressingImg(true);
    setFormError(null);
    try {
      const thumb = await compressReceiptImageToDataUrl(file, 500, 0.55);
      setReceiptThumbDataUrl(thumb);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to process receipt photo.');
    } finally {
      setCompressingImg(false);
    }
  };

  const gstPreview = useMemo(
    () => computeExpenseGstBreakdown(amount, hasGst, gstPercent),
    [amount, hasGst, gstPercent]
  );

  const pendingPreview = isPendingCredit
    ? Math.max(0, roundMoney(amount - Math.min(amount, paidAmount)))
    : 0;

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Please enter an expense title or description.');
      return;
    }
    if (!vendorName.trim()) {
      setFormError('Please enter a supplier, shop, or payee name.');
      return;
    }
    if (amount <= 0) {
      setFormError('Please enter an expense amount greater than ₹0.');
      return;
    }

    const normalized = normalizeExpenseRecord({
      id: editingExpense?.id || `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: date || getTodayIsoDate(),
      siteName: siteName.trim() || defaultSiteName || 'ALIBAUG T2',
      category,
      title: title.trim(),
      vendorName: vendorName.trim(),
      billNo: billNo.trim() || undefined,
      qty: qty > 0 ? qty : null,
      unit: qty > 0 ? unit : undefined,
      unitRate: unitRate > 0 ? unitRate : null,
      amount,
      hasGst,
      gstPercent: hasGst ? gstPercent : undefined,
      paymentStatus: isPendingCredit ? 'PENDING' : 'PAID',
      paidAmount: isPendingCredit ? Math.min(amount, Math.max(0, paidAmount)) : amount,
      paymentMode: isPendingCredit && paidAmount === 0 ? 'Credit' : paymentMode,
      paidBy: paidBy.trim() || 'Self',
      note: note.trim() || undefined,
      receiptThumbDataUrl,
    });

    onSave(normalized, Boolean(editingExpense));
    onClose();
  };

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
        role="dialog"
        aria-modal="true"
        aria-label={editingExpense ? 'Edit Site Expense' : 'Add Site Expense'}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form
        onSubmit={handleSubmit}
        className="apple-modal-enter flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-[30px] border border-black/[0.08] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#111714]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="ron-heading text-base text-[#121614] dark:text-[#E6ECE9]">
              {editingExpense ? 'Edit Site Expense' : 'Add Site Expense'}
            </h2>
            <p className="mt-0.5 text-xs text-[#5F6A65] dark:text-[#8E9994]">
              Log bills, cash vouchers, diesel, transport, or supplier credit (Udhaar)
            </p>
          </div>
          <button
            type="button"
            aria-label="Close expense modal"
            onClick={onClose}
            className="ron-icon-btn !h-8.5 !w-8.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {formError && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/10 px-4 py-2.5 text-xs font-medium text-[#D70015] dark:text-[#FF6961]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Row 1: Date Stepper + Site Name */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Expense Date
              </label>
              <div className="mt-1.5 flex items-center gap-1.5">
                <div
                  ref={dateWheelRef}
                  title="Scroll mouse wheel or tap arrows to step date"
                  className="inline-flex h-10 flex-1 items-center rounded-xl border border-black/[0.1] bg-black/[0.025] dark:border-white/[0.12] dark:bg-[#0A0A0C]"
                >
                  <button
                    type="button"
                    aria-label="Previous expense day"
                    onClick={() => setDate(shiftIsoDate(date, -1))}
                    className="inline-flex h-full items-center px-2.5 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <input
                    type="date"
                    aria-label="Expense date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-full flex-1 bg-transparent text-center font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] focus:outline-none dark:text-[#F5F5F7]"
                  />
                  <button
                    type="button"
                    aria-label="Next expense day"
                    onClick={() => setDate(shiftIsoDate(date, 1))}
                    className="inline-flex h-full items-center px-2.5 text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setDate(getTodayIsoDate())}
                  className="h-10 rounded-full border border-black/[0.08] bg-black/[0.04] px-3 text-[11px] font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
                >
                  Today
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="exp-site-name"
                className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
              >
                Site / Project Name
              </label>
              <input
                id="exp-site-name"
                list="expense-site-suggestions"
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                placeholder="e.g., ALIBAUG T2"
                className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-sm text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
              />
              <datalist id="expense-site-suggestions">
                {siteSuggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Quick Tap Category Chips */}
          <div>
            <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
              Category
            </label>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {STANDARD_EXPENSE_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-all active:scale-[0.97] ${
                      active
                        ? 'bg-[#1D1D1F] text-white shadow-xs dark:bg-white dark:text-black'
                        : 'border border-black/[0.08] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Title + Vendor + Bill No */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label
                htmlFor="exp-title"
                className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
              >
                Item / Expense Description *
              </label>
              <input
                id="exp-title"
                type="text"
                required
                autoFocus
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Binding Wire 25kg + Nails"
                className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
              />
            </div>

            <div className="sm:col-span-4">
              <div className="flex items-center justify-between gap-1.5">
                <label
                  htmlFor={sortedVendors.length > 0 && !useCustomVendor ? 'exp-vendor-select' : 'exp-vendor'}
                  className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
                >
                  Vendor / Shop Name *
                </label>
                {onQuickAddVendor && (
                  <button
                    type="button"
                    data-testid="expense-inline-add-vendor-btn"
                    onClick={() => setInlineVendorModalOpen(true)}
                    className="inline-flex items-center gap-0.5 rounded-full border border-black/[0.1] bg-black/[0.04] px-2 py-0.5 text-[10px] font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
                  >
                    <Plus className="h-2.5 w-2.5" />
                    <span>New Vendor</span>
                  </button>
                )}
              </div>

              {sortedVendors.length > 0 ? (
                <div className="mt-1.5 space-y-1.5">
                  <select
                    id="exp-vendor-select"
                    data-testid="expense-vendor-select"
                    aria-label="Select saved vendor"
                    value={useCustomVendor ? '__CUSTOM__' : matchedVendor ? matchedVendor.id : ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__CUSTOM__') {
                        setUseCustomVendor(true);
                        if (matchedVendor) setVendorName('');
                      } else if (!val) {
                        setUseCustomVendor(false);
                        setVendorName('');
                      } else {
                        const found = sortedVendors.find((v) => v.id === val);
                        if (found) {
                          setUseCustomVendor(false);
                          setVendorName(found.name);
                          if (found.tradeCategory) {
                            setCategory(found.tradeCategory);
                          }
                        }
                      }
                    }}
                    className="h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 text-sm text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                  >
                    <option value="">-- Select Vendor --</option>
                    {sortedVendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} ({v.tradeCategory})
                      </option>
                    ))}
                    <option value="__CUSTOM__">Custom / One-time Vendor...</option>
                  </select>

                  {useCustomVendor && (
                    <input
                      id="exp-vendor"
                      list="expense-vendor-suggestions"
                      type="text"
                      required
                      value={vendorName}
                      onChange={(e) => setVendorName(e.target.value)}
                      placeholder="Enter one-time shop / payee..."
                      className="h-9.5 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 text-xs text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                    />
                  )}
                </div>
              ) : (
                <input
                  id="exp-vendor"
                  list="expense-vendor-suggestions"
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g., Shinde Hardware"
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
                />
              )}

              <datalist id="expense-vendor-suggestions">
                {vendorSuggestions.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="exp-billno"
                className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
              >
                Bill No.
              </label>
              <input
                id="exp-billno"
                type="text"
                value={billNo}
                onChange={(e) => setBillNo(e.target.value)}
                placeholder="Opt."
                className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 font-mono text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
              />
            </div>
          </div>

          {/* Row 3: Qty, Unit, Unit Rate, Total Amount (all WheelNumberInput) */}
          <div className="rounded-2xl border border-black/[0.06] bg-black/[0.02] p-4 dark:border-white/[0.08] dark:bg-white/[0.03]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Qty (opt.)
                </label>
                <WheelNumberInput
                  value={qty}
                  onChange={handleQtyChange}
                  step={1}
                  min={0}
                  max={100000}
                  ariaLabel="Expense quantity"
                  className="mt-1.5 w-full"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="exp-unit"
                  className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
                >
                  Unit
                </label>
                <select
                  id="exp-unit"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-white px-2.5 text-xs font-medium text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                >
                  {EXPENSE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Rate (₹)
                </label>
                <WheelNumberInput
                  value={unitRate}
                  onChange={handleRateChange}
                  step={10}
                  min={0}
                  max={1000000}
                  prefix="₹"
                  ariaLabel="Expense unit rate"
                  className="mt-1.5 w-full"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Total Amount (₹) *
                </label>
                <WheelNumberInput
                  value={amount}
                  onChange={setAmount}
                  step={100}
                  min={0}
                  max={50000000}
                  prefix="₹"
                  tone={isPendingCredit ? 'amber' : 'emerald'}
                  ariaLabel="Expense total amount"
                  className="mt-1.5 w-full"
                />
              </div>
            </div>
            <p className="mt-2 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
              Tip: Scroll mouse wheel or swipe on numeric inputs. Amount auto-calculates when Qty &amp; Rate are entered.
            </p>
          </div>

          {/* Row 4: Payment Mode Chips + Paid By */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Payment Mode
              </label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {PAYMENT_MODES.map((mode) => {
                  const active = paymentMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => handleModeClick(mode)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all ${
                        active
                          ? mode === 'Credit'
                            ? 'bg-[#FF9F0A] text-black'
                            : 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                          : 'border border-black/[0.08] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="exp-paidby"
                className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
              >
                Paid / Logged By
              </label>
              <input
                id="exp-paidby"
                type="text"
                value={paidBy}
                onChange={(e) => setPaidBy(e.target.value)}
                placeholder="Self / Supervisor Mahesh / Office"
                className="mt-1.5 h-9.5 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
              />
            </div>
          </div>

          {/* Row 5: Toggles — Pending Credit (Udhaar) & GST Bill (Track ITC) */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Pending Credit / Udhaar Card */}
            <div
              className={`rounded-2xl border p-3.5 transition-colors ${
                isPendingCredit
                  ? 'border-[#FF9F0A]/40 bg-[#FF9F0A]/[0.07]'
                  : 'border-black/[0.07] bg-black/[0.015] dark:border-white/[0.08] dark:bg-white/[0.02]'
              }`}
            >
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Pending Credit (Udhaar)
                  </span>
                  <p className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                    Unpaid or partially paid supplier bill
                  </p>
                </div>
                <input
                  type="checkbox"
                  aria-label="Pending Credit Udhaar"
                  checked={isPendingCredit}
                  onChange={(e) => handleTogglePending(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#FF9F0A]"
                />
              </label>

              {isPendingCredit && (
                <div className="mt-3 space-y-2 border-t border-[#FF9F0A]/20 pt-3">
                  <label className="block text-[10.5px] font-medium uppercase text-[#B25E00] dark:text-[#FF9F0A]">
                    Partial Paid Now (₹) — 0 for Full Credit
                  </label>
                  <WheelNumberInput
                    value={paidAmount}
                    onChange={setPaidAmount}
                    step={500}
                    min={0}
                    max={Math.max(0, amount)}
                    prefix="₹"
                    tone="amber"
                    compact
                    ariaLabel="Partial paid amount"
                    className="w-full"
                  />
                  <div className="flex justify-between font-mono text-[11px] tabular-nums">
                    <span className="text-[#6E6E73] dark:text-[#86868B]">Pending Balance:</span>
                    <span className="font-semibold text-[#B25E00] dark:text-[#FF9F0A]">
                      ₹{formatIndianMoney(pendingPreview)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* GST Bill (Track ITC) Card */}
            <div
              className={`rounded-2xl border p-3.5 transition-colors ${
                hasGst
                  ? 'border-[#0A84FF]/40 bg-[#0A84FF]/[0.07]'
                  : 'border-black/[0.07] bg-black/[0.015] dark:border-white/[0.08] dark:bg-white/[0.02]'
              }`}
            >
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    GST Bill (Track ITC)
                  </span>
                  <p className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                    Extract input tax credit for CA filing
                  </p>
                </div>
                <input
                  type="checkbox"
                  aria-label="GST Bill Track ITC"
                  checked={hasGst}
                  onChange={(e) => setHasGst(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#0A84FF]"
                />
              </label>

              {hasGst && (
                <div className="mt-3 space-y-2 border-t border-[#0A84FF]/20 pt-3">
                  <div className="flex items-center gap-1.5">
                    {GST_RATES.map((rate) => (
                      <button
                        key={rate}
                        type="button"
                        onClick={() => setGstPercent(rate)}
                        className={`flex-1 rounded-full py-1 font-mono text-[11px] font-semibold transition-all ${
                          gstPercent === rate
                            ? 'bg-[#0A84FF] text-white'
                            : 'bg-black/[0.05] text-[#6E6E73] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#86868B]'
                        }`}
                      >
                        {rate}%
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-between font-mono text-[11px] tabular-nums">
                    <span className="text-[#6E6E73] dark:text-[#86868B]">
                      Taxable: ₹{formatIndianMoney(gstPreview.taxableValue)}
                    </span>
                    <span className="font-semibold text-[#0066CC] dark:text-[#0A84FF]">
                      ITC: ₹{formatIndianMoney(gstPreview.gstAmount)}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Row 6: Note + Attach Compressed Bill Photo */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label
                htmlFor="exp-note"
                className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
              >
                Note (optional)
              </label>
              <input
                id="exp-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Delivered near Tower 2 footing"
                className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Bill / Receipt Photo (opt.)
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={compressingImg}
                  onClick={() => receiptInputRef.current?.click()}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-full border border-black/[0.1] bg-black/[0.03] px-3 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.07] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
                >
                  {compressingImg ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  <span>{receiptThumbDataUrl ? 'Replace Photo' : 'Attach Bill Photo'}</span>
                </button>
                {receiptThumbDataUrl && (
                  <div className="relative flex items-center gap-1">
                    <img
                      src={receiptThumbDataUrl}
                      alt="Attached receipt preview"
                      className="h-10 w-10 rounded-xl border border-black/[0.1] object-cover dark:border-white/[0.15]"
                    />
                    <button
                      type="button"
                      aria-label="Remove receipt photo"
                      onClick={() => setReceiptThumbDataUrl(undefined)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#FF453A]/15 text-[#D70015] hover:bg-[#FF453A]/25 dark:text-[#FF453A]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
              <input
                ref={receiptInputRef}
                type="file"
                accept="image/*"
                onChange={handleReceiptChange}
                className="hidden"
              />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div className="font-mono text-xs text-[#6E6E73] dark:text-[#86868B] tabular-nums">
            {formatDateDDMMYYYY(date)} ·{' '}
            <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
              ₹{formatIndianMoney(amount)}
            </strong>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-black/[0.1] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
            >
              Cancel
            </button>
            <button
              type="submit"
              data-testid="save-expense-btn"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
            >
              <Check className="h-3.5 w-3.5" />
              {editingExpense ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </div>
      </form>

      {/* Inline + New Vendor Master Modal stacked cleanly above Add Expense */}
      {onQuickAddVendor && (
        <VendorFormModal
          isOpen={inlineVendorModalOpen}
          editingVendor={null}
          existingVendors={vendors}
          initialName={useCustomVendor ? vendorName : ''}
          onSave={(input) => {
            const created = onQuickAddVendor(input);
            setUseCustomVendor(false);
            setVendorName(created.name);
            if (created.tradeCategory) {
              setCategory(created.tradeCategory);
            }
            setInlineVendorModalOpen(false);
          }}
          onClose={() => setInlineVendorModalOpen(false)}
        />
      )}
    </div>
    </ModalPortal>
  );
};

/* ========================================================================== */
/* GEMINI AI RECEIPT & WHATSAPP NOTES SCANNER MODAL                           */
/* ========================================================================== */

interface ExpenseAiScanModalProps {
  isOpen: boolean;
  defaultSiteName: string;
  onSaveBatch: (expenses: SiteExpense[]) => void;
  onSwitchToManual: () => void;
  onClose: () => void;
}

const SAMPLE_WHATSAPP_NOTE =
  'Today chai 240 cash, tempo sand unloading 3500 UPI, Shinde Hardware binding wire 20kg 1800 pending';

export const ExpenseAiScanModal: React.FC<ExpenseAiScanModalProps> = ({
  isOpen,
  defaultSiteName,
  onSaveBatch,
  onSwitchToManual,
  onClose,
}) => {
  const [rawText, setRawText] = useState<string>('');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [compressedThumb, setCompressedThumb] = useState<string | undefined>(undefined);
  const [attachThumbToSaved, setAttachThumbToSaved] = useState<boolean>(true);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<ParsedExpenseDraft[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      setErrorMsg(null);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreviewUrl);
      }
    };
  }, [imagePreviewUrl]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImageFile(file);
    setErrorMsg(null);
    if (imagePreviewUrl && imagePreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreviewUrl);
    }
    try {
      const thumb = await compressReceiptImageToDataUrl(file, 500, 0.55);
      setCompressedThumb(thumb);
      setImagePreviewUrl(thumb);
    } catch {
      setImagePreviewUrl(URL.createObjectURL(file));
    }
  };

  const handleScan = async () => {
    if (!rawText.trim() && !imageFile) {
      setErrorMsg('Paste rough WhatsApp/site notes or upload a receipt photo first.');
      return;
    }
    setIsScanning(true);
    setErrorMsg(null);
    try {
      const parsed = await parseSiteExpensesWithGemini({
        rawText,
        defaultSiteName: defaultSiteName || 'ALIBAUG T2',
        defaultDate: getTodayIsoDate(),
        imageFile,
      });
      if (parsed.length === 0) {
        setErrorMsg(
          'No expense items could be detected from that input. Try adding amounts clearly or enter manually.'
        );
      } else {
        setDrafts(parsed);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not scan with Gemini AI. Manual entry continues working 100% offline.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  const updateDraft = (id: string, patch: Partial<ParsedExpenseDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const removeDraft = (id: string) => {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  };

  const selectedCount = drafts.filter((d) => d.selected && d.amount > 0).length;

  const handleSaveAll = () => {
    const chosen = drafts.filter((d) => d.selected && d.amount > 0);
    if (chosen.length === 0) return;

    const expenses: SiteExpense[] = chosen.map((d, idx) =>
      normalizeExpenseRecord({
        id: `exp-ai-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        date: d.date || getTodayIsoDate(),
        siteName: d.siteName || defaultSiteName || 'ALIBAUG T2',
        category: d.category,
        title: d.title,
        vendorName: d.vendorName,
        billNo: d.billNo || undefined,
        qty: d.qty ?? null,
        unit: d.unit || undefined,
        unitRate: d.unitRate ?? null,
        amount: d.amount,
        hasGst: d.hasGst,
        gstPercent: d.gstPercent || 18,
        paymentStatus: d.paymentStatus,
        paidAmount: d.paymentStatus === 'PAID' ? d.amount : d.paidAmount,
        paymentMode: d.paymentMode,
        paidBy: d.paidBy || 'Self',
        note: d.note || undefined,
        receiptThumbDataUrl: attachThumbToSaved ? compressedThumb : undefined,
      })
    );

    onSaveBatch(expenses);
    setDrafts([]);
    setRawText('');
    setImageFile(null);
    setImagePreviewUrl(null);
    setCompressedThumb(undefined);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
        role="dialog"
        aria-modal="true"
        aria-label="AI Scan Bill or Paste Notes"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="apple-modal-enter flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[30px] border border-black/[0.08] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#111714]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-[#121614] text-white dark:bg-[#E6ECE9] dark:text-[#050706]">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="ron-heading text-base text-[#121614] dark:text-[#E6ECE9]">
                AI Scan Bill &amp; WhatsApp Notes
              </h2>
              <p className="text-xs text-[#5F6A65] dark:text-[#8E9994]">
                Upload a shop receipt photo or paste site messages — review &amp; edit before saving
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close AI scan modal"
            onClick={onClose}
            className="ron-icon-btn !h-8.5 !w-8.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Input Grid: Photo Dropzone + WhatsApp Textarea */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            {/* Receipt Photo Upload */}
            <div className="sm:col-span-5">
              <label className="block text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Shop Bill / Receipt Photo
              </label>
              <div className="mt-1.5 flex h-36 flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.14] bg-black/[0.02] p-3 text-center dark:border-white/[0.16] dark:bg-[#0A0A0C]">
                {imagePreviewUrl ? (
                  <div className="relative flex h-full w-full flex-col items-center justify-center gap-2">
                    <img
                      src={imagePreviewUrl}
                      alt="Uploaded bill preview"
                      className="max-h-24 rounded-xl object-contain"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-full bg-black/[0.06] px-2.5 py-0.5 text-[11px] font-medium text-[#1D1D1F] dark:bg-white/[0.1] dark:text-[#F5F5F7]"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setImageFile(null);
                          setImagePreviewUrl(null);
                          setCompressedThumb(undefined);
                        }}
                        className="rounded-full bg-[#FF453A]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#D70015] dark:text-[#FF453A]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-xs text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
                  >
                    <Upload className="h-5 w-5" />
                    <span className="font-semibold">Upload Receipt / Challan</span>
                    <span className="text-[10.5px] opacity-75">
                      Handwritten slip or printed GST bill
                    </span>
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleImagePick}
                className="hidden"
              />
              {compressedThumb && (
                <label className="mt-2 flex cursor-pointer items-center gap-2 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                  <input
                    type="checkbox"
                    checked={attachThumbToSaved}
                    onChange={(e) => setAttachThumbToSaved(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#1D1D1F] dark:accent-white"
                  />
                  <span>Attach compressed bill thumbnail to saved items</span>
                </label>
              )}
            </div>

            {/* WhatsApp / Rough Notes Textarea */}
            <div className="sm:col-span-7">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="ai-expense-notes"
                  className="text-[11px] font-medium tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]"
                >
                  Paste WhatsApp / Rough Site Notes
                </label>
                <button
                  type="button"
                  onClick={() => setRawText(SAMPLE_WHATSAPP_NOTE)}
                  className="rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-0.5 text-[10.5px] font-medium text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
                >
                  Load sample note
                </button>
              </div>
              <textarea
                id="ai-expense-notes"
                rows={5}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder='e.g., "Today chai 240 cash, tempo 3500 UPI, Shinde Hardware binding wire 1800 pending"'
                className="mt-1.5 h-36 w-full resize-none rounded-2xl border border-black/[0.1] bg-black/[0.025] p-3.5 text-xs leading-relaxed text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white dark:focus:bg-[#141416] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#6E6E73] dark:text-[#86868B]">
              Powered by Gemini 2.5 Flash · Extracts multiple items, GST &amp; pending credit automatically
            </span>
            <button
              type="button"
              disabled={isScanning}
              onClick={handleScan}
              data-testid="ai-scan-run-btn"
              className="inline-flex h-9.5 items-center gap-2 rounded-full bg-[#1D1D1F] px-5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
            >
              {isScanning ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{isScanning ? 'Scanning with Gemini AI...' : 'Extract Expenses'}</span>
            </button>
          </div>

          {/* Friendly Error / Missing API Key Banner */}
          {errorMsg && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FF9F0A]/35 bg-[#FF9F0A]/10 px-4 py-3 text-xs text-[#B25E00] dark:text-[#FF9F0A]">
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToManual();
                }}
                className="rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-[11px] font-semibold text-white dark:bg-white dark:text-black"
              >
                Add Manually Offline
              </button>
            </div>
          )}

          {/* Editable Staging List */}
          {drafts.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold tracking-wide uppercase text-[#6E6E73] dark:text-[#86868B]">
                  Review &amp; Edit Extracted Expenses ({drafts.length})
                </h3>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] dark:text-[#F5F5F7]">
                  Selected Total: ₹
                  {formatIndianMoney(
                    drafts
                      .filter((d) => d.selected)
                      .reduce((s, d) => s + (Number(d.amount) || 0), 0)
                  )}
                </span>
              </div>

              <div className="space-y-2.5">
                {drafts.map((draft) => (
                  <div
                    key={draft.id}
                    className={`rounded-2xl border p-3.5 transition-all ${
                      draft.selected
                        ? 'border-black/[0.1] bg-white dark:border-white/[0.12] dark:bg-[#0A0A0C]'
                        : 'border-black/[0.05] bg-black/[0.02] opacity-55 dark:border-white/[0.06] dark:bg-white/[0.02]'
                    }`}
                  >
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12 sm:items-center">
                      <div className="flex items-center gap-2 sm:col-span-4">
                        <input
                          type="checkbox"
                          aria-label={`Include ${draft.title}`}
                          checked={draft.selected}
                          onChange={(e) =>
                            updateDraft(draft.id, { selected: e.target.checked })
                          }
                          className="h-4 w-4 shrink-0 rounded accent-[#1D1D1F] dark:accent-white"
                        />
                        <input
                          type="text"
                          value={draft.title}
                          onChange={(e) => updateDraft(draft.id, { title: e.target.value })}
                          className="h-8.5 w-full rounded-xl border border-black/[0.08] bg-transparent px-2.5 text-xs font-semibold text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.1] dark:text-[#F5F5F7]"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={draft.vendorName}
                          onChange={(e) =>
                            updateDraft(draft.id, { vendorName: e.target.value })
                          }
                          placeholder="Vendor"
                          className="h-8.5 w-full rounded-xl border border-black/[0.08] bg-transparent px-2.5 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.1] dark:text-[#F5F5F7]"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <select
                          value={draft.category}
                          onChange={(e) =>
                            updateDraft(draft.id, { category: e.target.value })
                          }
                          className="h-8.5 w-full rounded-xl border border-black/[0.08] bg-white px-2 text-[11px] font-medium text-[#1D1D1F] dark:border-white/[0.1] dark:bg-[#121214] dark:text-[#F5F5F7]"
                        >
                          {STANDARD_EXPENSE_CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={draft.amount}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            updateDraft(draft.id, {
                              amount: v,
                              paidAmount: draft.paymentStatus === 'PAID' ? v : draft.paidAmount,
                            });
                          }}
                          className="h-8.5 w-full rounded-xl border border-black/[0.08] bg-transparent px-2.5 text-right font-mono text-xs font-semibold tabular-nums text-[#1D1D1F] dark:border-white/[0.1] dark:text-[#F5F5F7]"
                        />
                      </div>

                      <div className="flex items-center justify-end gap-1.5 sm:col-span-2">
                        <button
                          type="button"
                          onClick={() => {
                            const nextPending = draft.paymentStatus !== 'PENDING';
                            updateDraft(draft.id, {
                              paymentStatus: nextPending ? 'PENDING' : 'PAID',
                              paymentMode: nextPending ? 'Credit' : 'Cash',
                              paidAmount: nextPending ? 0 : draft.amount,
                            });
                          }}
                          className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
                            draft.paymentStatus === 'PENDING'
                              ? 'bg-[#FF9F0A]/15 text-[#B25E00] dark:text-[#FF9F0A]'
                              : 'bg-[#30D158]/15 text-[#146C2E] dark:text-[#30D158]'
                          }`}
                        >
                          {draft.paymentStatus === 'PENDING' ? 'Pending' : draft.paymentMode}
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${draft.title}`}
                          onClick={() => removeDraft(draft.id)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#6E6E73] hover:bg-[#FF453A]/15 hover:text-[#D70015] dark:hover:text-[#FF453A]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-1.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Target Site: {defaultSiteName || 'ALIBAUG T2'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-black/[0.1] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
            >
              Close
            </button>
            <button
              type="button"
              disabled={selectedCount === 0}
              onClick={handleSaveAll}
              data-testid="ai-save-all-btn"
              className="inline-flex items-center gap-1.5 rounded-full bg-[#30D158] px-5 py-2 text-xs font-semibold text-black transition-all hover:brightness-105 active:scale-[0.98] disabled:opacity-35"
            >
              <Check className="h-3.5 w-3.5" />
              Save All to Register ({selectedCount})
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
