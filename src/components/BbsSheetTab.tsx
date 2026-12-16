import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileJson,
  ImagePlus,
  Link2,
  Loader2,
  Maximize2,
  Plus,
  Printer,
  Redo2,
  ScanText,
  Settings2,
  Shapes,
  Sparkles,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import {
  BBS_DIAMETERS,
  BBS_VAR_KEYS,
  type BbsDiameter,
  type BbsDocument,
  type BbsMemberGroup,
  type BbsRow,
  type BbsSettings,
  type BbsShapeDef,
  type BbsVarKey,
  type ComputedBbsResult,
  type ComputedBbsRow,
} from '../types/bbs.ts';
import type { BOQItem, ProjectSettings } from '../types/billing.ts';
import { findShapeByNo } from '../utils/bbsCalculator.ts';
import { formatDateIN, formatINR } from '../utils/indianWords.ts';
import {
  downloadStandaloneBbsExcel,
  parseBbsWithGemini,
} from '../services/billingApi.ts';
import { ShapeSchematicSvg } from './ShapeSchematicSvg.tsx';
import { ShapeMasterModal } from './ShapeMasterModal.tsx';
import { downloadBbsA4LandscapePdf } from '../utils/bbsPdfBuilder.ts';
import { saveBlobFile } from '../utils/fileDownload.ts';
import { ModalPortal } from './common/ModalPortal.tsx';

interface Props {
  projectSettings: ProjectSettings;
  boqItems: BOQItem[];
  bbs: BbsDocument;
  computedBbs: ComputedBbsResult;
  onBbsChange: (next: BbsDocument) => void;
  onCreateAndLinkSteelBoq: () => void;
  onSyncLinkedBoqRate: (rate: number) => void;
  onNotify: (text: string, type?: 'success' | 'error') => void;
  designMode?: 'classic' | 'pro';
  onOpenProPdf?: () => void;
}

const MAX_HISTORY = 25;

function fmt3(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(3);
}

function fmt2(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

function toNullableNum(v: string): number | null {
  if (v.trim() === '') return null;
  const num = Number(v);
  return Number.isFinite(num) ? num : null;
}

export const BbsSheetTab: React.FC<Props> = ({
  projectSettings,
  boqItems,
  bbs,
  computedBbs,
  onBbsChange,
  onCreateAndLinkSteelBoq,
  onSyncLinkedBoqRate,
  onNotify,
  designMode = 'classic',
  onOpenProPdf,
}) => {
  const [historyPast, setHistoryPast] = useState<BbsDocument[]>([]);
  const [historyFuture, setHistoryFuture] = useState<BbsDocument[]>([]);

  const [shapeMasterOpen, setShapeMasterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [zoomedRow, setZoomedRow] = useState<ComputedBbsRow | null>(null);
  const [openShapePickerRowId, setOpenShapePickerRowId] = useState<string | null>(
    null
  );

  // AI BBS parser state
  const [aiRawText, setAiRawText] = useState('');
  const [aiImageFile, setAiImageFile] = useState<File | null>(null);
  const [aiImagePreview, setAiImagePreview] = useState<string | null>(null);
  const [aiReplaceMode, setAiReplaceMode] = useState<'append' | 'replace'>(
    'append'
  );
  const [isAiParsing, setIsAiParsing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [isExportingBbs, setIsExportingBbs] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  const jsonInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (aiImagePreview) URL.revokeObjectURL(aiImagePreview);
    };
  }, [aiImagePreview]);

  const commitChange = (next: BbsDocument) => {
    setHistoryPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), bbs]);
    setHistoryFuture([]);
    onBbsChange(next);
  };

  const handleUndo = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((prev) => prev.slice(0, -1));
    setHistoryFuture((prev) => [bbs, ...prev.slice(0, MAX_HISTORY - 1)]);
    onBbsChange(previous);
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((prev) => prev.slice(1));
    setHistoryPast((prev) => [...prev.slice(-(MAX_HISTORY - 1)), bbs]);
    onBbsChange(next);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (historyPast.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))
      ) {
        if (historyFuture.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  // Grid keyboard navigation (Enter / ArrowUp / ArrowDown)
  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement | HTMLSelectElement>,
    rowIdx: number,
    colKey: string
  ) => {
    if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (e.currentTarget.tagName === 'SELECT' && e.key !== 'Enter') return;
      e.preventDefault();
      const delta = e.key === 'ArrowUp' ? -1 : 1;
      const targetRow = rowIdx + delta;
      const nextEl = document.querySelector<HTMLElement>(
        `[data-bbs-row="${targetRow}"][data-bbs-col="${colKey}"]:not(:disabled)`
      );
      if (nextEl) {
        nextEl.focus();
        if (nextEl instanceof HTMLInputElement) nextEl.select();
      }
    }
  };

  // Group mutations
  const addElementGroup = (type: BbsMemberGroup['elementType']) => {
    const counts = bbs.memberGroups.filter((g) => g.elementType === type).length + 1;
    const labels: Record<BbsMemberGroup['elementType'], { title: string; prefix: string; shapeNo: number; dia: BbsDiameter; dims: Partial<Record<BbsVarKey, number | null>> }> = {
      footing: { title: `Footing F${counts}`, prefix: `F${counts}`, shapeNo: 2, dia: 12, dims: { A: 2000, B: 300 } },
      beam: { title: `Beam B${counts}`, prefix: `B${counts}`, shapeNo: 3, dia: 16, dims: { A: 4800 } },
      column: { title: `Column C${counts}`, prefix: `C${counts}`, shapeNo: 2, dia: 16, dims: { A: 3200, B: 450 } },
      slab: { title: `Slab S${counts}`, prefix: `S${counts}`, shapeNo: 5, dia: 10, dims: { A: 4200, H: 110, N: 2 } },
      custom: { title: `Element Group ${bbs.memberGroups.length + 1}`, prefix: `G${bbs.memberGroups.length + 1}`, shapeNo: 3, dia: 12, dims: { A: 3000 } },
    };
    const preset = labels[type];
    const groupId = `grp-${Date.now()}`;
    const newGroup: BbsMemberGroup = {
      id: groupId,
      title: preset.title,
      elementType: type,
      memberCount: 1,
      rows: [
        {
          id: `${groupId}-r1`,
          barMark: `${preset.prefix}-B1`,
          description: 'Main Reinforcement',
          shapeNo: preset.shapeNo,
          dia: preset.dia,
          memberCount: 1,
          countMode: type === 'footing' || type === 'slab' ? 'spacing' : 'manual',
          manualBars: 4,
          spanMm: 2000,
          spacingMm: 150,
          dims: { ...preset.dims },
          includeLap: false,
        },
      ],
    };
    commitChange({ ...bbs, memberGroups: [...bbs.memberGroups, newGroup] });
  };

  const updateGroup = (groupId: string, patch: Partial<BbsMemberGroup>) => {
    commitChange({
      ...bbs,
      memberGroups: bbs.memberGroups.map((g) => {
        if (g.id !== groupId) return g;
        const updated = { ...g, ...patch };
        if (typeof patch.memberCount === 'number') {
          updated.rows = updated.rows.map((r) => ({
            ...r,
            memberCount: patch.memberCount!,
          }));
        }
        return updated;
      }),
    });
  };

  const deleteGroup = (groupId: string) => {
    commitChange({
      ...bbs,
      memberGroups: bbs.memberGroups.filter((g) => g.id !== groupId),
    });
  };

  const updateRow = (groupId: string, rowId: string, patch: Partial<BbsRow>) => {
    commitChange({
      ...bbs,
      memberGroups: bbs.memberGroups.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          rows: g.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)),
        };
      }),
    });
  };

  const updateRowDim = (
    groupId: string,
    rowId: string,
    key: BbsVarKey,
    val: number | null
  ) => {
    commitChange({
      ...bbs,
      memberGroups: bbs.memberGroups.map((g) => {
        if (g.id !== groupId) return g;
        return {
          ...g,
          rows: g.rows.map((r) =>
            r.id === rowId ? { ...r, dims: { ...r.dims, [key]: val } } : r
          ),
        };
      }),
    });
  };

  const duplicateRow = (groupId: string, rowId: string) => {
    commitChange({
      ...bbs,
      memberGroups: bbs.memberGroups.map((g) => {
        if (g.id !== groupId) return g;
        const idx = g.rows.findIndex((r) => r.id === rowId);
        if (idx === -1) return g;
        const src = g.rows[idx];
        const copy: BbsRow = {
          ...src,
          id: `bbs-r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          barMark: `${src.barMark}-C`,
          dims: { ...src.dims },
        };
        const nextRows = [...g.rows];
        nextRows.splice(idx + 1, 0, copy);
        return { ...g, rows: nextRows };
      }),
    });
  };

  const insertRowBelow = (groupId: string, rowId?: string) => {
    commitChange({
      ...bbs,
      memberGroups: bbs.memberGroups.map((g) => {
        if (g.id !== groupId) return g;
        const idx = rowId ? g.rows.findIndex((r) => r.id === rowId) : g.rows.length - 1;
        const newRow: BbsRow = {
          id: `bbs-r-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          barMark: `B${g.rows.length + 1}`,
          description: 'New Bar',
          shapeNo: 3,
          dia: 12,
          memberCount: g.memberCount,
          countMode: 'manual',
          manualBars: 2,
          spanMm: 0,
          spacingMm: 150,
          dims: { A: 3000 },
          includeLap: false,
        };
        const nextRows = [...g.rows];
        nextRows.splice(idx + 1, 0, newRow);
        return { ...g, rows: nextRows };
      }),
    });
  };

  const deleteRow = (groupId: string, rowId: string) => {
    commitChange({
      ...bbs,
      memberGroups: bbs.memberGroups.map((g) =>
        g.id === groupId
          ? { ...g, rows: g.rows.filter((r) => r.id !== rowId) }
          : g
      ),
    });
  };

  const updateSettings = (patch: Partial<BbsSettings>) => {
    const nextSettings = { ...bbs.settings, ...patch };
    commitChange({ ...bbs, settings: nextSettings });
    if (
      typeof patch.flatRatePerMt === 'number' &&
      nextSettings.rateMode === 'flat' &&
      bbs.linkedBoqItemId
    ) {
      onSyncLinkedBoqRate(patch.flatRatePerMt);
    }
  };

  const handleSaveShapes = (nextShapes: BbsShapeDef[]) => {
    commitChange({ ...bbs, shapes: nextShapes });
    onNotify('Shape Master saved');
  };

  const handleExportJson = () => {
    const payload: BbsDocument = {
      ...bbs,
      project_id: projectSettings.projectName || bbs.project_id,
      ra_bill_id: projectSettings.raBillNo || bbs.ra_bill_id,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const filename = `${(projectSettings.projectName || 'BBS').replace(/[^a-zA-Z0-9_-]/g, '_')}_${(projectSettings.raBillNo || 'RA01').replace(/[^a-zA-Z0-9_-]/g, '_')}_BBS.json`;
    saveBlobFile(blob, filename, { extension: '.json' });
    onNotify('BBS JSON exported');
  };

  const handleImportJson = async (file: File | null) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BbsDocument>;
      if (!Array.isArray(parsed.memberGroups)) {
        throw new Error('Invalid BBS JSON: missing memberGroups.');
      }
      commitChange({
        ...bbs,
        ...parsed,
        settings: { ...bbs.settings, ...(parsed.settings || {}) },
        shapes:
          Array.isArray(parsed.shapes) && parsed.shapes.length > 0
            ? parsed.shapes
            : bbs.shapes,
        memberGroups: parsed.memberGroups,
      });
      onNotify(`Loaded ${parsed.memberGroups.length} BBS element groups from JSON`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Could not load BBS JSON file',
        'error'
      );
    }
  };

  const handleDownloadBbsOnly = async () => {
    setIsExportingBbs(true);
    try {
      const linkedBoq = boqItems.find((i) => i.id === bbs.linkedBoqItemId);
      await downloadStandaloneBbsExcel({
        settings: projectSettings,
        bbs,
        syncedFlatRate: linkedBoq?.rate,
        designMode,
      });
      onNotify(
        designMode === 'pro'
          ? 'Pro Design Standalone BBS workbook (.xlsx) downloaded'
          : 'Standalone BBS workbook (.xlsx) downloaded'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to export BBS workbook',
        'error'
      );
    } finally {
      setIsExportingBbs(false);
    }
  };

  const handleSavePdf = () => {
    if (designMode === 'pro' && onOpenProPdf) {
      onOpenProPdf();
      return;
    }
    setIsExportingPdf(true);
    try {
      downloadBbsA4LandscapePdf(projectSettings, bbs, computedBbs);
      onNotify('A4 Landscape BBS PDF downloaded');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Failed to generate A4 PDF',
        'error'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleParseBbsAi = async () => {
    setIsAiParsing(true);
    setAiError(null);
    try {
      const parsedGroups = await parseBbsWithGemini({
        rawText: aiRawText,
        shapes: bbs.shapes,
        imageFile: aiImageFile,
      });
      if (parsedGroups.length === 0) {
        setAiError('No reinforcement groups could be extracted. Try adding clearer bar details.');
        return;
      }
      commitChange({
        ...bbs,
        memberGroups:
          aiReplaceMode === 'replace'
            ? parsedGroups
            : [...bbs.memberGroups, ...parsedGroups],
      });
      onNotify(`Parsed ${parsedGroups.length} BBS groups with Gemini AI`);
      setAiPanelOpen(false);
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : 'Failed to parse BBS with Gemini AI.'
      );
    } finally {
      setIsAiParsing(false);
    }
  };

  const linkedBoqItem = boqItems.find((i) => i.id === bbs.linkedBoqItemId);
  const computedRowMap = new Map(computedBbs.rows.map((r) => [r.id, r]));

  // Flat ordered row index map for keyboard ArrowUp/ArrowDown navigation
  const flatRowIndexMap = new Map<string, number>();
  let flatIdx = 0;
  bbs.memberGroups.forEach((g) => {
    g.rows.forEach((r) => {
      flatRowIndexMap.set(r.id, flatIdx++);
    });
  });

  return (
    <div className="space-y-4">
      {/* Screen UI (hidden when printing A4 PDF) */}
      <div className="no-print space-y-4">
        {/* 1. Link BBS to Measurement Sheet BOQ Item Bar */}
        <div className="ron-glass-card !rounded-[22px] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                <Link2 className="h-4 w-4 text-[#0066CC] dark:text-[#0A84FF]" />
                <span>Link BBS to Measurement Sheet BOQ Item:</span>
              </div>

              <select
                value={bbs.linkedBoqItemId || ''}
                onChange={(e) =>
                  commitChange({
                    ...bbs,
                    linkedBoqItemId: e.target.value || null,
                  })
                }
                className="max-w-xs rounded-xl border border-black/[0.12] bg-white px-3 py-1.5 text-xs text-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#F5F5F7]"
              >
                <option value="">-- Not Linked (Standalone BBS) --</option>
                {boqItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    Item {item.srNo} ({item.unit}) — {item.description.slice(0, 52)}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onCreateAndLinkSteelBoq}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#0A84FF]/30 bg-[#0A84FF]/10 px-3.5 py-1.5 text-xs font-semibold text-[#0066CC] transition-all hover:bg-[#0A84FF]/20 active:scale-[0.97] dark:text-[#0A84FF] whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Create &amp; Link Reinforcement BOQ Item
              </button>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[#6E6E73] dark:text-[#86868B] whitespace-nowrap">
              <input
                type="checkbox"
                checked={bbs.hideZeroDiaInMeasurement}
                onChange={(e) =>
                  commitChange({
                    ...bbs,
                    hideZeroDiaInMeasurement: e.target.checked,
                  })
                }
                className="h-3.5 w-3.5 rounded accent-[#1D1D1F] dark:accent-white"
              />
              <span>Hide 0 MT diameters in Measurement Sheet</span>
            </label>
          </div>

          {linkedBoqItem && (
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6E6E73] dark:text-[#86868B]">
              <span>
                Active Audit Trail: <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">BBS SHEET</strong> →{' '}
                <strong className="text-[#1D1D1F] dark:text-[#F5F5F7]">BBS ABSTRACT (G8:G14)</strong> →{' '}
                <strong className="text-[#0066CC] dark:text-[#0A84FF]">
                  Item {linkedBoqItem.srNo} in MEASUREMENT SHEET
                </strong>{' '}
                → CUMULATIVE → Abstract → Tax Invoice
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Linked BOQ Rate: ₹ {formatINR(linkedBoqItem.rate)}/MT
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                Prev Qty: {fmt3(linkedBoqItem.previousQty)} MT
              </span>
            </div>
          )}
        </div>

        {/* 2. Primary BBS Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShapeMasterOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.03] px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.07] active:scale-[0.97] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
            >
              <Shapes className="h-3.5 w-3.5 text-[#0066CC] dark:text-[#0A84FF]" />
              Shape Master ({bbs.shapes.length})
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all active:scale-[0.97] ${
                settingsOpen
                  ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-black'
                  : 'border-black/[0.10] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]'
              }`}
            >
              <Settings2 className="h-3.5 w-3.5" />
              BBS Settings
              {settingsOpen ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setAiPanelOpen((p) => !p)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all active:scale-[0.97] ${
                aiPanelOpen
                  ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-black'
                  : 'border-black/[0.10] bg-black/[0.03] text-[#1D1D1F] hover:bg-black/[0.07] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]'
              }`}
            >
              <ScanText className="h-3.5 w-3.5" />
              Parse BBS with Gemini AI
            </button>

            <div className="flex items-center overflow-hidden rounded-full border border-black/[0.10] dark:border-white/[0.10]">
              <button
                type="button"
                disabled={historyPast.length === 0}
                onClick={handleUndo}
                title="Undo (Ctrl+Z)"
                className="inline-flex items-center gap-1 bg-black/[0.03] px-3 py-1.5 text-xs text-[#1D1D1F] hover:bg-black/[0.07] disabled:opacity-40 dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
              >
                <Undo2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={historyFuture.length === 0}
                onClick={handleRedo}
                title="Redo (Ctrl+Y)"
                className="inline-flex items-center gap-1 border-l border-black/[0.10] bg-black/[0.03] px-3 py-1.5 text-xs text-[#1D1D1F] hover:bg-black/[0.07] disabled:opacity-40 dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-[#F5F5F7] dark:hover:bg-white/[0.12]"
              >
                <Redo2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.03] px-3 py-1.5 text-xs font-medium text-[#1D1D1F] transition-all hover:bg-black/[0.07] active:scale-[0.97] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
            >
              <FileJson className="h-3.5 w-3.5" />
              Save JSON
            </button>

            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.03] px-3 py-1.5 text-xs font-medium text-[#1D1D1F] transition-all hover:bg-black/[0.07] active:scale-[0.97] dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
            >
              <Upload className="h-3.5 w-3.5" />
              Load JSON
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                handleImportJson(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={isExportingPdf}
              onClick={handleSavePdf}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.04] px-3.5 py-1.5 text-xs font-semibold text-[#1D1D1F] transition-all hover:bg-black/[0.08] active:scale-[0.97] disabled:opacity-50 dark:border-white/[0.10] dark:bg-white/[0.08] dark:text-[#F5F5F7] dark:hover:bg-white/[0.14]"
            >
              {isExportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : designMode === 'pro' ? (
                <Sparkles className="h-3.5 w-3.5" />
              ) : (
                <Printer className="h-3.5 w-3.5" />
              )}
              {designMode === 'pro' ? 'Download Pro PDF' : 'Print / Save PDF (A4)'}
            </button>

            <button
              type="button"
              disabled={isExportingBbs}
              onClick={handleDownloadBbsOnly}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-3.5 py-1.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.97] disabled:opacity-50 dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
            >
              {isExportingBbs ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : designMode === 'pro' ? (
                <Sparkles className="h-3.5 w-3.5" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {designMode === 'pro'
                ? 'Download Pro BBS (.xlsx)'
                : 'Download BBS Only (.xlsx)'}
            </button>
          </div>
        </div>

        {/* 3. Collapsible "Parse BBS with Gemini AI" Panel */}
        {aiPanelOpen && (
          <div className="ron-glass-card !rounded-[22px] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Parse BBS Notes or Handwritten Sketch Photo with Gemini AI
              </div>
              <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-[#94A3B8]">
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="bbsAiMode"
                    checked={aiReplaceMode === 'append'}
                    onChange={() => setAiReplaceMode('append')}
                  />
                  Append Groups
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="bbsAiMode"
                    checked={aiReplaceMode === 'replace'}
                    onChange={() => setAiReplaceMode('replace')}
                  />
                  Replace Existing
                </label>
              </div>
            </div>

            <textarea
              rows={4}
              value={aiRawText}
              onChange={(e) => setAiRawText(e.target.value)}
              placeholder="Example: Column C1 (6 Nos): 8 bars of 16mm L-bar A=3400mm B=450mm; Stirrups 8mm rectangular 250x450mm @ 150 c/c over 3100mm height..."
              className="w-full rounded-md border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC] dark:placeholder:text-[#64748B]"
            />

            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC] dark:hover:bg-[#1C1C1C]">
                  <ImagePlus className="h-3.5 w-3.5" />
                  <span>{aiImageFile ? 'Replace Sketch Photo' : 'Upload BBS Sketch Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      if (aiImagePreview) URL.revokeObjectURL(aiImagePreview);
                      setAiImageFile(f);
                      setAiImagePreview(f ? URL.createObjectURL(f) : null);
                    }}
                  />
                </label>

                {aiImagePreview && (
                  <div className="flex items-center gap-1.5 border border-slate-200 bg-white px-2 py-1 text-xs dark:border-[#2A2A2A] dark:bg-[#000000]">
                    <img
                      src={aiImagePreview}
                      alt="BBS sketch upload"
                      referrerPolicy="no-referrer"
                      className="h-6 w-6 rounded object-cover"
                    />
                    <span className="max-w-[120px] truncate">{aiImageFile?.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (aiImagePreview) URL.revokeObjectURL(aiImagePreview);
                        setAiImageFile(null);
                        setAiImagePreview(null);
                      }}
                    >
                      <X className="h-3.5 w-3.5 text-slate-400 hover:text-slate-800 dark:hover:text-white" />
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={isAiParsing}
                onClick={handleParseBbsAi}
                className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500"
              >
                {isAiParsing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Extracting Bars...
                  </>
                ) : (
                  <>
                    <ScanText className="h-3.5 w-3.5" />
                    Extract BBS Groups
                  </>
                )}
              </button>
            </div>

            {aiError && (
              <div className="mt-2.5 flex items-center gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{aiError}</span>
              </div>
            )}
          </div>
        )}

        {/* 4. Collapsible BBS Billing Settings Panel */}
        {settingsOpen && (
          <div className="ron-glass-card !rounded-[22px] p-4 text-xs">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-6">
              {/* Unit Weight Constant */}
              <div>
                <label className="mb-1.5 block font-medium text-slate-600 dark:text-[#94A3B8]">
                  Unit Wt Constant (d² / X)
                </label>
                <div className="flex rounded-md border border-slate-300 overflow-hidden dark:border-[#333333]">
                  {([162.2, 162.0] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => updateSettings({ unitWeightDivisor: val })}
                      className={`flex-1 px-2 py-1.5 font-mono text-xs font-semibold ${
                        bbs.settings.unitWeightDivisor === val
                          ? 'bg-blue-700 text-white dark:bg-blue-600'
                          : 'bg-white text-slate-700 hover:bg-slate-100 dark:bg-[#000000] dark:text-[#94A3B8]'
                      }`}
                    >
                      {val.toFixed(1)}
                    </button>
                  ))}
                </div>
              </div>

              {/* Bend Deductions Toggle + Multipliers */}
              <div className="lg:col-span-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="font-medium text-slate-600 dark:text-[#94A3B8]">
                    Bend Deductions (×d)
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-[#F8FAFC]">
                    <input
                      type="checkbox"
                      checked={bbs.settings.bendDeductionsEnabled}
                      onChange={(e) =>
                        updateSettings({ bendDeductionsEnabled: e.target.checked })
                      }
                    />
                    {bbs.settings.bendDeductionsEnabled ? 'ON' : 'OFF'}
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                      45°
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      disabled={!bbs.settings.bendDeductionsEnabled}
                      value={bbs.settings.bend45Multiplier}
                      onChange={(e) =>
                        updateSettings({
                          bend45Multiplier: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs disabled:opacity-40 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                      90°
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      disabled={!bbs.settings.bendDeductionsEnabled}
                      value={bbs.settings.bend90Multiplier}
                      onChange={(e) =>
                        updateSettings({
                          bend90Multiplier: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs disabled:opacity-40 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 dark:text-[#94A3B8]">
                      135°
                    </span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      disabled={!bbs.settings.bendDeductionsEnabled}
                      value={bbs.settings.bend135Multiplier}
                      onChange={(e) =>
                        updateSettings({
                          bend135Multiplier: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs disabled:opacity-40 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                    />
                  </div>
                </div>
              </div>

              {/* Stock Length */}
              <div>
                <label className="mb-1.5 block font-medium text-slate-600 dark:text-[#94A3B8]">
                  Stock Bar Len (m)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  value={bbs.settings.stockBarLengthM}
                  onChange={(e) =>
                    updateSettings({
                      stockBarLengthM: Math.max(1, Number(e.target.value) || 12),
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                />
              </div>

              {/* Lap Multiplier */}
              <div>
                <label className="mb-1.5 block font-medium text-slate-600 dark:text-[#94A3B8]">
                  Lap Length (×d)
                </label>
                <input
                  type="number"
                  min="0"
                  value={bbs.settings.lapMultiplier}
                  onChange={(e) =>
                    updateSettings({
                      lapMultiplier: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                />
              </div>

              {/* Wastage % */}
              <div>
                <label className="mb-1.5 block font-medium text-slate-600 dark:text-[#94A3B8]">
                  Wastage / Margin (%)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={bbs.settings.wastagePercent}
                  onChange={(e) =>
                    updateSettings({
                      wastagePercent: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                />
              </div>
            </div>

            {/* Steel Rate Mode (Flat synced vs Diameter-wise) */}
            <div className="mt-4 border-t border-slate-200 pt-3 dark:border-[#222222]">
              <div className="flex flex-wrap items-center gap-4">
                <span className="font-medium text-slate-600 dark:text-[#94A3B8]">
                  Steel Rate (₹/MT):
                </span>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="bbsRateMode"
                    checked={bbs.settings.rateMode === 'flat'}
                    onChange={() => updateSettings({ rateMode: 'flat' })}
                  />
                  <span>Flat Rate (syncs with linked BOQ item)</span>
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="bbsRateMode"
                    checked={bbs.settings.rateMode === 'diameter'}
                    onChange={() => updateSettings({ rateMode: 'diameter' })}
                  />
                  <span>Diameter-wise Rates</span>
                </label>

                {bbs.settings.rateMode === 'flat' && (
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={linkedBoqItem ? linkedBoqItem.rate : bbs.settings.flatRatePerMt}
                    onChange={(e) =>
                      updateSettings({
                        flatRatePerMt: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs text-slate-900 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                  />
                )}
              </div>

              {bbs.settings.rateMode === 'diameter' && (
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-7">
                  {BBS_DIAMETERS.map((dia) => (
                    <div key={dia}>
                      <label className="mb-0.5 block font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
                        {dia} mm (₹/MT)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={bbs.settings.diaRatesPerMt[dia] ?? 0}
                        onChange={(e) =>
                          updateSettings({
                            diaRatesPerMt: {
                              ...bbs.settings.diaRatesPerMt,
                              [dia]: Math.max(0, Number(e.target.value) || 0),
                            },
                          })
                        }
                        className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs text-slate-900 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 5. Quick Add Element Groups Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['footing', '+ Add Footing'],
                ['beam', '+ Add Beam'],
                ['column', '+ Add Column'],
                ['slab', '+ Add Slab'],
                ['custom', '+ Custom Group'],
              ] as const
            ).map(([type, label]) => (
              <button
                key={type}
                type="button"
                onClick={() => addElementGroup(type)}
                className="rounded-full border border-black/[0.10] bg-white/80 px-3 py-1 text-xs font-medium text-[#121614] transition-all hover:bg-black/[0.05] active:scale-[0.97] dark:border-white/[0.10] dark:bg-white/[0.06] dark:text-[#F4F6F5] dark:hover:bg-white/[0.12]"
              >
                {label}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-[#66706A] dark:text-white/45">
            Use Tab / Enter / ↑ ↓ keys to navigate inputs · Click any bar SVG to enlarge
          </span>
        </div>

        {/* 6. Interactive Spreadsheet-Like BBS Data Grid */}
        <div className="max-h-[600px] overflow-auto rounded-[20px] border border-black/[0.08] dark:border-white/[0.08]">
          <table className="w-full min-w-[1680px] border-collapse text-[11px]">
            <thead className="sticky top-0 z-20">
              <tr className="bg-slate-900 text-white dark:bg-[#121212] dark:text-[#F8FAFC]">
                <th className="border border-slate-700 px-1.5 py-2 text-center font-semibold dark:border-[#2A2A2A]">
                  Sr / Mark
                </th>
                <th className="border border-slate-700 px-2 py-2 text-left font-semibold dark:border-[#2A2A2A]">
                  Description
                </th>
                <th className="border border-slate-700 px-2 py-2 text-left font-semibold dark:border-[#2A2A2A]">
                  Shape No.
                </th>
                <th className="border border-slate-700 px-1.5 py-2 text-center font-semibold dark:border-[#2A2A2A]">
                  Schematic
                </th>
                <th className="border border-slate-700 px-1.5 py-2 text-center font-semibold dark:border-[#2A2A2A]">
                  Dia (mm)
                </th>
                <th className="border border-slate-700 px-1.5 py-2 text-right font-semibold dark:border-[#2A2A2A]">
                  Nos
                </th>
                <th className="border border-slate-700 px-2 py-2 text-center font-semibold dark:border-[#2A2A2A]">
                  Bars / Member (Manual / Spacing)
                </th>
                <th className="border border-slate-700 px-1.5 py-2 text-right font-semibold dark:border-[#2A2A2A]">
                  Total Bars
                </th>
                {BBS_VAR_KEYS.map((v) => (
                  <th
                    key={v}
                    className="border border-slate-700 px-1 py-2 text-center font-mono font-semibold dark:border-[#2A2A2A]"
                  >
                    {v === 'H' ? 'H/Crk' : v}
                  </th>
                ))}
                <th className="border border-slate-700 px-2 py-2 text-right font-semibold dark:border-[#2A2A2A]">
                  Cut Len (m)
                </th>
                <th className="border border-slate-700 px-2 py-2 text-right font-semibold dark:border-[#2A2A2A]">
                  Tot Len (m)
                </th>
                {BBS_DIAMETERS.map((dia) => (
                  <th
                    key={dia}
                    className="border border-slate-700 px-1.5 py-2 text-right font-mono font-semibold dark:border-[#2A2A2A]"
                  >
                    {dia}mm
                  </th>
                ))}
                <th className="border border-slate-700 px-1.5 py-2 text-center font-semibold dark:border-[#2A2A2A]">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {bbs.memberGroups.map((group) => (
                <React.Fragment key={group.id}>
                  {/* Structural Element Group Header Row */}
                  <tr className="bg-slate-200/80 dark:bg-[#161616]">
                    <td
                      colSpan={26}
                      className="border border-slate-300 px-3 py-1.5 dark:border-[#2A2A2A]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="text"
                            value={group.title}
                            onChange={(e) =>
                              updateGroup(group.id, { title: e.target.value })
                            }
                            className="w-48 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                          />
                          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-[#94A3B8]">
                            <span>Group Members (Nos):</span>
                            <input
                              type="number"
                              min="1"
                              value={group.memberCount}
                              onChange={(e) =>
                                updateGroup(group.id, {
                                  memberCount: Math.max(
                                    1,
                                    Number(e.target.value) || 1
                                  ),
                                })
                              }
                              className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                            />
                          </label>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => insertRowBelow(group.id)}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC] dark:hover:bg-[#1C1C1C]"
                          >
                            <Plus className="h-3 w-3" />
                            Add Bar Row
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteGroup(group.id)}
                            className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-[#94A3B8] dark:hover:bg-red-950/50 dark:hover:text-red-400"
                            title="Delete Element Group"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </td>
                  </tr>

                  {/* Bar Rows */}
                  {group.rows.map((row) => {
                    const comp = computedRowMap.get(row.id);
                    if (!comp) return null;
                    const rowIdx = flatRowIndexMap.get(row.id) ?? 0;
                    const shape = findShapeByNo(bbs.shapes, row.shapeNo);

                    return (
                      <tr
                        key={row.id}
                        className="bg-white hover:bg-slate-50 dark:bg-[#000000] dark:hover:bg-[#0E0E0E]"
                      >
                        {/* 1. Sr & Bar Mark */}
                        <td className="border border-slate-300 p-1 dark:border-[#222222]">
                          <div className="flex items-center gap-1">
                            <span className="w-5 text-center font-mono text-[10px] text-slate-400 dark:text-[#64748B]">
                              {comp.srNo}
                            </span>
                            <input
                              type="text"
                              data-bbs-row={rowIdx}
                              data-bbs-col="barMark"
                              onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 'barMark')}
                              value={row.barMark}
                              onChange={(e) =>
                                updateRow(group.id, row.id, {
                                  barMark: e.target.value,
                                })
                              }
                              className="w-16 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                            />
                          </div>
                        </td>

                        {/* 2. Description */}
                        <td className="border border-slate-300 p-1 dark:border-[#222222]">
                          <input
                            type="text"
                            data-bbs-row={rowIdx}
                            data-bbs-col="description"
                            onKeyDown={(e) =>
                              handleCellKeyDown(e, rowIdx, 'description')
                            }
                            value={row.description}
                            onChange={(e) =>
                              updateRow(group.id, row.id, {
                                description: e.target.value,
                              })
                            }
                            className="w-40 rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 focus:border-blue-600 focus:outline-none dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                          />
                        </td>

                        {/* 3. Shape No Dropdown with Mini SVG Thumbnails */}
                        <td className="relative border border-slate-300 p-1 dark:border-[#222222]">
                          <button
                            type="button"
                            onClick={() =>
                              setOpenShapePickerRowId((prev) =>
                                prev === row.id ? null : row.id
                              )
                            }
                            className="flex w-36 items-center justify-between gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-left text-[11px] text-slate-900 hover:border-blue-600 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                          >
                            <span className="truncate font-medium">
                              S{shape.shapeNo} · {shape.name}
                            </span>
                            <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
                          </button>

                          {openShapePickerRowId === row.id && (
                            <div className="absolute left-1 top-full z-40 mt-1 max-h-64 w-64 overflow-y-auto border border-slate-300 bg-white shadow-xl dark:border-[#333333] dark:bg-[#0A0A0A]">
                              {bbs.shapes.map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => {
                                    updateRow(group.id, row.id, {
                                      shapeNo: s.shapeNo,
                                    });
                                    setOpenShapePickerRowId(null);
                                  }}
                                  className={`flex w-full items-center gap-2 border-b border-slate-100 px-2 py-1.5 text-left hover:bg-blue-50 dark:border-[#1E1E1E] dark:hover:bg-[#0B1E38] ${
                                    s.shapeNo === row.shapeNo
                                      ? 'bg-blue-50 dark:bg-[#0B1E38]'
                                      : ''
                                  }`}
                                >
                                  <ShapeSchematicSvg
                                    shape={s}
                                    width={58}
                                    height={26}
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[11px] font-semibold text-slate-900 dark:text-[#F8FAFC]">
                                      Shape {s.shapeNo} — {s.name}
                                    </div>
                                    <div className="truncate font-mono text-[10px] text-slate-500 dark:text-[#94A3B8]">
                                      {s.baseFormula}
                                    </div>
                                  </div>
                                </button>
                              ))}
                            </div>
                          )}
                        </td>

                        {/* 4. Dynamic Shape Preview (Click to Enlarge) */}
                        <td className="border border-slate-300 p-1 text-center dark:border-[#222222]">
                          <button
                            type="button"
                            onClick={() => setZoomedRow(comp)}
                            title="Click to enlarge shape diagram & formula breakdown"
                            className="group relative inline-flex items-center justify-center rounded border border-transparent p-0.5 hover:border-blue-500 dark:hover:bg-[#121212]"
                          >
                            <ShapeSchematicSvg
                              shape={shape}
                              dims={row.dims}
                              dia={row.dia}
                              width={92}
                              height={40}
                            />
                            <Maximize2 className="pointer-events-none absolute right-0.5 top-0.5 h-2.5 w-2.5 opacity-0 text-blue-600 transition-opacity group-hover:opacity-100 dark:text-blue-400" />
                          </button>
                        </td>

                        {/* 5. Bar Dia */}
                        <td className="border border-slate-300 p-1 text-center dark:border-[#222222]">
                          <select
                            data-bbs-row={rowIdx}
                            data-bbs-col="dia"
                            onKeyDown={(e) => handleCellKeyDown(e, rowIdx, 'dia')}
                            value={row.dia}
                            onChange={(e) =>
                              updateRow(group.id, row.id, {
                                dia: Number(e.target.value) as BbsDiameter,
                              })
                            }
                            className="w-16 rounded border border-slate-300 bg-white px-1 py-1 font-mono text-[11px] font-semibold text-slate-900 focus:border-blue-600 focus:outline-none dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                          >
                            {BBS_DIAMETERS.map((d) => (
                              <option key={d} value={d}>
                                {d} mm
                              </option>
                            ))}
                          </select>
                        </td>

                        {/* 6. No. of Members */}
                        <td className="border border-slate-300 p-1 dark:border-[#222222]">
                          <input
                            type="number"
                            min="0"
                            data-bbs-row={rowIdx}
                            data-bbs-col="memberCount"
                            onKeyDown={(e) =>
                              handleCellKeyDown(e, rowIdx, 'memberCount')
                            }
                            value={row.memberCount}
                            onChange={(e) =>
                              updateRow(group.id, row.id, {
                                memberCount: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-12 rounded border border-slate-300 bg-white px-1.5 py-1 text-right font-mono text-[11px] text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                          />
                        </td>

                        {/* 7. Bar Count Mode Toggle (Manual vs Spacing) */}
                        <td className="border border-slate-300 p-1 dark:border-[#222222]">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(group.id, row.id, {
                                  countMode:
                                    row.countMode === 'manual'
                                      ? 'spacing'
                                      : 'manual',
                                })
                              }
                              title="Toggle Manual / Spacing Mode"
                              className={`shrink-0 rounded border px-1.5 py-1 text-[10px] font-semibold ${
                                row.countMode === 'spacing'
                                  ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-[#0B1E38] dark:text-blue-300'
                                  : 'border-slate-300 bg-slate-50 text-slate-600 dark:border-[#333333] dark:bg-[#121212] dark:text-[#94A3B8]'
                              }`}
                            >
                              {row.countMode === 'spacing' ? 'c/c' : 'Man'}
                            </button>

                            {row.countMode === 'manual' ? (
                              <input
                                type="number"
                                min="0"
                                data-bbs-row={rowIdx}
                                data-bbs-col="manualBars"
                                onKeyDown={(e) =>
                                  handleCellKeyDown(e, rowIdx, 'manualBars')
                                }
                                value={row.manualBars}
                                onChange={(e) =>
                                  updateRow(group.id, row.id, {
                                    manualBars: Math.max(
                                      0,
                                      Number(e.target.value) || 0
                                    ),
                                  })
                                }
                                className="w-16 rounded border border-slate-300 bg-white px-1.5 py-1 text-right font-mono text-[11px] text-slate-900 tabular-nums focus:border-blue-600 focus:outline-none dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                              />
                            ) : (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  placeholder="Span"
                                  title="Effective Span (mm)"
                                  data-bbs-row={rowIdx}
                                  data-bbs-col="spanMm"
                                  onKeyDown={(e) =>
                                    handleCellKeyDown(e, rowIdx, 'spanMm')
                                  }
                                  value={row.spanMm}
                                  onChange={(e) =>
                                    updateRow(group.id, row.id, {
                                      spanMm: Math.max(
                                        0,
                                        Number(e.target.value) || 0
                                      ),
                                    })
                                  }
                                  className="w-14 rounded border border-slate-300 bg-white px-1 py-1 text-right font-mono text-[11px] text-slate-900 tabular-nums dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                                />
                                <span className="text-[10px] text-slate-400">@</span>
                                <input
                                  type="number"
                                  min="1"
                                  placeholder="Spc"
                                  title="Spacing c/c (mm)"
                                  data-bbs-row={rowIdx}
                                  data-bbs-col="spacingMm"
                                  onKeyDown={(e) =>
                                    handleCellKeyDown(e, rowIdx, 'spacingMm')
                                  }
                                  value={row.spacingMm}
                                  onChange={(e) =>
                                    updateRow(group.id, row.id, {
                                      spacingMm: Math.max(
                                        1,
                                        Number(e.target.value) || 150
                                      ),
                                    })
                                  }
                                  className="w-12 rounded border border-slate-300 bg-white px-1 py-1 text-right font-mono text-[11px] text-slate-900 tabular-nums dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC]"
                                />
                                <span className="font-mono text-[10px] font-semibold text-blue-700 dark:text-blue-400 tabular-nums">
                                  ={comp.barsPerMember}
                                </span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 8. Total Bars */}
                        <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-semibold text-slate-900 tabular-nums dark:border-[#222222] dark:text-[#F8FAFC]">
                          {comp.totalBars}
                        </td>

                        {/* 9. Dimension Inputs (A, B, C, D, E, F, H, N) */}
                        {BBS_VAR_KEYS.map((vKey) => {
                          const enabled = shape.activeVars.includes(vKey);
                          const isDefaultHookPlaceholder =
                            enabled &&
                            vKey === 'H' &&
                            shape.defaultHookMultiplier &&
                            (row.dims?.[vKey] === null ||
                              row.dims?.[vKey] === undefined);

                          return (
                            <td
                              key={vKey}
                              className={`border border-slate-300 p-1 dark:border-[#222222] ${
                                enabled ? '' : 'bg-slate-100/70 dark:bg-[#0D0D0D]'
                              }`}
                            >
                              <input
                                type="number"
                                step="any"
                                disabled={!enabled}
                                data-bbs-row={rowIdx}
                                data-bbs-col={`dim-${vKey}`}
                                onKeyDown={(e) =>
                                  handleCellKeyDown(e, rowIdx, `dim-${vKey}`)
                                }
                                placeholder={
                                  !enabled
                                    ? '—'
                                    : isDefaultHookPlaceholder
                                      ? `${shape.defaultHookMultiplier! * row.dia}`
                                      : ''
                                }
                                value={enabled ? row.dims?.[vKey] ?? '' : ''}
                                onChange={(e) =>
                                  updateRowDim(
                                    group.id,
                                    row.id,
                                    vKey,
                                    toNullableNum(e.target.value)
                                  )
                                }
                                className={`w-13 rounded border px-1 py-1 text-right font-mono text-[11px] tabular-nums focus:border-blue-600 focus:outline-none ${
                                  enabled
                                    ? 'border-slate-300 bg-white text-slate-900 placeholder:text-blue-500 dark:border-[#333333] dark:bg-[#000000] dark:text-[#F8FAFC] dark:placeholder:text-blue-400/70'
                                    : 'cursor-not-allowed border-transparent bg-transparent text-slate-400 dark:text-[#444444]'
                                }`}
                              />
                            </td>
                          );
                        })}

                        {/* 10. Cutting Length (m) + >Stock Bar Warning & 1-Click Lap Toggle */}
                        <td className="border border-slate-300 px-1.5 py-1 text-right dark:border-[#222222]">
                          <div className="font-mono font-semibold text-slate-900 tabular-nums dark:text-[#F8FAFC]">
                            {fmt3(comp.cuttingLengthM)}
                          </div>
                          {comp.exceedsStock && (
                            <button
                              type="button"
                              onClick={() =>
                                updateRow(group.id, row.id, {
                                  includeLap: !row.includeLap,
                                })
                              }
                              className={`mt-0.5 inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[9.5px] font-semibold transition-colors ${
                                row.includeLap
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/70 dark:text-amber-300'
                              }`}
                            >
                              <AlertTriangle className="h-2.5 w-2.5" />
                              {row.includeLap
                                ? `Lap +${fmt3(comp.lapLengthM)}m`
                                : `Add Lap (${bbs.settings.lapMultiplier}d)`}
                            </button>
                          )}
                        </td>

                        {/* 11. Total Length (m) */}
                        <td className="border border-slate-300 px-1.5 py-1 text-right font-mono font-semibold text-blue-700 tabular-nums dark:border-[#222222] dark:text-blue-400">
                          {fmt2(comp.totalLengthM)}
                        </td>

                        {/* 12. Dia-wise Weight Columns (kg) */}
                        {BBS_DIAMETERS.map((dia) => {
                          const wt = comp.diaWeightsKg[dia];
                          return (
                            <td
                              key={dia}
                              className={`border border-slate-300 px-1.5 py-1 text-right font-mono tabular-nums dark:border-[#222222] ${
                                wt > 0
                                  ? 'font-semibold text-slate-900 dark:text-[#F8FAFC]'
                                  : 'text-slate-300 dark:text-[#2D2D2D]'
                              }`}
                            >
                              {wt > 0 ? fmt2(wt) : '0.00'}
                            </td>
                          );
                        })}

                        {/* 13. Row Actions */}
                        <td className="border border-slate-300 px-1 py-1 text-center dark:border-[#222222]">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => duplicateRow(group.id, row.id)}
                              title="Duplicate Row"
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-[#94A3B8] dark:hover:bg-[#1C1C1C] dark:hover:text-white"
                            >
                              <Copy className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => insertRowBelow(group.id, row.id)}
                              title="Insert Row Below"
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:text-[#94A3B8] dark:hover:bg-[#1C1C1C] dark:hover:text-blue-400"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteRow(group.id, row.id)}
                              title="Delete Row"
                              className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:text-[#94A3B8] dark:hover:bg-red-950/60 dark:hover:text-red-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
            </tbody>

            {/* Sticky Bottom Summary Footer */}
            <tfoot className="sticky bottom-0 z-10">
              <tr className="bg-emerald-50 font-bold text-emerald-950 dark:bg-[#052E16] dark:text-[#6EE7B7]">
                <td
                  colSpan={17}
                  className="border border-slate-300 px-3 py-2 text-right dark:border-[#222222]"
                >
                  TOTAL STEEL (Theoretical Weight in kg / Net Billable:{' '}
                  {fmt3(computedBbs.grandNetBillableMt)} MT incl.{' '}
                  {bbs.settings.wastagePercent}% wastage)
                </td>
                <td className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums dark:border-[#222222]">
                  {fmt2(computedBbs.grandTotalLengthM)}
                </td>
                {computedBbs.diaSummaries.map((d) => (
                  <td
                    key={d.dia}
                    className="border border-slate-300 px-1.5 py-2 text-right font-mono tabular-nums dark:border-[#222222]"
                  >
                    {fmt2(d.totalWeightKg)}
                  </td>
                ))}
                <td className="border border-slate-300 dark:border-[#222222]" />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* 7. Bottom Summary Table ("Steel Summary & RA Bill Abstract") */}
        <div className="overflow-hidden rounded-[20px] border border-black/[0.08] dark:border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#121614] px-4 py-2.5 text-white dark:border-b dark:border-white/[0.08] dark:bg-white/[0.06] dark:text-[#F4F6F5]">
            <h3 className="font-mono text-[11px] font-semibold tracking-[0.08em] uppercase">
              STEEL SUMMARY &amp; RA BILL ABSTRACT (BBS ABSTRACT — ROWS 8 TO 15)
            </h3>
            <span className="font-mono text-[11px] text-white/70">
              Divisor: d²/{bbs.settings.unitWeightDivisor} · Wastage:{' '}
              {bbs.settings.wastagePercent}%
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] border-collapse text-xs">
              <thead>
                <tr className="bg-slate-100 text-slate-700 dark:bg-[#161616] dark:text-[#CBD5E1]">
                  <th className="border border-slate-300 px-2.5 py-2 text-center font-semibold dark:border-[#222222]">
                    Dia (mm)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Total Length (m)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Unit Wt (kg/m)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Total Weight (kg)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Total Weight (MT)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Wastage Allowance (MT)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Net Billable Qty (MT)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Rate (₹/MT)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right font-semibold dark:border-[#222222]">
                    Total Amount (₹)
                  </th>
                </tr>
              </thead>
              <tbody>
                {computedBbs.diaSummaries.map((d) => (
                  <tr
                    key={d.dia}
                    className="bg-white hover:bg-slate-50 dark:bg-[#000000] dark:hover:bg-[#111111]"
                  >
                    <td className="border border-slate-300 px-2.5 py-2 text-center font-mono font-semibold dark:border-[#222222] dark:text-[#F8FAFC]">
                      {d.dia} mm
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums dark:border-[#222222] dark:text-[#F8FAFC]">
                      {formatINR(d.totalLengthM)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono text-slate-600 tabular-nums dark:border-[#222222] dark:text-[#94A3B8]">
                      {fmt3(d.unitWeightKgPerM)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums dark:border-[#222222] dark:text-[#F8FAFC]">
                      {formatINR(d.totalWeightKg)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums dark:border-[#222222] dark:text-[#F8FAFC]">
                      {fmt3(d.totalWeightMt)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono text-slate-600 tabular-nums dark:border-[#222222] dark:text-[#94A3B8]">
                      {fmt3(d.wastageMt)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono font-semibold text-blue-700 tabular-nums dark:border-[#222222] dark:text-blue-400">
                      {fmt3(d.netBillableMt)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono tabular-nums dark:border-[#222222] dark:text-[#F8FAFC]">
                      {formatINR(d.ratePerMt)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-mono font-medium tabular-nums dark:border-[#222222] dark:text-[#F8FAFC]">
                      {formatINR(d.totalAmount)}
                    </td>
                  </tr>
                ))}

                <tr className="bg-emerald-50 font-bold text-emerald-950 dark:bg-[#052E16] dark:text-[#6EE7B7]">
                  <td className="border border-slate-300 px-2.5 py-2.5 text-center dark:border-[#222222]">
                    Grand Total
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono tabular-nums dark:border-[#222222]">
                    {formatINR(computedBbs.grandTotalLengthM)}
                  </td>
                  <td className="border border-slate-300 dark:border-[#222222]" />
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono tabular-nums dark:border-[#222222]">
                    {formatINR(computedBbs.grandTotalWeightKg)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono tabular-nums dark:border-[#222222]">
                    {fmt3(computedBbs.grandTotalWeightMt)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono tabular-nums dark:border-[#222222]">
                    {fmt3(computedBbs.grandWastageMt)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono text-sm tabular-nums dark:border-[#222222]">
                    {fmt3(computedBbs.grandNetBillableMt)}
                  </td>
                  <td className="border border-slate-300 dark:border-[#222222]" />
                  <td className="border border-slate-300 px-2.5 py-2.5 text-right font-mono text-sm tabular-nums dark:border-[#222222]">
                    ₹ {formatINR(computedBbs.grandTotalAmount)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Enlarged Shape Schematic Modal */}
      {zoomedRow && (
        <ModalPortal onClose={() => setZoomedRow(null)}>
          <div
            className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
            style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
            role="dialog"
            aria-modal="true"
            onClick={() => setZoomedRow(null)}
          >
          <div
            className="apple-modal-enter w-full max-w-lg rounded-[30px] border border-black/[0.08] bg-white/95 p-6 text-[#121614] shadow-2xl backdrop-blur-2xl dark:border-white/[0.11] dark:bg-[#111714]/95 dark:text-[#F4F6F5]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-black/[0.06] pb-3.5 dark:border-white/[0.08]">
              <div>
                <h3 className="ron-heading text-base font-medium">
                  {zoomedRow.barMark} — {zoomedRow.description}
                </h3>
                <p className="mt-0.5 text-xs text-[#66706A] dark:text-white/50">
                  Shape {zoomedRow.shape.shapeNo}: {zoomedRow.shape.name} · Dia{' '}
                  {zoomedRow.dia} mm · {zoomedRow.groupTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setZoomedRow(null)}
                aria-label="Close shape preview"
                className="ron-icon-btn h-8 w-8"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="my-4 flex items-center justify-center rounded-[20px] border border-black/[0.07] bg-black/[0.02] p-6 dark:border-white/[0.07] dark:bg-white/[0.03]">
              <ShapeSchematicSvg
                shape={zoomedRow.shape}
                dims={zoomedRow.dims}
                dia={zoomedRow.dia}
                width={320}
                height={150}
              />
            </div>

            <div className="space-y-1.5 font-mono text-xs text-slate-700 dark:text-[#CBD5E1]">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#94A3B8]">Base Formula:</span>
                <span>{zoomedRow.shape.baseFormula}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#94A3B8]">Base Length:</span>
                <span>{fmt2(zoomedRow.baseLengthMm)} mm</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-[#94A3B8]">
                  Bend Deduction ({bbs.settings.bendDeductionsEnabled ? 'ON' : 'OFF'}):
                </span>
                <span>− {fmt2(zoomedRow.bendDeductionMm)} mm</span>
              </div>
              {zoomedRow.lapLengthM > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>Lap Allowance ({zoomedRow.lapCount}×{bbs.settings.lapMultiplier}d):</span>
                  <span>+ {fmt3(zoomedRow.lapLengthM)} m</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 font-bold text-slate-900 dark:border-[#222222] dark:text-[#F8FAFC]">
                <span>Final Cutting Length:</span>
                <span>{fmt3(zoomedRow.cuttingLengthM)} m</span>
              </div>
              <div className="flex justify-between font-bold text-blue-700 dark:text-blue-400">
                <span>Total Weight ({zoomedRow.totalBars} bars):</span>
                <span>{fmt2(zoomedRow.weightKg)} kg</span>
              </div>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Shape Master Modal */}
      <ShapeMasterModal
        open={shapeMasterOpen}
        shapes={bbs.shapes}
        onClose={() => setShapeMasterOpen(false)}
        onSaveShapes={handleSaveShapes}
      />

      {/* ===================================================================== */}
      {/* PRINT-ONLY A4 LANDSCAPE CLIENT SUBMISSION SHEET (STRICT BLACK-ON-WHITE) */}
      {/* ===================================================================== */}
      <div className="print-only-bbs hidden print:block text-[10px] text-black bg-white">
        <div className="mb-3 border border-black">
          <div className="border-b border-black bg-neutral-100 py-1.5 text-center text-sm font-bold tracking-wide">
            BAR BENDING SCHEDULE (BBS) &amp; STEEL ABSTRACT
          </div>
          <div className="grid grid-cols-2 divide-x divide-black text-[10px]">
            <div className="space-y-0.5 p-2">
              <div>
                <strong>Client:</strong> {projectSettings.buyerName}
              </div>
              <div>
                <strong>Contractor:</strong> {projectSettings.contractorName}
              </div>
              <div>
                <strong>Work:</strong> {projectSettings.workDescription}
              </div>
            </div>
            <div className="space-y-0.5 p-2">
              <div>
                <strong>Project / Plant:</strong> {projectSettings.projectName} ({projectSettings.plantName})
              </div>
              <div>
                <strong>WO No:</strong> {projectSettings.woNo} | <strong>RA Bill:</strong>{' '}
                {projectSettings.raBillNo}
              </div>
              <div>
                <strong>Date:</strong> {formatDateIN(projectSettings.invoiceDate)} |{' '}
                <strong>Wastage:</strong> {bbs.settings.wastagePercent}% |{' '}
                <strong>Unit Wt:</strong> d²/{bbs.settings.unitWeightDivisor}
              </div>
            </div>
          </div>
        </div>

        {/* Printable BBS Grid with Inline SVG Schematics */}
        <table className="mb-4 w-full border-collapse border border-black text-[9px]">
          <thead>
            <tr className="bg-neutral-100">
              <th className="border border-black px-1 py-1">Sr</th>
              <th className="border border-black px-1 py-1">Mark</th>
              <th className="border border-black px-1.5 py-1 text-left">Description</th>
              <th className="border border-black px-1 py-1">Shape Schematic</th>
              <th className="border border-black px-1 py-1">Dia</th>
              <th className="border border-black px-1 py-1">Nos</th>
              <th className="border border-black px-1 py-1">Bars/Mem</th>
              <th className="border border-black px-1 py-1">Tot Bars</th>
              <th className="border border-black px-1 py-1">Cut Len (m)</th>
              <th className="border border-black px-1 py-1">Tot Len (m)</th>
              {BBS_DIAMETERS.map((d) => (
                <th key={d} className="border border-black px-1 py-1">
                  {d}mm
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {bbs.memberGroups.map((g) => (
              <React.Fragment key={g.id}>
                <tr className="bg-neutral-100 font-bold">
                  <td colSpan={17} className="border border-black px-2 py-1 text-left">
                    {g.title} ({g.memberCount} Nos)
                  </td>
                </tr>
                {g.rows.map((r) => {
                  const c = computedRowMap.get(r.id);
                  if (!c) return null;
                  return (
                    <tr key={r.id}>
                      <td className="border border-black px-1 py-1 text-center">{c.srNo}</td>
                      <td className="border border-black px-1 py-1 text-center font-mono">
                        {c.barMark}
                      </td>
                      <td className="border border-black px-1.5 py-1">{c.description}</td>
                      <td className="border border-black px-1 py-0.5 text-center">
                        <ShapeSchematicSvg
                          shape={c.shape}
                          dims={c.dims}
                          dia={c.dia}
                          width={84}
                          height={34}
                          printMode
                        />
                      </td>
                      <td className="border border-black px-1 py-1 text-center font-mono">
                        {c.dia}
                      </td>
                      <td className="border border-black px-1 py-1 text-right font-mono">
                        {c.memberCount}
                      </td>
                      <td className="border border-black px-1 py-1 text-right font-mono">
                        {c.barsPerMember}
                      </td>
                      <td className="border border-black px-1 py-1 text-right font-mono">
                        {c.totalBars}
                      </td>
                      <td className="border border-black px-1 py-1 text-right font-mono">
                        {fmt3(c.cuttingLengthM)}
                      </td>
                      <td className="border border-black px-1 py-1 text-right font-mono">
                        {fmt2(c.totalLengthM)}
                      </td>
                      {BBS_DIAMETERS.map((d) => (
                        <td
                          key={d}
                          className="border border-black px-1 py-1 text-right font-mono"
                        >
                          {c.diaWeightsKg[d] > 0 ? fmt2(c.diaWeightsKg[d]) : ''}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </React.Fragment>
            ))}
          </tbody>
        </table>

        {/* Printable Diameter-Wise Summary Abstract */}
        <div className="print-avoid-break mb-5">
          <div className="border border-b-0 border-black bg-neutral-100 px-2 py-1 font-bold">
            DIAMETER-WISE STEEL SUMMARY ABSTRACT
          </div>
          <table className="w-full border-collapse border border-black text-[9.5px]">
            <thead>
              <tr className="bg-neutral-50">
                <th className="border border-black px-2 py-1">Dia (mm)</th>
                <th className="border border-black px-2 py-1 text-right">Total Len (m)</th>
                <th className="border border-black px-2 py-1 text-right">Unit Wt (kg/m)</th>
                <th className="border border-black px-2 py-1 text-right">Weight (kg)</th>
                <th className="border border-black px-2 py-1 text-right">Weight (MT)</th>
                <th className="border border-black px-2 py-1 text-right">
                  Wastage {bbs.settings.wastagePercent}% (MT)
                </th>
                <th className="border border-black px-2 py-1 text-right">
                  Net Billable (MT)
                </th>
                <th className="border border-black px-2 py-1 text-right">Rate (₹/MT)</th>
                <th className="border border-black px-2 py-1 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {computedBbs.diaSummaries.map((d) => (
                <tr key={d.dia}>
                  <td className="border border-black px-2 py-1 text-center font-mono">
                    {d.dia} mm
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono">
                    {formatINR(d.totalLengthM)}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono">
                    {fmt3(d.unitWeightKgPerM)}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono">
                    {formatINR(d.totalWeightKg)}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono">
                    {fmt3(d.totalWeightMt)}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono">
                    {fmt3(d.wastageMt)}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono font-bold">
                    {fmt3(d.netBillableMt)}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono">
                    {formatINR(d.ratePerMt)}
                  </td>
                  <td className="border border-black px-2 py-1 text-right font-mono">
                    {formatINR(d.totalAmount)}
                  </td>
                </tr>
              ))}
              <tr className="bg-neutral-100 font-bold">
                <td className="border border-black px-2 py-1 text-center">Grand Total</td>
                <td className="border border-black px-2 py-1 text-right font-mono">
                  {formatINR(computedBbs.grandTotalLengthM)}
                </td>
                <td className="border border-black px-2 py-1" />
                <td className="border border-black px-2 py-1 text-right font-mono">
                  {formatINR(computedBbs.grandTotalWeightKg)}
                </td>
                <td className="border border-black px-2 py-1 text-right font-mono">
                  {fmt3(computedBbs.grandTotalWeightMt)}
                </td>
                <td className="border border-black px-2 py-1 text-right font-mono">
                  {fmt3(computedBbs.grandWastageMt)}
                </td>
                <td className="border border-black px-2 py-1 text-right font-mono">
                  {fmt3(computedBbs.grandNetBillableMt)}
                </td>
                <td className="border border-black px-2 py-1" />
                <td className="border border-black px-2 py-1 text-right font-mono">
                  ₹ {formatINR(computedBbs.grandTotalAmount)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 4 Printable Signature Blocks */}
        <div className="print-avoid-break grid grid-cols-4 gap-4 pt-6 text-center text-[10px]">
          {['Prepared By', 'Billing Engineer', 'Checked By', 'Client Approved'].map(
            (role) => (
              <div key={role} className="border border-black p-2">
                <div className="h-12" />
                <div className="border-t border-black pt-1 font-bold">{role}</div>
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
};
