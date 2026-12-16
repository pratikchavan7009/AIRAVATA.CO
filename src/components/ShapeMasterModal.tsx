import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  BBS_VAR_KEYS,
  type BbsShapeDef,
  type BbsSvgTemplate,
  type BbsVarKey,
} from '../types/bbs.ts';
import { DEFAULT_BBS_SHAPES } from '../data/bbsShapes.ts';
import { validateSafeFormula } from '../utils/safeFormula.ts';
import { ShapeSchematicSvg } from './ShapeSchematicSvg.tsx';
import { ModalPortal } from './common/ModalPortal.tsx';

interface Props {
  open: boolean;
  shapes: BbsShapeDef[];
  onClose: () => void;
  onSaveShapes: (nextShapes: BbsShapeDef[]) => void;
}

const SVG_TEMPLATES: Array<{ value: BbsSvgTemplate; label: string }> = [
  { value: 'stirrup', label: 'Rectangular Stirrup' },
  { value: 'l_bar', label: 'L-Bar' },
  { value: 'straight', label: 'Straight Bar' },
  { value: 'u_bar', label: 'U-Bar' },
  { value: 'cranked', label: 'Cranked / Bent-up' },
  { value: 'ring', label: 'Circular Ring' },
  { value: 'chair', label: 'Chair Bar' },
  { value: 'custom', label: 'Custom SVG Markup' },
];

const MODAL_INPUT =
  'w-full rounded-xl border border-black/[0.09] bg-white/80 px-3 py-2 text-xs text-[#121614] focus:border-[#121614] focus:outline-none focus:ring-2 focus:ring-[#121614]/10 dark:border-white/[0.10] dark:bg-white/[0.04] dark:text-[#F4F6F5] dark:focus:border-white/50 dark:focus:ring-white/15';

export const ShapeMasterModal: React.FC<Props> = ({
  open,
  shapes,
  onClose,
  onSaveShapes,
}) => {
  const [selectedId, setSelectedId] = useState<string>(shapes[0]?.id || '');
  const [draft, setDraft] = useState<BbsShapeDef | null>(null);
  const [formulaError, setFormulaError] = useState<string | null>(null);

  if (!open) return null;

  const activeShape =
    draft || shapes.find((s) => s.id === selectedId) || shapes[0];

  const selectShape = (shape: BbsShapeDef) => {
    setSelectedId(shape.id);
    setDraft({ ...shape, activeVars: [...shape.activeVars] });
    setFormulaError(null);
  };

  const handleNewShape = () => {
    const maxNo = shapes.reduce((m, s) => Math.max(m, s.shapeNo), 0);
    const nextNo = maxNo + 1;
    const newShape: BbsShapeDef = {
      id: `shape-custom-${Date.now()}`,
      shapeNo: nextNo,
      name: `Custom Shape ${nextNo}`,
      activeVars: ['A', 'B'],
      baseFormula: 'A + B',
      bends45: '0',
      bends90: '1',
      bends135: '0',
      svgTemplate: 'l_bar',
      isDefault: false,
    };
    setSelectedId(newShape.id);
    setDraft(newShape);
    setFormulaError(null);
  };

  const currentEdit: BbsShapeDef = draft ||
    activeShape || {
      ...DEFAULT_BBS_SHAPES[0],
      activeVars: [...DEFAULT_BBS_SHAPES[0].activeVars],
    };

  const toggleVar = (v: BbsVarKey) => {
    const has = currentEdit.activeVars.includes(v);
    const nextVars = has
      ? currentEdit.activeVars.filter((x) => x !== v)
      : [...currentEdit.activeVars, v];
    setDraft({ ...currentEdit, activeVars: nextVars });
  };

  const handleSaveCurrent = () => {
    const check = validateSafeFormula(currentEdit.baseFormula);
    if (!check.valid) {
      setFormulaError(check.error || 'Invalid base length formula.');
      return;
    }
    for (const [label, expr] of [
      ['45° bends', currentEdit.bends45],
      ['90° bends', currentEdit.bends90],
      ['135° bends', currentEdit.bends135],
    ] as const) {
      const bCheck = validateSafeFormula(expr || '0');
      if (!bCheck.valid) {
        setFormulaError(`${label}: ${bCheck.error}`);
        return;
      }
    }

    const exists = shapes.some((s) => s.id === currentEdit.id);
    const nextShapes = exists
      ? shapes.map((s) => (s.id === currentEdit.id ? currentEdit : s))
      : [...shapes, currentEdit];
    nextShapes.sort((a, b) => a.shapeNo - b.shapeNo);
    onSaveShapes(nextShapes);
    setSelectedId(currentEdit.id);
    setDraft(null);
    setFormulaError(null);
  };

  const handleDeleteShape = (id: string) => {
    const remaining = shapes.filter((s) => s.id !== id);
    if (remaining.length === 0) return;
    onSaveShapes(remaining);
    setSelectedId(remaining[0].id);
    setDraft(null);
  };

  const handleResetDefaults = () => {
    const reset = DEFAULT_BBS_SHAPES.map((s) => ({
      ...s,
      activeVars: [...s.activeVars],
    }));
    onSaveShapes(reset);
    setSelectedId(reset[0].id);
    setDraft(null);
    setFormulaError(null);
  };

  return (
    <ModalPortal onClose={onClose}>
      <div
        className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/55 p-4 backdrop-blur-md"
        style={{ paddingTop: 'max(env(safe-area-inset-top, 0px), 20px)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Shape Master"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="apple-modal-enter flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-[30px] border border-black/[0.08] bg-white/95 text-[#121614] shadow-2xl backdrop-blur-2xl dark:border-white/[0.11] dark:bg-[#111714]/95 dark:text-[#F4F6F5]">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-black/[0.06] px-6 py-4 dark:border-white/[0.08]">
          <div>
            <h2 className="ron-heading text-lg font-medium text-[#121614] dark:text-[#F4F6F5]">
              Shape Master Library
            </h2>
            <p className="mt-0.5 text-xs text-[#66706A] dark:text-white/50">
              View, edit, or add custom bar shapes with safe math formulas and live SVG schematics
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.10] bg-black/[0.03] px-3.5 py-1.5 text-xs font-medium text-[#121614] transition-all hover:bg-black/[0.07] active:scale-[0.97] dark:border-white/[0.10] dark:bg-white/[0.07] dark:text-[#F4F6F5] dark:hover:bg-white/[0.14]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset 7 Defaults
            </button>
            <button
              type="button"
              onClick={handleNewShape}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#121614] px-3.5 py-1.5 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
            >
              <Plus className="h-3.5 w-3.5" />
              New Shape
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Shape Master"
              className="ron-icon-btn h-8 w-8"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 overflow-hidden md:grid-cols-12">
          {/* Shape List */}
          <div className="overflow-y-auto border-b border-black/[0.06] dark:border-white/[0.08] md:col-span-5 md:border-b-0 md:border-r">
            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.06]">
              {shapes.map((shape) => {
                const isActive = currentEdit.id === shape.id;
                return (
                  <button
                    key={shape.id}
                    type="button"
                    onClick={() => selectShape(shape)}
                    className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors ${
                      isActive
                        ? 'bg-black/[0.05] dark:bg-white/[0.09]'
                        : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex h-12 w-24 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white p-1 dark:border-white/[0.10] dark:bg-[#0A0A0C]">
                      <ShapeSchematicSvg shape={shape} width={88} height={40} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                          Shape {shape.shapeNo} — {shape.name}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-[#6E6E73] dark:text-[#86868B]">
                        {shape.baseFormula}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#86868B] dark:text-[#6E6E73]">
                        Vars: {shape.activeVars.join(', ')} · Bends 45°:{shape.bends45}{' '}
                        90°:{shape.bends90} 135°:{shape.bends135}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Shape Editor */}
          <div className="overflow-y-auto p-6 md:col-span-7">
            <div className="space-y-4 text-xs">
              {/* Live Preview Box */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.08] bg-[#F5F5F7]/70 p-4 dark:border-white/[0.09] dark:bg-[#0A0A0C]">
                <div>
                  <div className="text-[10.5px] font-medium tracking-[0.06em] uppercase text-[#6E6E73] dark:text-[#86868B]">
                    Live Shape Schematic
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#1D1D1F] dark:text-[#F5F5F7]">
                    Shape {currentEdit.shapeNo} — {currentEdit.name}
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#0066CC] dark:text-[#0A84FF]">
                    L = {currentEdit.baseFormula}
                  </div>
                </div>
                <ShapeSchematicSvg
                  shape={currentEdit}
                  width={150}
                  height={70}
                  dia={12}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    Shape No.
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={currentEdit.shapeNo}
                    onChange={(e) =>
                      setDraft({
                        ...currentEdit,
                        shapeNo: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    Shape Name
                  </label>
                  <input
                    type="text"
                    value={currentEdit.name}
                    onChange={(e) =>
                      setDraft({ ...currentEdit, name: e.target.value })
                    }
                    className={MODAL_INPUT}
                  />
                </div>
              </div>

              {/* Active Variables */}
              <div>
                <label className="mb-1.5 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  Active Dimension Variables (mm)
                </label>
                <div className="flex flex-wrap gap-2">
                  {BBS_VAR_KEYS.map((v) => {
                    const checked = currentEdit.activeVars.includes(v);
                    return (
                      <button
                        key={v}
                        type="button"
                        onClick={() => toggleVar(v)}
                        className={`rounded-full border px-3.5 py-1.5 font-mono text-xs font-semibold transition-all active:scale-[0.97] ${
                          checked
                            ? 'border-[#1D1D1F] bg-[#1D1D1F] text-white dark:border-white dark:bg-white dark:text-black'
                            : 'border-black/[0.10] bg-white text-[#6E6E73] hover:text-[#1D1D1F] dark:border-white/[0.12] dark:bg-[#0A0A0C] dark:text-[#86868B] dark:hover:text-[#F5F5F7]'
                        }`}
                      >
                        {v}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Formula */}
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  Base Length Formula (mm) — supports +, -, *, /, (), and variables A–F, H, N, d
                </label>
                <input
                  type="text"
                  value={currentEdit.baseFormula}
                  onChange={(e) => {
                    setDraft({ ...currentEdit, baseFormula: e.target.value });
                    if (formulaError) setFormulaError(null);
                  }}
                  placeholder="e.g., 2*(A+B) + 2*H"
                  className={`${MODAL_INPUT} font-mono`}
                />
              </div>

              {/* Bend Counts */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    45° Bends
                  </label>
                  <input
                    type="text"
                    value={currentEdit.bends45}
                    onChange={(e) =>
                      setDraft({ ...currentEdit, bends45: e.target.value })
                    }
                    placeholder="0 or 2*N"
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    90° Bends
                  </label>
                  <input
                    type="text"
                    value={currentEdit.bends90}
                    onChange={(e) =>
                      setDraft({ ...currentEdit, bends90: e.target.value })
                    }
                    placeholder="0"
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    135° Bends
                  </label>
                  <input
                    type="text"
                    value={currentEdit.bends135}
                    onChange={(e) =>
                      setDraft({ ...currentEdit, bends135: e.target.value })
                    }
                    placeholder="0"
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    Default Hook (×d)
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="None"
                    value={currentEdit.defaultHookMultiplier ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...currentEdit,
                        defaultHookMultiplier:
                          e.target.value === ''
                            ? undefined
                            : Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className={`${MODAL_INPUT} font-mono`}
                  />
                </div>
              </div>

              {/* SVG Template Picker */}
              <div>
                <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                  SVG Schematic Template
                </label>
                <select
                  value={currentEdit.svgTemplate}
                  onChange={(e) =>
                    setDraft({
                      ...currentEdit,
                      svgTemplate: e.target.value as BbsSvgTemplate,
                    })
                  }
                  className={MODAL_INPUT}
                >
                  {SVG_TEMPLATES.map((tpl) => (
                    <option key={tpl.value} value={tpl.value}>
                      {tpl.label}
                    </option>
                  ))}
                </select>
              </div>

              {currentEdit.svgTemplate === 'custom' && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-[#6E6E73] dark:text-[#86868B]">
                    Custom Inline SVG Markup (auto-sanitized)
                  </label>
                  <textarea
                    rows={4}
                    value={currentEdit.customSvg || ''}
                    onChange={(e) =>
                      setDraft({ ...currentEdit, customSvg: e.target.value })
                    }
                    placeholder='<svg viewBox="0 0 140 66" xmlns="http://www.w3.org/2000/svg"><path d="M15 45 L70 18 L125 45" stroke="currentColor" stroke-width="3" fill="none"/></svg>'
                    className={`${MODAL_INPUT} font-mono text-[11px]`}
                  />
                </div>
              )}

              {formulaError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-2xl border border-[#FF453A]/30 bg-[#FF453A]/10 px-3.5 py-2.5 text-xs text-[#DC2626] dark:text-[#FF453A]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formulaError}</span>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center justify-between border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                {!currentEdit.isDefault &&
                shapes.some((s) => s.id === currentEdit.id) ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteShape(currentEdit.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#FF453A]/30 px-3.5 py-2 text-xs font-medium text-[#DC2626] hover:bg-[#FF453A]/10 dark:text-[#FF453A]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete Custom Shape
                  </button>
                ) : (
                  <div />
                )}

                <button
                  type="button"
                  onClick={handleSaveCurrent}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1D1D1F] px-5 py-2 text-xs font-semibold text-white transition-all hover:bg-black active:scale-[0.97] dark:bg-white dark:text-black dark:hover:bg-[#E5E5EA]"
                >
                  <Check className="h-3.5 w-3.5" />
                  Save Shape
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
};
