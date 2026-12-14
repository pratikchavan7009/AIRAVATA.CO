import React, { useState } from 'react';
import {
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  Link2,
  Loader2,
  Printer,
  Sparkles,
} from 'lucide-react';
import type {
  BillingSummary,
  BOQItem,
  PreviewTab,
  ProjectSettings,
} from '../types/billing.ts';
import type { BbsDocument, ComputedBbsResult } from '../types/bbs.ts';
import {
  formatDateIN,
  formatINR,
  numberToIndianWords,
} from '../utils/indianWords.ts';
import {
  downloadAbstractPdf,
  downloadCumulativePdf,
  downloadMeasurementSheetPdf,
  downloadTaxInvoicePdf,
} from '../utils/billingPdfBuilder.ts';
import { downloadBbsA4LandscapePdf } from '../utils/bbsPdfBuilder.ts';
import {
  calculateDeductionBreakdown,
  formatDeductionKpiSubline,
  getDeductionConfig,
} from '../utils/billingCalculator.ts';
import { BbsSheetTab } from './BbsSheetTab.tsx';

interface Props {
  activeTab: PreviewTab;
  onActiveTabChange: (tab: PreviewTab) => void;
  settings: ProjectSettings;
  onSettingsChange: (next: ProjectSettings) => void;
  summary: BillingSummary;
  includeProforma: boolean;
  onIncludeProformaChange: (v: boolean) => void;
  showZeroQtyItems: boolean;
  onShowZeroQtyItemsChange: (v: boolean) => void;
  includeBbs: boolean;
  onIncludeBbsChange: (v: boolean) => void;
  bbs: BbsDocument;
  computedBbs: ComputedBbsResult;
  boqItems: BOQItem[];
  onBbsChange: (next: BbsDocument) => void;
  onCreateAndLinkSteelBoq: () => void;
  onSyncLinkedBoqRate: (rate: number) => void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
  onDownloadExcel: () => Promise<void>;
  isExporting: boolean;
  designMode: 'classic' | 'pro';
  onOpenProPdf: () => void;
}

const BASE_TABS: PreviewTab[] = [
  'MEASUREMENT SHEET',
  'CUMULATIVE',
  'Abstract',
  'Tax Invoice',
];

export const PreviewTabs: React.FC<Props> = ({
  activeTab,
  onActiveTabChange,
  settings,
  onSettingsChange,
  summary,
  includeProforma,
  onIncludeProformaChange,
  showZeroQtyItems,
  onShowZeroQtyItemsChange,
  includeBbs,
  onIncludeBbsChange,
  bbs,
  computedBbs,
  boqItems,
  onBbsChange,
  onCreateAndLinkSteelBoq,
  onSyncLinkedBoqRate,
  onNotify,
  onDownloadExcel,
  isExporting,
  designMode,
  onOpenProPdf,
}) => {
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const visibleTabs: PreviewTab[] = includeBbs
    ? [...BASE_TABS, 'BBS SHEET']
    : BASE_TABS;

  const handleDownloadActiveTabPdf = () => {
    if (designMode === 'pro') {
      onOpenProPdf();
      return;
    }
    setIsExportingPdf(true);
    try {
      switch (activeTab) {
        case 'MEASUREMENT SHEET':
          downloadMeasurementSheetPdf(settings, summary);
          break;
        case 'CUMULATIVE':
          downloadCumulativePdf(settings, summary);
          break;
        case 'Abstract':
          downloadAbstractPdf(settings, summary);
          break;
        case 'Tax Invoice':
          downloadTaxInvoicePdf(settings, summary, showZeroQtyItems);
          break;
        case 'BBS SHEET':
          downloadBbsA4LandscapePdf(settings, bbs, computedBbs);
          break;
      }
      onNotify(`${activeTab} A4 PDF downloaded`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate A4 PDF',
        'error'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <section className="ron-table-surface flex flex-col overflow-hidden print:rounded-none print:border-0 print:bg-white print:shadow-none">
      {/* 4-Column Telemetry KPI Summary Strip */}
      <div className="no-print grid grid-cols-2 divide-x divide-y divide-black/[0.06] border-b border-black/[0.06] bg-black/[0.015] dark:divide-white/[0.07] dark:border-white/[0.07] dark:bg-white/[0.02] sm:grid-cols-4 sm:divide-y-0">
        <SummaryCell
          label="Work Order Value"
          value={`₹ ${formatINR(summary.woSubtotal)}`}
          sub={`Incl. GST: ₹ ${formatINR(summary.woTotal)}`}
        />
        <SummaryCell
          label="Previous Certified"
          value={`₹ ${formatINR(summary.prevSubtotal)}`}
          sub={`Cuml: ₹ ${formatINR(summary.cumlSubtotal)}`}
        />
        <SummaryCell
          label="This Bill (Taxable)"
          value={`₹ ${formatINR(summary.currSubtotal)}`}
          sub={`GST ${settings.cgstPercent + settings.sgstPercent}%: ₹ ${formatINR(
            summary.currCgst + summary.currSgst
          )}`}
        />
        <SummaryCell
          label={
            summary.deductionsEnabled
              ? 'Net Payable (After Deductions)'
              : 'Net Payable (Incl. GST)'
          }
          value={`₹ ${formatINR(
            summary.deductionsEnabled
              ? summary.netPayableAfterDeductions
              : summary.currTotal
          )}`}
          sub={
            summary.deductionsEnabled
              ? formatDeductionKpiSubline(summary, formatINR, '₹')
              : `${settings.raBillNo} · ${settings.invoiceNo}`
          }
          highlight
        />
      </div>

      {/* Workbook Tabs & Export Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3.5 dark:border-white/[0.08]">
        <div
          role="tablist"
          aria-label="Workbook sheets preview"
          className="flex flex-wrap items-center gap-1 rounded-full border border-black/[0.06] bg-black/[0.04] p-1 dark:border-white/[0.08] dark:bg-white/[0.06]"
        >
          {visibleTabs.map((tab) => {
            const active = activeTab === tab;
            return (
              <button
                key={tab}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => onActiveTabChange(tab)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-white text-[#1D1D1F] shadow-xs dark:bg-white dark:text-black'
                    : 'text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Optional BBS Sheet Toggle Switch */}
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">
            <button
              type="button"
              role="switch"
              aria-label="Include BBS Sheet"
              aria-checked={includeBbs}
              onClick={() => onIncludeBbsChange(!includeBbs)}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] ${
                includeBbs
                  ? 'border-[#0A84FF] bg-[#0A84FF]'
                  : 'border-black/[0.15] bg-black/[0.10] dark:border-white/[0.15] dark:bg-white/[0.12]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                  includeBbs ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span>Include BBS Sheet</span>
          </label>

          {/* Optional Independent Retention Toggle Switch */}
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">
            <button
              type="button"
              role="switch"
              aria-label="Add Retention"
              aria-checked={Boolean(settings.enableRetention)}
              onClick={() =>
                onSettingsChange({
                  ...settings,
                  enableRetention: !settings.enableRetention,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF9F0A] ${
                settings.enableRetention
                  ? 'border-[#FF9F0A] bg-[#FF9F0A]'
                  : 'border-black/[0.15] bg-black/[0.10] dark:border-white/[0.15] dark:bg-white/[0.12]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                  settings.enableRetention ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span>Add Retention</span>
          </label>

          {/* Optional Independent TDS Toggle Switch */}
          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#1D1D1F] dark:text-[#F5F5F7] whitespace-nowrap">
            <button
              type="button"
              role="switch"
              aria-label="Add TDS"
              aria-checked={Boolean(settings.enableTds)}
              onClick={() =>
                onSettingsChange({
                  ...settings,
                  enableTds: !settings.enableTds,
                })
              }
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF453A] ${
                settings.enableTds
                  ? 'border-[#FF453A] bg-[#FF453A]'
                  : 'border-black/[0.15] bg-black/[0.10] dark:border-white/[0.15] dark:bg-white/[0.12]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                  settings.enableTds ? 'translate-x-4.5' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span>Add TDS</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
            <input
              type="checkbox"
              checked={includeProforma}
              onChange={(e) => onIncludeProformaChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#1D1D1F] dark:accent-white"
            />
            <span>Include PROFORMA TAX INVOICE</span>
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
            <input
              type="checkbox"
              checked={showZeroQtyItems}
              onChange={(e) => onShowZeroQtyItemsChange(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[#1D1D1F] dark:accent-white"
            />
            <span>Show Zero-Qty Items</span>
          </label>

          <button
            type="button"
            disabled={
              isExportingPdf ||
              (activeTab !== 'BBS SHEET' && summary.items.length === 0)
            }
            onClick={handleDownloadActiveTabPdf}
            title={
              designMode === 'pro'
                ? `Preview & download Executive Pro PDF (${activeTab} or Full Billing Pack)`
                : `Download ${activeTab} as print-ready A4 PDF`
            }
            className="inline-flex items-center gap-2 rounded-full border border-black/[0.10] bg-black/[0.04] px-3.5 py-2 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.08] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0"
          >
            {isExportingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : designMode === 'pro' ? (
              <Sparkles className="h-3.5 w-3.5" />
            ) : (
              <Printer className="h-3.5 w-3.5" />
            )}
            <span>
              {designMode === 'pro' ? 'Download Pro PDF' : 'Download PDF (A4)'}
            </span>
          </button>

          <button
            type="button"
            disabled={isExporting || summary.items.length === 0}
            onClick={onDownloadExcel}
            className="inline-flex items-center gap-2 rounded-full bg-[#1D1D1F] px-4 py-2 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D1D1F] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] dark:focus-visible:ring-white dark:focus-visible:ring-offset-[#121214] whitespace-nowrap shrink-0"
          >
            {isExporting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Generating Workbook...
              </>
            ) : designMode === 'pro' ? (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                Download Pro Excel (.xlsx)
              </>
            ) : (
              <>
                <Download className="h-3.5 w-3.5" />
                Download Linked Excel (.xlsx)
              </>
            )}
          </button>
        </div>
      </div>

      {/* Compact Inline Deduction Controls Bar (only shows controls for active toggles) */}
      {(settings.enableRetention || settings.enableTds) && (
        <div className="no-print flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#FF9F0A]/25 bg-[#FF9F0A]/[0.06] px-5 py-2.5 text-xs dark:border-[#FF9F0A]/20 dark:bg-[#FF9F0A]/[0.07]">
          <span className="text-[11px] font-semibold tracking-[0.04em] uppercase text-[#B45309] dark:text-[#FF9F0A]">
            Active Deductions
          </span>

          {settings.enableRetention && (
            <>
              <div className="flex items-center gap-1.5 rounded-full border border-[#FF9F0A]/35 bg-white px-3 py-1 dark:bg-[#0A0A0C]">
                <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  Retention %
                </span>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="100"
                  aria-label="Retention percentage"
                  value={settings.retentionPercent ?? 5}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      retentionPercent: Math.min(
                        100,
                        Math.max(0, Number(e.target.value) || 0)
                      ),
                    })
                  }
                  className="w-12 bg-transparent text-right font-mono text-xs font-semibold text-[#1D1D1F] focus:outline-none dark:text-[#F5F5F7]"
                />
              </div>

              <div className="flex items-center gap-1.5 rounded-full border border-[#FF9F0A]/35 bg-white px-3 py-1 dark:bg-[#0A0A0C]">
                <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  Retention Base:
                </span>
                <select
                  aria-label="Retention calculation base"
                  value={settings.retentionBase ?? 'BASIC'}
                  onChange={(e) =>
                    onSettingsChange({
                      ...settings,
                      retentionBase: e.target.value === 'GROSS' ? 'GROSS' : 'BASIC',
                    })
                  }
                  className="bg-transparent text-[11px] font-semibold text-[#1D1D1F] focus:outline-none dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
                >
                  <option value="BASIC">Basic Value (Excl. GST)</option>
                  <option value="GROSS">Gross Value (Incl. GST)</option>
                </select>
              </div>
            </>
          )}

          {settings.enableTds && (
            <div className="flex items-center gap-1.5 rounded-full border border-[#FF453A]/35 bg-white px-3 py-1 dark:bg-[#0A0A0C]">
              <span className="text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                TDS %
              </span>
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                aria-label="TDS percentage"
                value={settings.tdsPercent ?? 1}
                onChange={(e) =>
                  onSettingsChange({
                    ...settings,
                    tdsPercent: Math.min(
                      100,
                      Math.max(0, Number(e.target.value) || 0)
                    ),
                  })
                }
                className="w-11 bg-transparent text-right font-mono text-xs font-semibold text-[#1D1D1F] focus:outline-none dark:text-[#F5F5F7]"
              />
              <button
                type="button"
                onClick={() => onSettingsChange({ ...settings, tdsPercent: 1 })}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-all ${
                  (settings.tdsPercent ?? 1) === 1
                    ? 'bg-[#FF453A] text-white'
                    : 'bg-black/[0.05] text-[#6E6E73] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#86868B]'
                }`}
              >
                1% (Prop/Ind)
              </button>
              <button
                type="button"
                onClick={() => onSettingsChange({ ...settings, tdsPercent: 2 })}
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-all ${
                  (settings.tdsPercent ?? 1) === 2
                    ? 'bg-[#FF453A] text-white'
                    : 'bg-black/[0.05] text-[#6E6E73] hover:text-[#1D1D1F] dark:bg-white/[0.08] dark:text-[#86868B]'
                }`}
              >
                2% (Company/Firm)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Live Formula Chain Reference Strip */}
      <div className="no-print border-b border-black/[0.06] bg-black/[0.015] px-5 py-2 text-[11px] text-[#6E6E73] dark:border-white/[0.08] dark:bg-white/[0.02] dark:text-[#86868B]">
        Exported Excel formulas:{' '}
        {includeBbs && (
          <>
            <span className="font-mono text-[#0066CC] dark:text-[#0A84FF]">
              BBS SHEET
            </span>{' '}
            →{' '}
            <span className="font-mono text-[#0066CC] dark:text-[#0A84FF]">
              &apos;BBS ABSTRACT&apos;!G8:G14
            </span>{' '}
            →{' '}
          </>
        )}
        <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">I=F*G*H</span> ·{' '}
        <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">SUM()</span> ·{' '}
        <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">
          &apos;MEASUREMENT SHEET&apos;!I&#123;net&#125;
        </span>{' '}
        → <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">CUMULATIVE</span> →{' '}
        <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">Abstract</span> →{' '}
        <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7]">
          Tax Invoice{includeProforma ? ' + PROFORMA TAX INVOICE' : ''}
        </span>
      </div>

      {/* Active Sheet Preview */}
      <div
        key={`sheet-${activeTab}`}
        className="apple-fade-up overflow-auto p-5 print:overflow-visible print:bg-white print:p-0"
      >
        {activeTab === 'MEASUREMENT SHEET' && (
          <MeasurementPreview
            settings={settings}
            summary={summary}
            onOpenBbs={
              includeBbs ? () => onActiveTabChange('BBS SHEET') : undefined
            }
          />
        )}
        {activeTab === 'CUMULATIVE' && (
          <CumulativePreview settings={settings} summary={summary} />
        )}
        {activeTab === 'Abstract' && (
          <AbstractPreview settings={settings} summary={summary} />
        )}
        {activeTab === 'Tax Invoice' && (
          <TaxInvoicePreview
            settings={settings}
            summary={summary}
            showZeroQtyItems={showZeroQtyItems}
          />
        )}
        {includeBbs && activeTab === 'BBS SHEET' && (
          <BbsSheetTab
            projectSettings={settings}
            boqItems={boqItems}
            bbs={bbs}
            computedBbs={computedBbs}
            onBbsChange={onBbsChange}
            onCreateAndLinkSteelBoq={onCreateAndLinkSteelBoq}
            onSyncLinkedBoqRate={onSyncLinkedBoqRate}
            onNotify={onNotify}
            designMode={designMode}
            onOpenProPdf={onOpenProPdf}
          />
        )}
      </div>
    </section>
  );
};

const SummaryCell: React.FC<{
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}> = ({ label, value, sub, highlight }) => (
  <div
    className={`px-4 py-3.5 transition-colors ${
      highlight ? 'bg-[#108258]/[0.07] dark:bg-[#34D399]/[0.09]' : ''
    }`}
  >
    <div className="font-mono text-[10px] font-semibold tracking-[0.08em] uppercase leading-tight text-[#66706A] dark:text-white/50">
      {label}
    </div>
    <div
      className={`ron-heading mt-1 text-base font-medium tabular-nums ${
        highlight
          ? 'text-[#0F6B48] dark:text-[#34D399]'
          : 'text-[#121614] dark:text-[#F4F6F5]'
      }`}
    >
      {value}
    </div>
    <div className="mt-0.5 font-mono text-[10.5px] leading-snug text-[#66706A] dark:text-white/45 tabular-nums break-words">
      {sub}
    </div>
  </div>
);

const SheetHeaderBlock: React.FC<{ title: string; settings: ProjectSettings }> = ({
  title,
  settings,
}) => (
  <div className="mb-4 overflow-hidden rounded-[20px] border border-black/[0.07] text-xs dark:border-white/[0.08]">
    <div className="bg-[#121614] px-4 py-2.5 text-center font-mono text-[11px] font-semibold tracking-[0.12em] uppercase text-white dark:border-b dark:border-white/[0.07] dark:bg-white/[0.06] dark:text-[#F4F6F5]">
      {title}
    </div>
    <div className="grid grid-cols-1 divide-y divide-black/[0.06] bg-black/[0.015] dark:divide-white/[0.07] dark:bg-white/[0.02] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
      <div className="space-y-1 p-3.5">
        <div>
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            Company:
          </span>{' '}
          <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
            {settings.buyerName}
          </span>
        </div>
        <div>
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            Contractor:
          </span>{' '}
          <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
            {settings.contractorName}
          </span>
        </div>
        <div>
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            Work Description:
          </span>{' '}
          <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
            {settings.workDescription}
          </span>
        </div>
      </div>
      <div className="space-y-1 p-3.5">
        <div>
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            WO No:
          </span>{' '}
          <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
            {settings.woNo}
          </span>{' '}
          <span className="text-[#86868B]">·</span>{' '}
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            Project:
          </span>{' '}
          <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
            {settings.projectName}
          </span>
        </div>
        <div>
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            RA Bill No:
          </span>{' '}
          <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
            {settings.raBillNo}
          </span>{' '}
          <span className="text-[#86868B]">·</span>{' '}
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            Bill Date:
          </span>{' '}
          <span className="font-mono text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
            {formatDateIN(settings.invoiceDate)}
          </span>
        </div>
        <div>
          <span className="font-semibold text-[#6E6E73] dark:text-[#86868B]">
            Payment Terms:
          </span>{' '}
          <span className="text-[#1D1D1F] dark:text-[#F5F5F7]">
            {settings.paymentTerms}
          </span>
        </div>
      </div>
    </div>
  </div>
);

const MeasurementPreview: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
  onOpenBbs?: () => void;
}> = ({ settings, summary, onOpenBbs }) => (
  <div>
    <SheetHeaderBlock title="MEASUREMENT SHEET" settings={settings} />
    <div className="overflow-x-auto rounded-2xl border border-black/[0.08] dark:border-white/[0.10]">
      <table className="w-full min-w-[760px] border-collapse text-xs">
        <thead>
          <tr className="bg-[#1D1D1F] text-white dark:bg-[#161618] dark:text-[#F5F5F7]">
            <th className="border border-slate-700 px-2 py-2.5 text-center font-semibold dark:border-white/[0.08]">
              SR.NO.
            </th>
            <th className="border border-slate-700 px-2.5 py-2.5 text-left font-semibold dark:border-white/[0.08]">
              ITEM DESCRIPTION
            </th>
            <th className="border border-slate-700 px-2.5 py-2.5 text-left font-semibold dark:border-white/[0.08]">
              LOCATION
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-center font-semibold dark:border-white/[0.08]">
              TOWER/BLOCK
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-center font-semibold dark:border-white/[0.08]">
              UNIT
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              NOS/AREA
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              HEIGHT/BREADTH
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              LENGTH
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              QUANTITY
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              PREVIOUS QTY
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              CURRENT BILL QTY
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.items.length === 0 ? (
            <tr>
              <td
                colSpan={11}
                className="px-4 py-8 text-center text-slate-500 dark:text-[#94A3B8]"
              >
                Add BOQ items on the left to preview the Measurement Sheet.
              </td>
            </tr>
          ) : (
            summary.items.map((item) => {
              const fmtQty = (val: number) =>
                item.isBbsLinked ? val.toFixed(3) : formatINR(val);

              return (
                <React.Fragment key={item.id}>
                  {item.computedMeasurements.map((m, idx) => (
                    <tr
                      key={m.id}
                      className={
                        item.isBbsLinked
                          ? 'bg-blue-50/30 hover:bg-blue-50/60 dark:bg-[#050C18] dark:hover:bg-[#0A172B]'
                          : 'hover:bg-black/[0.025] dark:bg-transparent dark:hover:bg-white/[0.03]'
                      }
                    >
                      <td className="border border-black/[0.08] px-2 py-2 text-center font-mono font-medium dark:border-white/[0.07] dark:text-[#F8FAFC]">
                        {idx === 0 ? item.srNo : ''}
                      </td>
                      <td className="border border-black/[0.08] px-2.5 py-2 text-slate-900 dark:border-white/[0.07] dark:text-[#F8FAFC]">
                        {idx === 0 ? (
                          <div className="space-y-1">
                            <div>{item.description}</div>
                            {item.isBbsLinked && onOpenBbs && (
                              <button
                                type="button"
                                onClick={onOpenBbs}
                                className="inline-flex items-center gap-1 rounded border border-blue-300 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800/80 dark:bg-blue-950/60 dark:text-blue-300 dark:hover:bg-blue-900/60"
                              >
                                <Link2 className="h-3 w-3" />
                                <span>Linked to BBS</span>
                                <ArrowUpRight className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        ) : (
                          ''
                        )}
                      </td>
                      <td className="border border-black/[0.08] px-2.5 py-2 text-slate-700 dark:border-white/[0.07] dark:text-[#CBD5E1]">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span>{m.location}</span>
                          {m.formulaMode === 'BBS_LINK' && onOpenBbs && (
                            <button
                              type="button"
                              onClick={onOpenBbs}
                              title={`Jump to BBS Sheet (Excel link: ='BBS ABSTRACT'!G${m.bbsAbstractRowNum ?? ''})`}
                              className="inline-flex items-center gap-0.5 rounded border border-blue-200 bg-blue-50/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-blue-700 hover:bg-blue-100 dark:border-blue-900/80 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60 whitespace-nowrap"
                            >
                              <span>Linked to BBS ↗</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-center text-slate-700 dark:border-white/[0.07] dark:text-[#94A3B8]">
                        {m.block}
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-center font-mono text-slate-700 dark:border-white/[0.07] dark:text-[#94A3B8]">
                        {idx === 0 || item.isBbsLinked ? item.unit : ''}
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                        {m.nosOrArea !== null ? formatINR(m.nosOrArea) : ''}
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                        {m.heightOrBreadth !== null
                          ? formatINR(m.heightOrBreadth)
                          : ''}
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                        {m.length !== null ? formatINR(m.length) : ''}
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-right font-mono font-medium text-slate-900 tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                        {fmtQty(m.computedQty)}
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                        {idx === 0 ? fmtQty(item.previousQty) : ''}
                      </td>
                      <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]" />
                    </tr>
                  ))}

                  <tr className="bg-slate-100 font-semibold text-slate-800 dark:bg-[#121212] dark:text-[#F8FAFC]">
                    <td
                      colSpan={8}
                      className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
                    >
                      {item.isBbsLinked
                        ? `Total Executed Steel Qty (${item.unit})`
                        : 'Total Executed Qty'}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                      {fmtQty(item.totalExecutedQty)}
                    </td>
                    <td
                      colSpan={2}
                      className="border border-black/[0.07] dark:border-white/[0.07]"
                    />
                  </tr>

                  {!item.isBbsLinked &&
                  item.extraPercent &&
                  item.extraPercent > 0 ? (
                    <tr className="bg-slate-100 font-semibold text-slate-800 dark:bg-[#121212] dark:text-[#F8FAFC]">
                      <td
                        colSpan={8}
                        className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
                      >
                        Add Extra @ {item.extraPercent}%
                      </td>
                      <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                        {formatINR(item.adjustedExecutedQty)}
                      </td>
                      <td
                        colSpan={2}
                        className="border border-black/[0.07] dark:border-white/[0.07]"
                      />
                    </tr>
                  ) : null}

                  <tr className="bg-blue-50 font-semibold text-blue-950 dark:bg-[#0B1E38] dark:text-[#93C5FD]">
                    <td
                      colSpan={8}
                      className="border border-black/[0.08] px-2.5 py-2 text-right dark:border-white/[0.07]"
                    >
                      {item.isBbsLinked
                        ? `Net Current Bill Qty (${item.unit})`
                        : 'Net Current Bill Qty'}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
                      {fmtQty(item.currentQty)}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
                      {fmtQty(item.previousQty)}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
                      {fmtQty(item.currentQty)}
                    </td>
                  </tr>
                </React.Fragment>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  </div>
);

const CumulativePreview: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
}> = ({ settings, summary }) => (
  <div>
    <SheetHeaderBlock title="CUMULATIVE BILLING STATEMENT" settings={settings} />
    <div className="overflow-x-auto rounded-2xl border border-black/[0.08] dark:border-white/[0.08]">
      <table className="w-full min-w-[1040px] border-collapse text-xs">
        <thead>
          <tr className="bg-[#1D1D1F] text-white dark:bg-[#161618] dark:text-[#F5F5F7]">
            <th
              rowSpan={2}
              className="border border-slate-700 px-2 py-2 font-semibold dark:border-white/[0.08]"
            >
              SR.NO.
            </th>
            <th
              rowSpan={2}
              className="border border-slate-700 px-2.5 py-2 text-left font-semibold dark:border-white/[0.08]"
            >
              ITEM DESCRIPTION
            </th>
            <th
              rowSpan={2}
              className="border border-slate-700 px-2 py-2 font-semibold dark:border-white/[0.08]"
            >
              UOM
            </th>
            <th
              colSpan={3}
              className="border border-slate-700 px-2 py-1.5 font-semibold dark:border-white/[0.08]"
            >
              WO VALUE
            </th>
            <th
              colSpan={2}
              className="border border-slate-700 px-2 py-1.5 font-semibold dark:border-white/[0.08]"
            >
              PREVIOUS CERTIFIED
            </th>
            <th
              colSpan={2}
              className="border border-slate-700 px-2 py-1.5 font-semibold dark:border-white/[0.08]"
            >
              THIS BILL CERTIFIED
            </th>
            <th
              colSpan={2}
              className="border border-slate-700 px-2 py-1.5 font-semibold dark:border-white/[0.08]"
            >
              CUMULATIVE WORKDONE
            </th>
            <th
              rowSpan={2}
              className="border border-slate-700 px-2 py-2 font-semibold dark:border-white/[0.08]"
            >
              Remarks
            </th>
          </tr>
          <tr className="bg-slate-800 text-slate-100 dark:bg-[#1A1A1A] dark:text-[#CBD5E1]">
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Qty
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Rate
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Amount
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Prev Qty
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Prev Amt
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Current Qty
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Current Amt
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Cuml Qty
            </th>
            <th className="border border-slate-700 px-2 py-1.5 text-right font-medium dark:border-white/[0.08]">
              Cuml Amt
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.items.map((item) => (
            <tr
              key={item.id}
              className="hover:bg-black/[0.025] dark:bg-transparent dark:hover:bg-white/[0.03]"
            >
              <td className="border border-black/[0.08] px-2 py-2 text-center font-mono dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {item.srNo}
              </td>
              <td className="border border-black/[0.08] px-2.5 py-2 text-slate-900 dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {item.description}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-center font-mono dark:border-white/[0.07] dark:text-[#94A3B8]">
                {item.unit}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.woQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.rate)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono font-medium tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.woAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                {formatINR(item.previousQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                {formatINR(item.previousAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono font-semibold text-blue-700 tabular-nums dark:border-white/[0.07] dark:text-blue-400">
                {formatINR(item.currentQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono font-semibold text-blue-700 tabular-nums dark:border-white/[0.07] dark:text-blue-400">
                {formatINR(item.currentAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.cumulativeQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono font-medium tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.cumulativeAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-slate-600 dark:border-white/[0.07] dark:text-[#94A3B8]">
                {item.remarks || ''}
              </td>
            </tr>
          ))}

          <tr className="bg-slate-100 font-semibold dark:bg-[#121212] dark:text-[#F8FAFC]">
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-2 text-right dark:border-white/[0.07]"
            >
              Subtotal
            </td>
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woSubtotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevSubtotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currSubtotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlSubtotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          <tr className="bg-slate-50 font-medium dark:bg-[#0A0A0A] dark:text-[#CBD5E1]">
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
            >
              Add CGST @ {settings.cgstPercent}%
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woCgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevCgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currCgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlCgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          <tr className="bg-slate-50 font-medium dark:bg-[#0A0A0A] dark:text-[#CBD5E1]">
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
            >
              Add SGST @ {settings.sgstPercent}%
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woSgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevSgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currSgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlSgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          <tr
            className={
              summary.deductionsEnabled
                ? 'bg-blue-50 font-semibold text-blue-950 dark:bg-[#0B1E38] dark:text-[#93C5FD]'
                : 'bg-[#108258]/[0.09] font-bold text-[#0F6B48] dark:bg-[#34D399]/[0.12] dark:text-[#6EE7B7]'
            }
          >
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-2.5 text-right dark:border-white/[0.07]"
            >
              Total Amount
            </td>
            <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woTotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevTotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currTotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlTotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          {summary.deductionsEnabled && (
            <>
              {summary.retentionEnabled && (
                <tr className="bg-amber-50/50 font-medium text-amber-900 dark:bg-[#120C04] dark:text-amber-300">
                  <td
                    colSpan={5}
                    className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
                  >
                    Less: Retention Money @ {summary.retentionPercent}%
                  </td>
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                    - {formatINR(summary.prevRetention)}
                  </td>
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                    - {formatINR(summary.currRetention)}
                  </td>
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                    - {formatINR(summary.cumlRetention)}
                  </td>
                  <td className="border border-black/[0.08] px-2 py-1.5 text-[10px] text-amber-800/80 dark:border-white/[0.07] dark:text-amber-400/80">
                    {summary.retentionBase === 'GROSS' ? 'On Gross' : 'On Basic'}
                  </td>
                </tr>
              )}

              {summary.tdsEnabled && (
                <tr className="bg-rose-50/50 font-medium text-rose-900 dark:bg-[#14070A] dark:text-rose-300">
                  <td
                    colSpan={5}
                    className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
                  >
                    Less: TDS @ {summary.tdsPercent}% (u/s 393(1) / 194C)
                  </td>
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                    - {formatINR(summary.prevTds)}
                  </td>
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                    - {formatINR(summary.currTds)}
                  </td>
                  <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                  <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                    - {formatINR(summary.cumlTds)}
                  </td>
                  <td className="border border-black/[0.08] px-2 py-1.5 text-[10px] text-rose-800/80 dark:border-white/[0.07] dark:text-rose-400/80">
                    On Basic
                  </td>
                </tr>
              )}

              <tr className="bg-[#108258]/[0.09] font-bold text-[#0F6B48] dark:bg-[#34D399]/[0.12] dark:text-[#6EE7B7]">
                <td
                  colSpan={5}
                  className="border border-black/[0.08] px-2.5 py-2.5 text-right dark:border-white/[0.07]"
                >
                  Net Payable Amount (After Deductions)
                </td>
                <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                  {formatINR(summary.prevNetPayable)}
                </td>
                <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                  {formatINR(summary.currNetPayable)}
                </td>
                <td className="border border-black/[0.07] dark:border-white/[0.07]" />
                <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
                  {formatINR(summary.cumlNetPayable)}
                </td>
                <td className="border border-black/[0.07] dark:border-white/[0.07]" />
              </tr>
            </>
          )}
        </tbody>
      </table>
    </div>
  </div>
);

const AbstractPreview: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
}> = ({ settings, summary }) => (
  <div>
    <SheetHeaderBlock title="ABSTRACT OF BILL" settings={settings} />
    <div className="overflow-x-auto rounded-2xl border border-black/[0.08] dark:border-white/[0.08]">
      <table className="w-full min-w-[1040px] border-collapse text-xs">
        <thead>
          <tr className="bg-[#1D1D1F] text-white dark:bg-[#161618] dark:text-[#F5F5F7]">
            <th className="border border-slate-700 px-2 py-2.5 font-semibold dark:border-white/[0.08]">
              SR.NO.
            </th>
            <th className="border border-slate-700 px-2.5 py-2.5 text-left font-semibold dark:border-white/[0.08]">
              ITEM DESCRIPTION
            </th>
            <th className="border border-slate-700 px-2 py-2.5 font-semibold dark:border-white/[0.08]">
              UOM
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              WO QTY
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              RATE
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              Work Order Amount
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              Previous Qty
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              Current Qty
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              Cumulative Qty
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              Previous Amount
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              Current Amount
            </th>
            <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
              Cuml. Amount
            </th>
            <th className="border border-slate-700 px-2 py-2.5 font-semibold dark:border-white/[0.08]">
              REMARKS
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.items.map((item) => (
            <tr
              key={item.id}
              className="hover:bg-black/[0.025] dark:bg-transparent dark:hover:bg-white/[0.03]"
            >
              <td className="border border-black/[0.08] px-2 py-2 text-center font-mono dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {item.srNo}
              </td>
              <td className="border border-black/[0.08] px-2.5 py-2 text-slate-900 dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {item.description}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-center font-mono dark:border-white/[0.07] dark:text-[#94A3B8]">
                {item.unit}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.woQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.rate)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.woAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                {formatINR(item.previousQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono font-semibold text-blue-700 tabular-nums dark:border-white/[0.07] dark:text-blue-400">
                {formatINR(item.currentQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.cumulativeQty)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                {formatINR(item.previousAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono font-semibold text-blue-700 tabular-nums dark:border-white/[0.07] dark:text-blue-400">
                {formatINR(item.currentAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                {formatINR(item.cumulativeAmount)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-slate-600 dark:border-white/[0.07] dark:text-[#94A3B8]">
                {item.remarks || ''}
              </td>
            </tr>
          ))}

          <tr className="bg-slate-100 font-semibold dark:bg-[#121212] dark:text-[#F8FAFC]">
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-2 text-right dark:border-white/[0.07]"
            >
              TOTAL OF AMOUNT
            </td>
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woSubtotal)}
            </td>
            <td colSpan={3} className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevSubtotal)}
            </td>
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currSubtotal)}
            </td>
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlSubtotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          <tr className="bg-slate-50 font-medium dark:bg-[#0A0A0A] dark:text-[#CBD5E1]">
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
            >
              CGST {settings.cgstPercent}%
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woCgst)}
            </td>
            <td colSpan={3} className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevCgst)}
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currCgst)}
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlCgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          <tr className="bg-slate-50 font-medium dark:bg-[#0A0A0A] dark:text-[#CBD5E1]">
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-1.5 text-right dark:border-white/[0.07]"
            >
              SGST {settings.sgstPercent}%
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woSgst)}
            </td>
            <td colSpan={3} className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevSgst)}
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currSgst)}
            </td>
            <td className="border border-black/[0.08] px-2 py-1.5 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlSgst)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          <tr className="bg-blue-50 font-semibold text-blue-950 dark:bg-[#0B1E38] dark:text-[#93C5FD]">
            <td
              colSpan={5}
              className="border border-black/[0.08] px-2.5 py-2 text-right dark:border-white/[0.07]"
            >
              TOTAL AMOUNT
            </td>
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.woTotal)}
            </td>
            <td colSpan={3} className="border border-black/[0.07] dark:border-white/[0.07]" />
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.prevTotal)}
            </td>
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.currTotal)}
            </td>
            <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
              {formatINR(summary.cumlTotal)}
            </td>
            <td className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>

          <tr className="bg-[#108258]/[0.09] font-bold text-[#0F6B48] dark:bg-[#34D399]/[0.12] dark:text-[#6EE7B7]">
            <td
              colSpan={10}
              className="border border-black/[0.08] px-2.5 py-2.5 text-right dark:border-white/[0.07]"
            >
              NET Payable Amount
            </td>
            <td className="border border-black/[0.08] px-2 py-2.5 text-right font-mono text-sm tabular-nums dark:border-white/[0.07]">
              ₹ {formatINR(summary.currTotal)}
            </td>
            <td colSpan={2} className="border border-black/[0.07] dark:border-white/[0.07]" />
          </tr>
        </tbody>
      </table>
    </div>
  </div>
);

const TaxInvoicePreview: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
  showZeroQtyItems: boolean;
}> = ({ settings, summary, showZeroQtyItems }) => {
  const cgstDec = (Number(settings.cgstPercent) || 0) / 100;
  const sgstDec = (Number(settings.sgstPercent) || 0) / 100;

  const invoiceItems = summary.items.filter(
    (item) => showZeroQtyItems || item.currentQty > 0
  );

  const taxableTotal = invoiceItems.reduce(
    (sum, item) => sum + item.currentQty * item.rate,
    0
  );
  const cgstTotal = taxableTotal * cgstDec;
  const sgstTotal = taxableTotal * sgstDec;
  const grandTotal = taxableTotal + cgstTotal + sgstTotal;

  const dedCfg = getDeductionConfig(settings);
  const invDed = calculateDeductionBreakdown(taxableTotal, grandTotal, dedCfg);

  return (
    <div className="space-y-4">
      <div className="border border-black/[0.08] text-xs dark:border-white/[0.08]">
        <div className="bg-[#1D1D1F] px-3 py-2 text-center font-display text-sm font-bold tracking-wider text-white dark:bg-[#161618] dark:text-[#F5F5F7] dark:border-b dark:border-white/[0.10]">
          TAX INVOICE
        </div>

        <div className="grid grid-cols-1 divide-y divide-slate-300 dark:divide-[#222222] md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="divide-y divide-slate-300 dark:divide-[#222222] dark:bg-[#000000]">
            <div className="p-3.5">
              <div className="font-display text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                {settings.contractorName}
              </div>
              <div className="mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                {settings.contractorAddress}
              </div>
              <div className="mt-1.5 font-mono text-[11px] font-medium text-slate-800 dark:text-[#CBD5E1] tabular-nums">
                GSTIN: {settings.contractorGstin} · PAN: {settings.contractorPan}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
                Buyer (Bill To)
              </div>
              <div className="mt-0.5 font-semibold text-slate-900 dark:text-[#F8FAFC]">
                {settings.buyerName}
              </div>
              <div className="mt-0.5 text-slate-600 dark:text-[#94A3B8]">
                {settings.buyerAddress}
              </div>
              <div className="mt-1.5 font-mono text-[11px] font-medium text-slate-800 dark:text-[#CBD5E1] tabular-nums">
                State: {settings.buyerState} (Code: {settings.buyerStateCode}) ·
                GSTIN: {settings.buyerGstin}
              </div>
            </div>
          </div>

          <div className="divide-y divide-slate-200 bg-slate-50 dark:divide-[#222222] dark:bg-[#0A0A0A]">
            <MetaLine label="Invoice No" value={settings.invoiceNo} mono />
            <MetaLine
              label="Invoice Date"
              value={formatDateIN(settings.invoiceDate)}
              mono
            />
            <MetaLine
              label="RA Bill No / Terms"
              value={`${settings.raBillNo} (${settings.paymentTerms})`}
            />
            <MetaLine label="WO No" value={settings.woNo} mono />
            <MetaLine
              label="Plant / Project"
              value={`${settings.plantName} / ${settings.projectName}`}
            />
            <MetaLine label="Work Description" value={settings.workDescription} />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-black/[0.08] dark:border-white/[0.08]">
        <table className="w-full min-w-[940px] border-collapse text-xs">
          <thead>
            <tr className="bg-[#1D1D1F] text-white dark:bg-[#161618] dark:text-[#F5F5F7]">
              <th className="border border-slate-700 px-2 py-2.5 font-semibold dark:border-white/[0.08]">
                Sr.No.
              </th>
              <th className="border border-slate-700 px-2.5 py-2.5 text-left font-semibold dark:border-white/[0.08]">
                Description of Service/Goods
              </th>
              <th className="border border-slate-700 px-2 py-2.5 font-semibold dark:border-white/[0.08]">
                SAC/HSN Code
              </th>
              <th className="border border-slate-700 px-2 py-2.5 font-semibold dark:border-white/[0.08]">
                UOM
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
                Qty
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
                Rate
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
                Total Value
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
                Taxable Value
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-center font-semibold dark:border-white/[0.08]">
                CGST Rate
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
                CGST Amt
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-center font-semibold dark:border-white/[0.08]">
                SGST Rate
              </th>
              <th className="border border-slate-700 px-2 py-2.5 text-right font-semibold dark:border-white/[0.08]">
                SGST Amt
              </th>
            </tr>
          </thead>
          <tbody>
            {invoiceItems.length === 0 ? (
              <tr>
                <td
                  colSpan={12}
                  className="border border-black/[0.08] px-4 py-8 text-center text-slate-500 dark:border-white/[0.07] dark:bg-[#000000] dark:text-[#94A3B8]"
                >
                  <FileSpreadsheet className="mx-auto mb-1.5 h-5 w-5 text-slate-400 dark:text-[#64748B]" />
                  No items with Current Qty &gt; 0. Enable &ldquo;Show Zero-Qty
                  Items&rdquo; or add site measurements.
                </td>
              </tr>
            ) : (
              invoiceItems.map((item, idx) => {
                const taxable = item.currentQty * item.rate;
                const cgst = taxable * cgstDec;
                const sgst = taxable * sgstDec;
                return (
                  <tr
                    key={item.id}
                    className="hover:bg-black/[0.025] dark:bg-transparent dark:hover:bg-white/[0.03]"
                  >
                    <td className="border border-black/[0.08] px-2 py-2 text-center font-mono dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {idx + 1}
                    </td>
                    <td className="border border-black/[0.08] px-2.5 py-2 text-slate-900 dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {item.description}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-center font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                      {item.sacCode || settings.defaultSacCode}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-center font-mono dark:border-white/[0.07] dark:text-[#94A3B8]">
                      {item.unit}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {formatINR(item.currentQty)}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {formatINR(item.rate)}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {formatINR(taxable)}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {formatINR(taxable)}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-center font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                      {settings.cgstPercent}%
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {formatINR(cgst)}
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-center font-mono tabular-nums dark:border-white/[0.07] dark:text-[#94A3B8]">
                      {settings.sgstPercent}%
                    </td>
                    <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07] dark:text-[#F8FAFC]">
                      {formatINR(sgst)}
                    </td>
                  </tr>
                );
              })
            )}

            <tr className="bg-slate-100 font-semibold dark:bg-[#121212] dark:text-[#F8FAFC]">
              <td
                colSpan={6}
                className="border border-black/[0.08] px-2.5 py-2 text-right dark:border-white/[0.07]"
              >
                Total
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
                {formatINR(taxableTotal)}
              </td>
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
                {formatINR(taxableTotal)}
              </td>
              <td className="border border-black/[0.07] dark:border-white/[0.07]" />
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
                {formatINR(cgstTotal)}
              </td>
              <td className="border border-black/[0.07] dark:border-white/[0.07]" />
              <td className="border border-black/[0.08] px-2 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]">
                {formatINR(sgstTotal)}
              </td>
            </tr>

            <tr
              className={
                dedCfg.enabled
                  ? 'bg-blue-50 font-bold text-blue-950 dark:bg-[#0B1E38] dark:text-[#93C5FD]'
                  : 'bg-[#108258]/[0.09] font-bold text-[#0F6B48] dark:bg-[#34D399]/[0.12] dark:text-[#6EE7B7]'
              }
            >
              <td
                colSpan={9}
                className="border border-black/[0.08] px-2.5 py-2.5 text-right dark:border-white/[0.07]"
              >
                Total Invoice Value (In Figure)
              </td>
              <td
                colSpan={3}
                className="border border-black/[0.08] px-2.5 py-2.5 text-right font-mono text-sm tabular-nums dark:border-white/[0.07]"
              >
                ₹ {formatINR(grandTotal)}
              </td>
            </tr>

            <tr className="bg-slate-50 font-semibold dark:bg-[#0A0A0A]">
              <td
                colSpan={3}
                className="border border-black/[0.08] px-2.5 py-2.5 text-slate-700 dark:border-white/[0.07] dark:text-[#94A3B8]"
              >
                Total Invoice Value (In Words)
              </td>
              <td
                colSpan={9}
                className="border border-black/[0.08] px-2.5 py-2.5 text-slate-900 dark:border-white/[0.07] dark:text-[#F8FAFC]"
              >
                {numberToIndianWords(grandTotal)}
              </td>
            </tr>

            {dedCfg.enabled && (
              <>
                <tr className="bg-slate-100 font-semibold text-slate-800 dark:bg-[#121212] dark:text-[#F8FAFC]">
                  <td
                    colSpan={12}
                    className="border border-black/[0.08] px-2.5 py-1.5 text-left text-[11px] uppercase tracking-wide dark:border-white/[0.07]"
                  >
                    Deductions &amp; Net Payable
                  </td>
                </tr>
                {dedCfg.enableRetention && (
                  <tr className="bg-amber-50/50 font-medium text-amber-900 dark:bg-[#120C04] dark:text-amber-300">
                    <td
                      colSpan={9}
                      className="border border-black/[0.08] px-2.5 py-2 text-right dark:border-white/[0.07]"
                    >
                      Less: Retention Money @ {dedCfg.retentionPercent}% (
                      {dedCfg.retentionBase === 'GROSS'
                        ? 'on Gross Incl. GST'
                        : 'on Basic Excl. GST'}
                      )
                    </td>
                    <td
                      colSpan={3}
                      className="border border-black/[0.08] px-2.5 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]"
                    >
                      - ₹ {formatINR(invDed.retentionAmount)}
                    </td>
                  </tr>
                )}
                {dedCfg.enableTds && (
                  <tr className="bg-rose-50/50 font-medium text-rose-900 dark:bg-[#14070A] dark:text-rose-300">
                    <td
                      colSpan={9}
                      className="border border-black/[0.08] px-2.5 py-2 text-right dark:border-white/[0.07]"
                    >
                      Less: TDS @ {dedCfg.tdsPercent}% (u/s 393(1) / 194C)
                    </td>
                    <td
                      colSpan={3}
                      className="border border-black/[0.08] px-2.5 py-2 text-right font-mono tabular-nums dark:border-white/[0.07]"
                    >
                      - ₹ {formatINR(invDed.tdsAmount)}
                    </td>
                  </tr>
                )}
                <tr className="bg-[#108258]/[0.09] font-bold text-[#0F6B48] dark:bg-[#34D399]/[0.12] dark:text-[#6EE7B7]">
                  <td
                    colSpan={9}
                    className="border border-black/[0.08] px-2.5 py-2.5 text-right dark:border-white/[0.07]"
                  >
                    Net Payable Amount (After Deductions)
                  </td>
                  <td
                    colSpan={3}
                    className="border border-black/[0.08] px-2.5 py-2.5 text-right font-mono text-sm tabular-nums dark:border-white/[0.07]"
                  >
                    ₹ {formatINR(invDed.netPayableAfterDeductions)}
                  </td>
                </tr>
                <tr className="bg-slate-50 font-semibold dark:bg-[#0A0A0A]">
                  <td
                    colSpan={3}
                    className="border border-black/[0.08] px-2.5 py-2.5 text-slate-700 dark:border-white/[0.07] dark:text-[#94A3B8]"
                  >
                    Net Payable Amount (In Words)
                  </td>
                  <td
                    colSpan={9}
                    className="border border-black/[0.08] px-2.5 py-2.5 text-emerald-900 dark:border-white/[0.07] dark:text-emerald-300"
                  >
                    {numberToIndianWords(invDed.netPayableAfterDeductions)}
                  </td>
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>

      {/* Signatory Footer */}
      <div className="flex justify-end pt-2 text-xs">
        <div className="w-60 border border-slate-200 bg-slate-50 px-4 py-3 text-center dark:border-white/[0.08] dark:bg-[#121212]">
          <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {settings.signatory}
          </div>
          <div className="mt-9 border-t border-black/[0.08] pt-1.5 font-medium text-slate-600 dark:border-[#333333] dark:text-[#94A3B8]">
            Authorised Signatory
          </div>
        </div>
      </div>
    </div>
  );
};

const MetaLine: React.FC<{ label: string; value: string; mono?: boolean }> = ({
  label,
  value,
  mono,
}) => (
  <div className="flex items-center justify-between gap-3 px-3.5 py-2">
    <span className="font-semibold text-slate-600 dark:text-[#94A3B8] whitespace-nowrap">
      {label}:
    </span>
    <span
      className={`text-right font-medium text-slate-900 dark:text-[#F8FAFC] ${
        mono ? 'font-mono tabular-nums' : ''
      }`}
    >
      {value}
    </span>
  </div>
);
