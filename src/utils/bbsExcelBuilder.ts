import type ExcelJS from 'exceljs';
import {
  createWorkbook,
  safeAddWorksheet,
  workbookToUint8Array,
} from './excelClient.ts';
import {
  BBS_DIAMETERS,
  type BbsDiameter,
  type BbsDocument,
  type ComputedBbsResult,
} from '../types/bbs.ts';
import type { ProjectSettings } from '../types/billing.ts';
import { computeBbsDocument } from './bbsCalculator.ts';
import { compileFormulaToExcel } from './safeFormula.ts';
import { formatDateIN } from './indianWords.ts';

const NUM_FMT_2 = '#,##0.00';
const NUM_FMT_3 = '#,##0.000';
const INT_FMT = '#,##0';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF94A3B8' } },
  left: { style: 'thin', color: { argb: 'FF94A3B8' } },
  bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
  right: { style: 'thin', color: { argb: 'FF94A3B8' } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF334155' } },
  left: { style: 'thin', color: { argb: 'FF94A3B8' } },
  bottom: { style: 'double', color: { argb: 'FF0F172A' } },
  right: { style: 'thin', color: { argb: 'FF94A3B8' } },
};

const HEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF0F172A' },
};

const GROUP_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFE2E8F0' },
};

const META_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF8FAFC' },
};

const SUMMARY_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFF1F5F9' },
};

const GRAND_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDCFCE7' },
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

function styleRange(
  ws: ExcelJS.Worksheet,
  rowNum: number,
  maxCol: number,
  opts: {
    bold?: boolean;
    fill?: ExcelJS.Fill;
    border?: Partial<ExcelJS.Borders>;
    fontColor?: string;
    fontSize?: number;
  } = {}
) {
  const row = ws.getRow(rowNum);
  for (let c = 1; c <= maxCol; c++) {
    const cell = row.getCell(c);
    if (opts.border) cell.border = opts.border;
    if (opts.fill) cell.fill = opts.fill;
    cell.font = {
      name: 'Calibri',
      size: opts.fontSize ?? 10,
      bold: opts.bold ?? false,
      color: { argb: opts.fontColor ?? 'FF0F172A' },
    };
  }
}

export interface BbsExcelExportInfo {
  abstractNetCells: Record<BbsDiameter, string>; // e.g. 8 -> "'BBS ABSTRACT'!G8"
  abstractGrandTotalCell: string; // "'BBS ABSTRACT'!G15"
  computed: ComputedBbsResult;
}

/**
 * Appends strictly print-friendly (black-on-white) "BBS ABSTRACT" and "BBS SHEET"
 * tabs with 100% live Excel formulas.
 * Fixed deterministic row numbers on "BBS ABSTRACT":
 *   Row 7: Headers
 *   Rows 8..14: 8mm, 10mm, 12mm, 16mm, 20mm, 25mm, 32mm
 *   Row 15: Grand Total
 *   Column G: Net Billable Qty (MT)
 */
export function appendBbsSheetsToWorkbook(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  bbs: BbsDocument,
  syncedFlatRate?: number
): BbsExcelExportInfo {
  const computed = computeBbsDocument(bbs, syncedFlatRate);

  // Build BBS SHEET first in memory (we add BBS ABSTRACT then BBS SHEET in workbook order)
  const absWs = safeAddWorksheet(wb, 'BBS ABSTRACT', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const sheetWs = safeAddWorksheet(wb, 'BBS SHEET', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  // =========================================================================
  // 1. POPULATE "BBS SHEET"
  // =========================================================================
  const sheetWidths = [
    7, 11, 28, 12, 9, 9, 10, 10, 10, 10, // A..J
    9, 9, 9, 9, 8, 8, 9, 7, // K..R (A,B,C,D,E,F,H,N)
    12, 12, // S=Cutting Len (m), T=Total Len (m)
    11, 11, 11, 11, 11, 11, 11, // U..AA (8..32mm kg)
  ];
  sheetWs.columns = sheetWidths.map((w) => ({ width: w }));

  sheetWs.mergeCells('A1:AA1');
  const titleCell = sheetWs.getCell('A1');
  titleCell.value = 'BAR BENDING SCHEDULE (BBS SHEET)';
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.font = {
    name: 'Calibri',
    size: 14,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.fill = HEADER_FILL;
  sheetWs.getRow(1).height = 28;

  // Metadata rows 2-4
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
    for (let c = 1; c <= 27; c++) {
      const cell = sheetWs.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = META_FILL;
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.font = { name: 'Calibri', size: 10, bold: c === 1 || c === 19 };
    }
    sheetWs.getRow(r).height = 20;
  });

  // Row 5: Live Formula Parameters Row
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
  styleRange(sheetWs, 5, 27, {
    bold: true,
    fill: SUMMARY_FILL,
    border: THIN_BORDER,
    fontSize: 9,
  });
  sheetWs.getRow(5).height = 20;

  sheetWs.getRow(6).height = 8;

  // Row 7: Headers
  const bbsHeaders = [
    'Sr.No',
    'Bar Mark',
    'Description',
    'Shape',
    'Dia (mm)',
    'Members',
    'Span (mm)',
    'Spacing (mm)',
    'Bars/Mem',
    'Total Bars',
    'A (mm)',
    'B (mm)',
    'C (mm)',
    'D (mm)',
    'E (mm)',
    'F (mm)',
    'H (mm)',
    'N',
    'Cutting Len (m)',
    'Total Len (m)',
    '8 mm (kg)',
    '10 mm (kg)',
    '12 mm (kg)',
    '16 mm (kg)',
    '20 mm (kg)',
    '25 mm (kg)',
    '32 mm (kg)',
  ];
  const hRow = sheetWs.getRow(7);
  bbsHeaders.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRange(sheetWs, 7, 27, {
    bold: true,
    fill: HEADER_FILL,
    border: THIN_BORDER,
    fontColor: 'FFFFFFFF',
    fontSize: 9,
  });
  hRow.height = 28;

  const firstDataRow = 8;
  let currentRow = firstDataRow;

  // Group rows cleanly
  const rowsByGroup = new Map<string, typeof computed.rows>();
  computed.rows.forEach((r) => {
    const list = rowsByGroup.get(r.groupId) || [];
    list.push(r);
    rowsByGroup.set(r.groupId, list);
  });

  bbs.memberGroups.forEach((group) => {
    const gRows = rowsByGroup.get(group.id) || [];
    // Group banner row
    sheetWs.mergeCells(`A${currentRow}:AA${currentRow}`);
    const gCell = sheetWs.getCell(`A${currentRow}`);
    gCell.value = `${group.title} (${group.memberCount} Nos)`;
    gCell.alignment = { horizontal: 'left', vertical: 'middle' };
    styleRange(sheetWs, currentRow, 27, {
      bold: true,
      fill: GROUP_FILL,
      border: THIN_BORDER,
      fontSize: 10,
    });
    sheetWs.getRow(currentRow).height = 20;
    currentRow++;

    gRows.forEach((row) => {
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

      xlRow.getCell(10).value = {
        formula: `F${r}*I${r}`,
        result: row.totalBars,
      };

      // Dimensions K..R (A, B, C, D, E, F, H, N)
      const dimOrder: Array<['A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'H' | 'N', number]> = [
        ['A', 11],
        ['B', 12],
        ['C', 13],
        ['D', 14],
        ['E', 15],
        ['F', 16],
        ['H', 17],
        ['N', 18],
      ];

      dimOrder.forEach(([key, colIdx]) => {
        if (!row.shape.activeVars.includes(key)) {
          xlRow.getCell(colIdx).value = null;
          return;
        }
        if (
          key === 'H' &&
          row.usedDefaultHook &&
          row.shape.defaultHookMultiplier
        ) {
          xlRow.getCell(colIdx).value = {
            formula: `${row.shape.defaultHookMultiplier}*E${r}`,
            result: row.effectiveDims.H,
          };
        } else {
          xlRow.getCell(colIdx).value = row.effectiveDims[key];
        }
      });

      // Build live Excel Cutting Length (m) formula in Col S
      const varCellMap = {
        A: `K${r}`,
        B: `L${r}`,
        C: `M${r}`,
        D: `N${r}`,
        E: `O${r}`,
        F: `P${r}`,
        H: `Q${r}`,
        N: `R${r}`,
        d: `E${r}`,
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

      xlRow.getCell(19).value = {
        formula: cuttingFormula,
        result: row.cuttingLengthM,
      };

      // Total Length (m) in Col T
      xlRow.getCell(20).value = {
        formula: `J${r}*S${r}`,
        result: row.totalLengthM,
      };

      // Dia-wise Weight (kg) Columns U..AA
      BBS_DIAMETERS.forEach((dia, dIdx) => {
        const colIdx = 21 + dIdx;
        xlRow.getCell(colIdx).value = {
          formula: `IF(E${r}=${dia},T${r}*(${dia}^2)/$B$5,0)`,
          result: row.diaWeightsKg[dia],
        };
      });

      styleRange(sheetWs, r, 27, { border: THIN_BORDER, fontSize: 9 });
      xlRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      xlRow.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
      xlRow.getCell(3).alignment = {
        horizontal: 'left',
        vertical: 'middle',
        wrapText: true,
      };
      xlRow.getCell(4).alignment = { horizontal: 'left', vertical: 'middle' };
      xlRow.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };

      [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].forEach((c) => {
        xlRow.getCell(c).numFmt = INT_FMT;
        xlRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      });
      xlRow.getCell(19).numFmt = NUM_FMT_3;
      xlRow.getCell(19).alignment = { horizontal: 'right', vertical: 'middle' };
      xlRow.getCell(20).numFmt = NUM_FMT_2;
      xlRow.getCell(20).alignment = { horizontal: 'right', vertical: 'middle' };
      for (let c = 21; c <= 27; c++) {
        xlRow.getCell(c).numFmt = NUM_FMT_2;
        xlRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
      }

      xlRow.height = 20;
      currentRow++;
    });
  });

  const lastDataRow = Math.max(firstDataRow, currentRow - 1);

  // Bottom Grand Total Row on BBS SHEET
  const sheetTotRow = currentRow;
  sheetWs.getRow(sheetTotRow).getCell(3).value = 'GRAND TOTAL (BBS SHEET)';
  sheetWs.getRow(sheetTotRow).getCell(20).value =
    computed.rows.length > 0
      ? {
          formula: `SUM(T${firstDataRow}:T${lastDataRow})`,
          result: computed.grandTotalLengthM,
        }
      : 0;
  sheetWs.getRow(sheetTotRow).getCell(20).numFmt = NUM_FMT_2;
  sheetWs.getRow(sheetTotRow).getCell(20).alignment = {
    horizontal: 'right',
    vertical: 'middle',
  };

  BBS_DIAMETERS.forEach((dia, dIdx) => {
    const colIdx = 21 + dIdx;
    const colLetter = DIA_COL_LETTERS[dia];
    const summaryRow = computed.diaSummaries[dIdx];
    const cell = sheetWs.getRow(sheetTotRow).getCell(colIdx);
    cell.value =
      computed.rows.length > 0
        ? {
            formula: `SUM(${colLetter}${firstDataRow}:${colLetter}${lastDataRow})`,
            result: summaryRow.totalWeightKg,
          }
        : 0;
    cell.numFmt = NUM_FMT_2;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRange(sheetWs, sheetTotRow, 27, {
    bold: true,
    fill: GRAND_FILL,
    border: TOTAL_BORDER,
    fontSize: 10,
  });
  sheetWs.getRow(sheetTotRow).height = 22;

  // =========================================================================
  // 2. POPULATE "BBS ABSTRACT" (FIXED ROWS 8..14 = 8..32mm, ROW 15 = GRAND TOTAL)
  // =========================================================================
  const absWidths = [14, 16, 14, 17, 16, 18, 18, 15, 18];
  absWs.columns = absWidths.map((w) => ({ width: w }));

  absWs.mergeCells('A1:I1');
  const absTitle = absWs.getCell('A1');
  absTitle.value = 'STEEL SUMMARY & RA BILL ABSTRACT (BBS ABSTRACT)';
  absTitle.alignment = { horizontal: 'center', vertical: 'middle' };
  absTitle.font = {
    name: 'Calibri',
    size: 14,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  absTitle.fill = HEADER_FILL;
  absWs.getRow(1).height = 28;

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
    if (r === 5) {
      absWs.getCell('I5').numFmt = '0.0%';
    }
    for (let c = 1; c <= 9; c++) {
      const cell = absWs.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = META_FILL;
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.font = { name: 'Calibri', size: 10, bold: c === 1 || c === 7 };
    }
    absWs.getRow(r).height = 20;
  });

  absWs.getRow(6).height = 8;

  // Row 7: Fixed Headers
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
  styleRange(absWs, 7, 9, {
    bold: true,
    fill: HEADER_FILL,
    border: THIN_BORDER,
    fontColor: 'FFFFFFFF',
  });
  absHRow.height = 28;

  const abstractNetCells = {} as Record<BbsDiameter, string>;

  // Fixed Rows 8..14 for 8mm..32mm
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
    row.getCell(5).value = {
      formula: `D${r}/1000`,
      result: item.totalWeightMt,
    };
    row.getCell(6).value = {
      formula: `E${r}*$I$5`,
      result: item.wastageMt,
    };
    row.getCell(7).value = {
      formula: `E${r}+F${r}`,
      result: item.netBillableMt,
    };
    row.getCell(8).value = item.ratePerMt;
    row.getCell(9).value = {
      formula: `G${r}*H${r}`,
      result: item.totalAmount,
    };

    styleRange(absWs, r, 9, { border: THIN_BORDER });
    row.getCell(2).numFmt = NUM_FMT_2;
    row.getCell(3).numFmt = NUM_FMT_3;
    row.getCell(4).numFmt = NUM_FMT_2;
    row.getCell(5).numFmt = NUM_FMT_3;
    row.getCell(6).numFmt = NUM_FMT_3;
    row.getCell(7).numFmt = NUM_FMT_3;
    row.getCell(8).numFmt = NUM_FMT_2;
    row.getCell(9).numFmt = NUM_FMT_2;
    for (let c = 2; c <= 9; c++) {
      row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    }
    row.height = 22;

    abstractNetCells[item.dia] = `'BBS ABSTRACT'!G${r}`;
  });

  // Fixed Row 15: Grand Total
  const gtRow = absWs.getRow(15);
  gtRow.getCell(1).value = 'Grand Total';
  gtRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
  gtRow.getCell(2).value = {
    formula: 'SUM(B8:B14)',
    result: computed.grandTotalLengthM,
  };
  gtRow.getCell(4).value = {
    formula: 'SUM(D8:D14)',
    result: computed.grandTotalWeightKg,
  };
  gtRow.getCell(5).value = {
    formula: 'SUM(E8:E14)',
    result: computed.grandTotalWeightMt,
  };
  gtRow.getCell(6).value = {
    formula: 'SUM(F8:F14)',
    result: computed.grandWastageMt,
  };
  gtRow.getCell(7).value = {
    formula: 'SUM(G8:G14)',
    result: computed.grandNetBillableMt,
  };
  gtRow.getCell(9).value = {
    formula: 'SUM(I8:I14)',
    result: computed.grandTotalAmount,
  };
  styleRange(absWs, 15, 9, {
    bold: true,
    fill: GRAND_FILL,
    border: TOTAL_BORDER,
  });
  gtRow.getCell(2).numFmt = NUM_FMT_2;
  gtRow.getCell(4).numFmt = NUM_FMT_2;
  gtRow.getCell(5).numFmt = NUM_FMT_3;
  gtRow.getCell(6).numFmt = NUM_FMT_3;
  gtRow.getCell(7).numFmt = NUM_FMT_3;
  gtRow.getCell(9).numFmt = NUM_FMT_2;
  for (let c = 2; c <= 9; c++) {
    gtRow.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
  }
  gtRow.height = 24;

  return {
    abstractNetCells,
    abstractGrandTotalCell: "'BBS ABSTRACT'!G15",
    computed,
  };
}

export async function buildStandaloneBbsWorkbookBuffer(
  settings: ProjectSettings,
  bbs: BbsDocument,
  syncedFlatRate?: number
): Promise<Uint8Array> {
  const wb = createWorkbook();
  wb.creator = 'Airavata Billing Agent';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  appendBbsSheetsToWorkbook(wb, settings, bbs, syncedFlatRate);

  return workbookToUint8Array(wb);
}
