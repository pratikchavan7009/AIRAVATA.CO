import type ExcelJS from 'exceljs';
import {
  createWorkbook,
  safeAddWorksheet,
  workbookToUint8Array,
} from './excelClient.ts';
import type {
  BOQItem,
  BillingSummary,
  ProjectSettings,
} from '../types/billing.ts';
import {
  BBS_DIAMETERS,
  type BbsDiameter,
  type BbsDocument,
} from '../types/bbs.ts';
import {
  calculateDeductionBreakdown,
  computeBillingSummary,
  getDeductionConfig,
} from './billingCalculator.ts';
import { computeBbsDocument } from './bbsCalculator.ts';
import { compileFormulaToExcel } from './safeFormula.ts';
import { formatDateIN, numberToIndianWords } from './indianWords.ts';

// ============================================================================
// EXECUTIVE PRO DESIGN PALETTE & FORMATS (100% PRINT-SAFE ON PURE WHITE PAPER)
// ============================================================================
const PRO_FONT = 'Calibri';

const FMT_QTY = '#,##0.00';
const FMT_MT = '#,##0.000';
const FMT_INT = '#,##0';
const FMT_INR = '₹ #,##0.00';

const COLORS = {
  deepNavy: 'FF0F294A',
  slateNavy: 'FF1E3A5F',
  steelBlue: 'FF334155',
  accentBlue: 'FF2563EB',
  white: 'FFFFFFFF',
  zebraGray: 'FFF8FAFC',
  metaBg: 'FFF8FAFC',
  groupBg: 'FFE2E8F0',
  iceBlue: 'FFEFF6FF',
  mintEmerald: 'FFECFDF5',
  deepGreen: 'FF065F46',
  inkDark: 'FF0F172A',
  inkMuted: 'FF475569',
  borderLight: 'FFCBD5E1',
};

const TAB_COLORS = {
  taxInvoice: 'FF059669', // Emerald
  proforma: 'FF0D9488', // Teal
  abstract: 'FF1E3A8A', // Navy
  cumulative: 'FF4338CA', // Indigo
  measurement: 'FF2563EB', // Slate Blue
  bbs: 'FFD97706', // Amber
};

const FILL_DEEP_NAVY: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.deepNavy },
};
const FILL_SLATE_NAVY: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.slateNavy },
};
const FILL_STEEL_BLUE: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.steelBlue },
};
const FILL_WHITE: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.white },
};
const FILL_ZEBRA: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.zebraGray },
};
const FILL_GROUP: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.groupBg },
};
const FILL_ICE_BLUE: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.iceBlue },
};
const FILL_MINT: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: COLORS.mintEmerald },
};
const FILL_DED_AMBER: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFFBEB' },
};
const FILL_DED_ROSE: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFFFF1F2' },
};

const BORDER_INNER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.borderLight } },
  left: { style: 'thin', color: { argb: COLORS.borderLight } },
  bottom: { style: 'thin', color: { argb: COLORS.borderLight } },
  right: { style: 'thin', color: { argb: COLORS.borderLight } },
};

const BORDER_TITLE: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: COLORS.deepNavy } },
  left: { style: 'medium', color: { argb: COLORS.deepNavy } },
  right: { style: 'medium', color: { argb: COLORS.deepNavy } },
  bottom: { style: 'medium', color: { argb: COLORS.accentBlue } },
};

const BORDER_SUBTOTAL: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: COLORS.slateNavy } },
  left: { style: 'thin', color: { argb: COLORS.borderLight } },
  bottom: { style: 'thin', color: { argb: COLORS.slateNavy } },
  right: { style: 'thin', color: { argb: COLORS.borderLight } },
};

const BORDER_GRAND: Partial<ExcelJS.Borders> = {
  top: { style: 'medium', color: { argb: COLORS.deepNavy } },
  left: { style: 'thin', color: { argb: COLORS.borderLight } },
  bottom: { style: 'double', color: { argb: COLORS.deepGreen } },
  right: { style: 'thin', color: { argb: COLORS.borderLight } },
};

const DIA_COL_LETTERS: Record<BbsDiameter, string> = {
  8: 'U',
  10: 'V',
  12: 'W',
  16: 'X',
  20: 'Y',
  25: 'Z',
  32: 'AA',
};

function styleRowPro(
  ws: ExcelJS.Worksheet,
  rowNum: number,
  maxCol: number,
  opts: {
    bold?: boolean;
    fill?: ExcelJS.Fill;
    border?: Partial<ExcelJS.Borders>;
    fontColor?: string;
    fontSize?: number;
    frameOuterNavy?: boolean;
  } = {}
) {
  const row = ws.getRow(rowNum);
  for (let c = 1; c <= maxCol; c++) {
    const cell = row.getCell(c);
    if (opts.fill) cell.fill = opts.fill;
    if (opts.border) {
      const b: Partial<ExcelJS.Borders> = { ...opts.border };
      if (opts.frameOuterNavy) {
        if (c === 1) b.left = { style: 'medium', color: { argb: COLORS.deepNavy } };
        if (c === maxCol) b.right = { style: 'medium', color: { argb: COLORS.deepNavy } };
      }
      cell.border = b;
    }
    cell.font = {
      name: PRO_FONT,
      size: opts.fontSize ?? 10,
      bold: opts.bold ?? false,
      color: { argb: opts.fontColor ?? COLORS.inkDark },
    };
  }
}

function estimateRowHeightPro(
  texts: string[],
  widths: number[],
  minHeight = 23
): number {
  let maxLines = 1;
  texts.forEach((t, i) => {
    if (!t) return;
    const colW = Math.max(8, (widths[i] || 15) - 2);
    const lines = t
      .split('\n')
      .reduce((acc, seg) => acc + Math.max(1, Math.ceil(seg.length / colW)), 0);
    if (lines > maxLines) maxLines = lines;
  });
  return Math.max(minHeight, maxLines * 15 + 8);
}

function colLetter(colIdx: number): string {
  let n = colIdx;
  let s = '';
  while (n > 0) {
    const mod = (n - 1) % 26;
    s = String.fromCharCode(65 + mod) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Clean bordered 4-column Sign-Off block at the bottom of Measurement,
 * Cumulative, Abstract, and BBS tabs.
 */
function appendProSignOffBlock(
  ws: ExcelJS.Worksheet,
  startRow: number,
  maxCol: number
): void {
  const roles = [
    'Prepared By (Contractor)',
    'Checked By (Site Engineer)',
    'Verified By (Billing / QS)',
    'Approved By (Client)',
  ];

  // Partition 1..maxCol cleanly into 4 contiguous spans
  const baseSpan = Math.floor(maxCol / 4);
  const rem = maxCol % 4;
  const spans: Array<[number, number]> = [];
  let cursor = 1;
  for (let i = 0; i < 4; i++) {
    const size = baseSpan + (i < rem ? 1 : 0);
    spans.push([cursor, cursor + size - 1]);
    cursor += size;
  }

  const labelRow = startRow;
  const spaceStart = startRow + 1;
  const spaceEnd = startRow + 3;

  spans.forEach(([c1, c2], idx) => {
    const l1 = colLetter(c1);
    const l2 = colLetter(c2);
    ws.mergeCells(`${l1}${labelRow}:${l2}${labelRow}`);
    ws.mergeCells(`${l1}${spaceStart}:${l2}${spaceEnd}`);

    const hdrCell = ws.getCell(`${l1}${labelRow}`);
    hdrCell.value = roles[idx];
    hdrCell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    hdrCell.font = {
      name: PRO_FONT,
      size: 9.5,
      bold: true,
      color: { argb: COLORS.deepNavy },
    };
    hdrCell.fill = FILL_ICE_BLUE;

    const sigCell = ws.getCell(`${l1}${spaceStart}`);
    sigCell.value = 'Signature & Date';
    sigCell.alignment = { horizontal: 'center', vertical: 'bottom' };
    sigCell.font = {
      name: PRO_FONT,
      size: 8.5,
      italic: true,
      color: { argb: COLORS.inkMuted },
    };
    sigCell.fill = FILL_WHITE;
  });

  // Apply crisp outer borders to each sign-off box
  for (let r = labelRow; r <= spaceEnd; r++) {
    for (let c = 1; c <= maxCol; c++) {
      const cell = ws.getRow(r).getCell(c);
      const isBoxStart = spans.some(([s]) => s === c);
      const isBoxEnd = spans.some(([, e]) => e === c);
      cell.border = {
        top:
          r === labelRow
            ? { style: 'medium', color: { argb: COLORS.deepNavy } }
            : r === spaceStart
              ? { style: 'thin', color: { argb: COLORS.borderLight } }
              : undefined,
        bottom:
          r === spaceEnd
            ? { style: 'medium', color: { argb: COLORS.deepNavy } }
            : undefined,
        left: isBoxStart
          ? { style: c === 1 ? 'medium' : 'thin', color: { argb: c === 1 ? COLORS.deepNavy : COLORS.slateNavy } }
          : undefined,
        right: isBoxEnd
          ? { style: c === maxCol ? 'medium' : 'thin', color: { argb: c === maxCol ? COLORS.deepNavy : COLORS.slateNavy } }
          : undefined,
      };
    }
  }

  ws.getRow(labelRow).height = 22;
  ws.getRow(spaceStart).height = 16;
  ws.getRow(spaceStart + 1).height = 16;
  ws.getRow(spaceEnd).height = 18;
}

interface ProSheetTracking {
  measNetCells: string[];
  measPrevCells: string[];
  cumlRows: number[];
  absRows: number[];
}

// ============================================================================
// 1. PRO MEASUREMENT SHEET
// ============================================================================
function buildProMeasurementSheet(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: ProSheetTracking
) {
  const ws = safeAddWorksheet(wb, 'MEASUREMENT SHEET', {
    properties: { tabColor: { argb: TAB_COLORS.measurement } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 7 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '7:7',
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const widths = [9, 40, 22, 15, 9, 12, 14, 12, 15, 15, 16];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:K1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'MEASUREMENT SHEET';
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  styleRowPro(ws, 1, 11, {
    bold: true,
    fill: FILL_DEEP_NAVY,
    border: BORDER_TITLE,
    fontColor: COLORS.white,
    fontSize: 15,
  });
  ws.getRow(1).height = 34;

  const metaRows: Array<[string, string, string, string]> = [
    ['Company Name:', settings.buyerName, 'WO No:', settings.woNo],
    ['Contractor:', settings.contractorName, 'RA Bill No:', settings.raBillNo],
    [
      'Project / Plant:',
      `${settings.projectName} (${settings.plantName})`,
      'Bill Date:',
      formatDateIN(settings.invoiceDate),
    ],
    [
      'Work Description:',
      settings.workDescription,
      'Payment Terms:',
      settings.paymentTerms,
    ],
  ];

  metaRows.forEach(([l1, v1, l2, v2], idx) => {
    const r = 2 + idx;
    ws.mergeCells(`A${r}:B${r}`);
    ws.mergeCells(`C${r}:G${r}`);
    ws.mergeCells(`H${r}:I${r}`);
    ws.mergeCells(`J${r}:K${r}`);

    ws.getCell(`A${r}`).value = l1;
    ws.getCell(`C${r}`).value = v1;
    ws.getCell(`H${r}`).value = l2;
    ws.getCell(`J${r}`).value = v2;

    styleRowPro(ws, r, 11, {
      fill: FILL_ZEBRA,
      border: BORDER_INNER,
      frameOuterNavy: true,
      fontSize: 10,
    });
    for (let c = 1; c <= 11; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.alignment = { vertical: 'middle', wrapText: true };
      if (c === 1 || c === 8) {
        cell.font = { name: PRO_FONT, size: 10, bold: true, color: { argb: COLORS.deepNavy } };
      }
    }
    ws.getRow(r).height = 22;
  });

  ws.getRow(6).height = 10;

  const headerRowNum = 7;
  const headers = [
    'SR.NO.',
    'ITEM DESCRIPTION',
    'LOCATION',
    'TOWER/BLOCK',
    'UNIT',
    'NOS/AREA',
    'HEIGHT/BREADTH',
    'LENGTH',
    'QUANTITY',
    'PREVIOUS QTY',
    'CURRENT BILL QTY',
  ];
  const hRow = ws.getRow(headerRowNum);
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRowPro(ws, headerRowNum, 11, {
    bold: true,
    fill: FILL_SLATE_NAVY,
    border: BORDER_INNER,
    fontColor: COLORS.white,
    fontSize: 10,
    frameOuterNavy: true,
  });
  hRow.height = 30;

  let currentRow = 8;

  summary.items.forEach((item) => {
    const startRow = currentRow;

    item.computedMeasurements.forEach((m, mIdx) => {
      const r = currentRow;
      const row = ws.getRow(r);

      if (mIdx === 0) {
        row.getCell(1).value = item.srNo;
        row.getCell(2).value = item.description;
        row.getCell(5).value = item.unit;
        row.getCell(10).value = item.previousQty;
      }

      row.getCell(3).value = m.location;
      row.getCell(4).value = m.block;
      if (m.nosOrArea !== null) row.getCell(6).value = m.nosOrArea;
      if (m.heightOrBreadth !== null) row.getCell(7).value = m.heightOrBreadth;
      if (m.length !== null) row.getCell(8).value = m.length;

      // IDENTICAL LIVE FORMULAS AS CLASSIC
      if (m.formulaMode === 'BBS_LINK' && m.bbsAbstractRowNum) {
        row.getCell(9).value = {
          formula: `'BBS ABSTRACT'!G${m.bbsAbstractRowNum}`,
          result: m.computedQty,
        };
      } else if (m.formulaMode === 'LBH') {
        row.getCell(9).value = {
          formula: `F${r}*G${r}*H${r}`,
          result: m.computedQty,
        };
      } else if (m.formulaMode === 'LB') {
        row.getCell(9).value = {
          formula: `F${r}*G${r}`,
          result: m.computedQty,
        };
      } else if (m.formulaMode === 'SINGLE') {
        row.getCell(9).value = {
          formula: `F${r}`,
          result: m.computedQty,
        };
      } else {
        row.getCell(9).value = m.computedQty;
      }

      styleRowPro(ws, r, 11, {
        fill: mIdx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE,
        border: BORDER_INNER,
        frameOuterNavy: true,
      });

      row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      row.getCell(3).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      row.getCell(4).alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };

      const qtyFmt = item.isBbsLinked ? FMT_MT : FMT_QTY;
      [6, 7, 8, 9, 10, 11].forEach((colIdx) => {
        const c = row.getCell(colIdx);
        c.numFmt = qtyFmt;
        c.alignment = { horizontal: 'right', vertical: 'middle' };
      });

      row.height = estimateRowHeightPro(
        [mIdx === 0 ? item.description : '', m.location],
        [widths[1], widths[2]],
        23
      );

      currentRow++;
    });

    const endRow = currentRow - 1;
    const sumFmt = item.isBbsLinked ? FMT_MT : FMT_QTY;

    // 1. Total Executed Qty row
    const totRow = currentRow;
    ws.getRow(totRow).getCell(8).value = item.isBbsLinked
      ? 'Total Executed Steel Qty (MT)'
      : 'Total Executed Qty';
    ws.getRow(totRow).getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getRow(totRow).getCell(9).value = {
      formula: `SUM(I${startRow}:I${endRow})`,
      result: item.totalExecutedQty,
    };
    ws.getRow(totRow).getCell(9).numFmt = sumFmt;
    ws.getRow(totRow).getCell(9).alignment = { horizontal: 'right', vertical: 'middle' };
    styleRowPro(ws, totRow, 11, {
      bold: true,
      fill: FILL_ZEBRA,
      border: BORDER_SUBTOTAL,
      fontColor: COLORS.deepNavy,
      frameOuterNavy: true,
    });
    ws.getRow(totRow).height = 23;
    currentRow++;

    // 2. Optional Extra % row (skip if linked to BBS)
    let adjRow = totRow;
    if (!item.isBbsLinked && item.extraPercent && item.extraPercent > 0) {
      adjRow = currentRow;
      ws.getRow(adjRow).getCell(8).value = `Add Extra @ ${item.extraPercent}%`;
      ws.getRow(adjRow).getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
      ws.getRow(adjRow).getCell(9).value = {
        formula: `I${totRow}*(1+${item.extraPercent}/100)`,
        result: item.adjustedExecutedQty,
      };
      ws.getRow(adjRow).getCell(9).numFmt = sumFmt;
      ws.getRow(adjRow).getCell(9).alignment = { horizontal: 'right', vertical: 'middle' };
      styleRowPro(ws, adjRow, 11, {
        bold: true,
        fill: FILL_ZEBRA,
        border: BORDER_SUBTOTAL,
        fontColor: COLORS.deepNavy,
        frameOuterNavy: true,
      });
      ws.getRow(adjRow).height = 23;
      currentRow++;
    }

    // 3. Net Current Bill Qty row
    const netRow = currentRow;
    ws.getRow(netRow).getCell(8).value = item.isBbsLinked
      ? 'Net Current Bill Qty (MT)'
      : 'Net Current Bill Qty';
    ws.getRow(netRow).getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getRow(netRow).getCell(9).value = {
      formula: `I${adjRow}-J${startRow}`,
      result: item.currentQty,
    };
    ws.getRow(netRow).getCell(9).numFmt = sumFmt;
    ws.getRow(netRow).getCell(9).alignment = { horizontal: 'right', vertical: 'middle' };

    ws.getRow(netRow).getCell(10).value = {
      formula: `J${startRow}`,
      result: item.previousQty,
    };
    ws.getRow(netRow).getCell(10).numFmt = sumFmt;
    ws.getRow(netRow).getCell(10).alignment = { horizontal: 'right', vertical: 'middle' };

    ws.getRow(netRow).getCell(11).value = {
      formula: `I${netRow}`,
      result: item.currentQty,
    };
    ws.getRow(netRow).getCell(11).numFmt = sumFmt;
    ws.getRow(netRow).getCell(11).alignment = { horizontal: 'right', vertical: 'middle' };

    styleRowPro(ws, netRow, 11, {
      bold: true,
      fill: FILL_ICE_BLUE,
      border: BORDER_SUBTOTAL,
      fontColor: COLORS.deepNavy,
      frameOuterNavy: true,
    });
    ws.getRow(netRow).height = 24;

    tracking.measNetCells.push(`'MEASUREMENT SHEET'!I${netRow}`);
    tracking.measPrevCells.push(`'MEASUREMENT SHEET'!J${startRow}`);

    currentRow++;
    ws.getRow(currentRow).height = 10;
    currentRow++;
  });

  appendProSignOffBlock(ws, currentRow + 1, 11);
}

// ============================================================================
// 2. PRO CUMULATIVE SHEET
// ============================================================================
function buildProCumulativeSheet(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: ProSheetTracking
) {
  const ws = safeAddWorksheet(wb, 'CUMULATIVE', {
    properties: { tabColor: { argb: TAB_COLORS.cumulative } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 8 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '7:8',
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const widths = [9, 38, 9, 13, 15, 18, 13, 18, 13, 18, 14, 18, 18];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:M1');
  const tCell = ws.getCell('A1');
  tCell.value = 'CUMULATIVE BILLING STATEMENT';
  tCell.alignment = { horizontal: 'center', vertical: 'middle' };
  styleRowPro(ws, 1, 13, {
    bold: true,
    fill: FILL_DEEP_NAVY,
    border: BORDER_TITLE,
    fontColor: COLORS.white,
    fontSize: 15,
  });
  ws.getRow(1).height = 34;

  const meta: Array<[string, string, string, string]> = [
    ['Client / Buyer:', settings.buyerName, 'WO No:', settings.woNo],
    ['Contractor:', settings.contractorName, 'RA Bill No:', settings.raBillNo],
    [
      'Project / Plant:',
      `${settings.projectName} - ${settings.plantName}`,
      'Bill Date:',
      formatDateIN(settings.invoiceDate),
    ],
    [
      'Work Description:',
      settings.workDescription,
      'Invoice No:',
      settings.invoiceNo,
    ],
  ];

  meta.forEach(([l1, v1, l2, v2], idx) => {
    const r = 2 + idx;
    ws.mergeCells(`A${r}:B${r}`);
    ws.mergeCells(`C${r}:I${r}`);
    ws.mergeCells(`J${r}:K${r}`);
    ws.mergeCells(`L${r}:M${r}`);

    ws.getCell(`A${r}`).value = l1;
    ws.getCell(`C${r}`).value = v1;
    ws.getCell(`J${r}`).value = l2;
    ws.getCell(`L${r}`).value = v2;

    styleRowPro(ws, r, 13, {
      fill: FILL_ZEBRA,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    for (let c = 1; c <= 13; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.alignment = { vertical: 'middle', wrapText: true };
      if (c === 1 || c === 10) {
        cell.font = { name: PRO_FONT, size: 10, bold: true, color: { argb: COLORS.deepNavy } };
      }
    }
    ws.getRow(r).height = 22;
  });

  ws.getRow(6).height = 10;

  const gRow = 7;
  const sRow = 8;

  ws.mergeCells(`A${gRow}:A${sRow}`);
  ws.mergeCells(`B${gRow}:B${sRow}`);
  ws.mergeCells(`C${gRow}:C${sRow}`);
  ws.mergeCells(`D${gRow}:F${gRow}`);
  ws.mergeCells(`G${gRow}:H${gRow}`);
  ws.mergeCells(`I${gRow}:J${gRow}`);
  ws.mergeCells(`K${gRow}:L${gRow}`);
  ws.mergeCells(`M${gRow}:M${sRow}`);

  ws.getCell(`A${gRow}`).value = 'SR.NO.';
  ws.getCell(`B${gRow}`).value = 'ITEM DESCRIPTION';
  ws.getCell(`C${gRow}`).value = 'UOM';
  ws.getCell(`D${gRow}`).value = 'WO VALUE';
  ws.getCell(`G${gRow}`).value = 'PREVIOUS CERTIFIED';
  ws.getCell(`I${gRow}`).value = 'THIS BILL CERTIFIED';
  ws.getCell(`K${gRow}`).value = 'CUMULATIVE WORKDONE';
  ws.getCell(`M${gRow}`).value = 'REMARKS';

  const subHeaders: Array<[number, string]> = [
    [4, 'Qty'],
    [5, 'Rate (₹)'],
    [6, 'Amount (₹)'],
    [7, 'Prev Qty'],
    [8, 'Prev Amt (₹)'],
    [9, 'Current Qty'],
    [10, 'Current Amt (₹)'],
    [11, 'Cuml Qty'],
    [12, 'Cuml Amt (₹)'],
  ];
  subHeaders.forEach(([col, text]) => {
    ws.getRow(sRow).getCell(col).value = text;
  });

  [gRow, sRow].forEach((rNum, idx) => {
    styleRowPro(ws, rNum, 13, {
      bold: true,
      fill: idx === 0 ? FILL_SLATE_NAVY : FILL_STEEL_BLUE,
      border: BORDER_INNER,
      fontColor: COLORS.white,
      frameOuterNavy: true,
    });
    for (let c = 1; c <= 13; c++) {
      ws.getRow(rNum).getCell(c).alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      };
    }
    ws.getRow(rNum).height = 24;
  });

  const firstItemRow = 9;
  let currentRow = firstItemRow;

  summary.items.forEach((item, idx) => {
    const r = currentRow;
    const row = ws.getRow(r);
    const measRef = tracking.measNetCells[idx];

    row.getCell(1).value = item.srNo;
    row.getCell(2).value = item.description;
    row.getCell(3).value = item.unit;
    row.getCell(4).value = item.woQty;
    row.getCell(5).value = item.rate;
    row.getCell(6).value = { formula: `D${r}*E${r}`, result: item.woAmount };
    row.getCell(7).value = item.previousQty;
    row.getCell(8).value = { formula: `G${r}*E${r}`, result: item.previousAmount };
    row.getCell(9).value = { formula: measRef, result: item.currentQty };
    row.getCell(10).value = { formula: `I${r}*E${r}`, result: item.currentAmount };
    row.getCell(11).value = { formula: `G${r}+I${r}`, result: item.cumulativeQty };
    row.getCell(12).value = { formula: `H${r}+J${r}`, result: item.cumulativeAmount };
    row.getCell(13).value = item.remarks || '';

    styleRowPro(ws, r, 13, {
      fill: idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(13).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    const qtyFmt = item.isBbsLinked ? FMT_MT : FMT_QTY;
    [4, 7, 9, 11].forEach((c) => {
      row.getCell(c).numFmt = qtyFmt;
      row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    });
    [5, 6, 8, 10, 12].forEach((c) => {
      row.getCell(c).numFmt = FMT_INR;
      row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    });

    row.height = estimateRowHeightPro([item.description], [widths[1]], 23);
    tracking.cumlRows.push(r);
    currentRow++;
  });

  const lastItemRow = currentRow - 1;
  const cgstDec = (Number(settings.cgstPercent) || 0) / 100;
  const sgstDec = (Number(settings.sgstPercent) || 0) / 100;

  const subRow = currentRow;
  ws.getRow(subRow).getCell(2).value = 'Subtotal';
  const sumCols: Array<[string, number, number]> = [
    ['F', 6, summary.woSubtotal],
    ['H', 8, summary.prevSubtotal],
    ['J', 10, summary.currSubtotal],
    ['L', 12, summary.cumlSubtotal],
  ];
  sumCols.forEach(([colLetterStr, colIdx, res]) => {
    const cell = ws.getRow(subRow).getCell(colIdx);
    cell.value =
      lastItemRow >= firstItemRow
        ? { formula: `SUM(${colLetterStr}${firstItemRow}:${colLetterStr}${lastItemRow})`, result: res }
        : 0;
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, subRow, 13, {
    bold: true,
    fill: FILL_ICE_BLUE,
    border: BORDER_SUBTOTAL,
    fontColor: COLORS.deepNavy,
    frameOuterNavy: true,
  });
  ws.getRow(subRow).height = 24;

  const cgstRow = subRow + 1;
  ws.getRow(cgstRow).getCell(2).value = `Add CGST @ ${settings.cgstPercent}%`;
  const cgstRes = [summary.woCgst, summary.prevCgst, summary.currCgst, summary.cumlCgst];
  sumCols.forEach(([colLetterStr, colIdx], i) => {
    const cell = ws.getRow(cgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetterStr}${subRow}*${cgstDec}`, result: cgstRes[i] };
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, cgstRow, 13, {
    bold: true,
    fill: FILL_ZEBRA,
    border: BORDER_INNER,
    frameOuterNavy: true,
  });
  ws.getRow(cgstRow).height = 22;

  const sgstRow = subRow + 2;
  ws.getRow(sgstRow).getCell(2).value = `Add SGST @ ${settings.sgstPercent}%`;
  const sgstRes = [summary.woSgst, summary.prevSgst, summary.currSgst, summary.cumlSgst];
  sumCols.forEach(([colLetterStr, colIdx], i) => {
    const cell = ws.getRow(sgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetterStr}${subRow}*${sgstDec}`, result: sgstRes[i] };
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, sgstRow, 13, {
    bold: true,
    fill: FILL_ZEBRA,
    border: BORDER_INNER,
    frameOuterNavy: true,
  });
  ws.getRow(sgstRow).height = 22;

  const totRow = subRow + 3;
  ws.getRow(totRow).getCell(2).value = 'Total Amount (Incl. GST)';
  const totRes = [summary.woTotal, summary.prevTotal, summary.currTotal, summary.cumlTotal];
  sumCols.forEach(([colLetterStr, colIdx], i) => {
    const cell = ws.getRow(totRow).getCell(colIdx);
    cell.value = {
      formula: `${colLetterStr}${subRow}+${colLetterStr}${cgstRow}+${colLetterStr}${sgstRow}`,
      result: totRes[i],
    };
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, totRow, 13, {
    bold: true,
    fill: summary.deductionsEnabled ? FILL_ICE_BLUE : FILL_MINT,
    border: summary.deductionsEnabled ? BORDER_SUBTOTAL : BORDER_GRAND,
    fontColor: summary.deductionsEnabled ? COLORS.deepNavy : COLORS.deepGreen,
    fontSize: 11,
    frameOuterNavy: true,
  });
  ws.getRow(totRow).height = 26;

  let lastSummaryRow = totRow;
  if (summary.retentionEnabled || summary.tdsEnabled) {
    const retDec = summary.retentionPercent / 100;
    const tdsDec = summary.tdsPercent / 100;
    const retBaseRow = summary.retentionBase === 'GROSS' ? totRow : subRow;
    const dedCols: Array<[string, number, number, number, number]> = [
      ['H', 8, summary.prevRetention, summary.prevTds, summary.prevNetPayable],
      ['J', 10, summary.currRetention, summary.currTds, summary.currNetPayable],
      ['L', 12, summary.cumlRetention, summary.cumlTds, summary.cumlNetPayable],
    ];

    let dedCurRow = totRow + 1;
    let retRow: number | null = null;
    let tdsRow: number | null = null;

    if (summary.retentionEnabled) {
      retRow = dedCurRow;
      ws.getRow(retRow).getCell(2).value = `Less: Retention Money @ ${summary.retentionPercent}%`;
      ws.getRow(retRow).getCell(13).value =
        summary.retentionBase === 'GROSS'
          ? 'On Gross (Incl. GST)'
          : 'On Basic (Excl. GST)';
      dedCols.forEach(([colLetterStr, colIdx, retVal]) => {
        const cell = ws.getRow(retRow!).getCell(colIdx);
        cell.value = { formula: `${colLetterStr}${retBaseRow}*${retDec}`, result: retVal };
        cell.numFmt = FMT_INR;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      });
      styleRowPro(ws, retRow, 13, {
        bold: false,
        fill: FILL_DED_AMBER,
        border: BORDER_INNER,
        fontColor: 'FF92400E',
        frameOuterNavy: true,
      });
      ws.getRow(retRow).height = 22;
      dedCurRow++;
    }

    if (summary.tdsEnabled) {
      tdsRow = dedCurRow;
      ws.getRow(tdsRow).getCell(2).value = `Less: TDS @ ${summary.tdsPercent}% (u/s 393(1) / 194C)`;
      ws.getRow(tdsRow).getCell(13).value = 'On Basic (Excl. GST)';
      dedCols.forEach(([colLetterStr, colIdx, , tdsVal]) => {
        const cell = ws.getRow(tdsRow!).getCell(colIdx);
        cell.value = { formula: `${colLetterStr}${subRow}*${tdsDec}`, result: tdsVal };
        cell.numFmt = FMT_INR;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      });
      styleRowPro(ws, tdsRow, 13, {
        bold: false,
        fill: FILL_DED_ROSE,
        border: BORDER_INNER,
        fontColor: 'FF9F1239',
        frameOuterNavy: true,
      });
      ws.getRow(tdsRow).height = 22;
      dedCurRow++;
    }

    const netDedRow = dedCurRow;
    ws.getRow(netDedRow).getCell(2).value = 'Net Payable Amount (After Deductions)';
    dedCols.forEach(([colLetterStr, colIdx, , , netVal]) => {
      const cell = ws.getRow(netDedRow).getCell(colIdx);
      let netFormula = `${colLetterStr}${totRow}`;
      if (retRow !== null) netFormula += `-${colLetterStr}${retRow}`;
      if (tdsRow !== null) netFormula += `-${colLetterStr}${tdsRow}`;
      cell.value = {
        formula: netFormula,
        result: netVal,
      };
      cell.numFmt = FMT_INR;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    });
    styleRowPro(ws, netDedRow, 13, {
      bold: true,
      fill: FILL_MINT,
      border: BORDER_GRAND,
      fontColor: COLORS.deepGreen,
      fontSize: 11,
      frameOuterNavy: true,
    });
    ws.getRow(netDedRow).height = 26;
    lastSummaryRow = netDedRow;
  }

  appendProSignOffBlock(ws, lastSummaryRow + 2, 13);
}

// ============================================================================
// 3. PRO ABSTRACT SHEET
// ============================================================================
function buildProAbstractSheet(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: ProSheetTracking
) {
  const ws = safeAddWorksheet(wb, 'Abstract', {
    properties: { tabColor: { argb: TAB_COLORS.abstract } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 7 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '7:7',
      margins: {
        left: 0.3,
        right: 0.3,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const widths = [9, 38, 9, 13, 15, 18, 13, 13, 14, 18, 18, 18, 18];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:M1');
  const tCell = ws.getCell('A1');
  tCell.value = 'ABSTRACT OF BILL';
  tCell.alignment = { horizontal: 'center', vertical: 'middle' };
  styleRowPro(ws, 1, 13, {
    bold: true,
    fill: FILL_DEEP_NAVY,
    border: BORDER_TITLE,
    fontColor: COLORS.white,
    fontSize: 15,
  });
  ws.getRow(1).height = 34;

  const meta: Array<[string, string, string, string]> = [
    ['Client:', settings.buyerName, 'WO No:', settings.woNo],
    ['Contractor:', settings.contractorName, 'RA Bill No:', settings.raBillNo],
    [
      'Project / Plant:',
      `${settings.projectName} (${settings.plantName})`,
      'Bill Date:',
      formatDateIN(settings.invoiceDate),
    ],
    [
      'Work Description:',
      settings.workDescription,
      'Invoice No:',
      settings.invoiceNo,
    ],
  ];

  meta.forEach(([l1, v1, l2, v2], idx) => {
    const r = 2 + idx;
    ws.mergeCells(`A${r}:B${r}`);
    ws.mergeCells(`C${r}:I${r}`);
    ws.mergeCells(`J${r}:K${r}`);
    ws.mergeCells(`L${r}:M${r}`);

    ws.getCell(`A${r}`).value = l1;
    ws.getCell(`C${r}`).value = v1;
    ws.getCell(`J${r}`).value = l2;
    ws.getCell(`L${r}`).value = v2;

    styleRowPro(ws, r, 13, {
      fill: FILL_ZEBRA,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    for (let c = 1; c <= 13; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.alignment = { vertical: 'middle', wrapText: true };
      if (c === 1 || c === 10) {
        cell.font = { name: PRO_FONT, size: 10, bold: true, color: { argb: COLORS.deepNavy } };
      }
    }
    ws.getRow(r).height = 22;
  });

  ws.getRow(6).height = 10;

  const hRowNum = 7;
  const headers = [
    'SR.NO.',
    'ITEM DESCRIPTION',
    'UOM',
    'WO QTY',
    'RATE (₹)',
    'Work Order Amount (₹)',
    'Previous Qty',
    'Current Qty',
    'Cumulative Qty',
    'Previous Amount (₹)',
    'Current Amount (₹)',
    'Cuml. Amount (₹)',
    'REMARKS',
  ];
  const hRow = ws.getRow(hRowNum);
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRowPro(ws, hRowNum, 13, {
    bold: true,
    fill: FILL_SLATE_NAVY,
    border: BORDER_INNER,
    fontColor: COLORS.white,
    frameOuterNavy: true,
  });
  hRow.height = 30;

  const firstItemRow = 8;
  let currentRow = firstItemRow;

  summary.items.forEach((item, idx) => {
    const r = currentRow;
    const c = tracking.cumlRows[idx];
    const measRef = tracking.measNetCells[idx];
    const row = ws.getRow(r);

    // IDENTICAL LIVE FORMULAS AS CLASSIC
    row.getCell(1).value = { formula: `CUMULATIVE!A${c}`, result: item.srNo };
    row.getCell(2).value = { formula: `CUMULATIVE!B${c}`, result: item.description };
    row.getCell(3).value = { formula: `CUMULATIVE!C${c}`, result: item.unit };
    row.getCell(4).value = { formula: `CUMULATIVE!D${c}`, result: item.woQty };
    row.getCell(5).value = { formula: `CUMULATIVE!E${c}`, result: item.rate };
    row.getCell(6).value = { formula: `D${r}*E${r}`, result: item.woAmount };
    row.getCell(7).value = { formula: `CUMULATIVE!G${c}`, result: item.previousQty };
    row.getCell(8).value = { formula: measRef, result: item.currentQty };
    row.getCell(9).value = { formula: `G${r}+H${r}`, result: item.cumulativeQty };
    row.getCell(10).value = { formula: `G${r}*E${r}`, result: item.previousAmount };
    row.getCell(11).value = { formula: `H${r}*E${r}`, result: item.currentAmount };
    row.getCell(12).value = { formula: `J${r}+K${r}`, result: item.cumulativeAmount };
    row.getCell(13).value = { formula: `CUMULATIVE!M${c}`, result: item.remarks || '' };

    styleRowPro(ws, r, 13, {
      fill: idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(13).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };

    const qtyFmt = item.isBbsLinked ? FMT_MT : FMT_QTY;
    [4, 7, 8, 9].forEach((col) => {
      row.getCell(col).numFmt = qtyFmt;
      row.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' };
    });
    [5, 6, 10, 11, 12].forEach((col) => {
      row.getCell(col).numFmt = FMT_INR;
      row.getCell(col).alignment = { horizontal: 'right', vertical: 'middle' };
    });

    row.height = estimateRowHeightPro([item.description], [widths[1]], 23);
    tracking.absRows.push(r);
    currentRow++;
  });

  const lastItemRow = currentRow - 1;
  const cgstDec = (Number(settings.cgstPercent) || 0) / 100;
  const sgstDec = (Number(settings.sgstPercent) || 0) / 100;

  const amtCols: Array<[string, number, number]> = [
    ['F', 6, summary.woSubtotal],
    ['J', 10, summary.prevSubtotal],
    ['K', 11, summary.currSubtotal],
    ['L', 12, summary.cumlSubtotal],
  ];

  const totAmtRow = currentRow;
  ws.getRow(totAmtRow).getCell(2).value = 'TOTAL OF AMOUNT';
  amtCols.forEach(([colLetterStr, colIdx, res]) => {
    const cell = ws.getRow(totAmtRow).getCell(colIdx);
    cell.value =
      lastItemRow >= firstItemRow
        ? { formula: `SUM(${colLetterStr}${firstItemRow}:${colLetterStr}${lastItemRow})`, result: res }
        : 0;
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, totAmtRow, 13, {
    bold: true,
    fill: FILL_ICE_BLUE,
    border: BORDER_SUBTOTAL,
    fontColor: COLORS.deepNavy,
    frameOuterNavy: true,
  });
  ws.getRow(totAmtRow).height = 24;

  const cgstRow = totAmtRow + 1;
  ws.getRow(cgstRow).getCell(2).value = `CGST ${settings.cgstPercent}%`;
  const cgstRes = [summary.woCgst, summary.prevCgst, summary.currCgst, summary.cumlCgst];
  amtCols.forEach(([colLetterStr, colIdx], i) => {
    const cell = ws.getRow(cgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetterStr}${totAmtRow}*${cgstDec}`, result: cgstRes[i] };
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, cgstRow, 13, {
    bold: true,
    fill: FILL_ZEBRA,
    border: BORDER_INNER,
    frameOuterNavy: true,
  });
  ws.getRow(cgstRow).height = 22;

  const sgstRow = totAmtRow + 2;
  ws.getRow(sgstRow).getCell(2).value = `SGST ${settings.sgstPercent}%`;
  const sgstRes = [summary.woSgst, summary.prevSgst, summary.currSgst, summary.cumlSgst];
  amtCols.forEach(([colLetterStr, colIdx], i) => {
    const cell = ws.getRow(sgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetterStr}${totAmtRow}*${sgstDec}`, result: sgstRes[i] };
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, sgstRow, 13, {
    bold: true,
    fill: FILL_ZEBRA,
    border: BORDER_INNER,
    frameOuterNavy: true,
  });
  ws.getRow(sgstRow).height = 22;

  const grandRow = totAmtRow + 3;
  ws.getRow(grandRow).getCell(2).value = 'TOTAL AMOUNT';
  const totRes = [summary.woTotal, summary.prevTotal, summary.currTotal, summary.cumlTotal];
  amtCols.forEach(([colLetterStr, colIdx], i) => {
    const cell = ws.getRow(grandRow).getCell(colIdx);
    cell.value = {
      formula: `${colLetterStr}${totAmtRow}+${colLetterStr}${cgstRow}+${colLetterStr}${sgstRow}`,
      result: totRes[i],
    };
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, grandRow, 13, {
    bold: true,
    fill: FILL_ICE_BLUE,
    border: BORDER_SUBTOTAL,
    fontColor: COLORS.deepNavy,
    frameOuterNavy: true,
  });
  ws.getRow(grandRow).height = 24;

  const netPayRow = totAmtRow + 4;
  ws.getRow(netPayRow).getCell(2).value = 'NET PAYABLE AMOUNT';
  const netCell = ws.getRow(netPayRow).getCell(11);
  netCell.value = { formula: `K${grandRow}`, result: summary.currTotal };
  netCell.numFmt = FMT_INR;
  netCell.alignment = { horizontal: 'right', vertical: 'middle' };
  styleRowPro(ws, netPayRow, 13, {
    bold: true,
    fill: FILL_MINT,
    border: BORDER_GRAND,
    fontColor: COLORS.deepGreen,
    fontSize: 11,
    frameOuterNavy: true,
  });
  ws.getRow(netPayRow).height = 26;

  appendProSignOffBlock(ws, netPayRow + 2, 13);
}

// ============================================================================
// 4. PRO TAX INVOICE / PROFORMA TAX INVOICE (A4 PORTRAIT, FIT WIDTH=1)
// ============================================================================
function buildProTaxInvoiceSheet(
  wb: ExcelJS.Workbook,
  sheetName: 'Tax Invoice' | 'PROFORMA TAX INVOICE',
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: ProSheetTracking,
  showZeroQtyItems: boolean
) {
  const ws = safeAddWorksheet(wb, sheetName, {
    properties: {
      tabColor: {
        argb:
          sheetName === 'Tax Invoice' ? TAB_COLORS.taxInvoice : TAB_COLORS.proforma,
      },
    },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 9 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'portrait',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '9:9',
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const widths = [7, 36, 12, 8, 12, 14, 17, 17, 10, 15, 10, 15];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:L1');
  const titleCell = ws.getCell('A1');
  titleCell.value = sheetName.toUpperCase();
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  styleRowPro(ws, 1, 12, {
    bold: true,
    fill: FILL_DEEP_NAVY,
    border: BORDER_TITLE,
    fontColor: COLORS.white,
    fontSize: 15,
  });
  ws.getRow(1).height = 36;

  ws.mergeCells('A2:F4');
  ws.getCell('A2').value =
    `${settings.contractorName}\n${settings.contractorAddress}\nGSTIN: ${settings.contractorGstin}  |  PAN: ${settings.contractorPan}`;
  ws.getCell('A2').alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  ws.mergeCells('G2:I2');
  ws.mergeCells('J2:L2');
  ws.getCell('G2').value = 'Invoice No:';
  ws.getCell('J2').value = settings.invoiceNo;

  ws.mergeCells('G3:I3');
  ws.mergeCells('J3:L3');
  ws.getCell('G3').value = 'Invoice Date:';
  ws.getCell('J3').value = formatDateIN(settings.invoiceDate);

  ws.mergeCells('G4:I4');
  ws.mergeCells('J4:L4');
  ws.getCell('G4').value = 'RA Bill No / Terms:';
  ws.getCell('J4').value = `${settings.raBillNo} (${settings.paymentTerms})`;

  ws.mergeCells('A5:F7');
  ws.getCell('A5').value =
    `Buyer (Bill To):\n${settings.buyerName}\n${settings.buyerAddress}\nState: ${settings.buyerState} (Code: ${settings.buyerStateCode})  |  GSTIN: ${settings.buyerGstin}`;
  ws.getCell('A5').alignment = { vertical: 'top', horizontal: 'left', wrapText: true };

  ws.mergeCells('G5:I5');
  ws.mergeCells('J5:L5');
  ws.getCell('G5').value = 'WO No:';
  ws.getCell('J5').value = settings.woNo;

  ws.mergeCells('G6:I6');
  ws.mergeCells('J6:L6');
  ws.getCell('G6').value = 'Plant / Project:';
  ws.getCell('J6').value = `${settings.plantName} / ${settings.projectName}`;

  ws.mergeCells('G7:I7');
  ws.mergeCells('J7:L7');
  ws.getCell('G7').value = 'Work Description:';
  ws.getCell('J7').value = settings.workDescription;

  for (let r = 2; r <= 7; r++) {
    styleRowPro(ws, r, 12, {
      fill: FILL_ZEBRA,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    for (let c = 1; c <= 12; c++) {
      const cell = ws.getRow(r).getCell(c);
      if (c === 7 || (r === 2 && c === 1)) {
        cell.font = { name: PRO_FONT, size: 10, bold: true, color: { argb: COLORS.deepNavy } };
      }
      if (c >= 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    }
    ws.getRow(r).height = r === 2 || r === 5 ? 28 : 22;
  }

  ws.getRow(8).height = 10;

  const hRowNum = 9;
  const headers = [
    'Sr.No.',
    'Description of Service/Goods',
    'SAC/HSN Code',
    'UOM',
    'Qty',
    'Rate (₹)',
    'Total Value (₹)',
    'Taxable Value (₹)',
    'CGST Rate',
    'CGST Amt (₹)',
    'SGST Rate',
    'SGST Amt (₹)',
  ];
  const hRow = ws.getRow(hRowNum);
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRowPro(ws, hRowNum, 12, {
    bold: true,
    fill: FILL_SLATE_NAVY,
    border: BORDER_INNER,
    fontColor: COLORS.white,
    frameOuterNavy: true,
  });
  hRow.height = 30;

  const cgstDec = (Number(settings.cgstPercent) || 0) / 100;
  const sgstDec = (Number(settings.sgstPercent) || 0) / 100;
  const pctFmt =
    Number.isInteger(settings.cgstPercent) && Number.isInteger(settings.sgstPercent)
      ? '0%'
      : '0.00%';

  const filteredEntries = summary.items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => showZeroQtyItems || item.currentQty > 0);

  const firstInvRow = 10;
  let currentRow = firstInvRow;

  let invTaxableTotal = 0;
  let invCgstTotal = 0;
  let invSgstTotal = 0;

  filteredEntries.forEach(({ item, idx }, seqIdx) => {
    const r = currentRow;
    const row = ws.getRow(r);
    const measRef = tracking.measNetCells[idx];
    const absRow = tracking.absRows[idx];

    const taxable = item.currentQty * item.rate;
    const cgstAmt = taxable * cgstDec;
    const sgstAmt = taxable * sgstDec;

    invTaxableTotal += taxable;
    invCgstTotal += cgstAmt;
    invSgstTotal += sgstAmt;

    // IDENTICAL LIVE FORMULAS AS CLASSIC
    row.getCell(1).value = seqIdx + 1;
    row.getCell(2).value = { formula: `Abstract!B${absRow}`, result: item.description };
    row.getCell(3).value = item.sacCode || settings.defaultSacCode;
    row.getCell(4).value = { formula: `Abstract!C${absRow}`, result: item.unit };
    row.getCell(5).value = { formula: measRef, result: item.currentQty };
    row.getCell(6).value = { formula: `Abstract!E${absRow}`, result: item.rate };
    row.getCell(7).value = { formula: `E${r}*F${r}`, result: taxable };
    row.getCell(8).value = { formula: `G${r}`, result: taxable };
    row.getCell(9).value = cgstDec;
    row.getCell(10).value = { formula: `H${r}*I${r}`, result: cgstAmt };
    row.getCell(11).value = sgstDec;
    row.getCell(12).value = { formula: `H${r}*K${r}`, result: sgstAmt };

    styleRowPro(ws, r, 12, {
      fill: seqIdx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(2).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };

    row.getCell(5).numFmt = item.isBbsLinked ? FMT_MT : FMT_QTY;
    row.getCell(5).alignment = { horizontal: 'right', vertical: 'middle' };

    [6, 7, 8, 10, 12].forEach((c) => {
      row.getCell(c).numFmt = FMT_INR;
      row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    });

    [9, 11].forEach((c) => {
      row.getCell(c).numFmt = pctFmt;
      row.getCell(c).alignment = { horizontal: 'center', vertical: 'middle' };
    });

    row.height = estimateRowHeightPro([item.description], [widths[1]], 23);
    currentRow++;
  });

  const lastInvRow = currentRow - 1;
  const invTotRow = currentRow;

  ws.getRow(invTotRow).getCell(2).value = 'Total';
  const invSumCols: Array<[string, number, number]> = [
    ['G', 7, invTaxableTotal],
    ['H', 8, invTaxableTotal],
    ['J', 10, invCgstTotal],
    ['L', 12, invSgstTotal],
  ];
  invSumCols.forEach(([colLetterStr, colIdx, res]) => {
    const cell = ws.getRow(invTotRow).getCell(colIdx);
    cell.value =
      lastInvRow >= firstInvRow
        ? { formula: `SUM(${colLetterStr}${firstInvRow}:${colLetterStr}${lastInvRow})`, result: res }
        : 0;
    cell.numFmt = FMT_INR;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(ws, invTotRow, 12, {
    bold: true,
    fill: FILL_ICE_BLUE,
    border: BORDER_SUBTOTAL,
    fontColor: COLORS.deepNavy,
    frameOuterNavy: true,
  });
  ws.getRow(invTotRow).height = 24;

  const grandTotal = invTaxableTotal + invCgstTotal + invSgstTotal;
  const dedCfg = getDeductionConfig(settings);

  const figRow = invTotRow + 1;
  ws.mergeCells(`A${figRow}:I${figRow}`);
  ws.mergeCells(`J${figRow}:L${figRow}`);
  ws.getCell(`A${figRow}`).value = 'Total Invoice Value (In Figure)';
  ws.getCell(`A${figRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(`J${figRow}`).value = {
    formula: `H${invTotRow}+J${invTotRow}+L${invTotRow}`,
    result: grandTotal,
  };
  ws.getCell(`J${figRow}`).numFmt = FMT_INR;
  ws.getCell(`J${figRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
  styleRowPro(ws, figRow, 12, {
    bold: true,
    fill: dedCfg.enabled ? FILL_ICE_BLUE : FILL_MINT,
    border: dedCfg.enabled ? BORDER_SUBTOTAL : BORDER_GRAND,
    fontColor: dedCfg.enabled ? COLORS.deepNavy : COLORS.deepGreen,
    fontSize: 11.5,
    frameOuterNavy: true,
  });
  ws.getRow(figRow).height = 27;

  const wordsRow = invTotRow + 2;
  ws.mergeCells(`A${wordsRow}:C${wordsRow}`);
  ws.mergeCells(`D${wordsRow}:L${wordsRow}`);
  ws.getCell(`A${wordsRow}`).value = 'Total Invoice Value (In Words)';
  ws.getCell(`D${wordsRow}`).value = numberToIndianWords(grandTotal);
  ws.getCell(`A${wordsRow}`).alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getCell(`D${wordsRow}`).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
  styleRowPro(ws, wordsRow, 12, {
    bold: true,
    fill: FILL_ZEBRA,
    border: BORDER_SUBTOTAL,
    fontColor: COLORS.deepNavy,
    frameOuterNavy: true,
  });
  ws.getRow(wordsRow).height = 26;

  let lastSummaryRow = wordsRow;
  if (dedCfg.enableRetention || dedCfg.enableTds) {
    const invDed = calculateDeductionBreakdown(invTaxableTotal, grandTotal, dedCfg);
    const retDec = dedCfg.retentionPercent / 100;
    const tdsDec = dedCfg.tdsPercent / 100;
    const retBaseFormula =
      dedCfg.retentionBase === 'GROSS'
        ? `J${figRow}*${retDec}`
        : `H${invTotRow}*${retDec}`;

    const dedHdrRow = wordsRow + 1;
    ws.mergeCells(`A${dedHdrRow}:L${dedHdrRow}`);
    ws.getCell(`A${dedHdrRow}`).value = 'DEDUCTIONS & NET PAYABLE';
    ws.getCell(`A${dedHdrRow}`).alignment = { horizontal: 'left', vertical: 'middle' };
    styleRowPro(ws, dedHdrRow, 12, {
      bold: true,
      fill: FILL_SLATE_NAVY,
      border: BORDER_INNER,
      fontColor: COLORS.white,
      fontSize: 10,
      frameOuterNavy: true,
    });
    ws.getRow(dedHdrRow).height = 22;

    let dedCurRow = dedHdrRow + 1;
    let retRow: number | null = null;
    let tdsRow: number | null = null;

    if (dedCfg.enableRetention) {
      retRow = dedCurRow;
      ws.mergeCells(`A${retRow}:I${retRow}`);
      ws.mergeCells(`J${retRow}:L${retRow}`);
      ws.getCell(`A${retRow}`).value = `Less: Retention Money @ ${dedCfg.retentionPercent}% (${
        dedCfg.retentionBase === 'GROSS' ? 'on Gross Incl. GST' : 'on Basic Excl. GST'
      })`;
      ws.getCell(`A${retRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
      ws.getCell(`J${retRow}`).value = {
        formula: retBaseFormula,
        result: invDed.retentionAmount,
      };
      ws.getCell(`J${retRow}`).numFmt = FMT_INR;
      ws.getCell(`J${retRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
      styleRowPro(ws, retRow, 12, {
        bold: false,
        fill: FILL_DED_AMBER,
        border: BORDER_INNER,
        fontColor: 'FF92400E',
        frameOuterNavy: true,
      });
      ws.getRow(retRow).height = 22;
      dedCurRow++;
    }

    if (dedCfg.enableTds) {
      tdsRow = dedCurRow;
      ws.mergeCells(`A${tdsRow}:I${tdsRow}`);
      ws.mergeCells(`J${tdsRow}:L${tdsRow}`);
      ws.getCell(`A${tdsRow}`).value = `Less: TDS @ ${dedCfg.tdsPercent}% (u/s 393(1) / 194C)`;
      ws.getCell(`A${tdsRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
      ws.getCell(`J${tdsRow}`).value = {
        formula: `H${invTotRow}*${tdsDec}`,
        result: invDed.tdsAmount,
      };
      ws.getCell(`J${tdsRow}`).numFmt = FMT_INR;
      ws.getCell(`J${tdsRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
      styleRowPro(ws, tdsRow, 12, {
        bold: false,
        fill: FILL_DED_ROSE,
        border: BORDER_INNER,
        fontColor: 'FF9F1239',
        frameOuterNavy: true,
      });
      ws.getRow(tdsRow).height = 22;
      dedCurRow++;
    }

    const netRow = dedCurRow;
    let netFormula = `J${figRow}`;
    if (retRow !== null) netFormula += `-J${retRow}`;
    if (tdsRow !== null) netFormula += `-J${tdsRow}`;

    ws.mergeCells(`A${netRow}:I${netRow}`);
    ws.mergeCells(`J${netRow}:L${netRow}`);
    ws.getCell(`A${netRow}`).value = 'Net Payable Amount (After Deductions)';
    ws.getCell(`A${netRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getCell(`J${netRow}`).value = {
      formula: netFormula,
      result: invDed.netPayableAfterDeductions,
    };
    ws.getCell(`J${netRow}`).numFmt = FMT_INR;
    ws.getCell(`J${netRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
    styleRowPro(ws, netRow, 12, {
      bold: true,
      fill: FILL_MINT,
      border: BORDER_GRAND,
      fontColor: COLORS.deepGreen,
      fontSize: 11.5,
      frameOuterNavy: true,
    });
    ws.getRow(netRow).height = 27;

    const netWordsRow = netRow + 1;
    ws.mergeCells(`A${netWordsRow}:C${netWordsRow}`);
    ws.mergeCells(`D${netWordsRow}:L${netWordsRow}`);
    ws.getCell(`A${netWordsRow}`).value = 'Net Payable Amount (In Words)';
    ws.getCell(`D${netWordsRow}`).value = numberToIndianWords(
      invDed.netPayableAfterDeductions
    );
    ws.getCell(`A${netWordsRow}`).alignment = { horizontal: 'left', vertical: 'middle' };
    ws.getCell(`D${netWordsRow}`).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };
    styleRowPro(ws, netWordsRow, 12, {
      bold: true,
      fill: FILL_ZEBRA,
      border: BORDER_SUBTOTAL,
      fontColor: COLORS.deepGreen,
      frameOuterNavy: true,
    });
    ws.getRow(netWordsRow).height = 26;

    lastSummaryRow = netWordsRow;
  }

  // Authorised Signatory Framed Block
  const sigStart = lastSummaryRow + 2;
  const sigEnd = sigStart + 3;
  ws.mergeCells(`I${sigStart}:L${sigStart}`);
  ws.mergeCells(`I${sigStart + 1}:L${sigEnd - 1}`);
  ws.mergeCells(`I${sigEnd}:L${sigEnd}`);

  ws.getCell(`I${sigStart}`).value = settings.signatory;
  ws.getCell(`I${sigStart}`).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(`I${sigStart}`).font = {
    name: PRO_FONT,
    size: 11,
    bold: true,
    color: { argb: COLORS.deepNavy },
  };
  ws.getCell(`I${sigStart}`).fill = FILL_ICE_BLUE;

  ws.getCell(`I${sigEnd}`).value = 'Authorised Signatory';
  ws.getCell(`I${sigEnd}`).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell(`I${sigEnd}`).font = {
    name: PRO_FONT,
    size: 10,
    bold: true,
    color: { argb: COLORS.inkDark },
  };
  ws.getCell(`I${sigEnd}`).fill = FILL_ZEBRA;

  for (let r = sigStart; r <= sigEnd; r++) {
    for (let c = 9; c <= 12; c++) {
      ws.getRow(r).getCell(c).border = {
        top: r === sigStart ? { style: 'medium', color: { argb: COLORS.deepNavy } } : r === sigEnd ? { style: 'thin', color: { argb: COLORS.borderLight } } : undefined,
        bottom: r === sigEnd ? { style: 'medium', color: { argb: COLORS.deepNavy } } : undefined,
        left: c === 9 ? { style: 'medium', color: { argb: COLORS.deepNavy } } : undefined,
        right: c === 12 ? { style: 'medium', color: { argb: COLORS.deepNavy } } : undefined,
      };
    }
  }
  ws.getRow(sigStart).height = 22;
  ws.getRow(sigStart + 1).height = 18;
  ws.getRow(sigStart + 2).height = 18;
  ws.getRow(sigEnd).height = 20;
}

// ============================================================================
// 5. PRO BBS ABSTRACT & BBS SHEET (FIXED ROW COORDINATES IDENTICAL TO CLASSIC)
// ============================================================================
function appendProBbsSheetsToWorkbook(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  bbs: BbsDocument,
  syncedFlatRate?: number
): void {
  const computed = computeBbsDocument(bbs, syncedFlatRate);

  const absWs = safeAddWorksheet(wb, 'BBS ABSTRACT', {
    properties: { tabColor: { argb: TAB_COLORS.bbs } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 7 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '7:7',
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.45,
        bottom: 0.45,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  const sheetWs = safeAddWorksheet(wb, 'BBS SHEET', {
    properties: { tabColor: { argb: TAB_COLORS.bbs } },
    views: [{ showGridLines: false, state: 'frozen', ySplit: 7 }],
    pageSetup: {
      paperSize: 9,
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: '7:7',
      margins: {
        left: 0.25,
        right: 0.25,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2,
      },
    },
  });

  // --- POPULATE BBS SHEET ---
  const sheetWidths = [
    7, 11, 30, 14, 9, 9, 10, 10, 10, 10,
    9, 9, 9, 9, 8, 8, 9, 7,
    13, 13,
    11, 11, 11, 11, 11, 11, 11,
  ];
  sheetWs.columns = sheetWidths.map((w) => ({ width: w }));

  sheetWs.mergeCells('A1:AA1');
  const titleCell = sheetWs.getCell('A1');
  titleCell.value = 'BAR BENDING SCHEDULE (BBS SHEET)';
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  styleRowPro(sheetWs, 1, 27, {
    bold: true,
    fill: FILL_DEEP_NAVY,
    border: BORDER_TITLE,
    fontColor: COLORS.white,
    fontSize: 15,
  });
  sheetWs.getRow(1).height = 34;

  const bbsMeta: Array<[string, string, string, string]> = [
    ['Company / Client:', settings.buyerName, 'WO No:', settings.woNo],
    ['Contractor:', settings.contractorName, 'RA Bill No:', settings.raBillNo],
    [
      'Project / Work:',
      `${settings.projectName} — ${settings.workDescription}`,
      'Bill Date:',
      formatDateIN(settings.invoiceDate),
    ],
  ];
  bbsMeta.forEach(([l1, v1, l2, v2], idx) => {
    const r = 2 + idx;
    sheetWs.mergeCells(`A${r}:C${r}`);
    sheetWs.mergeCells(`D${r}:R${r}`);
    sheetWs.mergeCells(`S${r}:U${r}`);
    sheetWs.mergeCells(`V${r}:AA${r}`);
    sheetWs.getCell(`A${r}`).value = l1;
    sheetWs.getCell(`D${r}`).value = v1;
    sheetWs.getCell(`S${r}`).value = l2;
    sheetWs.getCell(`V${r}`).value = v2;
    styleRowPro(sheetWs, r, 27, {
      fill: FILL_ZEBRA,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    for (let c = 1; c <= 27; c++) {
      const cell = sheetWs.getRow(r).getCell(c);
      cell.alignment = { vertical: 'middle', wrapText: true };
      if (c === 1 || c === 19) {
        cell.font = { name: PRO_FONT, size: 10, bold: true, color: { argb: COLORS.deepNavy } };
      }
    }
    sheetWs.getRow(r).height = 22;
  });

  // Row 5: Live Formula Parameters (exact cell positions B5, D5, F5, H5, J5, L5, N5, P5)
  sheetWs.getCell('A5').value = 'Divisor:';
  sheetWs.getCell('B5').value = bbs.settings.unitWeightDivisor;
  sheetWs.getCell('C5').value = 'Bend Ded (1/0):';
  sheetWs.getCell('D5').value = bbs.settings.bendDeductionsEnabled ? 1 : 0;
  sheetWs.getCell('E5').value = '45° (×d):';
  sheetWs.getCell('F5').value = bbs.settings.bend45Multiplier;
  sheetWs.getCell('G5').value = '90° (×d):';
  sheetWs.getCell('H5').value = bbs.settings.bend90Multiplier;
  sheetWs.getCell('I5').value = '135° (×d):';
  sheetWs.getCell('J5').value = bbs.settings.bend135Multiplier;
  sheetWs.getCell('K5').value = 'Stock (m):';
  sheetWs.getCell('L5').value = bbs.settings.stockBarLengthM;
  sheetWs.getCell('M5').value = 'Lap (×d):';
  sheetWs.getCell('N5').value = bbs.settings.lapMultiplier;
  sheetWs.getCell('O5').value = 'Wastage %:';
  sheetWs.getCell('P5').value = (bbs.settings.wastagePercent || 0) / 100;
  sheetWs.getCell('P5').numFmt = '0.0%';
  styleRowPro(sheetWs, 5, 27, {
    bold: true,
    fill: FILL_ICE_BLUE,
    border: BORDER_SUBTOTAL,
    fontColor: COLORS.deepNavy,
    fontSize: 9,
    frameOuterNavy: true,
  });
  sheetWs.getRow(5).height = 22;
  sheetWs.getRow(6).height = 8;

  // Row 7: Headers
  const bbsHeaders = [
    'Sr.No', 'Bar Mark', 'Description', 'Shape', 'Dia (mm)', 'Members',
    'Span (mm)', 'Spacing (mm)', 'Bars/Mem', 'Total Bars',
    'A (mm)', 'B (mm)', 'C (mm)', 'D (mm)', 'E (mm)', 'F (mm)', 'H (mm)', 'N',
    'Cutting Len (m)', 'Total Len (m)',
    '8 mm (kg)', '10 mm (kg)', '12 mm (kg)', '16 mm (kg)', '20 mm (kg)', '25 mm (kg)', '32 mm (kg)',
  ];
  const hRow = sheetWs.getRow(7);
  bbsHeaders.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRowPro(sheetWs, 7, 27, {
    bold: true,
    fill: FILL_SLATE_NAVY,
    border: BORDER_INNER,
    fontColor: COLORS.white,
    fontSize: 9,
    frameOuterNavy: true,
  });
  hRow.height = 30;

  const firstDataRow = 8;
  let currentRow = firstDataRow;

  const rowsByGroup = new Map<string, typeof computed.rows>();
  computed.rows.forEach((r) => {
    const list = rowsByGroup.get(r.groupId) || [];
    list.push(r);
    rowsByGroup.set(r.groupId, list);
  });

  bbs.memberGroups.forEach((group) => {
    const gRows = rowsByGroup.get(group.id) || [];
    sheetWs.mergeCells(`A${currentRow}:AA${currentRow}`);
    const gCell = sheetWs.getCell(`A${currentRow}`);
    gCell.value = `${group.title} (${group.memberCount} Nos)`;
    gCell.alignment = { horizontal: 'left', vertical: 'middle' };
    styleRowPro(sheetWs, currentRow, 27, {
      bold: true,
      fill: FILL_GROUP,
      border: BORDER_SUBTOTAL,
      fontColor: COLORS.deepNavy,
      fontSize: 10,
      frameOuterNavy: true,
    });
    sheetWs.getRow(currentRow).height = 23;
    currentRow++;

    gRows.forEach((row, rIdx) => {
      const r = currentRow;
      const xlRow = sheetWs.getRow(r);

      xlRow.getCell(1).value = row.srNo;
      xlRow.getCell(2).value = row.barMark;
      xlRow.getCell(3).value = row.description;
      xlRow.getCell(4).value = `S${row.shape.shapeNo} ${row.shape.name}`;
      xlRow.getCell(5).value = row.dia;
      xlRow.getCell(6).value = row.memberCount;

      if (row.countMode === 'spacing') {
        xlRow.getCell(7).value = row.spanMm;
        xlRow.getCell(8).value = row.spacingMm;
        xlRow.getCell(9).value = {
          formula: `IF(AND(G${r}>0,H${r}>0),ROUNDUP(G${r}/H${r},0)+1,0)`,
          result: row.barsPerMember,
        };
      } else {
        xlRow.getCell(7).value = null;
        xlRow.getCell(8).value = null;
        xlRow.getCell(9).value = row.barsPerMember;
      }

      xlRow.getCell(10).value = { formula: `F${r}*I${r}`, result: row.totalBars };

      const dimOrder: Array<['A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'H' | 'N', number]> = [
        ['A', 11], ['B', 12], ['C', 13], ['D', 14],
        ['E', 15], ['F', 16], ['H', 17], ['N', 18],
      ];
      dimOrder.forEach(([key, colIdx]) => {
        if (!row.shape.activeVars.includes(key)) {
          xlRow.getCell(colIdx).value = null;
          return;
        }
        if (key === 'H' && row.usedDefaultHook && row.shape.defaultHookMultiplier) {
          xlRow.getCell(colIdx).value = {
            formula: `${row.shape.defaultHookMultiplier}*E${r}`,
            result: row.effectiveDims.H,
          };
        } else {
          xlRow.getCell(colIdx).value = row.effectiveDims[key];
        }
      });

      const varCellMap = {
        A: `K${r}`, B: `L${r}`, C: `M${r}`, D: `N${r}`,
        E: `O${r}`, F: `P${r}`, H: `Q${r}`, N: `R${r}`, d: `E${r}`,
      };
      const baseExprXl = compileFormulaToExcel(row.shape.baseFormula, varCellMap);
      const b45Xl = compileFormulaToExcel(row.shape.bends45 || '0', varCellMap);
      const b90Xl = compileFormulaToExcel(row.shape.bends90 || '0', varCellMap);
      const b135Xl = compileFormulaToExcel(row.shape.bends135 || '0', varCellMap);

      const bendDedXl = `($D$5*((${b45Xl})*$F$5+(${b90Xl})*$H$5+(${b135Xl})*$J$5)*E${r})`;
      const baseCutM = `MAX(0,((${baseExprXl})-${bendDedXl})/1000)`;
      const cuttingFormula = row.includeLap
        ? `${baseCutM}+IF(${baseCutM}>$L$5,INT((${baseCutM}-0.001)/$L$5)*$N$5*E${r}/1000,0)`
        : baseCutM;

      xlRow.getCell(19).value = { formula: cuttingFormula, result: row.cuttingLengthM };
      xlRow.getCell(20).value = { formula: `J${r}*S${r}`, result: row.totalLengthM };

      BBS_DIAMETERS.forEach((dia, dIdx) => {
        const colIdx = 21 + dIdx;
        xlRow.getCell(colIdx).value = {
          formula: `IF(E${r}=${dia},T${r}*(${dia}^2)/$B$5,0)`,
          result: row.diaWeightsKg[dia],
        };
      });

      styleRowPro(sheetWs, r, 27, {
        fill: rIdx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE,
        border: BORDER_INNER,
        fontSize: 9.5,
        frameOuterNavy: true,
      });
      xlRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      xlRow.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
      xlRow.getCell(3).alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
      xlRow.getCell(4).alignment = { horizontal: 'left', vertical: 'middle' };
      xlRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };

      for (let c = 6; c <= 18; c++) {
        xlRow.getCell(c).numFmt = FMT_INT;
        xlRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      }
      xlRow.getCell(19).numFmt = FMT_MT;
      xlRow.getCell(19).alignment = { horizontal: 'right', vertical: 'middle' };
      xlRow.getCell(20).numFmt = FMT_QTY;
      xlRow.getCell(20).alignment = { horizontal: 'right', vertical: 'middle' };
      for (let c = 21; c <= 27; c++) {
        xlRow.getCell(c).numFmt = FMT_QTY;
        xlRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      }

      xlRow.height = estimateRowHeightPro([row.description], [sheetWidths[2]], 22);
      currentRow++;
    });
  });

  const lastDataRow = Math.max(firstDataRow, currentRow - 1);
  const sheetTotRow = currentRow;
  sheetWs.getRow(sheetTotRow).getCell(3).value = 'GRAND TOTAL (BBS SHEET)';
  sheetWs.getRow(sheetTotRow).getCell(20).value =
    computed.rows.length > 0
      ? { formula: `SUM(T${firstDataRow}:T${lastDataRow})`, result: computed.grandTotalLengthM }
      : 0;
  sheetWs.getRow(sheetTotRow).getCell(20).numFmt = FMT_QTY;
  sheetWs.getRow(sheetTotRow).getCell(20).alignment = { horizontal: 'right', vertical: 'middle' };

  BBS_DIAMETERS.forEach((dia, dIdx) => {
    const colIdx = 21 + dIdx;
    const colLetterStr = DIA_COL_LETTERS[dia];
    const summaryRow = computed.diaSummaries[dIdx];
    const cell = sheetWs.getRow(sheetTotRow).getCell(colIdx);
    cell.value =
      computed.rows.length > 0
        ? {
            formula: `SUM(${colLetterStr}${firstDataRow}:${colLetterStr}${lastDataRow})`,
            result: summaryRow.totalWeightKg,
          }
        : 0;
    cell.numFmt = FMT_QTY;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowPro(sheetWs, sheetTotRow, 27, {
    bold: true,
    fill: FILL_MINT,
    border: BORDER_GRAND,
    fontColor: COLORS.deepGreen,
    fontSize: 10.5,
    frameOuterNavy: true,
  });
  sheetWs.getRow(sheetTotRow).height = 26;

  appendProSignOffBlock(sheetWs, sheetTotRow + 2, 27);

  // --- POPULATE BBS ABSTRACT (FIXED ROWS 8..14 = 8..32mm, ROW 15 = GRAND TOTAL) ---
  const absWidths = [14, 17, 15, 18, 17, 20, 20, 17, 20];
  absWs.columns = absWidths.map((w) => ({ width: w }));

  absWs.mergeCells('A1:I1');
  const absTitle = absWs.getCell('A1');
  absTitle.value = 'STEEL SUMMARY & RA BILL ABSTRACT (BBS ABSTRACT)';
  absTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  styleRowPro(absWs, 1, 9, {
    bold: true,
    fill: FILL_DEEP_NAVY,
    border: BORDER_TITLE,
    fontColor: COLORS.white,
    fontSize: 15,
  });
  absWs.getRow(1).height = 34;

  const absMeta: Array<[string, string, string, string | { formula: string; result: number }]> = [
    ['Client:', settings.buyerName, 'WO No:', settings.woNo],
    ['Contractor:', settings.contractorName, 'RA Bill No:', settings.raBillNo],
    [
      'Project / Plant:',
      `${settings.projectName} (${settings.plantName})`,
      'Bill Date:',
      formatDateIN(settings.invoiceDate),
    ],
    [
      'Work Description:',
      settings.workDescription,
      'Wastage / Rolling Margin:',
      { formula: `'BBS SHEET'!P5`, result: (bbs.settings.wastagePercent || 0) / 100 },
    ],
  ];

  absMeta.forEach(([l1, v1, l2, v2], idx) => {
    const r = 2 + idx;
    absWs.mergeCells(`A${r}:B${r}`);
    absWs.mergeCells(`C${r}:F${r}`);
    absWs.mergeCells(`G${r}:H${r}`);
    absWs.getCell(`A${r}`).value = l1;
    absWs.getCell(`C${r}`).value = v1;
    absWs.getCell(`G${r}`).value = l2;
    absWs.getCell(`I${r}`).value = v2;
    if (r === 5) absWs.getCell('I5').numFmt = '0.0%';

    styleRowPro(absWs, r, 9, {
      fill: FILL_ZEBRA,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    for (let c = 1; c <= 9; c++) {
      const cell = absWs.getRow(r).getCell(c);
      cell.alignment = { vertical: 'middle', wrapText: true };
      if (c === 1 || c === 7) {
        cell.font = { name: PRO_FONT, size: 10, bold: true, color: { argb: COLORS.deepNavy } };
      }
    }
    absWs.getRow(r).height = 22;
  });

  absWs.getRow(6).height = 10;

  const absHeaders = [
    'Dia (mm)',
    'Total Length (m)',
    'Unit Wt (kg/m)',
    'Total Weight (kg)',
    'Total Weight (MT)',
    'Wastage Allowance (MT)',
    'Net Billable Qty (MT)',
    'Rate (₹/MT)',
    'Total Amount (₹)',
  ];
  const absHRow = absWs.getRow(7);
  absHeaders.forEach((h, i) => {
    const cell = absHRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRowPro(absWs, 7, 9, {
    bold: true,
    fill: FILL_SLATE_NAVY,
    border: BORDER_INNER,
    fontColor: COLORS.white,
    frameOuterNavy: true,
  });
  absHRow.height = 30;

  computed.diaSummaries.forEach((item, idx) => {
    const r = 8 + idx;
    const diaCol = DIA_COL_LETTERS[item.dia];
    const row = absWs.getRow(r);

    row.getCell(1).value = item.dia;
    row.getCell(1).numFmt = '0" mm"';
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };

    row.getCell(2).value =
      computed.rows.length > 0
        ? {
            formula: `SUMIF('BBS SHEET'!$E$${firstDataRow}:$E$${lastDataRow},A${r},'BBS SHEET'!$T$${firstDataRow}:$T$${lastDataRow})`,
            result: item.totalLengthM,
          }
        : 0;
    row.getCell(3).value = {
      formula: `(A${r}^2)/'BBS SHEET'!$B$5`,
      result: item.unitWeightKgPerM,
    };
    row.getCell(4).value =
      computed.rows.length > 0
        ? {
            formula: `SUM('BBS SHEET'!${diaCol}${firstDataRow}:${diaCol}${lastDataRow})`,
            result: item.totalWeightKg,
          }
        : 0;
    row.getCell(5).value = { formula: `D${r}/1000`, result: item.totalWeightMt };
    row.getCell(6).value = { formula: `E${r}*$I$5`, result: item.wastageMt };
    row.getCell(7).value = { formula: `E${r}+F${r}`, result: item.netBillableMt };
    row.getCell(8).value = item.ratePerMt;
    row.getCell(9).value = { formula: `G${r}*H${r}`, result: item.totalAmount };

    styleRowPro(absWs, r, 9, {
      fill: idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE,
      border: BORDER_INNER,
      frameOuterNavy: true,
    });
    row.getCell(2).numFmt = FMT_QTY;
    row.getCell(3).numFmt = FMT_MT;
    row.getCell(4).numFmt = FMT_QTY;
    row.getCell(5).numFmt = FMT_MT;
    row.getCell(6).numFmt = FMT_MT;
    row.getCell(7).numFmt = FMT_MT;
    row.getCell(8).numFmt = FMT_INR;
    row.getCell(9).numFmt = FMT_INR;
    for (let c = 2; c <= 9; c++) {
      row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    }
    row.height = 23;
  });

  // Row 15: Grand Total
  const gtRow = absWs.getRow(15);
  gtRow.getCell(1).value = 'Grand Total';
  gtRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  gtRow.getCell(2).value = { formula: 'SUM(B8:B14)', result: computed.grandTotalLengthM };
  gtRow.getCell(4).value = { formula: 'SUM(D8:D14)', result: computed.grandTotalWeightKg };
  gtRow.getCell(5).value = { formula: 'SUM(E8:E14)', result: computed.grandTotalWeightMt };
  gtRow.getCell(6).value = { formula: 'SUM(F8:F14)', result: computed.grandWastageMt };
  gtRow.getCell(7).value = { formula: 'SUM(G8:G14)', result: computed.grandNetBillableMt };
  gtRow.getCell(9).value = { formula: 'SUM(I8:I14)', result: computed.grandTotalAmount };

  styleRowPro(absWs, 15, 9, {
    bold: true,
    fill: FILL_MINT,
    border: BORDER_GRAND,
    fontColor: COLORS.deepGreen,
    fontSize: 11,
    frameOuterNavy: true,
  });
  gtRow.getCell(2).numFmt = FMT_QTY;
  gtRow.getCell(4).numFmt = FMT_QTY;
  gtRow.getCell(5).numFmt = FMT_MT;
  gtRow.getCell(6).numFmt = FMT_MT;
  gtRow.getCell(7).numFmt = FMT_MT;
  gtRow.getCell(9).numFmt = FMT_INR;
  for (let c = 2; c <= 9; c++) {
    gtRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
  }
  gtRow.height = 26;

  appendProSignOffBlock(absWs, 17, 9);
}

// ============================================================================
// PUBLIC PRO EXCEL EXPORTERS (ISOLATED FROM CLASSIC)
// ============================================================================
export async function buildProLinkedBillingWorkbookBuffer(
  items: BOQItem[],
  settings: ProjectSettings,
  options: {
    includeProforma: boolean;
    showZeroQtyItems: boolean;
    includeBbs?: boolean;
    bbs?: BbsDocument;
  }
): Promise<Uint8Array> {
  const bbsEnabled = Boolean(options.includeBbs && options.bbs);
  const linkedItem =
    bbsEnabled && options.bbs?.linkedBoqItemId
      ? items.find((i) => i.id === options.bbs?.linkedBoqItemId)
      : undefined;

  const computedBbs =
    bbsEnabled && options.bbs
      ? computeBbsDocument(options.bbs, linkedItem?.rate)
      : undefined;

  const summary = computeBillingSummary(
    items,
    settings,
    bbsEnabled && options.bbs && computedBbs
      ? { enabled: true, bbs: options.bbs, computedBbs }
      : undefined
  );

  const wb = createWorkbook();
  wb.creator = 'Airavata Billing Agent';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const tracking: ProSheetTracking = {
    measNetCells: [],
    measPrevCells: [],
    cumlRows: [],
    absRows: [],
  };

  buildProMeasurementSheet(wb, settings, summary, tracking);
  buildProCumulativeSheet(wb, settings, summary, tracking);
  buildProAbstractSheet(wb, settings, summary, tracking);
  buildProTaxInvoiceSheet(
    wb,
    'Tax Invoice',
    settings,
    summary,
    tracking,
    options.showZeroQtyItems
  );

  if (options.includeProforma) {
    buildProTaxInvoiceSheet(
      wb,
      'PROFORMA TAX INVOICE',
      settings,
      summary,
      tracking,
      options.showZeroQtyItems
    );
  }

  if (bbsEnabled && options.bbs) {
    appendProBbsSheetsToWorkbook(wb, settings, options.bbs, linkedItem?.rate);
  }

  return workbookToUint8Array(wb);
}

export async function buildProStandaloneBbsWorkbookBuffer(
  settings: ProjectSettings,
  bbs: BbsDocument,
  syncedFlatRate?: number
): Promise<Uint8Array> {
  const wb = createWorkbook();
  wb.creator = 'Airavata Billing Agent';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  appendProBbsSheetsToWorkbook(wb, settings, bbs, syncedFlatRate);

  return workbookToUint8Array(wb);
}
