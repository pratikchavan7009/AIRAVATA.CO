import React, { useEffect, useState } from 'react';
import { AlertCircle, Building2, Check, X } from 'lucide-react';
import {
  STANDARD_EXPENSE_CATEGORIES,
  type ExpenseCategory,
} from '../../types/expenses.ts';
import type { VendorProfile } from '../../types/vendors.ts';
import { normalizeVendorKey, type UpsertVendorInput } from '../../utils/vendorStorage.ts';
import { roundMoney } from '../../utils/expenseCalculator.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';

interface VendorFormModalProps {
  isOpen: boolean;
  editingVendor: VendorProfile | null;
  existingVendors: VendorProfile[];
  initialName?: string;
  onSave: (input: UpsertVendorInput) => void;
  onClose: () => void;
}

export const VendorFormModal: React.FC<VendorFormModalProps> = ({
  isOpen,
  editingVendor,
  existingVendors,
  initialName = '',
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [tradeCategory, setTradeCategory] = useState<ExpenseCategory>('Materials');
  const [phone, setPhone] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [bankOrUpi, setBankOrUpi] = useState('');
  const [openingUdhaar, setOpeningUdhaar] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingVendor) {
      setName(editingVendor.name || '');
      setTradeCategory(editingVendor.tradeCategory || 'Materials');
      setPhone(editingVendor.phone || '');
      setGstin(editingVendor.gstin || '');
      setAddress(editingVendor.address || '');
      setBankOrUpi(editingVendor.bankOrUpi || '');
      setOpeningUdhaar(editingVendor.openingUdhaar || 0);
      setNotes(editingVendor.notes || '');
    } else {
      setName(initialName || '');
      setTradeCategory('Materials');
      setPhone('');
      setGstin('');
      setAddress('');
      setBankOrUpi('');
      setOpeningUdhaar(0);
      setNotes('');
    }
  }, [isOpen, editingVendor, initialName]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a vendor or supplier name.');
      return;
    }

    const key = normalizeVendorKey(trimmed);
    const duplicate = existingVendors.find(
      (v) => normalizeVendorKey(v.name) === key && v.id !== editingVendor?.id
    );
    if (duplicate) {
      setError(`A vendor named "${duplicate.name}" already exists in Vendor Master.`);
      return;
    }

    onSave({
      id: editingVendor?.id,
      name: trimmed,
      tradeCategory,
      phone: phone.trim() || undefined,
      gstin: gstin.trim().toUpperCase() || undefined,
      address: address.trim() || undefined,
      bankOrUpi: bankOrUpi.trim() || undefined,
      openingUdhaar: Math.max(0, roundMoney(openingUdhaar)),
      notes: notes.trim() || undefined,
    });
    onClose();
  };

  const inputCls =
    'mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-black/[0.025] px-3.5 text-sm text-[#1D1D1F] placeholder:text-[#6E6E73]/70 focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/50 dark:focus:bg-[#141416]';

  return (
    <div
      className="no-print fixed inset-0 z-[60] flex items-center justify-center bg-black/55 p-3 backdrop-blur-md sm:p-5 dark:bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label={editingVendor ? `Edit Vendor ${editingVendor.name}` : 'Add New Vendor'}
      data-testid="vendor-form-modal"
    >
      <form
        onSubmit={handleSubmit}
        className="apple-modal-enter flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-black/[0.08] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.12] dark:bg-[#141416]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-[#1D1D1F] text-white dark:bg-white dark:text-black">
              <Building2 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-semibold tracking-tight text-[#1D1D1F] dark:text-[#F5F5F7]">
                {editingVendor ? 'Edit Vendor Profile' : 'Add New Vendor'}
              </h2>
              <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
                {editingVendor
                  ? 'Renaming updates all linked expense bills & settlements automatically'
                  : 'Save supplier details, default category & opening Udhaar balance'}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close vendor form modal"
            onClick={onClose}
            className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-full border border-black/[0.08] bg-black/[0.04] text-[#6E6E73] transition-colors hover:bg-black/[0.09] hover:text-[#1D1D1F] dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-[#86868B] dark:hover:bg-white/[0.15] dark:hover:text-[#F5F5F7]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/10 px-4 py-2.5 text-xs font-medium text-[#D70015] dark:text-[#FF6961]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Vendor Name + Default Trade Category */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="vendor-name-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
              >
                Vendor / Supplier Name *
              </label>
              <input
                id="vendor-name-input"
                data-testid="vendor-name-input"
                type="text"
                required
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Om Sai Cement Agency"
                className={inputCls}
              />
            </div>

            <div>
              <label
                htmlFor="vendor-category-select"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
              >
                Default Trade / Category
              </label>
              <select
                id="vendor-category-select"
                data-testid="vendor-category-select"
                value={tradeCategory}
                onChange={(e) => setTradeCategory(e.target.value as ExpenseCategory)}
                className="mt-1.5 h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 text-sm text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/50"
              >
                {STANDARD_EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Phone + GSTIN */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="vendor-phone-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
              >
                Phone / WhatsApp
              </label>
              <input
                id="vendor-phone-input"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className={`${inputCls} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label
                htmlFor="vendor-gstin-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
              >
                GSTIN (optional)
              </label>
              <input
                id="vendor-gstin-input"
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="e.g., 27AABCU9603R1ZM"
                className={`${inputCls} font-mono uppercase`}
              />
            </div>
          </div>

          {/* Opening Pending Balance / Udhaar */}
          <div className="rounded-2xl border border-[#FF9F0A]/25 bg-[#FF9F0A]/[0.05] p-4 dark:border-[#FF9F0A]/25 dark:bg-[#FF9F0A]/[0.06]">
            <label className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#B25E00] dark:text-[#FF9F0A]">
              Opening Pending Balance / Old Udhaar (₹)
            </label>
            <p className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
              Record previous unpaid credit carried forward before using this app (default ₹0).
            </p>
            <div className="mt-2.5">
              <WheelNumberInput
                value={openingUdhaar}
                onChange={(v) => setOpeningUdhaar(Math.max(0, roundMoney(v)))}
                step={500}
                min={0}
                max={50000000}
                prefix="₹"
                tone={openingUdhaar > 0 ? 'amber' : 'default'}
                ariaLabel="Opening pending Udhaar balance"
                className="w-full"
              />
            </div>
          </div>

          {/* Bank Account / UPI + Address */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="vendor-bank-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
              >
                Bank Account / UPI ID
              </label>
              <input
                id="vendor-bank-input"
                type="text"
                value={bankOrUpi}
                onChange={(e) => setBankOrUpi(e.target.value)}
                placeholder="e.g., shinde@okicici or A/C + IFSC"
                className={`${inputCls} font-mono text-xs`}
              />
            </div>

            <div>
              <label
                htmlFor="vendor-address-input"
                className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
              >
                Shop / Office Address
              </label>
              <input
                id="vendor-address-input"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Market road, city"
                className={inputCls}
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label
              htmlFor="vendor-notes-input"
              className="block text-[11px] font-semibold uppercase tracking-[0.04em] text-[#6E6E73] dark:text-[#86868B]"
            >
              Notes (optional)
            </label>
            <input
              id="vendor-notes-input"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., 15-day credit terms, delivers early morning"
              className={inputCls}
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-black/[0.1] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] transition-colors hover:bg-black/[0.08] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid="save-vendor-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{editingVendor ? 'Update Vendor' : 'Save Vendor'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
