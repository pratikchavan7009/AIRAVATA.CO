import type ExcelJS from 'exceljs';
import {
  createWorkbook,
  safeAddWorksheet,
  workbookToUint8Array,
} from '../utils/excelClient.ts';
import type {
  BOQItem,
  BillingSummary,
  ProjectSettings,
} from '../types/billing.ts';
import type { BbsDocument } from '../types/bbs.ts';
import {
  calculateDeductionBreakdown,
  computeBillingSummary,
  getDeductionConfig,
} from '../utils/billingCalculator.ts';
import { computeBbsDocument } from '../utils/bbsCalculator.ts';
import { appendBbsSheetsToWorkbook } from '../utils/bbsExcelBuilder.ts';
import { formatDateIN, numberToIndianWords } from '../utils/indianWords.ts';

const NUM_FMT = '#,##0.00';
const NUM_FMT_MT = '#,##0.000';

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

const SUBHEADER_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FF334155' },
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

const NET_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDBEAFE' },
};

const GRAND_FILL: ExcelJS.Fill = {
  type: 'pattern',
  pattern: 'solid',
  fgColor: { argb: 'FFDCFCE7' },
};

function styleRowRange(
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

function estimateRowHeight(
  texts: string[],
  widths: number[],
  minHeight = 20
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
  return Math.max(minHeight, maxLines * 14.5 + 6);
}

interface SheetTracking {
  measNetCells: string[]; // e.g. "'MEASUREMENT SHEET'!I15"
  measPrevCells: string[];
  cumlRows: number[];
  absRows: number[];
}

function buildMeasurementSheet(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: SheetTracking
) {
  const ws = safeAddWorksheet(wb, 'MEASUREMENT SHEET', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const widths = [9, 38, 20, 15, 9, 12, 14, 12, 15, 15, 16];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:K1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'MEASUREMENT SHEET';
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.font = {
    name: 'Calibri',
    size: 14,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.fill = HEADER_FILL;
  ws.getRow(1).height = 28;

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

    for (let c = 1; c <= 11; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = META_FILL;
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: c === 1 || c === 8,
      };
    }
    ws.getRow(r).height = 20;
  });

  ws.getRow(6).height = 8;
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
  styleRowRange(ws, headerRowNum, 11, {
    bold: true,
    fill: HEADER_FILL,
    border: THIN_BORDER,
    fontColor: 'FFFFFFFF',
  });
  hRow.height = 28;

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

      styleRowRange(ws, r, 11, { border: THIN_BORDER });

      row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
      row.getCell(2).alignment = {
        horizontal: 'left',
        vertical: 'middle',
        wrapText: true,
      };
      row.getCell(3).alignment = {
        horizontal: 'left',
        vertical: 'middle',
        wrapText: true,
      };
      row.getCell(4).alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      };
      row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };

      const qtyFmt = item.isBbsLinked ? NUM_FMT_MT : NUM_FMT;
      [6, 7, 8, 9, 10, 11].forEach((colIdx) => {
        const c = row.getCell(colIdx);
        c.numFmt = qtyFmt;
        c.alignment = { horizontal: 'right', vertical: 'middle' };
      });

      row.height = estimateRowHeight(
        [mIdx === 0 ? item.description : '', m.location],
        [widths[1], widths[2]],
        20
      );

      currentRow++;
    });

    const endRow = currentRow - 1;
    const sumFmt = item.isBbsLinked ? NUM_FMT_MT : NUM_FMT;

    // 1. Total Executed Qty row
    const totRow = currentRow;
    ws.getRow(totRow).getCell(8).value = item.isBbsLinked
      ? 'Total Executed Steel Qty (MT)'
      : 'Total Executed Qty';
    ws.getRow(totRow).getCell(8).alignment = {
      horizontal: 'right',
      vertical: 'middle',
    };
    ws.getRow(totRow).getCell(9).value = {
      formula: `SUM(I${startRow}:I${endRow})`,
      result: item.totalExecutedQty,
    };
    ws.getRow(totRow).getCell(9).numFmt = sumFmt;
    ws.getRow(totRow).getCell(9).alignment = {
      horizontal: 'right',
      vertical: 'middle',
    };
    styleRowRange(ws, totRow, 11, {
      bold: true,
      fill: SUMMARY_FILL,
      border: THIN_BORDER,
    });
    ws.getRow(totRow).height = 20;
    currentRow++;

    // 2. Optional Extra % row (skip if linked to BBS since wastage is already inside BBS ABSTRACT)
    let adjRow = totRow;
    if (!item.isBbsLinked && item.extraPercent && item.extraPercent > 0) {
      adjRow = currentRow;
      ws.getRow(adjRow).getCell(8).value = `Add Extra @ ${item.extraPercent}%`;
      ws.getRow(adjRow).getCell(8).alignment = {
        horizontal: 'right',
        vertical: 'middle',
      };
      ws.getRow(adjRow).getCell(9).value = {
        formula: `I${totRow}*(1+${item.extraPercent}/100)`,
        result: item.adjustedExecutedQty,
      };
      ws.getRow(adjRow).getCell(9).numFmt = sumFmt;
      ws.getRow(adjRow).getCell(9).alignment = {
        horizontal: 'right',
        vertical: 'middle',
      };
      styleRowRange(ws, adjRow, 11, {
        bold: true,
        fill: SUMMARY_FILL,
        border: THIN_BORDER,
      });
      ws.getRow(adjRow).height = 20;
      currentRow++;
    }

    // 3. Net Current Bill Qty row
    const netRow = currentRow;
    ws.getRow(netRow).getCell(8).value = item.isBbsLinked
      ? 'Net Current Bill Qty (MT)'
      : 'Net Current Bill Qty';
    ws.getRow(netRow).getCell(8).alignment = {
      horizontal: 'right',
      vertical: 'middle',
    };
    ws.getRow(netRow).getCell(9).value = {
      formula: `I${adjRow}-J${startRow}`,
      result: item.currentQty,
    };
    ws.getRow(netRow).getCell(9).numFmt = sumFmt;
    ws.getRow(netRow).getCell(9).alignment = {
      horizontal: 'right',
      vertical: 'middle',
    };

    ws.getRow(netRow).getCell(10).value = {
      formula: `J${startRow}`,
      result: item.previousQty,
    };
    ws.getRow(netRow).getCell(10).numFmt = sumFmt;
    ws.getRow(netRow).getCell(10).alignment = {
      horizontal: 'right',
      vertical: 'middle',
    };

    ws.getRow(netRow).getCell(11).value = {
      formula: `I${netRow}`,
      result: item.currentQty,
    };
    ws.getRow(netRow).getCell(11).numFmt = sumFmt;
    ws.getRow(netRow).getCell(11).alignment = {
      horizontal: 'right',
      vertical: 'middle',
    };

    styleRowRange(ws, netRow, 11, {
      bold: true,
      fill: NET_FILL,
      border: TOTAL_BORDER,
    });
    ws.getRow(netRow).height = 22;

    tracking.measNetCells.push(`'MEASUREMENT SHEET'!I${netRow}`);
    tracking.measPrevCells.push(`'MEASUREMENT SHEET'!J${startRow}`);

    currentRow++;
    ws.getRow(currentRow).height = 10;
    currentRow++;
  });
}

function buildCumulativeSheet(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: SheetTracking
) {
  const ws = safeAddWorksheet(wb, 'CUMULATIVE', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const widths = [9, 36, 9, 13, 13, 16, 13, 16, 13, 16, 14, 16, 18];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:M1');
  const tCell = ws.getCell('A1');
  tCell.value = 'CUMULATIVE BILLING STATEMENT';
  tCell.alignment = { horizontal: 'center', vertical: 'middle' };
  tCell.font = {
    name: 'Calibri',
    size: 14,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  tCell.fill = HEADER_FILL;
  ws.getRow(1).height = 28;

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

    for (let c = 1; c <= 13; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = META_FILL;
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.font = { name: 'Calibri', size: 10, bold: c === 1 || c === 10 };
    }
    ws.getRow(r).height = 20;
  });

  ws.getRow(6).height = 8;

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
    [5, 'Rate'],
    [6, 'Amount'],
    [7, 'Prev Qty'],
    [8, 'Prev Amt'],
    [9, 'Current Qty'],
    [10, 'Current Amt'],
    [11, 'Cuml Qty'],
    [12, 'Cuml Amt'],
  ];
  subHeaders.forEach(([col, text]) => {
    ws.getRow(sRow).getCell(col).value = text;
  });

  [gRow, sRow].forEach((rNum, idx) => {
    styleRowRange(ws, rNum, 13, {
      bold: true,
      fill: idx === 0 ? HEADER_FILL : SUBHEADER_FILL,
      border: THIN_BORDER,
      fontColor: 'FFFFFFFF',
    });
    for (let c = 1; c <= 13; c++) {
      ws.getRow(rNum).getCell(c).alignment = {
        horizontal: 'center',
        vertical: 'middle',
        wrapText: true,
      };
    }
    ws.getRow(rNum).height = 22;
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

    styleRowRange(ws, r, 13, { border: THIN_BORDER });
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(2).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };
    row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(13).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };

    for (let c = 4; c <= 12; c++) {
      const cell = row.getCell(c);
      cell.numFmt = NUM_FMT;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }

    row.height = estimateRowHeight([item.description], [widths[1]], 22);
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
  sumCols.forEach(([colLetter, colIdx, res]) => {
    const cell = ws.getRow(subRow).getCell(colIdx);
    cell.value =
      lastItemRow >= firstItemRow
        ? {
            formula: `SUM(${colLetter}${firstItemRow}:${colLetter}${lastItemRow})`,
            result: res,
          }
        : 0;
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, subRow, 13, {
    bold: true,
    fill: SUMMARY_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(subRow).height = 22;

  const cgstRow = subRow + 1;
  ws.getRow(cgstRow).getCell(2).value = `Add CGST @ ${settings.cgstPercent}%`;
  const cgstRes = [
    summary.woCgst,
    summary.prevCgst,
    summary.currCgst,
    summary.cumlCgst,
  ];
  sumCols.forEach(([colLetter, colIdx], i) => {
    const cell = ws.getRow(cgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetter}${subRow}*${cgstDec}`, result: cgstRes[i] };
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, cgstRow, 13, {
    bold: true,
    fill: META_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(cgstRow).height = 20;

  const sgstRow = subRow + 2;
  ws.getRow(sgstRow).getCell(2).value = `Add SGST @ ${settings.sgstPercent}%`;
  const sgstRes = [
    summary.woSgst,
    summary.prevSgst,
    summary.currSgst,
    summary.cumlSgst,
  ];
  sumCols.forEach(([colLetter, colIdx], i) => {
    const cell = ws.getRow(sgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetter}${subRow}*${sgstDec}`, result: sgstRes[i] };
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, sgstRow, 13, {
    bold: true,
    fill: META_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(sgstRow).height = 20;

  const totRow = subRow + 3;
  ws.getRow(totRow).getCell(2).value = 'Total Amount';
  const totRes = [
    summary.woTotal,
    summary.prevTotal,
    summary.currTotal,
    summary.cumlTotal,
  ];
  sumCols.forEach(([colLetter, colIdx], i) => {
    const cell = ws.getRow(totRow).getCell(colIdx);
    cell.value = {
      formula: `${colLetter}${subRow}+${colLetter}${cgstRow}+${colLetter}${sgstRow}`,
      result: totRes[i],
    };
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, totRow, 13, {
    bold: true,
    fill: summary.deductionsEnabled ? NET_FILL : GRAND_FILL,
    border: summary.deductionsEnabled ? THIN_BORDER : TOTAL_BORDER,
  });
  ws.getRow(totRow).height = 24;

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
      dedCols.forEach(([colLetter, colIdx, retVal]) => {
        const cell = ws.getRow(retRow!).getCell(colIdx);
        cell.value = { formula: `${colLetter}${retBaseRow}*${retDec}`, result: retVal };
        cell.numFmt = NUM_FMT;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      });
      styleRowRange(ws, retRow, 13, {
        bold: false,
        fill: META_FILL,
        border: THIN_BORDER,
        fontColor: 'FF92400E',
      });
      ws.getRow(retRow).height = 20;
      dedCurRow++;
    }

    if (summary.tdsEnabled) {
      tdsRow = dedCurRow;
      ws.getRow(tdsRow).getCell(2).value = `Less: TDS @ ${summary.tdsPercent}% (u/s 393(1) / 194C)`;
      ws.getRow(tdsRow).getCell(13).value = 'On Basic (Excl. GST)';
      dedCols.forEach(([colLetter, colIdx, , tdsVal]) => {
        const cell = ws.getRow(tdsRow!).getCell(colIdx);
        cell.value = { formula: `${colLetter}${subRow}*${tdsDec}`, result: tdsVal };
        cell.numFmt = NUM_FMT;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      });
      styleRowRange(ws, tdsRow, 13, {
        bold: false,
        fill: META_FILL,
        border: THIN_BORDER,
        fontColor: 'FF9F1239',
      });
      ws.getRow(tdsRow).height = 20;
      dedCurRow++;
    }

    const netDedRow = dedCurRow;
    ws.getRow(netDedRow).getCell(2).value = 'Net Payable Amount (After Deductions)';
    dedCols.forEach(([colLetter, colIdx, , , netVal]) => {
      const cell = ws.getRow(netDedRow).getCell(colIdx);
      let netFormula = `${colLetter}${totRow}`;
      if (retRow !== null) netFormula += `-${colLetter}${retRow}`;
      if (tdsRow !== null) netFormula += `-${colLetter}${tdsRow}`;
      cell.value = {
        formula: netFormula,
        result: netVal,
      };
      cell.numFmt = NUM_FMT;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    });
    styleRowRange(ws, netDedRow, 13, {
      bold: true,
      fill: GRAND_FILL,
      border: TOTAL_BORDER,
    });
    ws.getRow(netDedRow).height = 24;
  }
}

function buildAbstractSheet(
  wb: ExcelJS.Workbook,
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: SheetTracking
) {
  const ws = safeAddWorksheet(wb, 'Abstract', {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const widths = [9, 36, 9, 13, 13, 16, 13, 13, 14, 16, 16, 16, 18];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:M1');
  const tCell = ws.getCell('A1');
  tCell.value = 'ABSTRACT OF BILL';
  tCell.alignment = { horizontal: 'center', vertical: 'middle' };
  tCell.font = {
    name: 'Calibri',
    size: 14,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  tCell.fill = HEADER_FILL;
  ws.getRow(1).height = 28;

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

    for (let c = 1; c <= 13; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = META_FILL;
      cell.alignment = { vertical: 'middle', wrapText: true };
      cell.font = { name: 'Calibri', size: 10, bold: c === 1 || c === 10 };
    }
    ws.getRow(r).height = 20;
  });

  ws.getRow(6).height = 8;

  const hRowNum = 7;
  const headers = [
    'SR.NO.',
    'ITEM DESCRIPTION',
    'UOM',
    'WO QTY',
    'RATE',
    'Work Order Amount',
    'Previous Qty',
    'Current Qty',
    'Cumulative Qty',
    'Previous Amount',
    'Current Amount',
    'Cuml. Amount',
    'REMARKS',
  ];
  const hRow = ws.getRow(hRowNum);
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRowRange(ws, hRowNum, 13, {
    bold: true,
    fill: HEADER_FILL,
    border: THIN_BORDER,
    fontColor: 'FFFFFFFF',
  });
  hRow.height = 28;

  const firstItemRow = 8;
  let currentRow = firstItemRow;

  summary.items.forEach((item, idx) => {
    const r = currentRow;
    const c = tracking.cumlRows[idx];
    const measRef = tracking.measNetCells[idx];
    const row = ws.getRow(r);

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
    row.getCell(13).value = {
      formula: `CUMULATIVE!M${c}`,
      result: item.remarks || '',
    };

    styleRowRange(ws, r, 13, { border: THIN_BORDER });
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(2).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };
    row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(13).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };

    for (let col = 4; col <= 12; col++) {
      const cell = row.getCell(col);
      cell.numFmt = NUM_FMT;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }

    row.height = estimateRowHeight([item.description], [widths[1]], 22);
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
  amtCols.forEach(([colLetter, colIdx, res]) => {
    const cell = ws.getRow(totAmtRow).getCell(colIdx);
    cell.value =
      lastItemRow >= firstItemRow
        ? {
            formula: `SUM(${colLetter}${firstItemRow}:${colLetter}${lastItemRow})`,
            result: res,
          }
        : 0;
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, totAmtRow, 13, {
    bold: true,
    fill: SUMMARY_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(totAmtRow).height = 22;

  const cgstRow = totAmtRow + 1;
  ws.getRow(cgstRow).getCell(2).value = `CGST ${settings.cgstPercent}%`;
  const cgstRes = [
    summary.woCgst,
    summary.prevCgst,
    summary.currCgst,
    summary.cumlCgst,
  ];
  amtCols.forEach(([colLetter, colIdx], i) => {
    const cell = ws.getRow(cgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetter}${totAmtRow}*${cgstDec}`, result: cgstRes[i] };
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, cgstRow, 13, {
    bold: true,
    fill: META_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(cgstRow).height = 20;

  const sgstRow = totAmtRow + 2;
  ws.getRow(sgstRow).getCell(2).value = `SGST ${settings.sgstPercent}%`;
  const sgstRes = [
    summary.woSgst,
    summary.prevSgst,
    summary.currSgst,
    summary.cumlSgst,
  ];
  amtCols.forEach(([colLetter, colIdx], i) => {
    const cell = ws.getRow(sgstRow).getCell(colIdx);
    cell.value = { formula: `${colLetter}${totAmtRow}*${sgstDec}`, result: sgstRes[i] };
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, sgstRow, 13, {
    bold: true,
    fill: META_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(sgstRow).height = 20;

  const grandRow = totAmtRow + 3;
  ws.getRow(grandRow).getCell(2).value = 'TOTAL AMOUNT';
  const totRes = [
    summary.woTotal,
    summary.prevTotal,
    summary.currTotal,
    summary.cumlTotal,
  ];
  amtCols.forEach(([colLetter, colIdx], i) => {
    const cell = ws.getRow(grandRow).getCell(colIdx);
    cell.value = {
      formula: `${colLetter}${totAmtRow}+${colLetter}${cgstRow}+${colLetter}${sgstRow}`,
      result: totRes[i],
    };
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, grandRow, 13, {
    bold: true,
    fill: NET_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(grandRow).height = 22;

  const netPayRow = totAmtRow + 4;
  ws.getRow(netPayRow).getCell(2).value = 'NET Payable Amount';
  const netCell = ws.getRow(netPayRow).getCell(11);
  netCell.value = { formula: `K${grandRow}`, result: summary.currTotal };
  netCell.numFmt = NUM_FMT;
  netCell.alignment = { horizontal: 'right', vertical: 'middle' };
  styleRowRange(ws, netPayRow, 13, {
    bold: true,
    fill: GRAND_FILL,
    border: TOTAL_BORDER,
  });
  ws.getRow(netPayRow).height = 24;
}

function buildTaxInvoiceSheet(
  wb: ExcelJS.Workbook,
  sheetName: 'Tax Invoice' | 'PROFORMA TAX INVOICE',
  settings: ProjectSettings,
  summary: BillingSummary,
  tracking: SheetTracking,
  showZeroQtyItems: boolean
) {
  const ws = safeAddWorksheet(wb, sheetName, {
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });

  const widths = [7, 34, 12, 8, 12, 12, 15, 15, 10, 14, 10, 14];
  ws.columns = widths.map((w) => ({ width: w }));

  ws.mergeCells('A1:L1');
  const titleCell = ws.getCell('A1');
  titleCell.value = sheetName.toUpperCase();
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  titleCell.font = {
    name: 'Calibri',
    size: 15,
    bold: true,
    color: { argb: 'FFFFFFFF' },
  };
  titleCell.fill = HEADER_FILL;
  ws.getRow(1).height = 30;

  ws.mergeCells('A2:F4');
  ws.getCell('A2').value =
    `${settings.contractorName}\n${settings.contractorAddress}\nGSTIN: ${settings.contractorGstin}  |  PAN: ${settings.contractorPan}`;
  ws.getCell('A2').alignment = {
    vertical: 'top',
    horizontal: 'left',
    wrapText: true,
  };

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
  ws.getCell('A5').alignment = {
    vertical: 'top',
    horizontal: 'left',
    wrapText: true,
  };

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
    for (let c = 1; c <= 12; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = META_FILL;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: c === 7 || (r === 2 && c === 1),
      };
      if (c >= 7) {
        cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
      }
    }
    ws.getRow(r).height = r === 2 || r === 5 ? 26 : 20;
  }

  ws.getRow(8).height = 8;

  const hRowNum = 9;
  const headers = [
    'Sr.No.',
    'Description of Service/Goods',
    'SAC/HSN Code',
    'UOM',
    'Qty',
    'Rate',
    'Total Value',
    'Taxable Value',
    'CGST Rate',
    'CGST Amt',
    'SGST Rate',
    'SGST Amt',
  ];
  const hRow = ws.getRow(hRowNum);
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  });
  styleRowRange(ws, hRowNum, 12, {
    bold: true,
    fill: HEADER_FILL,
    border: THIN_BORDER,
    fontColor: 'FFFFFFFF',
  });
  hRow.height = 28;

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

    row.getCell(1).value = seqIdx + 1;
    row.getCell(2).value = {
      formula: `Abstract!B${absRow}`,
      result: item.description,
    };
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

    styleRowRange(ws, r, 12, { border: THIN_BORDER });
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(2).alignment = {
      horizontal: 'left',
      vertical: 'middle',
      wrapText: true,
    };
    row.getCell(3).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(4).alignment = { horizontal: 'center', vertical: 'middle' };

    [5, 6, 7, 8, 10, 12].forEach((c) => {
      row.getCell(c).numFmt = NUM_FMT;
      row.getCell(c).alignment = { horizontal: 'right', vertical: 'middle' };
    });

    [9, 11].forEach((c) => {
      row.getCell(c).numFmt = pctFmt;
      row.getCell(c).alignment = { horizontal: 'center', vertical: 'middle' };
    });

    row.height = estimateRowHeight([item.description], [widths[1]], 22);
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
  invSumCols.forEach(([colLetter, colIdx, res]) => {
    const cell = ws.getRow(invTotRow).getCell(colIdx);
    cell.value =
      lastInvRow >= firstInvRow
        ? {
            formula: `SUM(${colLetter}${firstInvRow}:${colLetter}${lastInvRow})`,
            result: res,
          }
        : 0;
    cell.numFmt = NUM_FMT;
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
  });
  styleRowRange(ws, invTotRow, 12, {
    bold: true,
    fill: SUMMARY_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(invTotRow).height = 22;

  const grandTotal = invTaxableTotal + invCgstTotal + invSgstTotal;

  const figRow = invTotRow + 1;
  ws.mergeCells(`A${figRow}:I${figRow}`);
  ws.mergeCells(`J${figRow}:L${figRow}`);
  ws.getCell(`A${figRow}`).value = 'Total Invoice Value (In Figure)';
  ws.getCell(`A${figRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(`J${figRow}`).value = {
    formula: `H${invTotRow}+J${invTotRow}+L${invTotRow}`,
    result: grandTotal,
  };
  ws.getCell(`J${figRow}`).numFmt = NUM_FMT;
  ws.getCell(`J${figRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
  styleRowRange(ws, figRow, 12, {
    bold: true,
    fill: GRAND_FILL,
    border: TOTAL_BORDER,
    fontSize: 11,
  });
  ws.getRow(figRow).height = 24;

  const wordsRow = invTotRow + 2;
  ws.mergeCells(`A${wordsRow}:C${wordsRow}`);
  ws.mergeCells(`D${wordsRow}:L${wordsRow}`);
  ws.getCell(`A${wordsRow}`).value = 'Total Invoice Value (In Words)';
  ws.getCell(`D${wordsRow}`).value = numberToIndianWords(grandTotal);
  ws.getCell(`A${wordsRow}`).alignment = { horizontal: 'left', vertical: 'middle' };
  ws.getCell(`D${wordsRow}`).alignment = {
    horizontal: 'left',
    vertical: 'middle',
    wrapText: true,
  };
  styleRowRange(ws, wordsRow, 12, {
    bold: true,
    fill: META_FILL,
    border: THIN_BORDER,
  });
  ws.getRow(wordsRow).height = 24;

  let lastSummaryRow = wordsRow;
  const dedCfg = getDeductionConfig(settings);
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
    styleRowRange(ws, dedHdrRow, 12, {
      bold: true,
      fill: SUMMARY_FILL,
      border: THIN_BORDER,
    });
    ws.getRow(dedHdrRow).height = 20;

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
      ws.getCell(`J${retRow}`).numFmt = NUM_FMT;
      ws.getCell(`J${retRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
      styleRowRange(ws, retRow, 12, {
        bold: false,
        fill: META_FILL,
        border: THIN_BORDER,
        fontColor: 'FF92400E',
      });
      ws.getRow(retRow).height = 20;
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
      ws.getCell(`J${tdsRow}`).numFmt = NUM_FMT;
      ws.getCell(`J${tdsRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
      styleRowRange(ws, tdsRow, 12, {
        bold: false,
        fill: META_FILL,
        border: THIN_BORDER,
        fontColor: 'FF9F1239',
      });
      ws.getRow(tdsRow).height = 20;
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
    ws.getCell(`J${netRow}`).numFmt = NUM_FMT;
    ws.getCell(`J${netRow}`).alignment = { horizontal: 'right', vertical: 'middle' };
    styleRowRange(ws, netRow, 12, {
      bold: true,
      fill: GRAND_FILL,
      border: TOTAL_BORDER,
      fontSize: 11,
    });
    ws.getRow(netRow).height = 24;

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
    styleRowRange(ws, netWordsRow, 12, {
      bold: true,
      fill: META_FILL,
      border: THIN_BORDER,
    });
    ws.getRow(netWordsRow).height = 24;

    lastSummaryRow = netWordsRow;
  }

  const sigStart = lastSummaryRow + 2;
  ws.mergeCells(`I${sigStart}:L${sigStart}`);
  ws.getCell(`I${sigStart}`).value = settings.signatory;
  ws.getCell(`I${sigStart}`).alignment = {
    horizontal: 'center',
    vertical: 'middle',
  };
  ws.getCell(`I${sigStart}`).font = { name: 'Calibri', size: 11, bold: true };

  const sigEnd = sigStart + 3;
  ws.mergeCells(`I${sigEnd}:L${sigEnd}`);
  ws.getCell(`I${sigEnd}`).value = 'Authorised Signatory';
  ws.getCell(`I${sigEnd}`).alignment = {
    horizontal: 'center',
    vertical: 'middle',
  };
  ws.getCell(`I${sigEnd}`).font = { name: 'Calibri', size: 10, bold: true };
}

export async function buildLinkedBillingWorkbookBuffer(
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

  const tracking: SheetTracking = {
    measNetCells: [],
    measPrevCells: [],
    cumlRows: [],
    absRows: [],
  };

  buildMeasurementSheet(wb, settings, summary, tracking);
  buildCumulativeSheet(wb, settings, summary, tracking);
  buildAbstractSheet(wb, settings, summary, tracking);
  buildTaxInvoiceSheet(
    wb,
    'Tax Invoice',
    settings,
    summary,
    tracking,
    options.showZeroQtyItems
  );

  if (options.includeProforma) {
    buildTaxInvoiceSheet(
      wb,
      'PROFORMA TAX INVOICE',
      settings,
      summary,
      tracking,
      options.showZeroQtyItems
    );
  }

  if (bbsEnabled && options.bbs) {
    appendBbsSheetsToWorkbook(wb, settings, options.bbs, linkedItem?.rate);
  }

  return workbookToUint8Array(wb);
}
