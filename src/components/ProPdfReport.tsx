import React, { useEffect, useState } from 'react';
import {
  Download,
  FileText,
  Layers,
  Loader2,
  Printer,
  Sparkles,
  X,
} from 'lucide-react';
import { ModalPortal } from './common/ModalPortal.tsx';
import type {
  BillingSummary,
  PreviewTab,
  ProjectSettings,
} from '../types/billing.ts';
import {
  BBS_DIAMETERS,
  type BbsDocument,
  type ComputedBbsResult,
} from '../types/bbs.ts';
import { findShapeByNo } from '../utils/bbsCalculator.ts';
import {
  formatDateIN,
  formatINR,
  numberToIndianWords,
} from '../utils/indianWords.ts';
import {
  downloadProExecutivePdf,
  type ProPdfScope,
} from '../utils/proPdfBuilder.ts';
import {
  calculateDeductionBreakdown,
  formatDeductionKpiSubline,
  getDeductionConfig,
} from '../utils/billingCalculator.ts';
import { ShapeSchematicSvg } from './ShapeSchematicSvg.tsx';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  activeTab: PreviewTab;
  settings: ProjectSettings;
  summary: BillingSummary;
  showZeroQtyItems: boolean;
  includeBbs: boolean;
  bbs: BbsDocument;
  computedBbs: ComputedBbsResult;
  onNotify: (text: string, type?: 'success' | 'error') => void;
}

function fmt2(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

function fmt3(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(3);
}

export const ProPdfReport: React.FC<Props> = ({
  isOpen,
  onClose,
  activeTab,
  settings,
  summary,
  showZeroQtyItems,
  includeBbs,
  bbs,
  computedBbs,
  onNotify,
}) => {
  const [scope, setScope] = useState<ProPdfScope>('current');
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-pro-pdf');
    };
  }, []);

  if (!isOpen) return null;

  const isSingleTaxInvoice = scope === 'current' && activeTab === 'Tax Invoice';
  const orientation = isSingleTaxInvoice ? 'portrait' : 'landscape';

  const handleDownloadPdf = () => {
    setIsDownloading(true);
    try {
      downloadProExecutivePdf({
        scope,
        activeTab,
        settings,
        summary,
        showZeroQtyItems,
        includeBbs,
        bbs,
        computedBbs,
      });
      onNotify(
        scope === 'full'
          ? 'Executive Pro Full Billing Pack PDF downloaded'
          : `Executive Pro ${activeTab} PDF downloaded`
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate Pro PDF',
        'error'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleBrowserPrint = () => {
    document.body.classList.add('printing-pro-pdf');
    const cleanup = () => {
      document.body.classList.remove('printing-pro-pdf');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    }, 60);
  };

  const sectionsToRender: PreviewTab[] =
    scope === 'full'
      ? includeBbs
        ? [
            'Tax Invoice',
            'Abstract',
            'CUMULATIVE',
            'MEASUREMENT SHEET',
            'BBS SHEET',
          ]
        : ['Tax Invoice', 'Abstract', 'CUMULATIVE', 'MEASUREMENT SHEET']
      : [activeTab];

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="pro-pdf-modal-backdrop fixed inset-0 z-[100] flex flex-col bg-slate-950/75 backdrop-blur-xs print:static print:inset-auto print:block print:bg-white print:backdrop-blur-none"
        role="dialog"
        aria-modal="true"
        aria-label="Executive Pro PDF Preview & Export"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {/* Dynamic @page size for Browser Print */}
        <style>{`@media print { @page { size: A4 ${orientation}; margin: 10mm; } }`}</style>

        {/* Modal Control Bar (hidden on print) */}
        <div
          className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-5 pb-3 shadow-sm dark:border-[#262626] dark:bg-[#0D0D0D]"
          style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
        >
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#0F294A] text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-[#F8FAFC]">
                Executive Pro PDF Export
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                A4 {orientation === 'portrait' ? 'Portrait' : 'Landscape'} · Pure-White Corporate Boardroom Layout
              </p>
            </div>
          </div>

          {/* 1-Click Scope Selector */}
          <div
            role="radiogroup"
            aria-label="PDF export scope"
            className="flex items-center rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-[#2A2A2A] dark:bg-[#000000]"
          >
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'current'}
              onClick={() => setScope('current')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                scope === 'current'
                  ? 'bg-[#0F294A] text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>Current Tab ({activeTab})</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={scope === 'full'}
              onClick={() => setScope('full')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                scope === 'full'
                  ? 'bg-[#0F294A] text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]'
              }`}
            >
              <Layers className="h-3.5 w-3.5" />
              <span>Full Billing Pack ({includeBbs ? '5 Sheets' : '4 Sheets'})</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 rounded-md bg-[#0F294A] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A5F] disabled:opacity-60"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Download Pro PDF (.pdf)</span>
          </button>

          <button
            type="button"
            onClick={handleBrowserPrint}
            title="Use native browser Print / Save as PDF dialog (Chrome & Safari)"
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-[#333333] dark:bg-[#161616] dark:text-[#F8FAFC] dark:hover:bg-[#222222]"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Browser Print</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Pro PDF preview"
            data-testid="pro-pdf-top-close"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/15 bg-black/[0.06] px-4 text-xs font-bold text-slate-900 transition-colors hover:bg-black/[0.12] dark:border-white/25 dark:bg-white/15 dark:text-white dark:hover:bg-white/25"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>
      </div>

      {/* Scrollable Pure-White Print Preview Area */}
      <div
        className="flex-1 overflow-y-auto bg-slate-200/90 p-4 pb-24 sm:p-6 sm:pb-24 dark:bg-[#111111] print:overflow-visible print:bg-white print:p-0"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          className={`pro-pdf-print-root mx-auto space-y-6 print:max-w-none print:space-y-0 ${
            isSingleTaxInvoice ? 'max-w-[820px]' : 'max-w-[1160px]'
          }`}
          style={{
            WebkitPrintColorAdjust: 'exact',
            printColorAdjust: 'exact',
          }}
        >
          {sectionsToRender.map((section, idx) => (
            <article
              key={section}
              className={`overflow-hidden rounded-lg border border-slate-300 bg-white text-slate-900 shadow-lg print:overflow-visible print:rounded-none print:border-0 print:shadow-none ${
                idx > 0 ? 'break-before-page' : ''
              }`}
            >
              {section === 'Tax Invoice' && (
                <ProTaxInvoiceDoc
                  settings={settings}
                  summary={summary}
                  showZeroQtyItems={showZeroQtyItems}
                />
              )}
              {section === 'Abstract' && (
                <ProAbstractDoc settings={settings} summary={summary} />
              )}
              {section === 'CUMULATIVE' && (
                <ProCumulativeDoc settings={settings} summary={summary} />
              )}
              {section === 'MEASUREMENT SHEET' && (
                <ProMeasurementDoc settings={settings} summary={summary} />
              )}
              {section === 'BBS SHEET' && (
                <ProBbsDoc
                  settings={settings}
                  bbs={bbs}
                  computedBbs={computedBbs}
                />
              )}
            </article>
          ))}
        </div>
      </div>

      {/* Floating Bottom Bar for Effortless One-Tap Close on iPadOS Standalone PWA */}
      <div className="no-print pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-black/15 bg-white/95 px-3 py-2 shadow-2xl backdrop-blur-2xl dark:border-white/20 dark:bg-[#121614]/95">
          <button
            type="button"
            disabled={isDownloading}
            onClick={handleDownloadPdf}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0F294A] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1E3A5F] disabled:opacity-60"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Pro PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="pro-pdf-bottom-close"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-black/[0.08] px-4 text-xs font-bold text-slate-900 transition-colors hover:bg-black/[0.15] dark:bg-white dark:text-[#050706] dark:hover:bg-[#E7ECE9]"
          >
            <X className="h-3.5 w-3.5" />
            <span>Close</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};

/* ============================================================================
 * Shared Executive Corporate Building Blocks (Pure-White Print-Ready)
 * ========================================================================== */

const ProLetterhead: React.FC<{
  badge: string;
  settings: ProjectSettings;
}> = ({ badge, settings }) => (
  <div>
    {/* Deep Navy Top Bar + Accent Blue Stripe */}
    <div className="h-2.5 w-full bg-[#0F294A]" />
    <div className="h-1 w-full bg-[#2563EB]" />

    <div className="px-6 pt-5 pb-4">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="max-w-md space-y-1">
          <h1 className="font-display text-lg font-extrabold tracking-tight text-[#0F294A]">
            {settings.contractorName}
          </h1>
          <p className="text-[11px] leading-relaxed text-slate-600">
            {settings.contractorAddress}
          </p>
          <p className="font-mono text-[11px] font-semibold text-slate-800">
            GSTIN: {settings.contractorGstin}
            <span className="mx-2 text-slate-300">|</span>
            PAN: {settings.contractorPan}
          </p>
        </div>

        <div className="min-w-[235px] text-right">
          <div className="inline-block rounded bg-[#0F294A] px-3.5 py-1.5 font-display text-xs font-bold tracking-wider text-white">
            {badge}
          </div>
          <div className="mt-2.5 space-y-1 text-[11px]">
            <div className="flex justify-between gap-4">
              <span className="font-medium text-slate-500">Invoice / RA Bill:</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {settings.invoiceNo} · {settings.raBillNo}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="font-medium text-slate-500">Date / WO No:</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {formatDateIN(settings.invoiceDate)} · {settings.woNo}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Side-by-Side Rounded Buyer & Project Info Cards */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
            Buyer / Client Details
          </div>
          <div className="mt-1 text-xs font-bold text-slate-900">
            {settings.buyerName}
          </div>
          <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
            {settings.buyerAddress}
          </div>
          <div className="mt-1.5 font-mono text-[10.5px] font-semibold text-slate-800">
            GSTIN: {settings.buyerGstin} · State: {settings.buyerState} ({settings.buyerStateCode})
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-[#F8FAFC] p-3">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
            Project &amp; Work Order Details
          </div>
          <div className="mt-1 text-xs font-bold text-slate-900">
            {settings.projectName} — {settings.plantName}
          </div>
          <div className="mt-0.5 text-[11px] leading-snug text-slate-600">
            {settings.workDescription}
          </div>
          <div className="mt-1.5 font-mono text-[10.5px] font-semibold text-slate-800">
            Payment Terms: {settings.paymentTerms} · Default SAC: {settings.defaultSacCode}
          </div>
        </div>
      </div>
    </div>
  </div>
);

const ProKpiStrip: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
}> = ({ settings, summary }) => (
  <div className="mx-6 mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Work Order Value
      </div>
      <div className="mt-1 font-mono text-xs font-bold text-[#0F294A] tabular-nums">
        ₹ {formatINR(summary.woSubtotal)}
      </div>
      <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
        Incl. GST: ₹ {formatINR(summary.woTotal)}
      </div>
    </div>

    <div className="rounded-md border border-slate-200 bg-white px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        Previous Certified
      </div>
      <div className="mt-1 font-mono text-xs font-bold text-[#0F294A] tabular-nums">
        ₹ {formatINR(summary.prevSubtotal)}
      </div>
      <div className="mt-0.5 font-mono text-[10px] text-slate-500 tabular-nums">
        Cuml: ₹ {formatINR(summary.cumlSubtotal)}
      </div>
    </div>

    <div className="rounded-md border border-blue-200 bg-[#EFF6FF] px-3 py-2.5">
      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#1E3A5F]">
        This Bill (Taxable)
      </div>
      <div className="mt-1 font-mono text-xs font-bold text-[#1E3A5F] tabular-nums">
        ₹ {formatINR(summary.currSubtotal)}
      </div>
      <div className="mt-0.5 font-mono text-[10px] text-blue-700 tabular-nums">
        GST {settings.cgstPercent + settings.sgstPercent}%: ₹{' '}
        {formatINR(summary.currCgst + summary.currSgst)}
      </div>
    </div>

    <div className="rounded-md border border-emerald-300 bg-[#ECFDF5] px-3 py-2.5">
      <div className="text-[10px] font-bold uppercase tracking-wide text-[#065F46]">
        {summary.deductionsEnabled
          ? 'Net Payable (After Deductions)'
          : 'Net Payable (Incl. GST)'}
      </div>
      <div className="mt-1 font-mono text-sm font-extrabold text-[#065F46] tabular-nums">
        ₹{' '}
        {formatINR(
          summary.deductionsEnabled
            ? summary.netPayableAfterDeductions
            : summary.currTotal
        )}
      </div>
      <div className="mt-0.5 font-mono text-[10px] text-emerald-800 tabular-nums">
        {summary.deductionsEnabled
          ? formatDeductionKpiSubline(summary, formatINR, '₹')
          : `${settings.raBillNo} · ${settings.invoiceNo}`}
      </div>
    </div>
  </div>
);

const ProSignOffStrip: React.FC<{ settings: ProjectSettings }> = ({
  settings,
}) => (
  <div className="print-avoid-break mx-6 mt-5 mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
    {[
      { title: 'Prepared By', sub: settings.contractorName },
      { title: 'Checked By', sub: 'Site Engineer' },
      { title: 'Verified By', sub: 'QS & Billing Engineer' },
      { title: 'Authorised Signatory', sub: settings.signatory },
    ].map((box) => (
      <div
        key={box.title}
        className="flex min-h-[76px] flex-col justify-between rounded-md border border-slate-200 bg-[#F8FAFC] p-2.5 text-center"
      >
        <div className="text-[10px] font-bold uppercase tracking-wide text-[#0F294A]">
          {box.title}
        </div>
        <div className="mt-5 border-t border-slate-300 pt-1 text-[10px] font-medium text-slate-600">
          {box.sub}
        </div>
      </div>
    ))}
  </div>
);

const ProFooterBar: React.FC<{ settings: ProjectSettings }> = ({ settings }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-[#F8FAFC] px-6 py-2 text-[10px] text-slate-500">
    <span>
      {settings.contractorName} · WO No: {settings.woNo} · {settings.raBillNo}
    </span>
    <span>
      {settings.projectName} · {settings.plantName}
    </span>
  </div>
);

/* ============================================================================
 * 1. Executive Pro Tax Invoice
 * ========================================================================== */

const ProTaxInvoiceDoc: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
  showZeroQtyItems: boolean;
}> = ({ settings, summary, showZeroQtyItems }) => {
  const cgstDec = (Number(settings.cgstPercent) || 0) / 100;
  const sgstDec = (Number(settings.sgstPercent) || 0) / 100;
  const visibleItems = showZeroQtyItems
    ? summary.items
    : summary.items.filter((i) => i.currentQty > 0);
  const taxableTotal = visibleItems.reduce(
    (s, i) => s + i.currentQty * i.rate,
    0
  );
  const cgstTotal = taxableTotal * cgstDec;
  const sgstTotal = taxableTotal * sgstDec;
  const grandTotal = taxableTotal + cgstTotal + sgstTotal;
  const dedCfg = getDeductionConfig(settings);
  const invDed = calculateDeductionBreakdown(taxableTotal, grandTotal, dedCfg);

  return (
    <div>
      <ProLetterhead badge="TAX INVOICE" settings={settings} />
      <ProKpiStrip settings={settings} summary={summary} />

      <div className="px-6">
        <table className="w-full border-collapse text-[11px]">
          <thead className="table-header-group">
            <tr className="bg-[#0F294A] text-white">
              <th className="border border-[#1E3A5F] px-2 py-2 text-center font-semibold">
                Sr.
              </th>
              <th className="border border-[#1E3A5F] px-2.5 py-2 text-left font-semibold">
                Description of Goods / Services
              </th>
              <th className="border border-[#1E3A5F] px-2 py-2 text-center font-semibold">
                SAC / HSN
              </th>
              <th className="border border-[#1E3A5F] px-2 py-2 text-right font-semibold">
                Quantity
              </th>
              <th className="border border-[#1E3A5F] px-2 py-2 text-right font-semibold">
                Rate (₹)
              </th>
              <th className="border border-[#1E3A5F] px-2 py-2 text-center font-semibold">
                Per
              </th>
              <th className="border border-[#1E3A5F] px-2.5 py-2 text-right font-semibold">
                Amount (₹)
              </th>
            </tr>
          </thead>
          <tbody>
            {visibleItems.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="border border-slate-200 px-4 py-6 text-center text-slate-500"
                >
                  No billable items with current quantity &gt; 0.
                </td>
              </tr>
            ) : (
              visibleItems.map((item, i) => (
                <tr
                  key={item.id}
                  className={`print-avoid-break ${
                    i % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
                  }`}
                >
                  <td className="border border-slate-200 px-2 py-2 text-center font-mono text-slate-700">
                    {item.srNo}
                  </td>
                  <td className="border border-slate-200 px-2.5 py-2 font-medium text-slate-900">
                    {item.description}
                  </td>
                  <td className="border border-slate-200 px-2 py-2 text-center font-mono text-slate-600">
                    {item.sacCode || settings.defaultSacCode}
                  </td>
                  <td className="border border-slate-200 px-2 py-2 text-right font-mono tabular-nums">
                    {item.isBbsLinked
                      ? fmt3(item.currentQty)
                      : formatINR(item.currentQty)}
                  </td>
                  <td className="border border-slate-200 px-2 py-2 text-right font-mono tabular-nums">
                    {formatINR(item.rate)}
                  </td>
                  <td className="border border-slate-200 px-2 py-2 text-center font-mono text-slate-600">
                    {item.unit}
                  </td>
                  <td className="border border-slate-200 px-2.5 py-2 text-right font-mono font-semibold text-slate-900 tabular-nums">
                    {formatINR(item.currentAmount)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>

        {/* Side-by-Side Amount in Words + Itemized Tax Breakdown */}
        <div className="print-avoid-break mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="flex flex-col justify-between rounded-md border border-slate-200 bg-[#F8FAFC] p-3.5 sm:col-span-7">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#2563EB]">
                Total Invoice Value (in words)
              </div>
              <p className="mt-1.5 text-xs font-semibold leading-relaxed text-slate-900">
                {numberToIndianWords(grandTotal)}
              </p>
            </div>
            <div className="mt-3 border-t border-slate-200 pt-2 text-[10px] text-slate-500">
              Declaration: We declare that this invoice shows the actual price of
              the services described and that all particulars are true and correct.
            </div>
          </div>

          <div className="overflow-hidden rounded-md border border-slate-200 bg-white sm:col-span-5">
            <div className="space-y-1.5 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Taxable Subtotal</span>
                <span className="font-mono font-semibold text-slate-900 tabular-nums">
                  ₹ {formatINR(taxableTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">
                  Add CGST @ {settings.cgstPercent}%
                </span>
                <span className="font-mono text-slate-800 tabular-nums">
                  ₹ {formatINR(cgstTotal)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">
                  Add SGST @ {settings.sgstPercent}%
                </span>
                <span className="font-mono text-slate-800 tabular-nums">
                  ₹ {formatINR(sgstTotal)}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between border-t-2 border-[#065F46] bg-[#ECFDF5] px-3 py-2.5">
              <span className="text-xs font-bold text-[#065F46]">
                Grand Total (Incl. GST)
              </span>
              <span className="font-mono text-sm font-extrabold text-[#065F46] tabular-nums">
                ₹ {formatINR(grandTotal)}
              </span>
            </div>
          </div>
        </div>

        {/* Optional Deductions & Net Payable Block (kept intact without page-break clipping) */}
        {dedCfg.enabled && (
          <div className="print-avoid-break mt-4 overflow-hidden rounded-md border border-[#0F294A]">
            <div className="bg-[#1E3A5F] px-3.5 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-white">
              Deductions &amp; Net Payable
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {dedCfg.enableRetention && (
                <div className="flex items-center justify-between bg-amber-50/70 px-3.5 py-2 text-amber-900">
                  <span>
                    Less: Retention Money @ {dedCfg.retentionPercent}% (
                    {dedCfg.retentionBase === 'GROSS'
                      ? 'on Gross Incl. GST'
                      : 'on Basic Excl. GST'}
                    )
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    - ₹ {formatINR(invDed.retentionAmount)}
                  </span>
                </div>
              )}
              {dedCfg.enableTds && (
                <div className="flex items-center justify-between bg-rose-50/70 px-3.5 py-2 text-rose-900">
                  <span>
                    Less: TDS @ {dedCfg.tdsPercent}% (u/s 393(1) / 194C)
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    - ₹ {formatINR(invDed.tdsAmount)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between border-t-2 border-[#065F46] bg-[#ECFDF5] px-3.5 py-2.5 text-[#065F46]">
                <span className="font-bold">
                  Net Payable Amount (After Deductions)
                </span>
                <span className="font-mono text-sm font-extrabold tabular-nums">
                  ₹ {formatINR(invDed.netPayableAfterDeductions)}
                </span>
              </div>
              <div className="bg-[#F8FAFC] px-3.5 py-2 text-[11px] font-semibold text-[#065F46]">
                <span className="text-slate-600">
                  Net Payable Amount (In Words):{' '}
                </span>
                {numberToIndianWords(invDed.netPayableAfterDeductions)}
              </div>
            </div>
          </div>
        )}
      </div>

      <ProSignOffStrip settings={settings} />
      <ProFooterBar settings={settings} />
    </div>
  );
};

/* ============================================================================
 * 2. Executive Pro Abstract of Bill
 * ========================================================================== */

const ProAbstractDoc: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
}> = ({ settings, summary }) => (
  <div>
    <ProLetterhead badge="ABSTRACT OF BILL" settings={settings} />
    <ProKpiStrip settings={settings} summary={summary} />

    <div className="px-6">
      <table className="w-full border-collapse text-[10.5px]">
        <thead className="table-header-group">
          <tr className="bg-[#0F294A] text-white">
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-center font-semibold">
              SR.
            </th>
            <th className="border border-[#1E3A5F] px-2 py-2 text-left font-semibold">
              ITEM DESCRIPTION
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-center font-semibold">
              UOM
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              WO QTY
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              RATE (₹)
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              WO AMT (₹)
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              PREV QTY
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              CURR QTY
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              CUML QTY
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              PREV AMT
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              CURR AMT
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              CUML AMT
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.items.map((item, i) => (
            <tr
              key={item.id}
              className={`print-avoid-break ${
                i % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
              }`}
            >
              <td className="border border-slate-200 px-1.5 py-1.5 text-center font-mono">
                {item.srNo}
              </td>
              <td className="border border-slate-200 px-2 py-1.5 text-slate-900">
                {item.description}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-center font-mono">
                {item.unit}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.woQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.rate)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.woAmount)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono text-slate-600 tabular-nums">
                {formatINR(item.previousQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono font-semibold text-[#1E3A5F] tabular-nums">
                {item.isBbsLinked
                  ? fmt3(item.currentQty)
                  : formatINR(item.currentQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.cumulativeQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono text-slate-600 tabular-nums">
                {formatINR(item.previousAmount)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono font-semibold text-[#1E3A5F] tabular-nums">
                {formatINR(item.currentAmount)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.cumulativeAmount)}
              </td>
            </tr>
          ))}

          <tr className="print-avoid-break bg-[#EFF6FF] font-bold text-[#0F294A]">
            <td
              colSpan={5}
              className="border border-slate-300 px-2 py-2 text-right"
            >
              TOTAL OF AMOUNT
            </td>
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.woSubtotal)}
            </td>
            <td colSpan={3} className="border border-slate-300" />
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.prevSubtotal)}
            </td>
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.currSubtotal)}
            </td>
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.cumlSubtotal)}
            </td>
          </tr>

          <tr className="print-avoid-break bg-white text-slate-700">
            <td
              colSpan={5}
              className="border border-slate-200 px-2 py-1.5 text-right font-medium"
            >
              CGST @ {settings.cgstPercent}%
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.woCgst)}
            </td>
            <td colSpan={3} className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.prevCgst)}
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.currCgst)}
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.cumlCgst)}
            </td>
          </tr>

          <tr className="print-avoid-break bg-white text-slate-700">
            <td
              colSpan={5}
              className="border border-slate-200 px-2 py-1.5 text-right font-medium"
            >
              SGST @ {settings.sgstPercent}%
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.woSgst)}
            </td>
            <td colSpan={3} className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.prevSgst)}
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.currSgst)}
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.cumlSgst)}
            </td>
          </tr>

          <tr className="print-avoid-break bg-[#ECFDF5] font-extrabold text-[#065F46]">
            <td
              colSpan={5}
              className="border border-emerald-300 px-2 py-2.5 text-right"
            >
              GRAND TOTAL (INCL. GST)
            </td>
            <td className="border border-emerald-300 px-1.5 py-2.5 text-right font-mono tabular-nums">
              {formatINR(summary.woTotal)}
            </td>
            <td colSpan={3} className="border border-emerald-300" />
            <td className="border border-emerald-300 px-1.5 py-2.5 text-right font-mono tabular-nums">
              {formatINR(summary.prevTotal)}
            </td>
            <td className="border border-emerald-300 px-1.5 py-2.5 text-right font-mono tabular-nums">
              {formatINR(summary.currTotal)}
            </td>
            <td className="border border-emerald-300 px-1.5 py-2.5 text-right font-mono tabular-nums">
              {formatINR(summary.cumlTotal)}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <ProSignOffStrip settings={settings} />
    <ProFooterBar settings={settings} />
  </div>
);

/* ============================================================================
 * 3. Executive Pro Cumulative Statement
 * ========================================================================== */

const ProCumulativeDoc: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
}> = ({ settings, summary }) => (
  <div>
    <ProLetterhead badge="CUMULATIVE BILLING STATEMENT" settings={settings} />

    <div className="px-6">
      <table className="w-full border-collapse text-[10.5px]">
        <thead className="table-header-group">
          <tr className="bg-[#0F294A] text-white">
            <th
              rowSpan={2}
              className="border border-[#1E3A5F] px-1.5 py-1.5 text-center font-semibold"
            >
              SR.
            </th>
            <th
              rowSpan={2}
              className="border border-[#1E3A5F] px-2 py-1.5 text-left font-semibold"
            >
              ITEM DESCRIPTION
            </th>
            <th
              rowSpan={2}
              className="border border-[#1E3A5F] px-1.5 py-1.5 text-center font-semibold"
            >
              UOM
            </th>
            <th
              colSpan={3}
              className="border border-[#1E3A5F] px-1.5 py-1 text-center font-semibold"
            >
              WORK ORDER VALUE
            </th>
            <th
              colSpan={2}
              className="border border-[#1E3A5F] px-1.5 py-1 text-center font-semibold"
            >
              PREVIOUS CERTIFIED
            </th>
            <th
              colSpan={2}
              className="border border-[#1E3A5F] px-1.5 py-1 text-center font-semibold"
            >
              THIS BILL CERTIFIED
            </th>
            <th
              colSpan={2}
              className="border border-[#1E3A5F] px-1.5 py-1 text-center font-semibold"
            >
              CUMULATIVE WORKDONE
            </th>
          </tr>
          <tr className="bg-[#334155] text-slate-100">
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Qty
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Rate
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Amount
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Prev Qty
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Prev Amt
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Curr Qty
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Curr Amt
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Cuml Qty
            </th>
            <th className="border border-[#475569] px-1.5 py-1 text-right font-medium">
              Cuml Amt
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.items.map((item, i) => (
            <tr
              key={item.id}
              className={`print-avoid-break ${
                i % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
              }`}
            >
              <td className="border border-slate-200 px-1.5 py-1.5 text-center font-mono">
                {item.srNo}
              </td>
              <td className="border border-slate-200 px-2 py-1.5 text-slate-900">
                {item.description}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-center font-mono">
                {item.unit}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.woQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.rate)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.woAmount)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono text-slate-600 tabular-nums">
                {formatINR(item.previousQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono text-slate-600 tabular-nums">
                {formatINR(item.previousAmount)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono font-semibold text-[#1E3A5F] tabular-nums">
                {item.isBbsLinked
                  ? fmt3(item.currentQty)
                  : formatINR(item.currentQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono font-semibold text-[#1E3A5F] tabular-nums">
                {formatINR(item.currentAmount)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.cumulativeQty)}
              </td>
              <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                {formatINR(item.cumulativeAmount)}
              </td>
            </tr>
          ))}

          <tr className="print-avoid-break bg-[#EFF6FF] font-bold text-[#0F294A]">
            <td
              colSpan={5}
              className="border border-slate-300 px-2 py-2 text-right"
            >
              Subtotal
            </td>
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.woSubtotal)}
            </td>
            <td className="border border-slate-300" />
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.prevSubtotal)}
            </td>
            <td className="border border-slate-300" />
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.currSubtotal)}
            </td>
            <td className="border border-slate-300" />
            <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums">
              {formatINR(summary.cumlSubtotal)}
            </td>
          </tr>

          <tr className="print-avoid-break bg-white text-slate-700">
            <td
              colSpan={5}
              className="border border-slate-200 px-2 py-1.5 text-right"
            >
              Add CGST @ {settings.cgstPercent}%
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.woCgst)}
            </td>
            <td className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.prevCgst)}
            </td>
            <td className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.currCgst)}
            </td>
            <td className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.cumlCgst)}
            </td>
          </tr>

          <tr className="print-avoid-break bg-white text-slate-700">
            <td
              colSpan={5}
              className="border border-slate-200 px-2 py-1.5 text-right"
            >
              Add SGST @ {settings.sgstPercent}%
            </td>
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.woSgst)}
            </td>
            <td className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.prevSgst)}
            </td>
            <td className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.currSgst)}
            </td>
            <td className="border border-slate-200" />
            <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
              {formatINR(summary.cumlSgst)}
            </td>
          </tr>

          <tr
            className={`print-avoid-break font-extrabold ${
              summary.deductionsEnabled
                ? 'bg-[#EFF6FF] text-[#0F294A]'
                : 'bg-[#ECFDF5] text-[#065F46]'
            }`}
          >
            <td
              colSpan={5}
              className={`border px-2 py-2.5 text-right ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            >
              Total Amount (Incl. GST)
            </td>
            <td
              className={`border px-1.5 py-2.5 text-right font-mono tabular-nums ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            >
              {formatINR(summary.woTotal)}
            </td>
            <td
              className={`border ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            />
            <td
              className={`border px-1.5 py-2.5 text-right font-mono tabular-nums ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            >
              {formatINR(summary.prevTotal)}
            </td>
            <td
              className={`border ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            />
            <td
              className={`border px-1.5 py-2.5 text-right font-mono tabular-nums ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            >
              {formatINR(summary.currTotal)}
            </td>
            <td
              className={`border ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            />
            <td
              className={`border px-1.5 py-2.5 text-right font-mono tabular-nums ${
                summary.deductionsEnabled ? 'border-slate-300' : 'border-emerald-300'
              }`}
            >
              {formatINR(summary.cumlTotal)}
            </td>
          </tr>

          {summary.deductionsEnabled && (
            <>
              {summary.retentionEnabled && (
                <tr className="print-avoid-break bg-amber-50/70 text-amber-900">
                  <td
                    colSpan={5}
                    className="border border-slate-200 px-2 py-1.5 text-right font-medium"
                  >
                    Less: Retention Money @ {summary.retentionPercent}%
                  </td>
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    - {formatINR(summary.prevRetention)}
                  </td>
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    - {formatINR(summary.currRetention)}
                  </td>
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    - {formatINR(summary.cumlRetention)}
                  </td>
                </tr>
              )}

              {summary.tdsEnabled && (
                <tr className="print-avoid-break bg-rose-50/70 text-rose-900">
                  <td
                    colSpan={5}
                    className="border border-slate-200 px-2 py-1.5 text-right font-medium"
                  >
                    Less: TDS @ {summary.tdsPercent}% (u/s 393(1) / 194C)
                  </td>
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    - {formatINR(summary.prevTds)}
                  </td>
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    - {formatINR(summary.currTds)}
                  </td>
                  <td className="border border-slate-200" />
                  <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    - {formatINR(summary.cumlTds)}
                  </td>
                </tr>
              )}

              <tr className="print-avoid-break bg-[#ECFDF5] font-extrabold text-[#065F46]">
                <td
                  colSpan={5}
                  className="border border-emerald-300 px-2 py-2.5 text-right"
                >
                  Net Payable Amount (After Deductions)
                </td>
                <td className="border border-emerald-300" />
                <td className="border border-emerald-300" />
                <td className="border border-emerald-300 px-1.5 py-2.5 text-right font-mono tabular-nums">
                  {formatINR(summary.prevNetPayable)}
                </td>
                <td className="border border-emerald-300" />
                <td className="border border-emerald-300 px-1.5 py-2.5 text-right font-mono tabular-nums">
                  {formatINR(summary.currNetPayable)}
                </td>
                <td className="border border-emerald-300" />
                <td className="border border-emerald-300 px-1.5 py-2.5 text-right font-mono tabular-nums">
                  {formatINR(summary.cumlNetPayable)}
                </td>
              </tr>
            </>
          )}
        </tbody>
      </table>
    </div>

    <ProSignOffStrip settings={settings} />
    <ProFooterBar settings={settings} />
  </div>
);

/* ============================================================================
 * 4. Executive Pro Measurement Sheet
 * ========================================================================== */

const ProMeasurementDoc: React.FC<{
  settings: ProjectSettings;
  summary: BillingSummary;
}> = ({ settings, summary }) => (
  <div>
    <ProLetterhead badge="MEASUREMENT SHEET" settings={settings} />

    <div className="px-6">
      <table className="w-full border-collapse text-[10.5px]">
        <thead className="table-header-group">
          <tr className="bg-[#0F294A] text-white">
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-center font-semibold">
              SR.NO.
            </th>
            <th className="border border-[#1E3A5F] px-2 py-2 text-left font-semibold">
              ITEM DESCRIPTION
            </th>
            <th className="border border-[#1E3A5F] px-2 py-2 text-left font-semibold">
              LOCATION
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-center font-semibold">
              BLOCK
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-center font-semibold">
              UNIT
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              NOS / AREA
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              HT / BRD
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              LENGTH
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              QUANTITY
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              PREV QTY
            </th>
            <th className="border border-[#1E3A5F] px-1.5 py-2 text-right font-semibold">
              CURR QTY
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.items.map((item) => {
            const fmtQty = (v: number) =>
              item.isBbsLinked ? fmt3(v) : formatINR(v);
            return (
              <React.Fragment key={item.id}>
                {item.computedMeasurements.map((m, idx) => (
                  <tr
                    key={m.id}
                    className={`print-avoid-break ${
                      idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
                    }`}
                  >
                    <td className="border border-slate-200 px-1.5 py-1.5 text-center font-mono font-medium">
                      {idx === 0 ? item.srNo : ''}
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 text-slate-900">
                      {idx === 0 ? item.description : ''}
                    </td>
                    <td className="border border-slate-200 px-2 py-1.5 text-slate-700">
                      {m.location}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-center text-slate-600">
                      {m.block}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-center font-mono text-slate-600">
                      {idx === 0 || item.isBbsLinked ? item.unit : ''}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                      {m.nosOrArea !== null ? formatINR(m.nosOrArea) : ''}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                      {m.heightOrBreadth !== null
                        ? formatINR(m.heightOrBreadth)
                        : ''}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                      {m.length !== null ? formatINR(m.length) : ''}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono font-medium tabular-nums">
                      {fmtQty(m.computedQty)}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono text-slate-600 tabular-nums">
                      {idx === 0 ? fmtQty(item.previousQty) : ''}
                    </td>
                    <td className="border border-slate-200 px-1.5 py-1.5 text-right font-mono tabular-nums" />
                  </tr>
                ))}

                <tr className="print-avoid-break bg-slate-100 font-semibold text-slate-800">
                  <td
                    colSpan={8}
                    className="border border-slate-300 px-2 py-1.5 text-right"
                  >
                    {item.isBbsLinked
                      ? `Total Executed Steel Qty (${item.unit})`
                      : 'Total Executed Qty'}
                  </td>
                  <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    {fmtQty(item.totalExecutedQty)}
                  </td>
                  <td colSpan={2} className="border border-slate-300" />
                </tr>

                {!item.isBbsLinked &&
                item.extraPercent &&
                item.extraPercent > 0 ? (
                  <tr className="print-avoid-break bg-slate-50 font-semibold text-slate-800">
                    <td
                      colSpan={8}
                      className="border border-slate-300 px-2 py-1.5 text-right"
                    >
                      Add Extra @ {item.extraPercent}%
                    </td>
                    <td className="border border-slate-300 px-1.5 py-1.5 text-right font-mono tabular-nums">
                      {formatINR(item.adjustedExecutedQty)}
                    </td>
                    <td colSpan={2} className="border border-slate-300" />
                  </tr>
                ) : null}

                <tr className="print-avoid-break bg-[#EFF6FF] font-bold text-[#0F294A]">
                  <td
                    colSpan={8}
                    className="border border-blue-200 px-2 py-1.5 text-right"
                  >
                    {item.isBbsLinked
                      ? `Net Current Bill Qty (${item.unit})`
                      : 'Net Current Bill Qty'}
                  </td>
                  <td className="border border-blue-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    {fmtQty(item.currentQty)}
                  </td>
                  <td className="border border-blue-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    {fmtQty(item.previousQty)}
                  </td>
                  <td className="border border-blue-200 px-1.5 py-1.5 text-right font-mono tabular-nums">
                    {fmtQty(item.currentQty)}
                  </td>
                </tr>
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>

    <ProSignOffStrip settings={settings} />
    <ProFooterBar settings={settings} />
  </div>
);

/* ============================================================================
 * 5. Executive Pro BBS Sheet (Inline Black-on-White SVGs + Steel Abstract)
 * ========================================================================== */

const ProBbsDoc: React.FC<{
  settings: ProjectSettings;
  bbs: BbsDocument;
  computedBbs: ComputedBbsResult;
}> = ({ settings, bbs, computedBbs }) => {
  const computedMap = new Map(computedBbs.rows.map((r) => [r.id, r]));

  return (
    <div>
      <ProLetterhead badge="BAR BENDING SCHEDULE (BBS)" settings={settings} />

      <div className="space-y-4 px-6">
        <table className="w-full border-collapse text-[9.5px]">
          <thead className="table-header-group">
            <tr className="bg-[#0F294A] text-white">
              <th className="border border-[#1E3A5F] px-1.5 py-1.5 text-center font-semibold">
                Mark
              </th>
              <th className="border border-[#1E3A5F] px-2 py-1.5 text-left font-semibold">
                Description
              </th>
              <th className="border border-[#1E3A5F] px-1.5 py-1.5 text-center font-semibold">
                Shape Schematic
              </th>
              <th className="border border-[#1E3A5F] px-1 py-1.5 text-center font-semibold">
                Dia
              </th>
              <th className="border border-[#1E3A5F] px-1 py-1.5 text-right font-semibold">
                Mem
              </th>
              <th className="border border-[#1E3A5F] px-1 py-1.5 text-right font-semibold">
                Bars/M
              </th>
              <th className="border border-[#1E3A5F] px-1 py-1.5 text-right font-semibold">
                Tot Bars
              </th>
              <th className="border border-[#1E3A5F] px-1.5 py-1.5 text-right font-semibold">
                Cut (m)
              </th>
              <th className="border border-[#1E3A5F] px-1.5 py-1.5 text-right font-semibold">
                Tot (m)
              </th>
              {BBS_DIAMETERS.map((dia) => (
                <th
                  key={dia}
                  className="border border-[#1E3A5F] px-1 py-1.5 text-right font-mono font-semibold"
                >
                  {dia}mm
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bbs.memberGroups.map((group) => (
              <React.Fragment key={group.id}>
                <tr className="print-avoid-break bg-[#EFF6FF] font-bold text-[#0F294A]">
                  <td
                    colSpan={16}
                    className="border border-blue-200 px-2.5 py-1.5"
                  >
                    {group.title} ({group.memberCount} Nos)
                  </td>
                </tr>
                {group.rows.map((row, rIdx) => {
                  const cr = computedMap.get(row.id);
                  const shape = findShapeByNo(bbs.shapes, row.shapeNo);
                  return (
                    <tr
                      key={row.id}
                      className={`print-avoid-break ${
                        rIdx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'
                      }`}
                    >
                      <td className="border border-slate-200 px-1.5 py-1 text-center font-mono font-semibold">
                        {row.barMark}
                      </td>
                      <td className="border border-slate-200 px-2 py-1 text-slate-900">
                        {row.description}
                      </td>
                      <td className="border border-slate-200 px-1 py-0.5 text-center">
                        {shape && (
                          <div className="inline-flex flex-col items-center">
                            <ShapeSchematicSvg
                              shape={shape}
                              dims={row.dims}
                              dia={row.dia}
                              width={80}
                              height={34}
                              printMode
                            />
                            <span className="text-[8px] text-slate-500">
                              #{shape.shapeNo} {shape.name}
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-center font-mono font-semibold">
                        {row.dia}
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-right font-mono tabular-nums">
                        {row.memberCount}
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-right font-mono tabular-nums">
                        {cr?.barsPerMember ?? 0}
                      </td>
                      <td className="border border-slate-200 px-1 py-1 text-right font-mono font-semibold tabular-nums">
                        {cr?.totalBars ?? 0}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-1 text-right font-mono tabular-nums">
                        {fmt3(cr?.cuttingLengthM ?? 0)}
                      </td>
                      <td className="border border-slate-200 px-1.5 py-1 text-right font-mono font-semibold tabular-nums">
                        {fmt2(cr?.totalLengthM ?? 0)}
                      </td>
                      {BBS_DIAMETERS.map((dia) => {
                        const wt = cr?.diaWeightsKg[dia] ?? 0;
                        return (
                          <td
                            key={dia}
                            className="border border-slate-200 px-1 py-1 text-right font-mono tabular-nums"
                          >
                            {wt > 0 ? fmt2(wt) : ''}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        {/* Diameter-Wise Steel Abstract Card */}
        <div className="print-avoid-break">
          <div className="mb-1.5 flex items-center justify-between">
            <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[#0F294A]">
              Diameter-Wise Steel Abstract
            </h3>
            <span className="font-mono text-[10px] text-slate-500">
              Unit Wt: d² / {bbs.settings.unitWeightDivisor} · Wastage:{' '}
              {bbs.settings.wastagePercent}%
            </span>
          </div>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="bg-[#1E3A5F] text-white">
                <th className="border border-[#334155] px-2 py-1.5 text-center font-semibold">
                  Bar Dia
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Total Length (m)
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Unit Wt (kg/m)
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Weight (kg)
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Weight (MT)
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Wastage (MT)
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Net Billable (MT)
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Rate (₹/MT)
                </th>
                <th className="border border-[#334155] px-2 py-1.5 text-right font-semibold">
                  Amount (₹)
                </th>
              </tr>
            </thead>
            <tbody>
              {computedBbs.diaSummaries.map((ar, idx) => (
                <tr
                  key={ar.dia}
                  className={idx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}
                >
                  <td className="border border-slate-200 px-2 py-1 text-center font-mono font-semibold">
                    {ar.dia} mm
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono tabular-nums">
                    {fmt2(ar.totalLengthM)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono tabular-nums">
                    {fmt3(ar.unitWeightKgPerM)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono tabular-nums">
                    {fmt2(ar.totalWeightKg)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono tabular-nums">
                    {fmt3(ar.totalWeightMt)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono tabular-nums">
                    {fmt3(ar.wastageMt)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono font-bold text-[#0F294A] tabular-nums">
                    {fmt3(ar.netBillableMt)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono tabular-nums">
                    {formatINR(ar.ratePerMt)}
                  </td>
                  <td className="border border-slate-200 px-2 py-1 text-right font-mono font-semibold tabular-nums">
                    {formatINR(ar.totalAmount)}
                  </td>
                </tr>
              ))}
              <tr className="bg-[#ECFDF5] font-extrabold text-[#065F46]">
                <td className="border border-emerald-300 px-2 py-2 text-center">
                  GRAND TOTAL
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right font-mono tabular-nums">
                  {fmt2(computedBbs.grandTotalLengthM)}
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right">
                  —
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right font-mono tabular-nums">
                  {fmt2(computedBbs.grandTotalWeightKg)}
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right font-mono tabular-nums">
                  {fmt3(computedBbs.grandTotalWeightMt)}
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right font-mono tabular-nums">
                  {fmt3(computedBbs.grandWastageMt)}
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right font-mono tabular-nums">
                  {fmt3(computedBbs.grandNetBillableMt)}
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right">
                  —
                </td>
                <td className="border border-emerald-300 px-2 py-2 text-right font-mono tabular-nums">
                  ₹ {formatINR(computedBbs.grandTotalAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <ProSignOffStrip settings={settings} />
      <ProFooterBar settings={settings} />
    </div>
  );
};
