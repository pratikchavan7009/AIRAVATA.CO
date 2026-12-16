import React, { useEffect, useRef, useState } from 'react';
import { Building2, Camera, Check, Trash2, X } from 'lucide-react';
import type { SiteProfile, SiteStatus } from '../../types/sites.ts';
import type { NewSiteInput } from '../../context/SiteContext.tsx';
import { suggestSiteCode } from '../../utils/siteStorage.ts';
import { compressReceiptImageToDataUrl } from '../../utils/expenseCalculator.ts';
import { getTodayIsoDate } from '../../utils/workerCalculator.ts';
import { WheelNumberInput } from '../common/WheelNumberInput.tsx';
import { ModalPortal } from '../common/ModalPortal.tsx';

interface SiteFormModalProps {
  isOpen: boolean;
  editingSite: SiteProfile | null;
  onSave: (input: NewSiteInput, options: { isEdit: boolean; siteId?: string; switchToNew: boolean }) => void;
  onClose: () => void;
}

const STATUS_OPTIONS: Array<{ value: SiteStatus; label: string; dot: string }> = [
  { value: 'ACTIVE', label: 'Active', dot: 'bg-[#30D158]' },
  { value: 'ON_HOLD', label: 'On Hold', dot: 'bg-[#FF9F0A]' },
  { value: 'COMPLETED', label: 'Completed', dot: 'bg-[#86868B]' },
];

export const SiteFormModal: React.FC<SiteFormModalProps> = ({
  isOpen,
  editingSite,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeTouched, setCodeTouched] = useState(false);
  const [status, setStatus] = useState<SiteStatus>('ACTIVE');
  const [address, setAddress] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientGstin, setClientGstin] = useState('');
  const [workOrderNo, setWorkOrderNo] = useState('');
  const [workOrderValue, setWorkOrderValue] = useState<number>(1000000);
  const [workDescription, setWorkDescription] = useState('');
  const [siteEngineer, setSiteEngineer] = useState('');
  const [startDate, setStartDate] = useState(() => getTodayIsoDate());
  const [expectedEndDate, setExpectedEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [coverPhotoDataUrl, setCoverPhotoDataUrl] = useState<string | undefined>(undefined);
  const [switchToNew, setSwitchToNew] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingSite) {
      setName(editingSite.name);
      setCode(editingSite.code);
      setCodeTouched(true);
      setStatus(editingSite.status);
      setAddress(editingSite.address);
      setClientName(editingSite.clientName);
      setClientGstin(editingSite.clientGstin || '');
      setWorkOrderNo(editingSite.workOrderNo);
      setWorkOrderValue(editingSite.workOrderValue);
      setWorkDescription(editingSite.workDescription);
      setSiteEngineer(editingSite.siteEngineer);
      setStartDate(editingSite.startDate || getTodayIsoDate());
      setExpectedEndDate(editingSite.expectedEndDate || '');
      setNotes(editingSite.notes || '');
      setCoverPhotoDataUrl(editingSite.coverPhotoDataUrl);
      setSwitchToNew(false);
    } else {
      setName('');
      setCode('');
      setCodeTouched(false);
      setStatus('ACTIVE');
      setAddress('');
      setClientName('');
      setClientGstin('');
      setWorkOrderNo('');
      setWorkOrderValue(1000000);
      setWorkDescription('');
      setSiteEngineer('Supervisor Mahesh');
      setStartDate(getTodayIsoDate());
      setExpectedEndDate('');
      setNotes('');
      setCoverPhotoDataUrl(undefined);
      setSwitchToNew(true);
    }
  }, [isOpen, editingSite]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleNameChange = (val: string) => {
    setName(val);
    if (!codeTouched) {
      setCode(suggestSiteCode(val));
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const thumb = await compressReceiptImageToDataUrl(file, 600, 0.6);
      setCoverPhotoDataUrl(thumb);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compress site photo.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a Site / Project Name.');
      return;
    }
    if (!clientName.trim()) {
      setError('Please enter the Client / Developer Name.');
      return;
    }

    onSave(
      {
        name: name.trim(),
        code: (code.trim() || suggestSiteCode(name)).toUpperCase(),
        status,
        address: address.trim(),
        clientName: clientName.trim(),
        clientGstin: clientGstin.trim() || undefined,
        workOrderNo: workOrderNo.trim(),
        workOrderValue: Math.max(0, Number(workOrderValue) || 0),
        workDescription: workDescription.trim(),
        siteEngineer: siteEngineer.trim() || 'Site Engineer',
        startDate: startDate || getTodayIsoDate(),
        expectedEndDate: expectedEndDate || undefined,
        notes: notes.trim() || undefined,
        coverPhotoDataUrl,
      },
      {
        isEdit: Boolean(editingSite),
        siteId: editingSite?.id,
        switchToNew,
      }
    );
    onClose();
  };

  const inputClass =
    'mt-1.5 h-10 w-full rounded-xl border border-black/[0.09] bg-black/[0.03] px-3.5 text-xs text-[#121614] placeholder:text-[#5F6964]/70 focus:border-[#121614] focus:bg-white focus:outline-none dark:border-white/[0.12] dark:bg-white/[0.04] dark:text-[#F3F5F4] dark:focus:border-white/40 dark:focus:bg-[#131816]';

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-3 backdrop-blur-md sm:p-5 dark:bg-black/80"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
        role="dialog"
        aria-modal="true"
        aria-label={editingSite ? `Edit Site ${editingSite.name}` : 'Add New Construction Site'}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <form
        onSubmit={handleSubmit}
        className="apple-modal-enter flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-[30px] border border-black/[0.08] bg-white/95 shadow-[0_24px_80px_rgba(0,0,0,0.28)] backdrop-blur-2xl dark:border-white/[0.14] dark:bg-[#101412]/95 dark:shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-2xl bg-[#121614] text-white dark:bg-white dark:text-[#050706]">
              <Building2 className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="ron-heading text-lg font-light tracking-tight text-[#121614] dark:text-[#F3F5F4]">
                {editingSite ? 'Edit Site Profile' : 'Add New Construction Site'}
              </h2>
              <p className="mt-0.5 text-xs text-[#5F6964] dark:text-[#8B9490]">
                Creates a dedicated site ledger with independent RA bills, settings &amp; expense tracking
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close site form modal"
            onClick={onClose}
            className="ron-icon-btn h-8.5 w-8.5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          {error && (
            <div className="rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/10 px-4 py-2.5 text-xs font-medium text-[#D70015] dark:text-[#FF453A]">
              {error}
            </div>
          )}

          {/* Row 1: Site Name + Code + Status */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Site / Project Name *
              </label>
              <input
                type="text"
                autoFocus
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g., PUNE BANER TOWER A"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Site Code
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => {
                  setCodeTouched(true);
                  setCode(e.target.value.toUpperCase());
                }}
                placeholder="PUN-TA"
                className={`${inputClass} font-mono uppercase`}
              />
            </div>

            <div className="sm:col-span-4">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Site Status
              </label>
              <div className="mt-1.5 flex items-center gap-1 rounded-xl border border-black/[0.08] bg-black/[0.03] p-1 dark:border-white/[0.1] dark:bg-[#0A0A0C]">
                {STATUS_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStatus(opt.value)}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-[10.5px] font-semibold transition-all ${
                      status === opt.value
                        ? 'bg-[#1D1D1F] text-white dark:bg-white dark:text-black'
                        : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${opt.dot}`} />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Row 2: Client Name + Client GSTIN */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Client / Developer Name *
              </label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="e.g., COWTOWN INFOTECH SERVICE LIMITED"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-5">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Client GSTIN (Optional)
              </label>
              <input
                type="text"
                value={clientGstin}
                onChange={(e) => setClientGstin(e.target.value.toUpperCase())}
                placeholder="e.g., 27AABCC1234D1Z5"
                className={`${inputClass} font-mono uppercase`}
              />
            </div>
          </div>

          {/* Row 3: Work Order No + Work Order Value (WheelNumberInput) */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Work Order No.
              </label>
              <input
                type="text"
                value={workOrderNo}
                onChange={(e) => setWorkOrderNo(e.target.value)}
                placeholder="e.g., WO/2026-27/115"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="sm:col-span-7">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Contract / Work Order Value (₹)
              </label>
              <div className="mt-1.5">
                <WheelNumberInput
                  value={workOrderValue}
                  onChange={setWorkOrderValue}
                  min={0}
                  max={999999999}
                  step={50000}
                  prefix="₹"
                  ariaLabel="Work order value"
                />
              </div>
            </div>
          </div>

          {/* Row 4: Work Description + Address */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Scope / Work Description
              </label>
              <input
                type="text"
                value={workDescription}
                onChange={(e) => setWorkDescription(e.target.value)}
                placeholder="e.g., RCC Sub-Structure, Shuttering & Brickwork"
                className={inputClass}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Site Address / Location
              </label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g., Plot 14, MIDC, Karad, Maharashtra"
                className={inputClass}
              />
            </div>
          </div>

          {/* Row 5: Site Engineer + Start Date + Expected End Date */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Site Engineer / Supervisor
              </label>
              <input
                type="text"
                value={siteEngineer}
                onChange={(e) => setSiteEngineer(e.target.value)}
                placeholder="e.g., Rohan Patil"
                className={inputClass}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Expected End Date
              </label>
              <input
                type="date"
                value={expectedEndDate}
                onChange={(e) => setExpectedEndDate(e.target.value)}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          {/* Row 6: Notes + Optional Cover Thumbnail */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
            <div className="sm:col-span-8">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Site Notes (Optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g., Billing cycle every 15th, 5% retention clause"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-4">
              <label className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Cover Photo (Opt.)
              </label>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={compressing}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-black/[0.03] px-3 text-xs font-medium text-[#1D1D1F] hover:bg-black/[0.06] dark:border-white/[0.12] dark:bg-white/[0.05] dark:text-[#F5F5F7] dark:hover:bg-white/[0.1]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>{coverPhotoDataUrl ? 'Change Photo' : 'Attach Photo'}</span>
                </button>
                {coverPhotoDataUrl && (
                  <button
                    type="button"
                    aria-label="Remove site cover photo"
                    onClick={() => setCoverPhotoDataUrl(undefined)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#FF453A]/30 bg-[#FF453A]/10 text-[#D70015] dark:text-[#FF453A]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </div>
          </div>

          {!editingSite && (
            <label className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-black/[0.07] bg-black/[0.02] px-4 py-3 text-xs text-[#1D1D1F] dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-[#F5F5F7]">
              <input
                type="checkbox"
                checked={switchToNew}
                onChange={(e) => setSwitchToNew(e.target.checked)}
                className="h-4 w-4 rounded accent-[#1D1D1F] dark:accent-white"
              />
              <span className="font-medium">
                Switch active workspace to this new site immediately after saving
              </span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-black/[0.08] bg-black/[0.04] px-4 py-2 text-xs font-semibold text-[#1D1D1F] hover:bg-black/[0.08] dark:border-white/[0.1] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-testid="save-site-submit-btn"
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white hover:bg-black active:scale-[0.98] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>{editingSite ? 'Save Site Changes' : 'Create Site & RA-01'}</span>
          </button>
        </div>
      </form>
    </div>
    </ModalPortal>
  );
};
