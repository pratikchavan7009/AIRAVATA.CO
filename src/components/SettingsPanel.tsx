import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ImagePlus,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type { ProjectSettings } from '../types/billing.ts';
import { processUploadedSitePhoto } from '../utils/siteBackgroundStorage.ts';

interface Props {
  settings: ProjectSettings;
  onChange: (next: ProjectSettings) => void;
  customSiteBg?: string | null;
  onCustomSiteBgChange?: (dataUrl: string | null) => void;
}

export const SettingsPanel: React.FC<Props> = ({
  settings,
  onChange,
  customSiteBg,
  onCustomSiteBgChange,
}) => {
  const [open, setOpen] = useState(false);
  const [bgError, setBgError] = useState<string | null>(null);
  const bgFileInputRef = useRef<HTMLInputElement | null>(null);

  const update = <K extends keyof ProjectSettings>(
    key: K,
    value: ProjectSettings[K]
  ) => {
    onChange({ ...settings, [key]: value });
  };

  const handleSiteBgUpload = async (file: File | null) => {
    if (!file || !onCustomSiteBgChange) return;
    setBgError(null);
    try {
      const dataUrl = await processUploadedSitePhoto(file);
      onCustomSiteBgChange(dataUrl);
    } catch (err) {
      setBgError(
        err instanceof Error ? err.message : 'Unable to process image file.'
      );
    }
  };

  return (
    <section className="overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl transition-colors hover:border-black/[0.12] dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] dark:hover:border-white/[0.15]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-black/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D1D1F]/20 focus-visible:ring-inset dark:hover:bg-white/[0.03] dark:focus-visible:ring-white/30"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#6E6E73] dark:text-[#86868B]" />
            <span>Project &amp; Company Settings</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#6E6E73] dark:text-[#86868B]">
            <span className="truncate">{settings.contractorName}</span>
            <span aria-hidden="true">·</span>
            <span>{settings.projectName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{settings.raBillNo}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{settings.invoiceNo}</span>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-black/[0.08] bg-black/[0.03] px-3 py-1 text-xs font-medium text-[#1D1D1F] whitespace-nowrap dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-[#F5F5F7]">
          {open ? 'Hide' : 'Edit'}
          {open ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {open && (
        <div className="apple-fade-up divide-y divide-black/[0.06] border-t border-black/[0.06] text-xs dark:divide-white/[0.08] dark:border-white/[0.08]">
          {/* Contractor */}
          <div className="p-5">
            <h4 className="mb-3 text-[11px] font-semibold tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
              Contractor Details
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                label="Contractor Name"
                value={settings.contractorName}
                onChange={(v) => update('contractorName', v)}
              />
              <Field
                label="Authorised Signatory"
                value={settings.signatory}
                onChange={(v) => update('signatory', v)}
              />
              <Field
                label="Contractor GSTIN"
                value={settings.contractorGstin}
                mono
                onChange={(v) => update('contractorGstin', v)}
              />
              <Field
                label="Contractor PAN"
                value={settings.contractorPan}
                mono
                onChange={(v) => update('contractorPan', v)}
              />
              <div className="sm:col-span-2">
                <Field
                  label="Contractor Address"
                  value={settings.contractorAddress}
                  onChange={(v) => update('contractorAddress', v)}
                />
              </div>
            </div>
          </div>

          {/* Buyer */}
          <div className="p-5">
            <h4 className="mb-3 text-[11px] font-semibold tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
              Buyer / Client Details
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Field
                  label="Buyer Name"
                  value={settings.buyerName}
                  onChange={(v) => update('buyerName', v)}
                />
              </div>
              <div className="sm:col-span-2">
                <Field
                  label="Buyer Address"
                  value={settings.buyerAddress}
                  onChange={(v) => update('buyerAddress', v)}
                />
              </div>
              <Field
                label="Buyer State"
                value={settings.buyerState}
                onChange={(v) => update('buyerState', v)}
              />
              <Field
                label="State Code"
                value={settings.buyerStateCode}
                mono
                onChange={(v) => update('buyerStateCode', v)}
              />
              <div className="sm:col-span-2">
                <Field
                  label="Buyer GSTIN"
                  value={settings.buyerGstin}
                  mono
                  onChange={(v) => update('buyerGstin', v)}
                />
              </div>
            </div>
          </div>

          {/* Work Order & Invoice */}
          <div className="p-5">
            <h4 className="mb-3 text-[11px] font-semibold tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
              Work Order, Invoice &amp; Tax Rates
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field
                label="WO No"
                value={settings.woNo}
                mono
                onChange={(v) => update('woNo', v)}
              />
              <Field
                label="Plant Name"
                value={settings.plantName}
                onChange={(v) => update('plantName', v)}
              />
              <Field
                label="Project Name"
                value={settings.projectName}
                onChange={(v) => update('projectName', v)}
              />
              <Field
                label="Invoice No"
                value={settings.invoiceNo}
                mono
                onChange={(v) => update('invoiceNo', v)}
              />
              <Field
                label="RA Bill No"
                value={settings.raBillNo}
                mono
                onChange={(v) => update('raBillNo', v)}
              />
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  Invoice Date
                </label>
                <input
                  type="date"
                  value={settings.invoiceDate}
                  onChange={(e) => update('invoiceDate', e.target.value)}
                  className="w-full rounded-xl border border-black/[0.12] bg-white px-3 py-2 font-mono text-xs text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60 dark:focus:ring-white/15"
                />
              </div>
              <Field
                label="Payment Terms"
                value={settings.paymentTerms}
                onChange={(v) => update('paymentTerms', v)}
              />
              <Field
                label="Default SAC / HSN"
                value={settings.defaultSacCode}
                mono
                onChange={(v) => update('defaultSacCode', v)}
              />
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  CGST (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={settings.cgstPercent}
                  onChange={(e) =>
                    update('cgstPercent', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full rounded-xl border border-black/[0.12] bg-white px-3 py-2 font-mono text-xs text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60 dark:focus:ring-white/15"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  SGST (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={settings.sgstPercent}
                  onChange={(e) =>
                    update('sgstPercent', Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full rounded-xl border border-black/[0.12] bg-white px-3 py-2 font-mono text-xs text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60 dark:focus:ring-white/15"
                />
              </div>
              <div className="sm:col-span-2">
                <Field
                  label="Work Description"
                  value={settings.workDescription}
                  onChange={(v) => update('workDescription', v)}
                />
              </div>
            </div>
          </div>

          {/* Retention & TDS Deductions */}
          <div className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                Retention &amp; TDS Deductions (Optional)
              </h4>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[#B45309] dark:text-[#FF9F0A]">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.enableRetention)}
                    onChange={(e) => update('enableRetention', e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#FF9F0A]"
                  />
                  <span>Add Retention</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-[#DC2626] dark:text-[#FF453A]">
                  <input
                    type="checkbox"
                    checked={Boolean(settings.enableTds)}
                    onChange={(e) => update('enableTds', e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[#FF453A]"
                  />
                  <span>Add TDS</span>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-retention-percent"
                  className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]"
                >
                  Retention Money (%)
                </label>
                <input
                  id="settings-retention-percent"
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={settings.retentionPercent ?? 5}
                  onChange={(e) =>
                    update(
                      'retentionPercent',
                      Math.min(100, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="w-full rounded-xl border border-black/[0.12] bg-white px-3 py-2 font-mono text-xs text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60 dark:focus:ring-white/15"
                />
              </div>

              <div>
                <label
                  htmlFor="settings-tds-percent"
                  className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]"
                >
                  TDS (%) — on Basic Value
                </label>
                <input
                  id="settings-tds-percent"
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  value={settings.tdsPercent ?? 1}
                  onChange={(e) =>
                    update(
                      'tdsPercent',
                      Math.min(100, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="w-full rounded-xl border border-black/[0.12] bg-white px-3 py-2 font-mono text-xs text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60 dark:focus:ring-white/15"
                />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => update('tdsPercent', 1)}
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-all active:scale-[0.97] ${
                      (settings.tdsPercent ?? 1) === 1
                        ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-black'
                        : 'border-black/[0.10] bg-white text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    1% (Prop/Ind)
                  </button>
                  <button
                    type="button"
                    onClick={() => update('tdsPercent', 2)}
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-all active:scale-[0.97] ${
                      (settings.tdsPercent ?? 1) === 2
                        ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-black'
                        : 'border-black/[0.10] bg-white text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                    }`}
                  >
                    2% (Company/Firm)
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  Retention Calculation Base
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['BASIC', 'Basic Value (Excl. GST)'],
                      ['GROSS', 'Gross Value (Incl. GST)'],
                    ] as const
                  ).map(([val, lbl]) => {
                    const active = (settings.retentionBase ?? 'BASIC') === val;
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => update('retentionBase', val)}
                        className={`rounded-full border px-3 py-1.5 text-center text-[11px] font-semibold transition-all active:scale-[0.97] ${
                          active
                            ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-black'
                            : 'border-black/[0.10] bg-white text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[10.5px] text-[#6E6E73] dark:text-[#86868B]">
                  TDS is always calculated on Basic/Taxable Value (Excl. GST); CGST &amp; SGST apply on 100% Taxable Value before deductions.
                </p>
              </div>
            </div>
          </div>

          {/* Optional Custom Site Background Photo */}
          {onCustomSiteBgChange && (
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-[11px] font-semibold tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Site Background Photography
                  </h4>
                  <p className="mt-0.5 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                    Shown in tasteful monochrome on the Lock Screen and module hero banners
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => bgFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.04] px-3 py-1.5 text-[11px] font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.08] active:scale-[0.97] dark:border-white/[0.12] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>
                      {customSiteBg
                        ? 'Replace Site Photo'
                        : 'Upload Custom Site Background Photo'}
                    </span>
                  </button>
                  {customSiteBg && (
                    <button
                      type="button"
                      onClick={() => onCustomSiteBgChange(null)}
                      className="inline-flex items-center gap-1 rounded-full border border-black/[0.10] px-2.5 py-1.5 text-[11px] font-medium text-[#6E6E73] transition-colors hover:text-[#1D1D1F] dark:border-white/[0.12] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Reset Default</span>
                    </button>
                  )}
                </div>
                <input
                  ref={bgFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    void handleSiteBgUpload(e.target.files?.[0] || null);
                    e.target.value = '';
                  }}
                />
              </div>

              {customSiteBg && (
                <div className="mt-3 overflow-hidden rounded-2xl border border-black/[0.08] dark:border-white/[0.10]">
                  <img
                    src={customSiteBg}
                    alt="Custom construction site background preview"
                    className="h-20 w-full object-cover grayscale"
                  />
                </div>
              )}

              {bgError && (
                <p className="mt-2 text-[11px] text-[#DC2626] dark:text-[#FF453A]">
                  {bgError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  mono?: boolean;
  onChange: (val: string) => void;
}> = ({ label, value, mono, onChange }) => (
  <div>
    <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
      {label}
    </label>
    <input
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-xl border border-black/[0.12] bg-white px-3 py-2 text-xs text-[#1D1D1F] transition-colors focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60 dark:focus:ring-white/15 ${
        mono ? 'font-mono tabular-nums' : ''
      }`}
    />
  </div>
);
