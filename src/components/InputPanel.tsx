import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  ScanText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { BOQItem, MeasurementRow, ProjectSettings } from '../types/billing.ts';
import { computeMeasurementRow } from '../utils/billingCalculator.ts';
import { formatINR } from '../utils/indianWords.ts';
import { SAMPLE_RAW_INPUT } from '../data/sampleData.ts';

interface Props {
  settings: ProjectSettings;
  items: BOQItem[];
  onItemsChange: (items: BOQItem[]) => void;
  onResetSample: () => void;
  onParseAI: (rawText: string, imageFile: File | null) => Promise<void>;
  isParsing: boolean;
  parseError: string | null;
  linkedBbsBoqItemId?: string | null;
  linkedBbsExecutedMt?: number;
  onJumpToBbs?: () => void;
}

function toNullableNumber(val: string): number | null {
  if (val.trim() === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

const INPUT_BASE =
  'w-full rounded-xl border border-black/[0.12] bg-white px-2.5 py-1.5 text-xs text-[#1D1D1F] transition-colors focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60 dark:focus:ring-white/15';

export const InputPanel: React.FC<Props> = ({
  settings,
  items,
  onItemsChange,
  onResetSample,
  onParseAI,
  isParsing,
  parseError,
  linkedBbsBoqItemId,
  linkedBbsExecutedMt = 0,
  onJumpToBbs,
}) => {
  const [rawText, setRawText] = useState(SAMPLE_RAW_INPUT);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [expandedItemIds, setExpandedItemIds] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    return () => {
      if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    };
  }, [imagePreviewUrl]);

  const toggleExpand = (id: string) => {
    setExpandedItemIds((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));
  };

  const handleImageSelect = (file: File | null) => {
    if (imagePreviewUrl) URL.revokeObjectURL(imagePreviewUrl);
    setImageFile(file);
    setImagePreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  const updateItem = (itemId: string, patch: Partial<BOQItem>) => {
    onItemsChange(
      items.map((item) => (item.id === itemId ? { ...item, ...patch } : item))
    );
  };

  const deleteItem = (itemId: string) => {
    onItemsChange(items.filter((i) => i.id !== itemId));
  };

  const addItem = () => {
    const newId = `item-${Date.now()}`;
    const nextItem: BOQItem = {
      id: newId,
      srNo: String(items.length + 1),
      description: 'New Civil BOQ Item',
      sacCode: settings.defaultSacCode,
      unit: 'CUM',
      woQty: 100,
      rate: 1000,
      previousQty: 0,
      remarks: '',
      measurements: [
        {
          id: `${newId}-m1`,
          location: 'Grid A-1',
          block: settings.projectName,
          nosOrArea: 1,
          heightOrBreadth: 1,
          length: 1,
          directQty: null,
        },
      ],
    };
    onItemsChange([...items, nextItem]);
    setExpandedItemIds((prev) => ({ ...prev, [newId]: true }));
  };

  const updateMeasurement = (
    itemId: string,
    mId: string,
    patch: Partial<MeasurementRow>
  ) => {
    onItemsChange(
      items.map((item) => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          measurements: item.measurements.map((m) =>
            m.id === mId ? { ...m, ...patch } : m
          ),
        };
      })
    );
  };

  const addMeasurementRow = (itemId: string) => {
    onItemsChange(
      items.map((item) => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          measurements: [
            ...item.measurements,
            {
              id: `${itemId}-m-${Date.now()}`,
              location: '-',
              block: settings.projectName,
              nosOrArea: 1,
              heightOrBreadth: 1,
              length: null,
              directQty: null,
            },
          ],
        };
      })
    );
  };

  const deleteMeasurementRow = (itemId: string, mId: string) => {
    onItemsChange(
      items.map((item) => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          measurements: item.measurements.filter((m) => m.id !== mId),
        };
      })
    );
  };

  const filteredItems = items.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.srNo.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.unit.toLowerCase().includes(q) ||
      item.measurements.some(
        (m) =>
          m.location.toLowerCase().includes(q) || m.block.toLowerCase().includes(q)
      )
    );
  });

  return (
    <div className="space-y-5">
      {/* Smart AI Measurement Input */}
      <section className="overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Smart Measurement &amp; BOQ Input
            </h2>
            <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
              Paste rough site measurements, BOQ rates, or upload a handwritten sheet photo
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRawText(SAMPLE_RAW_INPUT)}
            className="rounded-full border border-black/[0.08] bg-black/[0.03] px-3 py-1 text-[11px] font-medium text-[#1D1D1F] transition-colors hover:bg-black/[0.07] dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12] whitespace-nowrap shrink-0"
          >
            Load sample text
          </button>
        </div>

        <div className="p-5">
          <textarea
            rows={6}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            placeholder="Paste BOQ item descriptions, WO Qty, Previous Qty, Rates, and site dimensions (e.g., Footing F1: 4 Nos x 3.2m x 3.5m)..."
            className="w-full rounded-2xl border border-black/[0.10] bg-[#F5F5F7]/70 p-3.5 font-mono text-xs leading-relaxed text-[#1D1D1F] placeholder:text-[#86868B] transition-colors focus:border-[#1D1D1F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/60 dark:focus:ring-white/15"
          />

          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-black/[0.10] bg-black/[0.03] px-3.5 py-2 text-xs font-medium text-[#1D1D1F] transition-all hover:bg-black/[0.07] active:scale-[0.97] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0">
                <ImagePlus className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#86868B]" />
                <span>{imageFile ? 'Replace Photo' : 'Upload Site Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageSelect(e.target.files?.[0] || null)}
                />
              </label>

              {imagePreviewUrl && (
                <div className="flex items-center gap-2 rounded-full border border-black/[0.08] bg-black/[0.03] px-2.5 py-1 text-xs text-[#1D1D1F] dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-[#F5F5F7]">
                  <img
                    src={imagePreviewUrl}
                    alt="Uploaded handwritten measurement sheet"
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover"
                  />
                  <span className="max-w-[130px] truncate">{imageFile?.name}</span>
                  <button
                    type="button"
                    onClick={() => handleImageSelect(null)}
                    aria-label="Remove uploaded photo"
                    className="text-[#6E6E73] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:text-[#F5F5F7]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isParsing}
              onClick={() => onParseAI(rawText, imageFile)}
              className="inline-flex items-center gap-2 rounded-full bg-[#1D1D1F] px-4 py-2 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D1D1F] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] dark:focus-visible:ring-white dark:focus-visible:ring-offset-[#121214] whitespace-nowrap shrink-0"
            >
              {isParsing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Parsing Measurements...
                </>
              ) : (
                <>
                  <ScanText className="h-3.5 w-3.5" />
                  Parse with Gemini AI
                </>
              )}
            </button>
          </div>

          {parseError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/10 px-3.5 py-2.5 text-xs text-[#DC2626] dark:text-[#FF453A]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}
        </div>
      </section>

      {/* Editable BOQ & Measurement Table */}
      <section className="overflow-hidden rounded-3xl border border-black/[0.06] bg-white/90 shadow-[0_2px_20px_rgba(0,0,0,0.04)] backdrop-blur-2xl dark:border-white/[0.09] dark:bg-[#121214]/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              Editable BOQ &amp; Measurements
            </h2>
            <p className="mt-0.5 text-xs text-[#6E6E73] dark:text-[#86868B]">
              {items.length} BOQ {items.length === 1 ? 'item' : 'items'} · Edits update all 4 sheets and Excel formulas live
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onResetSample}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.03] px-3 py-1.5 text-xs font-medium text-[#1D1D1F] transition-all hover:bg-black/[0.07] active:scale-[0.97] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14] whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#6E6E73] dark:text-[#86868B]" />
              Reset Sample
            </button>
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              Add BOQ Item
            </button>
          </div>
        </div>

        {/* Filter bar */}
        {items.length > 0 && (
          <div className="border-b border-black/[0.06] bg-black/[0.015] px-5 py-3 dark:border-white/[0.08] dark:bg-white/[0.02]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6E6E73] dark:text-[#86868B]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter BOQ items or locations..."
                className="w-full rounded-xl border border-black/[0.10] bg-white py-2 pl-9 pr-3 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/60 dark:focus:ring-white/15"
              />
            </div>
          </div>
        )}

        {/* Loading skeleton while Gemini parses */}
        {isParsing ? (
          <div className="divide-y divide-black/[0.06] p-5 dark:divide-white/[0.08]">
            {[1, 2, 3].map((n) => (
              <div key={n} className="space-y-2.5 py-3 animate-pulse">
                <div className="h-4 w-2/3 rounded-full bg-black/[0.08] dark:bg-white/[0.08]" />
                <div className="grid grid-cols-4 gap-2">
                  <div className="h-7 rounded-xl bg-black/[0.05] dark:bg-white/[0.05]" />
                  <div className="h-7 rounded-xl bg-black/[0.05] dark:bg-white/[0.05]" />
                  <div className="h-7 rounded-xl bg-black/[0.05] dark:bg-white/[0.05]" />
                  <div className="h-7 rounded-xl bg-black/[0.05] dark:bg-white/[0.05]" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
              No BOQ items yet
            </p>
            <p className="mt-1 text-xs text-[#6E6E73] dark:text-[#86868B]">
              Parse site measurements with Gemini AI above or add a BOQ item manually.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={addItem}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-4 py-2 text-xs font-semibold text-white hover:bg-black dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
              >
                <Plus className="h-3.5 w-3.5" />
                Add First Item
              </button>
              <button
                type="button"
                onClick={onResetSample}
                className="rounded-full border border-black/[0.10] bg-white px-4 py-2 text-xs font-medium text-[#1D1D1F] hover:bg-black/[0.04] dark:border-white/[0.12] dark:bg-white/[0.06] dark:text-[#F5F5F7]"
              >
                Load Sample Bill
              </button>
            </div>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="px-6 py-8 text-center text-xs text-[#6E6E73] dark:text-[#86868B]">
            No items match &ldquo;{searchQuery}&rdquo;.
          </div>
        ) : (
          <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
            {filteredItems.map((item) => {
              const isExpanded = expandedItemIds[item.id] ?? true;
              const isBbsLinked =
                Boolean(linkedBbsBoqItemId) && item.id === linkedBbsBoqItemId;
              const computedRows = item.measurements.map(computeMeasurementRow);
              const totalExec = isBbsLinked
                ? linkedBbsExecutedMt
                : computedRows.reduce((s, r) => s + r.computedQty, 0);
              const adjExec =
                !isBbsLinked && item.extraPercent && item.extraPercent > 0
                  ? totalExec * (1 + item.extraPercent / 100)
                  : totalExec;
              const netCurr = adjExec - (item.previousQty || 0);

              return (
                <div key={item.id}>
                  {/* BOQ Item Main Fields */}
                  <div className="p-4 sm:p-5">
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.id)}
                        aria-label={
                          isExpanded ? 'Collapse measurements' : 'Expand measurements'
                        }
                        className="mt-1 rounded-full p-1 text-[#6E6E73] transition-colors hover:bg-black/[0.05] hover:text-[#1D1D1F] dark:text-[#86868B] dark:hover:bg-white/[0.08] dark:hover:text-[#F5F5F7]"
                      >
                        {isExpanded ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="grid grid-cols-12 gap-2.5">
                          <div className="col-span-2">
                            <label className="mb-1 block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                              Sr.No
                            </label>
                            <input
                              type="text"
                              value={item.srNo}
                              onChange={(e) =>
                                updateItem(item.id, { srNo: e.target.value })
                              }
                              className={`${INPUT_BASE} text-center font-mono font-semibold`}
                            />
                          </div>

                          <div className="col-span-8">
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <label className="block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                                Item Description
                              </label>
                              {isBbsLinked && onJumpToBbs && (
                                <button
                                  type="button"
                                  onClick={onJumpToBbs}
                                  className="inline-flex items-center gap-1 rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-2 py-0.5 text-[10px] font-semibold text-[#0066CC] hover:bg-[#0A84FF]/20 dark:text-[#0A84FF]"
                                >
                                  <Link2 className="h-2.5 w-2.5" />
                                  <span>Linked to BBS</span>
                                  <ArrowUpRight className="h-2.5 w-2.5" />
                                </button>
                              )}
                            </div>
                            <textarea
                              rows={2}
                              value={item.description}
                              onChange={(e) =>
                                updateItem(item.id, { description: e.target.value })
                              }
                              className={INPUT_BASE}
                            />
                          </div>

                          <div className="col-span-2 flex flex-col items-end justify-between">
                            <button
                              type="button"
                              onClick={() => deleteItem(item.id)}
                              aria-label="Delete BOQ item"
                              className="rounded-full p-1.5 text-[#86868B] transition-colors hover:bg-[#FF453A]/10 hover:text-[#FF453A]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                            <div className="text-right font-mono text-[11px] text-[#6E6E73] dark:text-[#86868B] tabular-nums">
                              Net:{' '}
                              <span className="font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                                {isBbsLinked ? netCurr.toFixed(3) : formatINR(netCurr)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
                          <div>
                            <label className="mb-1 block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                              Unit
                            </label>
                            <input
                              type="text"
                              value={item.unit}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  unit: e.target.value.toUpperCase(),
                                })
                              }
                              className={`${INPUT_BASE} text-center font-mono uppercase`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                              SAC/HSN
                            </label>
                            <input
                              type="text"
                              value={item.sacCode}
                              onChange={(e) =>
                                updateItem(item.id, { sacCode: e.target.value })
                              }
                              className={`${INPUT_BASE} text-center font-mono tabular-nums`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                              WO Qty
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={item.woQty}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  woQty: Number(e.target.value) || 0,
                                })
                              }
                              className={`${INPUT_BASE} text-right font-mono tabular-nums`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                              Rate (₹)
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={item.rate}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  rate: Number(e.target.value) || 0,
                                })
                              }
                              className={`${INPUT_BASE} text-right font-mono tabular-nums`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                              Prev Qty
                            </label>
                            <input
                              type="number"
                              step="any"
                              value={item.previousQty}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  previousQty: Number(e.target.value) || 0,
                                })
                              }
                              className={`${INPUT_BASE} text-right font-mono tabular-nums`}
                            />
                          </div>
                          <div>
                            <label className="mb-1 block text-[10.5px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                              Extra %
                            </label>
                            <input
                              type="number"
                              step="any"
                              min="0"
                              disabled={isBbsLinked}
                              title={
                                isBbsLinked
                                  ? 'Wastage % is managed inside BBS Settings (not double-counted here)'
                                  : undefined
                              }
                              placeholder={isBbsLinked ? 'BBS' : '0'}
                              value={isBbsLinked ? '' : item.extraPercent ?? ''}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  extraPercent:
                                    e.target.value === ''
                                      ? undefined
                                      : Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className={`${INPUT_BASE} text-right font-mono tabular-nums disabled:cursor-not-allowed disabled:opacity-45`}
                            />
                          </div>
                        </div>

                        <div>
                          <input
                            type="text"
                            value={item.remarks || ''}
                            onChange={(e) =>
                              updateItem(item.id, { remarks: e.target.value })
                            }
                            placeholder="Optional remarks for Cumulative & Abstract sheets..."
                            className="w-full rounded-xl border border-black/[0.08] bg-[#F5F5F7]/70 px-3 py-1.5 text-xs text-[#1D1D1F] placeholder:text-[#86868B] focus:border-[#1D1D1F] focus:bg-white focus:outline-none dark:border-white/[0.10] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/60"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Measurement Breakdown Sub-table OR BBS Link Summary */}
                  {isExpanded &&
                    (isBbsLinked ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#0A84FF]/20 bg-[#0A84FF]/[0.06] px-5 py-3.5 text-xs">
                        <div className="space-y-0.5 text-[#1D1D1F] dark:text-[#F5F5F7]">
                          <div className="font-semibold text-[#0066CC] dark:text-[#0A84FF]">
                            Diameter-wise quantities are auto-linked from the BBS Sheet
                          </div>
                          <div className="font-mono text-[11px] text-[#6E6E73] dark:text-[#86868B] tabular-nums">
                            BBS Executed: {totalExec.toFixed(3)} {item.unit} − Prev:{' '}
                            {item.previousQty.toFixed(3)} ={' '}
                            <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {netCurr.toFixed(3)} {item.unit}
                            </strong>
                          </div>
                        </div>
                        {onJumpToBbs && (
                          <button
                            type="button"
                            onClick={onJumpToBbs}
                            className="inline-flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-3.5 py-1.5 text-xs font-semibold text-white transition-all hover:opacity-90 active:scale-[0.97] whitespace-nowrap shrink-0"
                          >
                            <span>Open BBS Sheet</span>
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="border-t border-black/[0.06] bg-black/[0.02] px-5 py-3.5 dark:border-white/[0.07] dark:bg-white/[0.02]">
                        <div className="overflow-x-auto">
                          <table className="w-full min-w-[540px] border-collapse text-[11px]">
                            <thead>
                              <tr className="border-b border-black/[0.08] text-left text-[#6E6E73] dark:border-white/[0.09] dark:text-[#86868B]">
                                <th className="pb-2 pr-1.5 font-medium">Location</th>
                                <th className="pb-2 pr-1.5 font-medium">Block</th>
                                <th className="pb-2 pr-1.5 text-right font-medium">
                                  Nos/Area (F)
                                </th>
                                <th className="pb-2 pr-1.5 text-right font-medium">
                                  H / B (G)
                                </th>
                                <th className="pb-2 pr-1.5 text-right font-medium">
                                  Length (H)
                                </th>
                                <th className="pb-2 pr-1.5 text-right font-medium">
                                  Direct Qty
                                </th>
                                <th className="pb-2 pr-1.5 text-right font-medium">
                                  Qty
                                </th>
                                <th className="pb-2 text-center font-medium"> </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                              {item.measurements.map((m) => {
                                const calc = computeMeasurementRow(m);
                                return (
                                  <tr key={m.id}>
                                    <td className="py-1.5 pr-1.5">
                                      <input
                                        type="text"
                                        value={m.location}
                                        onChange={(e) =>
                                          updateMeasurement(item.id, m.id, {
                                            location: e.target.value,
                                          })
                                        }
                                        className="w-full rounded-lg border border-black/[0.10] bg-white px-2 py-1 text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60"
                                      />
                                    </td>
                                    <td className="py-1.5 pr-1.5">
                                      <input
                                        type="text"
                                        value={m.block}
                                        onChange={(e) =>
                                          updateMeasurement(item.id, m.id, {
                                            block: e.target.value,
                                          })
                                        }
                                        className="w-24 rounded-lg border border-black/[0.10] bg-white px-2 py-1 text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60"
                                      />
                                    </td>
                                    <td className="py-1.5 pr-1.5">
                                      <input
                                        type="number"
                                        step="any"
                                        value={m.nosOrArea ?? ''}
                                        onChange={(e) =>
                                          updateMeasurement(item.id, m.id, {
                                            nosOrArea: toNullableNumber(e.target.value),
                                          })
                                        }
                                        className="w-16 rounded-lg border border-black/[0.10] bg-white px-1.5 py-1 text-right font-mono text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60"
                                      />
                                    </td>
                                    <td className="py-1.5 pr-1.5">
                                      <input
                                        type="number"
                                        step="any"
                                        value={m.heightOrBreadth ?? ''}
                                        onChange={(e) =>
                                          updateMeasurement(item.id, m.id, {
                                            heightOrBreadth: toNullableNumber(
                                              e.target.value
                                            ),
                                          })
                                        }
                                        className="w-16 rounded-lg border border-black/[0.10] bg-white px-1.5 py-1 text-right font-mono text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60"
                                      />
                                    </td>
                                    <td className="py-1.5 pr-1.5">
                                      <input
                                        type="number"
                                        step="any"
                                        value={m.length ?? ''}
                                        onChange={(e) =>
                                          updateMeasurement(item.id, m.id, {
                                            length: toNullableNumber(e.target.value),
                                          })
                                        }
                                        className="w-16 rounded-lg border border-black/[0.10] bg-white px-1.5 py-1 text-right font-mono text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:focus:border-white/60"
                                      />
                                    </td>
                                    <td className="py-1.5 pr-1.5">
                                      <input
                                        type="number"
                                        step="any"
                                        placeholder="-"
                                        value={m.directQty ?? ''}
                                        onChange={(e) =>
                                          updateMeasurement(item.id, m.id, {
                                            directQty: toNullableNumber(e.target.value),
                                          })
                                        }
                                        className="w-16 rounded-lg border border-black/[0.10] bg-white px-1.5 py-1 text-right font-mono text-[#1D1D1F] tabular-nums focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:placeholder:text-[#6E6E73] dark:focus:border-white/60"
                                      />
                                    </td>
                                    <td className="py-1.5 pr-1.5 text-right font-mono font-semibold text-[#1D1D1F] dark:text-[#F5F5F7] tabular-nums">
                                      {formatINR(calc.computedQty)}
                                    </td>
                                    <td className="py-1.5 text-center">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          deleteMeasurementRow(item.id, m.id)
                                        }
                                        aria-label="Delete measurement row"
                                        className="rounded-full p-1 text-[#86868B] hover:text-[#FF453A]"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => addMeasurementRow(item.id)}
                            className="inline-flex items-center gap-1 rounded-full border border-black/[0.10] bg-white px-3 py-1 text-[11px] font-medium text-[#1D1D1F] transition-all hover:bg-black/[0.04] active:scale-[0.97] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7] dark:hover:bg-white/[0.08]"
                          >
                            <Plus className="h-3 w-3" />
                            Add Measurement Row
                          </button>
                          <span className="font-mono text-[11px] text-[#6E6E73] dark:text-[#86868B] tabular-nums">
                            Exec: {formatINR(totalExec)}
                            {item.extraPercent && item.extraPercent > 0
                              ? ` (+${item.extraPercent}% = ${formatINR(adjExec)})`
                              : ''}{' '}
                            − Prev: {formatINR(item.previousQty)} ={' '}
                            <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">
                              {formatINR(netCurr)} {item.unit}
                            </strong>
                          </span>
                        </div>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
