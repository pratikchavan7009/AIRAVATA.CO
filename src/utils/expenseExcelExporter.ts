import ExcelJS from 'exceljs';
import type { ProjectSettings } from '../types/billing.ts';
import {
  STANDARD_EXPENSE_CATEGORIES,
  type ExpensePaymentMode,
  type SiteExpense,
  type SiteExpensesData,
} from '../types/expenses.ts';
import {
  buildPettyCashLedger,
  computeExpenseGstBreakdown,
  computeVendorUdhaarSummaries,
  getExpenseDisplayStatus,
  getExpensePaidAmount,
  getExpensePendingAmount,
  roundMoney,
} from './expenseCalculator.ts';
import { formatDateDDMMYYYY, formatMonthLabel } from './workerCalculator.ts';

const CHARCOAL_FILL = 'FF111827';
const SLATE_SUB_FILL = 'FF1F2937';
const SECTION_FILL = 'FFE5E7EB';
const SUB_HEADER_FILL = 'FFF3F4F6';
const TOTAL_FILL = 'FFE2E8F0';
const ZEBRA_FILL = 'FFF9FAFB';
const GREEN_FILL = 'FFDCFCE7';
const AMBER_FILL = 'FFFEF3C7';
const RED_FILL = 'FFFEE2E2';
const BLUE_FILL = 'FFDBEAFE';

const INR_FMT = '"Rs. "#,##0.00';
const PCT_FMT = '0.0%';
const QTY_FMT = '#,##0.##';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const TOTAL_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF64748B' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'double', color: { argb: 'FF111827' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

export interface ExpenseExcelExportParams {
  data: SiteExpensesData;
  periodExpenses: SiteExpense[];
  settings: ProjectSettings;
  monthKey: string;
  allMonths: boolean;
  siteFilter: string;
}

function styleBanner(
  ws: ExcelJS.Worksheet,
  lastCol: string,
  title: string,
  subtitle: string,
  meta: string
) {
  ws.mergeCells(`A1:${lastCol}1`);
  const c1 = ws.getCell('A1');
  c1.value = title;
  c1.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
  c1.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells(`A2:${lastCol}2`);
  const c2 = ws.getCell('A2');
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFE5E7EB' } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_SUB_FILL } };
  c2.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(2).height = 20;

  ws.mergeCells(`A3:${lastCol}3`);
  const c3 = ws.getCell('A3');
  c3.value = meta;
  c3.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
  c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_HEADER_FILL } };
  c3.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(3).height = 18;
}

function getPeriodTag(monthKey: string, allMonths: boolean): string {
  return allMonths ? 'All_Months' : monthKey;
}

export async function buildSiteExpensesWorkbook(
  params: ExpenseExcelExportParams
): Promise<{ workbook: ExcelJS.Workbook; filename: string }> {
  const { data, periodExpenses, settings, monthKey, allMonths, siteFilter } = params;
  const periodLabel = allMonths ? 'All Months' : formatMonthLabel(monthKey);
  const siteLabel = siteFilter === 'ALL' ? settings.projectName || 'All Sites' : siteFilter;
  const contractor = settings.contractorName || 'SS Construction';
  const periodTag = getPeriodTag(monthKey, allMonths);
  const filename = `Airavata_Site_Expenses_${periodTag}.xlsx`;

  const wb = new ExcelJS.Workbook();
  wb.creator = contractor;
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  // Create tabs in exact requested order:
  // 1. EXPENSE SUMMARY, 2. EXPENSE REGISTER, 3. PETTY CASH BOOK
  const wsSummary = wb.addWorksheet('EXPENSE SUMMARY', {
    properties: { tabColor: { argb: 'FF1E293B' } },
    views: [{ state: 'frozen', ySplit: 4, showGridLines: false }],
  });
  const wsRegister = wb.addWorksheet('EXPENSE REGISTER', {
    properties: { tabColor: { argb: 'FF0F766E' } },
    views: [{ state: 'frozen', ySplit: 4, showGridLines: false }],
  });
  const wsPetty = wb.addWorksheet('PETTY CASH BOOK', {
    properties: { tabColor: { argb: 'FFB45309' } },
    views: [{ state: 'frozen', ySplit: 4, showGridLines: false }],
  });

  // =========================================================================
  // TAB 2: EXPENSE REGISTER (Populated first so row indices power Tab 1)
  // =========================================================================
  styleBanner(
    wsRegister,
    'S',
    `${contractor.toUpperCase()} — SITE EXPENSE REGISTER`,
    `Project / Site: ${siteLabel}  |  Period: ${periodLabel}  |  WO No.: ${settings.woNo || '-'}`,
    `GSTIN: ${settings.contractorGstin || '-'}  |  Live Formulas: Total = Qty x Rate (where entered), Pending = Total - Paid, Totals = SUM()`
  );

  const regHeaders = [
    'Sr.No',
    'Date',
    'Site',
    'Category',
    'Description',
    'Vendor / Party',
    'Bill No.',
    'Qty',
    'Unit',
    'Rate',
    'Taxable / Base Amt',
    'GST Amt',
    'Total Amount',
    'Paid Amount',
    'Pending Balance',
    'Mode',
    'Status',
    'Paid By',
    'Notes',
  ];

  const regHeaderRow = wsRegister.getRow(4);
  regHeaderRow.height = 24;
  regHeaders.forEach((h, idx) => {
    const cell = regHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
    cell.alignment = {
      horizontal: idx >= 7 && idx <= 14 ? 'right' : idx === 0 || idx === 1 || idx === 15 || idx === 16 ? 'center' : 'left',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  const sortedExpenses = [...periodExpenses].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.id.localeCompare(b.id);
  });

  const regStartRow = 5;
  let totalBaseCalc = 0;
  let totalGstCalc = 0;
  let totalAmtCalc = 0;
  let totalPaidCalc = 0;
  let totalPendingCalc = 0;

  if (sortedExpenses.length === 0) {
    // Keep at least 1 placeholder row so SUMIF ranges are always valid in Excel
    const r = regStartRow;
    const row = wsRegister.getRow(r);
    row.getCell(1).value = 1;
    row.getCell(5).value = 'No expenses recorded for this period';
    row.getCell(11).value = 0;
    row.getCell(12).value = 0;
    row.getCell(13).value = 0;
    row.getCell(14).value = 0;
    row.getCell(15).value = { formula: `M${r}-N${r}`, result: 0 };
    for (let c = 1; c <= 19; c++) {
      row.getCell(c).border = THIN_BORDER;
      row.getCell(c).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    }
  } else {
    sortedExpenses.forEach((exp, idx) => {
      const r = regStartRow + idx;
      const row = wsRegister.getRow(r);
      row.height = 20;

      const hasQtyRate =
        typeof exp.qty === 'number' &&
        exp.qty > 0 &&
        typeof exp.unitRate === 'number' &&
        exp.unitRate > 0;
      const computedAmt = hasQtyRate ? roundMoney(exp.qty! * exp.unitRate!) : roundMoney(exp.amount);
      const gstPct = exp.hasGst ? exp.gstPercent ?? 18 : 0;
      const { taxableValue, gstAmount } = computeExpenseGstBreakdown(
        computedAmt,
        exp.hasGst,
        gstPct
      );
      const paidAmt = getExpensePaidAmount(exp);
      const pendingAmt = roundMoney(Math.max(0, computedAmt - paidAmt));
      const status = getExpenseDisplayStatus(exp);

      totalBaseCalc = roundMoney(totalBaseCalc + taxableValue);
      totalGstCalc = roundMoney(totalGstCalc + gstAmount);
      totalAmtCalc = roundMoney(totalAmtCalc + computedAmt);
      totalPaidCalc = roundMoney(totalPaidCalc + paidAmt);
      totalPendingCalc = roundMoney(totalPendingCalc + pendingAmt);

      row.getCell(1).value = idx + 1;
      row.getCell(2).value = formatDateDDMMYYYY(exp.date);
      row.getCell(3).value = exp.siteName;
      row.getCell(4).value = exp.category;
      row.getCell(5).value = exp.title;
      row.getCell(6).value = exp.vendorName;
      row.getCell(7).value = exp.billNo || '-';
      row.getCell(8).value = hasQtyRate ? exp.qty : null;
      row.getCell(9).value = hasQtyRate ? exp.unit || '' : '';
      row.getCell(10).value = hasQtyRate ? exp.unitRate : null;

      // Live Total Amount = H{r}*J{r} when Qty & Rate exist
      row.getCell(13).value = hasQtyRate
        ? { formula: `H${r}*J${r}`, result: computedAmt }
        : computedAmt;

      // Live Taxable / Base Amt & GST Amt
      if (exp.hasGst && gstPct > 0) {
        row.getCell(11).value = {
          formula: `ROUND(M${r}/(1+${gstPct}/100),2)`,
          result: taxableValue,
        };
        row.getCell(12).value = {
          formula: `M${r}-K${r}`,
          result: gstAmount,
        };
      } else {
        row.getCell(11).value = { formula: `M${r}`, result: computedAmt };
        row.getCell(12).value = 0;
      }

      // Paid Amount & Live Pending Balance (=M{r}-N{r})
      row.getCell(14).value = paidAmt;
      row.getCell(15).value = { formula: `M${r}-N${r}`, result: pendingAmt };
      row.getCell(16).value = exp.paymentMode;
      row.getCell(17).value = status === 'PAID' ? 'Paid' : status === 'PARTIAL' ? 'Partial' : 'Pending';
      row.getCell(18).value = exp.paidBy;
      row.getCell(19).value = exp.note || '';

      const isZebra = idx % 2 === 1;
      for (let c = 1; c <= 19; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
        cell.border = THIN_BORDER;
        if (isZebra) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        if (c === 1 || c === 2 || c === 9 || c === 16 || c === 17) {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (c === 8 || (c >= 10 && c <= 15)) {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        } else {
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        }
      }

      row.getCell(8).numFmt = QTY_FMT;
      [10, 11, 12, 13, 14, 15].forEach((c) => {
        row.getCell(c).numFmt = INR_FMT;
      });
      row.getCell(13).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF111827' } };

      const statusCell = row.getCell(17);
      if (status === 'PAID') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_FILL } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF15803D' } };
      } else if (status === 'PARTIAL') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
      } else {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: RED_FILL } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB91C1C' } };
      }
    });
  }

  const regEndRow = Math.max(regStartRow, regStartRow + sortedExpenses.length - 1);
  const regTotalRow = regEndRow + 1;
  const regTot = wsRegister.getRow(regTotalRow);
  regTot.height = 24;
  regTot.getCell(1).value = '';
  regTot.getCell(5).value = `GRAND TOTAL (${sortedExpenses.length} ${
    sortedExpenses.length === 1 ? 'BILL' : 'BILLS'
  })`;
  regTot.getCell(11).value = {
    formula: `SUM(K${regStartRow}:K${regEndRow})`,
    result: totalBaseCalc,
  };
  regTot.getCell(12).value = {
    formula: `SUM(L${regStartRow}:L${regEndRow})`,
    result: totalGstCalc,
  };
  regTot.getCell(13).value = {
    formula: `SUM(M${regStartRow}:M${regEndRow})`,
    result: totalAmtCalc,
  };
  regTot.getCell(14).value = {
    formula: `SUM(N${regStartRow}:N${regEndRow})`,
    result: totalPaidCalc,
  };
  regTot.getCell(15).value = {
    formula: `SUM(O${regStartRow}:O${regEndRow})`,
    result: totalPendingCalc,
  };

  for (let c = 1; c <= 19; c++) {
    const cell = regTot.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.border = TOTAL_BORDER;
    if (c >= 11 && c <= 15) {
      cell.numFmt = INR_FMT;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    } else {
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
    }
  }

  wsRegister.columns = [
    { width: 7 },
    { width: 13 },
    { width: 15 },
    { width: 22 },
    { width: 32 },
    { width: 24 },
    { width: 14 },
    { width: 9 },
    { width: 9 },
    { width: 13 },
    { width: 16 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 11 },
    { width: 11 },
    { width: 18 },
    { width: 28 },
  ];

  // =========================================================================
  // TAB 3: PETTY CASH BOOK (Chronological with Live Running Balance Formulas)
  // =========================================================================
  const pettyLedger = buildPettyCashLedger(data, {
    monthKey,
    allMonths,
    siteName: siteFilter,
  });

  styleBanner(
    wsPetty,
    'I',
    `${contractor.toUpperCase()} — SITE PETTY CASH / CASH-IN-HAND BOOK`,
    `Project / Site: ${siteLabel}  |  Period: ${periodLabel}`,
    `Chronological Cash-In Float & Cash-Out Register — Live Running Balance Formula (=PrevBal + CashIn - CashOut)`
  );

  const pettyHeaders = [
    'Sr.No',
    'Date',
    'Site',
    'Particulars',
    'Party / Supervisor',
    'Cash In (+)',
    'Cash Out (-)',
    'Running Balance',
    'Notes',
  ];
  const pettyHeadRow = wsPetty.getRow(4);
  pettyHeadRow.height = 24;
  pettyHeaders.forEach((h, idx) => {
    const cell = pettyHeadRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
    cell.alignment = {
      horizontal: idx >= 5 && idx <= 7 ? 'right' : idx <= 1 ? 'center' : 'left',
      vertical: 'middle',
    };
    cell.border = THIN_BORDER;
  });

  const pettyStartRow = 5;
  if (pettyLedger.rows.length === 0) {
    const r = pettyStartRow;
    const row = wsPetty.getRow(r);
    row.getCell(1).value = 1;
    row.getCell(4).value = 'No petty cash transactions recorded for this period';
    row.getCell(6).value = 0;
    row.getCell(7).value = 0;
    row.getCell(8).value = { formula: `F${r}-G${r}`, result: 0 };
    for (let c = 1; c <= 9; c++) {
      row.getCell(c).border = THIN_BORDER;
      row.getCell(c).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    }
    [6, 7, 8].forEach((c) => {
      row.getCell(c).numFmt = INR_FMT;
    });
  } else {
    pettyLedger.rows.forEach((item, idx) => {
      const r = pettyStartRow + idx;
      const row = wsPetty.getRow(r);
      row.height = 20;

      row.getCell(1).value = idx + 1;
      row.getCell(2).value = formatDateDDMMYYYY(item.date);
      row.getCell(3).value = item.siteName;
      row.getCell(4).value = item.particulars;
      row.getCell(5).value = item.partyOrPerson;
      row.getCell(6).value = item.cashIn;
      row.getCell(7).value = item.cashOut;
      row.getCell(8).value =
        idx === 0
          ? { formula: `F${r}-G${r}`, result: item.runningBalance }
          : { formula: `H${r - 1}+F${r}-G${r}`, result: item.runningBalance };
      row.getCell(9).value = item.note || '';

      const isZebra = idx % 2 === 1;
      for (let c = 1; c <= 9; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
        cell.border = THIN_BORDER;
        if (isZebra) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        cell.alignment = {
          horizontal: c >= 6 && c <= 8 ? 'right' : c <= 2 ? 'center' : 'left',
          vertical: 'middle',
        };
      }
      [6, 7, 8].forEach((c) => {
        row.getCell(c).numFmt = INR_FMT;
      });
      if (item.cashIn > 0) {
        row.getCell(6).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
      }
      if (item.cashOut > 0) {
        row.getCell(7).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
      }
      row.getCell(8).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF111827' } };
    });
  }

  const pettyEndRow = Math.max(pettyStartRow, pettyStartRow + pettyLedger.rows.length - 1);
  const pettyClosingRow = pettyEndRow + 1;
  const pTot = wsPetty.getRow(pettyClosingRow);
  pTot.height = 24;
  pTot.getCell(4).value = 'CLOSING CASH-IN-HAND BALANCE';
  pTot.getCell(6).value = {
    formula: `SUM(F${pettyStartRow}:F${pettyEndRow})`,
    result: pettyLedger.totalCashIn,
  };
  pTot.getCell(7).value = {
    formula: `SUM(G${pettyStartRow}:G${pettyEndRow})`,
    result: pettyLedger.totalCashOut,
  };
  pTot.getCell(8).value = {
    formula: `F${pettyClosingRow}-G${pettyClosingRow}`,
    result: pettyLedger.balanceInHand,
  };

  for (let c = 1; c <= 9; c++) {
    const cell = pTot.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: c === 8 ? GREEN_FILL : TOTAL_FILL },
    };
    cell.border = TOTAL_BORDER;
    if (c >= 6 && c <= 8) {
      cell.numFmt = INR_FMT;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  wsPetty.columns = [
    { width: 7 },
    { width: 13 },
    { width: 16 },
    { width: 36 },
    { width: 22 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 30 },
  ];

  // =========================================================================
  // TAB 1: EXPENSE SUMMARY (100% Live Cross-Sheet Formulas!)
  // =========================================================================
  styleBanner(
    wsSummary,
    'F',
    `${contractor.toUpperCase()} — SITE EXPENSES EXECUTIVE SUMMARY`,
    `Project / Site: ${siteLabel}  |  Period: ${periodLabel}  |  WO No.: ${settings.woNo || '-'}`,
    `Client: ${settings.buyerName || '-'}  |  GSTIN: ${settings.contractorGstin || '-'}  |  All figures linked via live Excel formulas`
  );

  const regSheet = `'EXPENSE REGISTER'`;
  const pettySheet = `'PETTY CASH BOOK'`;
  const catRange = `${regSheet}!$D$${regStartRow}:$D$${regEndRow}`;
  const vendorRange = `${regSheet}!$F$${regStartRow}:$F$${regEndRow}`;
  const modeRange = `${regSheet}!$P$${regStartRow}:$P$${regEndRow}`;
  const totalRange = `${regSheet}!$M$${regStartRow}:$M$${regEndRow}`;
  const paidRange = `${regSheet}!$N$${regStartRow}:$N$${regEndRow}`;
  const pendingRange = `${regSheet}!$O$${regStartRow}:$O$${regEndRow}`;

  let curRow = 5;

  const addSectionTitle = (title: string) => {
    wsSummary.mergeCells(`A${curRow}:F${curRow}`);
    const cell = wsSummary.getCell(`A${curRow}`);
    cell.value = title;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF111827' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SECTION_FILL } };
    cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    wsSummary.getRow(curRow).height = 22;
    curRow += 1;
  };

  const addTableHeader = (headers: string[]) => {
    const r = wsSummary.getRow(curRow);
    r.height = 22;
    headers.forEach((h, i) => {
      const c = r.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
      c.alignment = { horizontal: i === 0 ? 'left' : 'right', vertical: 'middle' };
      c.border = THIN_BORDER;
    });
    curRow += 1;
  };

  // --- TABLE 1: CATEGORY-WISE BREAKDOWN ---
  addSectionTitle('1. CATEGORY-WISE EXPENSE BREAKDOWN (LINKED TO EXPENSE REGISTER)');
  addTableHeader(['Category', 'Total Spend', 'Paid Amount', 'Pending Udhaar', '% Share', 'Bills']);

  const allCategories = Array.from(
    new Set<string>([
      ...STANDARD_EXPENSE_CATEGORIES,
      ...sortedExpenses.map((e) => e.category),
    ])
  );
  const catStartRow = curRow;
  const catTotalRow = catStartRow + allCategories.length;

  allCategories.forEach((cat, idx) => {
    const r = curRow;
    const row = wsSummary.getRow(r);
    row.height = 20;

    const matching = sortedExpenses.filter((e) => e.category === cat);
    const catTot = roundMoney(matching.reduce((s, e) => s + e.amount, 0));
    const catPaid = roundMoney(matching.reduce((s, e) => s + getExpensePaidAmount(e), 0));
    const catPend = roundMoney(matching.reduce((s, e) => s + getExpensePendingAmount(e), 0));
    const share = totalAmtCalc > 0 ? catTot / totalAmtCalc : 0;

    row.getCell(1).value = cat;
    row.getCell(2).value = { formula: `SUMIF(${catRange},A${r},${totalRange})`, result: catTot };
    row.getCell(3).value = { formula: `SUMIF(${catRange},A${r},${paidRange})`, result: catPaid };
    row.getCell(4).value = { formula: `SUMIF(${catRange},A${r},${pendingRange})`, result: catPend };
    row.getCell(5).value = {
      formula: `IF($B$${catTotalRow}>0,B${r}/$B$${catTotalRow},0)`,
      result: share,
    };
    row.getCell(6).value = { formula: `COUNTIF(${catRange},A${r})`, result: matching.length };

    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
    curRow += 1;
  });

  // Table 1 Grand Total Row
  {
    const r = curRow;
    const row = wsSummary.getRow(r);
    row.height = 23;
    row.getCell(1).value = 'GRAND TOTAL (ALL CATEGORIES)';
    row.getCell(2).value = {
      formula: `SUM(B${catStartRow}:B${catTotalRow - 1})`,
      result: totalAmtCalc,
    };
    row.getCell(3).value = {
      formula: `SUM(C${catStartRow}:C${catTotalRow - 1})`,
      result: totalPaidCalc,
    };
    row.getCell(4).value = {
      formula: `SUM(D${catStartRow}:D${catTotalRow - 1})`,
      result: totalPendingCalc,
    };
    row.getCell(5).value = {
      formula: `SUM(E${catStartRow}:E${catTotalRow - 1})`,
      result: totalAmtCalc > 0 ? 1 : 0,
    };
    row.getCell(6).value = {
      formula: `SUM(F${catStartRow}:F${catTotalRow - 1})`,
      result: sortedExpenses.length,
    };
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
      cell.border = TOTAL_BORDER;
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
    curRow += 2;
  }

  // --- TABLE 2: PAYMENT MODE SUMMARY ---
  addSectionTitle('2. PAYMENT MODE SUMMARY (CASH / UPI / BANK / CREDIT)');
  addTableHeader(['Payment Mode', 'Total Billed', 'Paid Amount', 'Pending Udhaar', '% Share', 'Bills']);

  const modes: ExpensePaymentMode[] = ['Cash', 'UPI', 'Bank', 'Credit'];
  const modeStartRow = curRow;
  const modeTotalRow = modeStartRow + modes.length;

  modes.forEach((mode, idx) => {
    const r = curRow;
    const row = wsSummary.getRow(r);
    row.height = 20;
    const matching = sortedExpenses.filter((e) => e.paymentMode === mode);
    const mTot = roundMoney(matching.reduce((s, e) => s + e.amount, 0));
    const mPaid = roundMoney(matching.reduce((s, e) => s + getExpensePaidAmount(e), 0));
    const mPend = roundMoney(matching.reduce((s, e) => s + getExpensePendingAmount(e), 0));

    row.getCell(1).value = mode;
    row.getCell(2).value = { formula: `SUMIF(${modeRange},A${r},${totalRange})`, result: mTot };
    row.getCell(3).value = { formula: `SUMIF(${modeRange},A${r},${paidRange})`, result: mPaid };
    row.getCell(4).value = { formula: `SUMIF(${modeRange},A${r},${pendingRange})`, result: mPend };
    row.getCell(5).value = {
      formula: `IF($B$${modeTotalRow}>0,B${r}/$B$${modeTotalRow},0)`,
      result: totalAmtCalc > 0 ? mTot / totalAmtCalc : 0,
    };
    row.getCell(6).value = { formula: `COUNTIF(${modeRange},A${r})`, result: matching.length };

    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
    curRow += 1;
  });

  {
    const r = curRow;
    const row = wsSummary.getRow(r);
    row.height = 23;
    row.getCell(1).value = 'TOTAL ACROSS PAYMENT MODES';
    row.getCell(2).value = { formula: `SUM(B${modeStartRow}:B${modeTotalRow - 1})`, result: totalAmtCalc };
    row.getCell(3).value = { formula: `SUM(C${modeStartRow}:C${modeTotalRow - 1})`, result: totalPaidCalc };
    row.getCell(4).value = { formula: `SUM(D${modeStartRow}:D${modeTotalRow - 1})`, result: totalPendingCalc };
    row.getCell(5).value = {
      formula: `SUM(E${modeStartRow}:E${modeTotalRow - 1})`,
      result: totalAmtCalc > 0 ? 1 : 0,
    };
    row.getCell(6).value = {
      formula: `SUM(F${modeStartRow}:F${modeTotalRow - 1})`,
      result: sortedExpenses.length,
    };
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
      cell.border = TOTAL_BORDER;
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
    curRow += 2;
  }

  // --- TABLE 3: VENDOR PAYABLES SUMMARY ---
  addSectionTitle('3. VENDOR PAYABLES (UDHAAR) SUMMARY');
  addTableHeader(['Vendor / Supplier Name', 'Total Billed', 'Total Paid', 'Pending Udhaar', '% Share', 'Bills']);

  const vendorSummaries = computeVendorUdhaarSummaries(sortedExpenses);
  const venStartRow = curRow;
  const venCount = Math.max(1, vendorSummaries.length);
  const venTotalRow = venStartRow + venCount;

  if (vendorSummaries.length === 0) {
    const r = curRow;
    const row = wsSummary.getRow(r);
    row.getCell(1).value = 'No vendors recorded';
    row.getCell(2).value = 0;
    row.getCell(3).value = 0;
    row.getCell(4).value = 0;
    row.getCell(5).value = 0;
    row.getCell(6).value = 0;
    for (let c = 1; c <= 6; c++) row.getCell(c).border = THIN_BORDER;
    curRow += 1;
  } else {
    vendorSummaries.forEach((v, idx) => {
      const r = curRow;
      const row = wsSummary.getRow(r);
      row.height = 20;

      row.getCell(1).value = v.vendorName;
      row.getCell(2).value = {
        formula: `SUMIF(${vendorRange},A${r},${totalRange})`,
        result: v.totalBilled,
      };
      row.getCell(3).value = {
        formula: `SUMIF(${vendorRange},A${r},${paidRange})`,
        result: v.totalPaid,
      };
      row.getCell(4).value = {
        formula: `SUMIF(${vendorRange},A${r},${pendingRange})`,
        result: v.pendingBalance,
      };
      row.getCell(5).value = {
        formula: `IF($B$${venTotalRow}>0,B${r}/$B$${venTotalRow},0)`,
        result: totalAmtCalc > 0 ? v.totalBilled / totalAmtCalc : 0,
      };
      row.getCell(6).value = {
        formula: `COUNTIF(${vendorRange},A${r})`,
        result: v.totalBillsCount,
      };

      for (let c = 1; c <= 6; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
        cell.border = THIN_BORDER;
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
      }
      if (v.pendingBalance > 0) {
        row.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
        row.getCell(4).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
      }
      [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
      row.getCell(5).numFmt = PCT_FMT;
      curRow += 1;
    });
  }

  {
    const r = curRow;
    const row = wsSummary.getRow(r);
    row.height = 23;
    row.getCell(1).value = 'TOTAL VENDOR PAYABLES';
    row.getCell(2).value = { formula: `SUM(B${venStartRow}:B${venTotalRow - 1})`, result: totalAmtCalc };
    row.getCell(3).value = { formula: `SUM(C${venStartRow}:C${venTotalRow - 1})`, result: totalPaidCalc };
    row.getCell(4).value = { formula: `SUM(D${venStartRow}:D${venTotalRow - 1})`, result: totalPendingCalc };
    row.getCell(5).value = {
      formula: `SUM(E${venStartRow}:E${venTotalRow - 1})`,
      result: totalAmtCalc > 0 ? 1 : 0,
    };
    row.getCell(6).value = {
      formula: `SUM(F${venStartRow}:F${venTotalRow - 1})`,
      result: sortedExpenses.length,
    };
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
      cell.border = TOTAL_BORDER;
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
    curRow += 2;
  }

  // --- TABLE 4: GST ITC SUMMARY & PETTY CASH CLOSING BALANCE ---
  addSectionTitle('4. GST INPUT CREDIT (ITC) & PETTY CASH CLOSING SUMMARY');
  const kpiRows: Array<{ label: string; formula: string; result: number; fill: string }> = [
    {
      label: 'Total Taxable / Base Value (Excl. GST)',
      formula: `${regSheet}!K${regTotalRow}`,
      result: totalBaseCalc,
      fill: ZEBRA_FILL,
    },
    {
      label: 'Total GST Input Credit (ITC Tracked for CA Filing)',
      formula: `${regSheet}!L${regTotalRow}`,
      result: totalGstCalc,
      fill: BLUE_FILL,
    },
    {
      label: 'Gross Site Expenses (Incl. GST)',
      formula: `${regSheet}!M${regTotalRow}`,
      result: totalAmtCalc,
      fill: ZEBRA_FILL,
    },
    {
      label: 'Petty Cash Closing Balance in Hand (Linked to PETTY CASH BOOK)',
      formula: `${pettySheet}!H${pettyClosingRow}`,
      result: pettyLedger.balanceInHand,
      fill: GREEN_FILL,
    },
  ];

  kpiRows.forEach((kr) => {
    const r = curRow;
    wsSummary.mergeCells(`A${r}:C${r}`);
    const row = wsSummary.getRow(r);
    row.height = 22;
    row.getCell(1).value = kr.label;
    row.getCell(4).value = { formula: kr.formula, result: kr.result };
    row.getCell(4).numFmt = INR_FMT;

    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.border = THIN_BORDER;
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: kr.fill } };
      cell.font = {
        name: 'Calibri',
        size: 10.5,
        bold: c === 1 || c === 4,
        color: { argb: 'FF111827' },
      };
      cell.alignment = { horizontal: c === 4 ? 'right' : 'left', vertical: 'middle' };
    }
    curRow += 1;
  });

  wsSummary.columns = [
    { width: 32 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 12 },
    { width: 10 },
  ];

  return { workbook: wb, filename };
}

export async function buildSiteExpensesWorkbookBuffer(
  params: ExpenseExcelExportParams
): Promise<{ buffer: Buffer; filename: string; workbook: ExcelJS.Workbook }> {
  const { workbook, filename } = await buildSiteExpensesWorkbook(params);
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(arrayBuffer), filename, workbook };
}

export async function downloadSiteExpensesExcel(
  params: ExpenseExcelExportParams
): Promise<string> {
  const { workbook, filename } = await buildSiteExpensesWorkbook(params);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

// ===========================================================================
// PART 4: MULTI-SITE 4-TAB CROSS-LINKED WORKBOOK (ALL SITES OVERVIEW)
// ===========================================================================

export interface AllSitesExcelExportParams {
  sites: Array<{
    id: string;
    name: string;
    code: string;
    status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
  }>;
  data: SiteExpensesData;
  settings: ProjectSettings;
  monthKey: string;
  allMonths: boolean;
}

export async function buildAllSitesExpensesWorkbook(
  params: AllSitesExcelExportParams
): Promise<{ workbook: ExcelJS.Workbook; filename: string }> {
  const { sites, data, settings, monthKey, allMonths } = params;
  const periodLabel = allMonths ? 'All Time' : formatMonthLabel(monthKey);
  const periodTag = allMonths ? 'All_Time' : monthKey;
  const contractor = settings.contractorName || 'SS Construction';
  const filename = `Airavata_AllSites_Expenses_${periodTag}.xlsx`;

  // Dynamically import computeAllSitesExpenseSummary helper from already-loaded module
  const { computeAllSitesExpenseSummary } = await import('./expenseCalculator.ts');
  const multiSummary = computeAllSitesExpenseSummary({
    sites,
    data,
    monthKey,
    allMonths,
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = contractor;
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  // Create 4 tabs in exact order:
  // 1. ALL SITES OVERVIEW, 2. CATEGORY & VENDOR SUMMARY, 3. EXPENSE REGISTER, 4. PETTY CASH BOOK
  const wsOverview = wb.addWorksheet('ALL SITES OVERVIEW', {
    properties: { tabColor: { argb: 'FF111827' } },
    views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
  });
  const wsCatVen = wb.addWorksheet('CATEGORY & VENDOR SUMMARY', {
    properties: { tabColor: { argb: 'FF1E3A8A' } },
    views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
  });
  const wsRegister = wb.addWorksheet('EXPENSE REGISTER', {
    properties: { tabColor: { argb: 'FF0F766E' } },
    views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
  });
  const wsPetty = wb.addWorksheet('PETTY CASH BOOK', {
    properties: { tabColor: { argb: 'FFB45309' } },
    views: [{ state: 'frozen', ySplit: 5, showGridLines: false }],
  });

  // =========================================================================
  // TAB 3: EXPENSE REGISTER (Data rows start at Row 6 for clean $C$6:$C$N SUMIF!)
  // =========================================================================
  styleBanner(
    wsRegister,
    'S',
    `${contractor.toUpperCase()} — ALL-SITES EXPENSE REGISTER`,
    `Scope: All Construction Sites (${multiSummary.rows.length})  |  Period: ${periodLabel}`,
    `GSTIN: ${settings.contractorGstin || '-'}  |  Live Formulas: Total = Qty x Rate, Pending = Total - Paid, Site Name in Col C powers Tab 1 SUMIF`
  );
  wsRegister.getRow(4).height = 8;

  const regHeaders = [
    'Sr.No',
    'Date',
    'Site Name',
    'Category',
    'Description',
    'Vendor / Party',
    'Bill No.',
    'Qty',
    'Unit',
    'Rate',
    'Taxable / Base Amt',
    'GST Amt',
    'Total Amount',
    'Paid Amount',
    'Pending Balance',
    'Mode',
    'Status',
    'Paid By',
    'Notes',
  ];

  const regHeaderRow = wsRegister.getRow(5);
  regHeaderRow.height = 24;
  regHeaders.forEach((h, idx) => {
    const cell = regHeaderRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
    cell.alignment = {
      horizontal:
        idx >= 7 && idx <= 14
          ? 'right'
          : idx === 0 || idx === 1 || idx === 15 || idx === 16
            ? 'center'
            : 'left',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = THIN_BORDER;
  });

  const sortedExpenses = [...multiSummary.periodExpenses].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.id.localeCompare(b.id);
  });

  // Resolve canonical siteName matching site rows so SUMIF matches 100% accurately
  const siteById = new Map(sites.map((s) => [s.id, s.name]));
  const siteByCode = new Map(sites.map((s) => [s.code.trim().toLowerCase(), s.name]));
  const siteByNameLower = new Map(sites.map((s) => [s.name.trim().toLowerCase(), s.name]));
  const resolveCanonicalSiteName = (exp: SiteExpense): string => {
    if (exp.siteId && siteById.has(exp.siteId)) return siteById.get(exp.siteId)!;
    const low = exp.siteName.trim().toLowerCase();
    return siteByNameLower.get(low) || siteByCode.get(low) || exp.siteName.trim() || 'Unassigned Site';
  };

  const regStartRow = 6;
  let totalBaseCalc = 0;
  let totalGstCalc = 0;
  let totalAmtCalc = 0;
  let totalPaidCalc = 0;
  let totalPendingCalc = 0;

  if (sortedExpenses.length === 0) {
    const r = regStartRow;
    const row = wsRegister.getRow(r);
    row.getCell(1).value = 1;
    row.getCell(3).value = '';
    row.getCell(5).value = 'No expenses recorded across sites for this period';
    row.getCell(11).value = 0;
    row.getCell(12).value = 0;
    row.getCell(13).value = 0;
    row.getCell(14).value = 0;
    row.getCell(15).value = { formula: `M${r}-N${r}`, result: 0 };
    for (let c = 1; c <= 19; c++) {
      row.getCell(c).border = THIN_BORDER;
      row.getCell(c).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    }
  } else {
    sortedExpenses.forEach((exp, idx) => {
      const r = regStartRow + idx;
      const row = wsRegister.getRow(r);
      row.height = 20;

      const hasQtyRate =
        typeof exp.qty === 'number' &&
        exp.qty > 0 &&
        typeof exp.unitRate === 'number' &&
        exp.unitRate > 0;
      const computedAmt = hasQtyRate ? roundMoney(exp.qty! * exp.unitRate!) : roundMoney(exp.amount);
      const gstPct = exp.hasGst ? exp.gstPercent ?? 18 : 0;
      const { taxableValue, gstAmount } = computeExpenseGstBreakdown(
        computedAmt,
        exp.hasGst,
        gstPct
      );
      const paidAmt = getExpensePaidAmount(exp);
      const pendingAmt = roundMoney(Math.max(0, computedAmt - paidAmt));
      const status = getExpenseDisplayStatus(exp);

      totalBaseCalc = roundMoney(totalBaseCalc + taxableValue);
      totalGstCalc = roundMoney(totalGstCalc + gstAmount);
      totalAmtCalc = roundMoney(totalAmtCalc + computedAmt);
      totalPaidCalc = roundMoney(totalPaidCalc + paidAmt);
      totalPendingCalc = roundMoney(totalPendingCalc + pendingAmt);

      row.getCell(1).value = idx + 1;
      row.getCell(2).value = formatDateDDMMYYYY(exp.date);
      row.getCell(3).value = resolveCanonicalSiteName(exp);
      row.getCell(4).value = exp.category;
      row.getCell(5).value = exp.title;
      row.getCell(6).value = exp.vendorName;
      row.getCell(7).value = exp.billNo || '-';
      row.getCell(8).value = hasQtyRate ? exp.qty : null;
      row.getCell(9).value = hasQtyRate ? exp.unit || '' : '';
      row.getCell(10).value = hasQtyRate ? exp.unitRate : null;

      row.getCell(13).value = hasQtyRate
        ? { formula: `H${r}*J${r}`, result: computedAmt }
        : computedAmt;

      if (exp.hasGst && gstPct > 0) {
        row.getCell(11).value = {
          formula: `ROUND(M${r}/(1+${gstPct}/100),2)`,
          result: taxableValue,
        };
        row.getCell(12).value = {
          formula: `M${r}-K${r}`,
          result: gstAmount,
        };
      } else {
        row.getCell(11).value = { formula: `M${r}`, result: computedAmt };
        row.getCell(12).value = 0;
      }

      row.getCell(14).value = paidAmt;
      row.getCell(15).value = { formula: `M${r}-N${r}`, result: pendingAmt };
      row.getCell(16).value = exp.paymentMode;
      row.getCell(17).value = status === 'PAID' ? 'Paid' : status === 'PARTIAL' ? 'Partial' : 'Pending';
      row.getCell(18).value = exp.paidBy;
      row.getCell(19).value = exp.note || '';

      const isZebra = idx % 2 === 1;
      for (let c = 1; c <= 19; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
        cell.border = THIN_BORDER;
        if (isZebra) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        if (c === 1 || c === 2 || c === 9 || c === 16 || c === 17) {
          cell.alignment = { horizontal: 'center', vertical: 'middle' };
        } else if (c === 8 || (c >= 10 && c <= 15)) {
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        } else {
          cell.alignment = { horizontal: 'left', vertical: 'middle' };
        }
      }

      row.getCell(8).numFmt = QTY_FMT;
      [10, 11, 12, 13, 14, 15].forEach((c) => {
        row.getCell(c).numFmt = INR_FMT;
      });
      row.getCell(13).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF111827' } };

      const statusCell = row.getCell(17);
      if (status === 'PAID') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN_FILL } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF15803D' } };
      } else if (status === 'PARTIAL') {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB45309' } };
      } else {
        statusCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: RED_FILL } };
        statusCell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFB91C1C' } };
      }
    });
  }

  const regEndRow = Math.max(regStartRow, regStartRow + sortedExpenses.length - 1);
  const regTotalRow = regEndRow + 1;
  const regTot = wsRegister.getRow(regTotalRow);
  regTot.height = 24;
  regTot.getCell(5).value = `GRAND TOTAL (${sortedExpenses.length} ${
    sortedExpenses.length === 1 ? 'BILL' : 'BILLS'
  })`;
  regTot.getCell(11).value = {
    formula: `SUM(K${regStartRow}:K${regEndRow})`,
    result: totalBaseCalc,
  };
  regTot.getCell(12).value = {
    formula: `SUM(L${regStartRow}:L${regEndRow})`,
    result: totalGstCalc,
  };
  regTot.getCell(13).value = {
    formula: `SUM(M${regStartRow}:M${regEndRow})`,
    result: totalAmtCalc,
  };
  regTot.getCell(14).value = {
    formula: `SUM(N${regStartRow}:N${regEndRow})`,
    result: totalPaidCalc,
  };
  regTot.getCell(15).value = {
    formula: `SUM(O${regStartRow}:O${regEndRow})`,
    result: totalPendingCalc,
  };

  for (let c = 1; c <= 19; c++) {
    const cell = regTot.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.border = TOTAL_BORDER;
    if (c >= 11 && c <= 15) {
      cell.numFmt = INR_FMT;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    } else {
      cell.alignment = { horizontal: 'left', vertical: 'middle' };
    }
  }

  wsRegister.columns = [
    { width: 7 },
    { width: 13 },
    { width: 22 },
    { width: 22 },
    { width: 32 },
    { width: 24 },
    { width: 14 },
    { width: 9 },
    { width: 9 },
    { width: 13 },
    { width: 16 },
    { width: 14 },
    { width: 16 },
    { width: 16 },
    { width: 16 },
    { width: 11 },
    { width: 11 },
    { width: 18 },
    { width: 28 },
  ];

  // =========================================================================
  // TAB 4: PETTY CASH BOOK (All Sites with Live Running Balance Formulas)
  // =========================================================================
  const pettyLedger = buildPettyCashLedger(data, {
    monthKey,
    allMonths,
    siteName: 'ALL',
  });

  styleBanner(
    wsPetty,
    'I',
    `${contractor.toUpperCase()} — ALL-SITES PETTY CASH BOOK`,
    `Scope: All Sites  |  Period: ${periodLabel}`,
    `Site-tagged Cash-In & Cash-Out Ledger — Live Running Balance Formula (=PrevBal + CashIn - CashOut)`
  );
  wsPetty.getRow(4).height = 8;

  const pettyHeaders = [
    'Sr.No',
    'Date',
    'Site Name',
    'Particulars',
    'Party / Supervisor',
    'Cash In (+)',
    'Cash Out (-)',
    'Running Balance',
    'Notes',
  ];
  const pettyHeadRow = wsPetty.getRow(5);
  pettyHeadRow.height = 24;
  pettyHeaders.forEach((h, idx) => {
    const cell = pettyHeadRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
    cell.alignment = {
      horizontal: idx >= 5 && idx <= 7 ? 'right' : idx <= 1 ? 'center' : 'left',
      vertical: 'middle',
    };
    cell.border = THIN_BORDER;
  });

  const pettyStartRow = 6;
  if (pettyLedger.rows.length === 0) {
    const r = pettyStartRow;
    const row = wsPetty.getRow(r);
    row.getCell(1).value = 1;
    row.getCell(4).value = 'No petty cash entries recorded for this period';
    row.getCell(6).value = 0;
    row.getCell(7).value = 0;
    row.getCell(8).value = { formula: `F${r}-G${r}`, result: 0 };
    for (let c = 1; c <= 9; c++) {
      row.getCell(c).border = THIN_BORDER;
      row.getCell(c).font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF64748B' } };
    }
    [6, 7, 8].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
  } else {
    pettyLedger.rows.forEach((item, idx) => {
      const r = pettyStartRow + idx;
      const row = wsPetty.getRow(r);
      row.height = 20;

      row.getCell(1).value = idx + 1;
      row.getCell(2).value = formatDateDDMMYYYY(item.date);
      const pettySiteLow = (item.siteName || '').trim().toLowerCase();
      row.getCell(3).value =
        siteByNameLower.get(pettySiteLow) ||
        siteByCode.get(pettySiteLow) ||
        item.siteName;
      row.getCell(4).value = item.particulars;
      row.getCell(5).value = item.partyOrPerson;
      row.getCell(6).value = item.cashIn;
      row.getCell(7).value = item.cashOut;
      row.getCell(8).value =
        idx === 0
          ? { formula: `F${r}-G${r}`, result: item.runningBalance }
          : { formula: `H${r - 1}+F${r}-G${r}`, result: item.runningBalance };
      row.getCell(9).value = item.note || '';

      for (let c = 1; c <= 9; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
        cell.border = THIN_BORDER;
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        cell.alignment = {
          horizontal: c >= 6 && c <= 8 ? 'right' : c <= 2 ? 'center' : 'left',
          vertical: 'middle',
        };
      }
      [6, 7, 8].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
      if (item.cashIn > 0) {
        row.getCell(6).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
      }
      if (item.cashOut > 0) {
        row.getCell(7).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
      }
      row.getCell(8).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF111827' } };
    });
  }

  const pettyEndRow = Math.max(pettyStartRow, pettyStartRow + pettyLedger.rows.length - 1);
  const pettyClosingRow = pettyEndRow + 1;
  const pTot = wsPetty.getRow(pettyClosingRow);
  pTot.height = 24;
  pTot.getCell(4).value = 'CLOSING CASH-IN-HAND BALANCE (ALL SITES)';
  pTot.getCell(6).value = {
    formula: `SUM(F${pettyStartRow}:F${pettyEndRow})`,
    result: pettyLedger.totalCashIn,
  };
  pTot.getCell(7).value = {
    formula: `SUM(G${pettyStartRow}:G${pettyEndRow})`,
    result: pettyLedger.totalCashOut,
  };
  pTot.getCell(8).value = {
    formula: `F${pettyClosingRow}-G${pettyClosingRow}`,
    result: pettyLedger.balanceInHand,
  };
  for (let c = 1; c <= 9; c++) {
    const cell = pTot.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: c === 8 ? GREEN_FILL : TOTAL_FILL },
    };
    cell.border = TOTAL_BORDER;
    if (c >= 6 && c <= 8) {
      cell.numFmt = INR_FMT;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  wsPetty.columns = [
    { width: 7 },
    { width: 13 },
    { width: 22 },
    { width: 36 },
    { width: 22 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 30 },
  ];

  // =========================================================================
  // TAB 1: ALL SITES OVERVIEW (Live =SUMIF linked to 'EXPENSE REGISTER'!$C$6:$C$N)
  // =========================================================================
  const regSheet = `'EXPENSE REGISTER'`;
  const pettySheet = `'PETTY CASH BOOK'`;
  const siteColRange = `${regSheet}!$C$${regStartRow}:$C$${regEndRow}`;
  const catColRange = `${regSheet}!$D$${regStartRow}:$D$${regEndRow}`;
  const vendorColRange = `${regSheet}!$F$${regStartRow}:$F$${regEndRow}`;
  const totalColRange = `${regSheet}!$M$${regStartRow}:$M$${regEndRow}`;
  const paidColRange = `${regSheet}!$N$${regStartRow}:$N$${regEndRow}`;
  const pendingColRange = `${regSheet}!$O$${regStartRow}:$O$${regEndRow}`;
  const gstColRange = `${regSheet}!$L$${regStartRow}:$L$${regEndRow}`;
  const pettySiteRange = `${pettySheet}!$C$${pettyStartRow}:$C$${pettyEndRow}`;
  const pettyInRange = `${pettySheet}!$F$${pettyStartRow}:$F$${pettyEndRow}`;
  const pettyOutRange = `${pettySheet}!$G$${pettyStartRow}:$G$${pettyEndRow}`;

  styleBanner(
    wsOverview,
    'J',
    `${contractor.toUpperCase()} — ALL SITES EXPENSE OVERVIEW`,
    `Consolidated Multi-Site Comparison (${multiSummary.rows.length} Sites)  |  Period: ${periodLabel}`,
    `100% Live Formulas: Every site row pulls live from 'EXPENSE REGISTER' & 'PETTY CASH BOOK' via SUMIF / COUNTIF`
  );
  wsOverview.getRow(4).height = 8;

  const ovHeaders = [
    'Site Code',
    'Site Name',
    'Status',
    'Bills',
    'Total Expense',
    'Paid Amount',
    'Pending Udhaar',
    'GST ITC',
    'Petty Cash Bal.',
    '% Share',
  ];
  const ovHeadRow = wsOverview.getRow(5);
  ovHeadRow.height = 24;
  ovHeaders.forEach((h, idx) => {
    const c = ovHeadRow.getCell(idx + 1);
    c.value = h;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
    c.alignment = {
      horizontal: idx >= 4 ? 'right' : idx === 0 || idx === 2 || idx === 3 ? 'center' : 'left',
      vertical: 'middle',
    };
    c.border = THIN_BORDER;
  });

  const ovStartRow = 6;
  const siteRows = multiSummary.rows;
  const ovTotalRow = ovStartRow + Math.max(1, siteRows.length);

  if (siteRows.length === 0) {
    const r = ovStartRow;
    const row = wsOverview.getRow(r);
    row.getCell(2).value = 'No sites configured';
    for (let c = 1; c <= 10; c++) row.getCell(c).border = THIN_BORDER;
  } else {
    siteRows.forEach((sRow, idx) => {
      const r = ovStartRow + idx;
      const row = wsOverview.getRow(r);
      row.height = 22;

      row.getCell(1).value = sRow.siteCode;
      row.getCell(2).value = sRow.siteName;
      row.getCell(3).value =
        sRow.status === 'ACTIVE' ? 'Active' : sRow.status === 'ON_HOLD' ? 'On Hold' : 'Completed';
      row.getCell(4).value = {
        formula: `COUNTIF(${siteColRange},B${r})`,
        result: sRow.billsCount,
      };
      row.getCell(5).value = {
        formula: `SUMIF(${siteColRange},B${r},${totalColRange})`,
        result: sRow.totalExpense,
      };
      row.getCell(6).value = {
        formula: `SUMIF(${siteColRange},B${r},${paidColRange})`,
        result: sRow.paidAmount,
      };
      row.getCell(7).value = {
        formula: `SUMIF(${siteColRange},B${r},${pendingColRange})`,
        result: sRow.pendingUdhaar,
      };
      row.getCell(8).value = {
        formula: `SUMIF(${siteColRange},B${r},${gstColRange})`,
        result: sRow.gstItc,
      };
      row.getCell(9).value = {
        formula: `SUMIF(${pettySiteRange},B${r},${pettyInRange})-SUMIF(${pettySiteRange},B${r},${pettyOutRange})`,
        result: sRow.pettyCashBalance,
      };
      row.getCell(10).value = {
        formula: `IF($E$${ovTotalRow}>0,E${r}/$E$${ovTotalRow},0)`,
        result: multiSummary.grandTotalExpenses > 0 ? sRow.totalExpense / multiSummary.grandTotalExpenses : 0,
      };

      for (let c = 1; c <= 10; c++) {
        const cell = row.getCell(c);
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: c === 2 || c === 5,
          color: { argb: 'FF111827' },
        };
        cell.border = THIN_BORDER;
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        cell.alignment = {
          horizontal: c >= 5 ? 'right' : c === 1 || c === 3 || c === 4 ? 'center' : 'left',
          vertical: 'middle',
        };
      }
      [5, 6, 7, 8, 9].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
      row.getCell(10).numFmt = PCT_FMT;
      if (sRow.pendingUdhaar > 0) {
        row.getCell(7).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
        row.getCell(7).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
      }
      if (sRow.paidAmount > 0) {
        row.getCell(6).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF15803D' } };
      }
    });
  }

  // Grand Total Row on Tab 1
  {
    const row = wsOverview.getRow(ovTotalRow);
    row.height = 25;
    row.getCell(1).value = 'TOTAL';
    row.getCell(2).value = `GRAND TOTAL (${siteRows.length} ${siteRows.length === 1 ? 'SITE' : 'SITES'})`;
    row.getCell(3).value = '';
    row.getCell(4).value = {
      formula: `SUM(D${ovStartRow}:D${ovTotalRow - 1})`,
      result: multiSummary.totalBillsCount,
    };
    row.getCell(5).value = {
      formula: `SUM(E${ovStartRow}:E${ovTotalRow - 1})`,
      result: multiSummary.grandTotalExpenses,
    };
    row.getCell(6).value = {
      formula: `SUM(F${ovStartRow}:F${ovTotalRow - 1})`,
      result: multiSummary.grandTotalPaid,
    };
    row.getCell(7).value = {
      formula: `SUM(G${ovStartRow}:G${ovTotalRow - 1})`,
      result: multiSummary.grandTotalPending,
    };
    row.getCell(8).value = {
      formula: `SUM(H${ovStartRow}:H${ovTotalRow - 1})`,
      result: multiSummary.grandTotalGstItc,
    };
    row.getCell(9).value = {
      formula: `SUM(I${ovStartRow}:I${ovTotalRow - 1})`,
      result: multiSummary.grandTotalPettyCash,
    };
    row.getCell(10).value = {
      formula: `SUM(J${ovStartRow}:J${ovTotalRow - 1})`,
      result: multiSummary.grandTotalExpenses > 0 ? 1 : 0,
    };

    for (let c = 1; c <= 10; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
      cell.border = TOTAL_BORDER;
      cell.alignment = {
        horizontal: c >= 5 ? 'right' : c === 1 || c === 3 || c === 4 ? 'center' : 'left',
        vertical: 'middle',
      };
    }
    [5, 6, 7, 8, 9].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(10).numFmt = PCT_FMT;
  }

  wsOverview.columns = [
    { width: 13 },
    { width: 28 },
    { width: 12 },
    { width: 9 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 16 },
    { width: 18 },
    { width: 12 },
  ];

  // =========================================================================
  // TAB 2: CATEGORY & VENDOR SUMMARY (Live =SUMIF linked to 'EXPENSE REGISTER')
  // =========================================================================
  styleBanner(
    wsCatVen,
    'F',
    `${contractor.toUpperCase()} — CATEGORY & VENDOR SUMMARY (ALL SITES)`,
    `Scope: All Sites (${multiSummary.rows.length})  |  Period: ${periodLabel}`,
    `All totals linked live via SUMIF / COUNTIF to 'EXPENSE REGISTER'`
  );
  wsCatVen.getRow(4).height = 8;

  let cvRow = 5;
  const addCvSection = (title: string) => {
    wsCatVen.mergeCells(`A${cvRow}:F${cvRow}`);
    const cell = wsCatVen.getCell(`A${cvRow}`);
    cell.value = title;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF111827' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SECTION_FILL } };
    cell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    wsCatVen.getRow(cvRow).height = 22;
    cvRow += 1;
  };
  const addCvHeader = (headers: string[]) => {
    const r = wsCatVen.getRow(cvRow);
    r.height = 22;
    headers.forEach((h, i) => {
      const c = r.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: CHARCOAL_FILL } };
      c.alignment = { horizontal: i === 0 ? 'left' : 'right', vertical: 'middle' };
      c.border = THIN_BORDER;
    });
    cvRow += 1;
  };

  // Section 1: Category Summary
  addCvSection('1. CATEGORY-WISE SUMMARY (ALL SITES)');
  addCvHeader(['Expense Category', 'Total Spend', 'Paid Amount', 'Pending Udhaar', '% Share', 'Bills']);

  const allCats = Array.from(
    new Set<string>([...STANDARD_EXPENSE_CATEGORIES, ...sortedExpenses.map((e) => e.category)])
  );
  const cvCatStart = cvRow;
  const cvCatTotal = cvCatStart + allCats.length;
  allCats.forEach((cat, idx) => {
    const r = cvRow;
    const row = wsCatVen.getRow(r);
    row.height = 20;
    const matching = sortedExpenses.filter((e) => e.category === cat);
    const cTot = roundMoney(matching.reduce((s, e) => s + e.amount, 0));
    const cPaid = roundMoney(matching.reduce((s, e) => s + getExpensePaidAmount(e), 0));
    const cPend = roundMoney(matching.reduce((s, e) => s + getExpensePendingAmount(e), 0));

    row.getCell(1).value = cat;
    row.getCell(2).value = { formula: `SUMIF(${catColRange},A${r},${totalColRange})`, result: cTot };
    row.getCell(3).value = { formula: `SUMIF(${catColRange},A${r},${paidColRange})`, result: cPaid };
    row.getCell(4).value = { formula: `SUMIF(${catColRange},A${r},${pendingColRange})`, result: cPend };
    row.getCell(5).value = {
      formula: `IF($B$${cvCatTotal}>0,B${r}/$B$${cvCatTotal},0)`,
      result: totalAmtCalc > 0 ? cTot / totalAmtCalc : 0,
    };
    row.getCell(6).value = { formula: `COUNTIF(${catColRange},A${r})`, result: matching.length };

    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
      cell.border = THIN_BORDER;
      if (idx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
    cvRow += 1;
  });

  {
    const row = wsCatVen.getRow(cvCatTotal);
    row.height = 23;
    row.getCell(1).value = 'GRAND TOTAL (CATEGORIES)';
    row.getCell(2).value = { formula: `SUM(B${cvCatStart}:B${cvCatTotal - 1})`, result: totalAmtCalc };
    row.getCell(3).value = { formula: `SUM(C${cvCatStart}:C${cvCatTotal - 1})`, result: totalPaidCalc };
    row.getCell(4).value = { formula: `SUM(D${cvCatStart}:D${cvCatTotal - 1})`, result: totalPendingCalc };
    row.getCell(5).value = {
      formula: `SUM(E${cvCatStart}:E${cvCatTotal - 1})`,
      result: totalAmtCalc > 0 ? 1 : 0,
    };
    row.getCell(6).value = {
      formula: `SUM(F${cvCatStart}:F${cvCatTotal - 1})`,
      result: sortedExpenses.length,
    };
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
      cell.border = TOTAL_BORDER;
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
    cvRow += 2;
  }

  // Section 2: Vendor Summary
  addCvSection('2. VENDOR / SUPPLIER SUMMARY (ALL SITES)');
  addCvHeader(['Vendor / Supplier Name', 'Total Billed', 'Total Paid', 'Pending Udhaar', '% Share', 'Bills']);

  const allVendors = computeVendorUdhaarSummaries(sortedExpenses);
  const cvVenStart = cvRow;
  const cvVenTotal = cvVenStart + Math.max(1, allVendors.length);

  if (allVendors.length === 0) {
    const row = wsCatVen.getRow(cvRow);
    row.getCell(1).value = 'No vendors recorded';
    for (let c = 2; c <= 6; c++) row.getCell(c).value = 0;
    for (let c = 1; c <= 6; c++) row.getCell(c).border = THIN_BORDER;
    cvRow += 1;
  } else {
    allVendors.forEach((v, idx) => {
      const r = cvRow;
      const row = wsCatVen.getRow(r);
      row.height = 20;

      row.getCell(1).value = v.vendorName;
      row.getCell(2).value = {
        formula: `SUMIF(${vendorColRange},A${r},${totalColRange})`,
        result: v.totalBilled,
      };
      row.getCell(3).value = {
        formula: `SUMIF(${vendorColRange},A${r},${paidColRange})`,
        result: v.totalPaid,
      };
      row.getCell(4).value = {
        formula: `SUMIF(${vendorColRange},A${r},${pendingColRange})`,
        result: v.pendingBalance,
      };
      row.getCell(5).value = {
        formula: `IF($B$${cvVenTotal}>0,B${r}/$B$${cvVenTotal},0)`,
        result: totalAmtCalc > 0 ? v.totalBilled / totalAmtCalc : 0,
      };
      row.getCell(6).value = {
        formula: `COUNTIF(${vendorColRange},A${r})`,
        result: v.totalBillsCount,
      };

      for (let c = 1; c <= 6; c++) {
        const cell = row.getCell(c);
        cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF111827' } };
        cell.border = THIN_BORDER;
        if (idx % 2 === 1) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
        }
        cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
      }
      if (v.pendingBalance > 0) {
        row.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: AMBER_FILL } };
        row.getCell(4).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB45309' } };
      }
      [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
      row.getCell(5).numFmt = PCT_FMT;
      cvRow += 1;
    });
  }

  {
    const row = wsCatVen.getRow(cvVenTotal);
    row.height = 23;
    row.getCell(1).value = 'GRAND TOTAL (VENDORS)';
    row.getCell(2).value = { formula: `SUM(B${cvVenStart}:B${cvVenTotal - 1})`, result: totalAmtCalc };
    row.getCell(3).value = { formula: `SUM(C${cvVenStart}:C${cvVenTotal - 1})`, result: totalPaidCalc };
    row.getCell(4).value = { formula: `SUM(D${cvVenStart}:D${cvVenTotal - 1})`, result: totalPendingCalc };
    row.getCell(5).value = {
      formula: `SUM(E${cvVenStart}:E${cvVenTotal - 1})`,
      result: totalAmtCalc > 0 ? 1 : 0,
    };
    row.getCell(6).value = {
      formula: `SUM(F${cvVenStart}:F${cvVenTotal - 1})`,
      result: sortedExpenses.length,
    };
    for (let c = 1; c <= 6; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF111827' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
      cell.border = TOTAL_BORDER;
      cell.alignment = { horizontal: c === 1 ? 'left' : 'right', vertical: 'middle' };
    }
    [2, 3, 4].forEach((c) => (row.getCell(c).numFmt = INR_FMT));
    row.getCell(5).numFmt = PCT_FMT;
  }

  wsCatVen.columns = [
    { width: 32 },
    { width: 18 },
    { width: 18 },
    { width: 18 },
    { width: 12 },
    { width: 10 },
  ];

  return { workbook: wb, filename };
}

export async function buildAllSitesExpensesWorkbookBuffer(
  params: AllSitesExcelExportParams
): Promise<{ buffer: Buffer; filename: string; workbook: ExcelJS.Workbook }> {
  const { workbook, filename } = await buildAllSitesExpensesWorkbook(params);
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return { buffer: Buffer.from(arrayBuffer), filename, workbook };
}

export async function downloadAllSitesExpensesExcel(
  params: AllSitesExcelExportParams
): Promise<string> {
  const { workbook, filename } = await buildAllSitesExpensesWorkbook(params);
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

