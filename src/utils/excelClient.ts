/**
 * Bulletproof Browser-Safe ExcelJS Loader & Workbook Safety Utilities
 *
 * Uses the pre-compiled browser bundle (`exceljs/dist/exceljs.min.js`) which
 * ships all browser polyfills (Buffer, stream, events, jszip) self-contained,
 * preventing Vite/Rollup/Netlify "Buffer is not defined" or
 * "Workbook is not a constructor" crashes both online and offline.
 */

import type ExcelJSType from 'exceljs';
import * as ExcelJSBrowserModule from 'exceljs/dist/exceljs.min.js';

type WorkbookConstructor = new () => ExcelJSType.Workbook;

interface ExcelJSModuleShape {
  Workbook?: WorkbookConstructor;
  default?: {
    Workbook?: WorkbookConstructor;
    default?: {
      Workbook?: WorkbookConstructor;
    };
  };
}

function resolveWorkbookConstructor(): WorkbookConstructor {
  const mod = ExcelJSBrowserModule as unknown as ExcelJSModuleShape;
  const globalExcel = (
    typeof globalThis !== 'undefined'
      ? (globalThis as unknown as { ExcelJS?: ExcelJSModuleShape }).ExcelJS
      : undefined
  );

  const ctor =
    mod?.Workbook ||
    mod?.default?.Workbook ||
    mod?.default?.default?.Workbook ||
    globalExcel?.Workbook ||
    globalExcel?.default?.Workbook;

  if (typeof ctor !== 'function') {
    throw new Error(
      'ExcelJS Workbook engine failed to initialize in this browser. Please refresh and try again.'
    );
  }
  return ctor;
}

/**
 * Returns a verified, browser-safe ExcelJS Workbook instance.
 */
export function createWorkbook(): ExcelJSType.Workbook {
  const WorkbookCtor = resolveWorkbookConstructor();
  const wb = new WorkbookCtor();
  wb.created = new Date();
  wb.modified = new Date();
  return wb;
}

/**
 * Converts an ExcelJS Workbook into a pure browser-safe Uint8Array without
 * relying on Node.js global `Buffer`.
 */
export async function workbookToUint8Array(
  wb: ExcelJSType.Workbook
): Promise<Uint8Array> {
  const raw: unknown = await wb.xlsx.writeBuffer();
  if (raw instanceof Uint8Array) {
    const out = new Uint8Array(raw.byteLength);
    out.set(raw);
    return out;
  }
  if (raw instanceof ArrayBuffer) {
    return new Uint8Array(raw.slice(0));
  }
  if (ArrayBuffer.isView(raw)) {
    const view = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    const out = new Uint8Array(view.byteLength);
    out.set(view);
    return out;
  }
  throw new Error('ExcelJS produced an unsupported workbook buffer format.');
}

/**
 * Strips illegal Excel worksheet characters (\ / ? * [ ] :), trims leading/trailing
 * apostrophes, truncates to <= 31 characters, and ensures case-insensitive uniqueness
 * against `existingNames` so `wb.addWorksheet()` can NEVER throw.
 */
export function safeSheetName(name: string, existingNames: string[] = []): string {
  const cleaned = String(name ?? '')
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^'+|'+$/g, '')
    .trim();

  const base = (cleaned || 'Sheet').slice(0, 31).trim() || 'Sheet';
  const taken = new Set(existingNames.map((n) => n.trim().toLowerCase()));

  if (!taken.has(base.toLowerCase())) {
    return base;
  }

  for (let i = 2; i < 1000; i++) {
    const suffix = ` (${i})`;
    const candidate = `${base.slice(0, Math.max(1, 31 - suffix.length)).trim()}${suffix}`;
    if (!taken.has(candidate.toLowerCase())) {
      return candidate;
    }
  }

  return `Sheet_${Date.now().toString().slice(-6)}`;
}

const originalMergeMap = new WeakMap<
  ExcelJSType.Worksheet,
  (...args: unknown[]) => void
>();

/**
 * Adds a worksheet with a guaranteed-valid, unique Excel sheet name and
 * protects `ws.mergeCells` against duplicate/overlapping merge crashes.
 */
export function safeAddWorksheet(
  wb: ExcelJSType.Workbook,
  name: string,
  options?: Partial<ExcelJSType.AddWorksheetOptions>
): ExcelJSType.Worksheet {
  const existing = wb.worksheets.map((ws) => ws.name);
  const validName = safeSheetName(name, existing);
  const ws = wb.addWorksheet(validName, options);

  const origMerge = ws.mergeCells.bind(ws) as (...args: unknown[]) => void;
  originalMergeMap.set(ws, origMerge);
  (ws as unknown as { mergeCells: (...args: unknown[]) => void }).mergeCells = (
    ...args: unknown[]
  ) => {
    if (args.length === 1 && typeof args[0] === 'string') {
      safeMergeCells(ws, args[0]);
      return;
    }
    if (
      args.length >= 4 &&
      typeof args[0] === 'number' &&
      typeof args[1] === 'number' &&
      typeof args[2] === 'number' &&
      typeof args[3] === 'number'
    ) {
      safeMergeCells(ws, args[0], args[1], args[2], args[3]);
      return;
    }
    try {
      origMerge(...args);
    } catch {
      // ignore duplicate merge error
    }
  };

  return ws;
}

function colLettersToNumber(letters: string): number {
  let num = 0;
  const upper = letters.toUpperCase();
  for (let i = 0; i < upper.length; i++) {
    num = num * 26 + (upper.charCodeAt(i) - 64);
  }
  return num;
}

function parseA1Range(
  range: string
): { top: number; left: number; bottom: number; right: number } | null {
  const match = String(range)
    .trim()
    .match(/^\$?([A-Za-z]+)\$?(\d+)\s*:\s*\$?([A-Za-z]+)\$?(\d+)$/);
  if (!match) return null;
  const c1 = colLettersToNumber(match[1]);
  const r1 = parseInt(match[2], 10);
  const c2 = colLettersToNumber(match[3]);
  const r2 = parseInt(match[4], 10);
  if (
    !Number.isFinite(c1) ||
    !Number.isFinite(r1) ||
    !Number.isFinite(c2) ||
    !Number.isFinite(r2) ||
    c1 < 1 ||
    r1 < 1 ||
    c2 < 1 ||
    r2 < 1
  ) {
    return null;
  }
  return {
    top: Math.min(r1, r2),
    left: Math.min(c1, c2),
    bottom: Math.max(r1, r2),
    right: Math.max(c1, c2),
  };
}

/**
 * Checks whether any cell inside `range` is already merged before invoking
 * `ws.mergeCells(...)`, making duplicate/overlapping merge crashes impossible.
 */
export function safeMergeCells(
  ws: ExcelJSType.Worksheet,
  rangeOrTop: string | number,
  leftArg?: number,
  bottomArg?: number,
  rightArg?: number
): boolean {
  let bounds: { top: number; left: number; bottom: number; right: number } | null =
    null;

  if (typeof rangeOrTop === 'string') {
    bounds = parseA1Range(rangeOrTop);
    if (!bounds) {
      return false;
    }
  } else if (
    typeof rangeOrTop === 'number' &&
    typeof leftArg === 'number' &&
    typeof bottomArg === 'number' &&
    typeof rightArg === 'number'
  ) {
    bounds = {
      top: Math.min(rangeOrTop, bottomArg),
      left: Math.min(leftArg, rightArg),
      bottom: Math.max(rangeOrTop, bottomArg),
      right: Math.max(leftArg, rightArg),
    };
  } else {
    return false;
  }

  // Single cell does not need merging
  if (bounds.top === bounds.bottom && bounds.left === bounds.right) {
    return true;
  }

  // Inspect every cell in the rectangle for an existing merge
  for (let r = bounds.top; r <= bounds.bottom; r++) {
    for (let c = bounds.left; c <= bounds.right; c++) {
      const cell = ws.getCell(r, c);
      if (cell.isMerged) {
        return false;
      }
    }
  }

  try {
    const origMerge = originalMergeMap.get(ws);
    if (origMerge) {
      origMerge(bounds.top, bounds.left, bounds.bottom, bounds.right);
    } else {
      ws.mergeCells(bounds.top, bounds.left, bounds.bottom, bounds.right);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns a finite JS number, defaulting to `0` for `NaN`, `Infinity`, `null`,
 * `undefined`, or non-numeric strings.
 */
export function safeNumber(val: unknown): number {
  if (val === null || val === undefined || val === '') return 0;
  const num = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(num) ? num : 0;
}

/**
 * Strips illegal filesystem filename characters (`/ \ : * ? " < > |`) and
 * ensures the requested extension (default `.xlsx`).
 */
export function safeFilename(name: string, extension = '.xlsx'): string {
  const cleaned = String(name ?? '')
    .replace(/[/\\:*?"<>|\u0000-\u001F]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  const base = cleaned || 'Airavata_Export';
  if (!extension) {
    return base;
  }
  const normalizedExt = extension.startsWith('.') ? extension : `.${extension}`;
  if (base.toLowerCase().endsWith(normalizedExt.toLowerCase())) {
    return base;
  }
  // Remove trailing dot if present
  return `${base.replace(/\.+$/, '')}${normalizedExt}`;
}

export type { ExcelJSType as ExcelJS };
