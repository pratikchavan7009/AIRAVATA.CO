import type ExcelJS from 'exceljs';
import {
  createWorkbook,
  safeAddWorksheet,
  workbookToUint8Array,
} from './excelClient.ts';
import type { ProjectSettings } from '../types/billing.ts';
import type {
  PaymentMode,
  WorkerProfile,
  WorkforceData,
} from '../types/workers.ts';
import {
  computeDashboardMetrics,
  computeSelectionSlipBreakdown,
  computeWorkerMonthlySummary,
  formatDateDDMMYYYY,
  formatDateRangeLabel,
  formatMonthLabel,
  getDaysInMonth,
  getMonthKey,
  makeAttendanceKey,
  parseMonthKey,
} from './workerCalculator.ts';
import { numberToIndianWords } from './indianWords.ts';

const NAVY_FILL = 'FF0F294A';
const SLATE_HEADER_FILL = 'FF1E3A5F';
const SUB_HEADER_FILL = 'FFF1F5F9';
const TOTAL_FILL = 'FFE2E8F0';
const ACCENT_GREEN_FILL = 'FFDCFCE7';
const ACCENT_AMBER_FILL = 'FFFEF3C7';
const ACCENT_BLUE_FILL = 'FFDBEAFE';
const ACCENT_RED_FILL = 'FFFEE2E2';
const ZEBRA_FILL = 'FFF8FAFC';

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const MEDIUM_BOTTOM_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF94A3B8' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'double', color: { argb: 'FF0F172A' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const INR_FMT = '₹#,##0.00';
const NUM_FMT = '#,##0.0';

function getColLetter(colIndex1Based: number): string {
  let n = colIndex1Based;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function getWeekdayShort(year: number, month1Based: number, day: number): string {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return names[new Date(year, month1Based - 1, day).getDay()] ?? '';
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100;
}

function styleBanner(
  ws: ExcelJS.Worksheet,
  lastCol: string,
  title: string,
  subtitle: string,
  metaLine: string
) {
  ws.mergeCells(`A1:${lastCol}1`);
  const c1 = ws.getCell('A1');
  c1.value = title;
  c1.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
  c1.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells(`A2:${lastCol}2`);
  const c2 = ws.getCell('A2');
  c2.value = subtitle;
  c2.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFE2E8F0' } };
  c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_HEADER_FILL } };
  c2.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(2).height = 21;

  ws.mergeCells(`A3:${lastCol}3`);
  const c3 = ws.getCell('A3');
  c3.value = metaLine;
  c3.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
  c3.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_HEADER_FILL } };
  c3.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  ws.getRow(3).height = 18;
}

/**
 * A. Main Payment Dashboard -> Monthly Master Excel (.xlsx)
 * 3 Cross-Linked Tabs:
 *   1. PAYMENT SUMMARY (live formulas referencing ATTENDANCE REGISTER & ADVANCE & PAYOUT LOG)
 *   2. ATTENDANCE REGISTER (1..31 status matrix + numeric OT matrix linked to right-side COUNTIF/SUM totals)
 *   3. ADVANCE & PAYOUT LOG (all month advances & partial/full settlement payouts powering SUMIFS)
 */
export async function buildMasterPayrollWorkbookBuffer(
  data: WorkforceData,
  monthKey: string,
  settings: ProjectSettings,
  options?: { includeArchived?: boolean }
): Promise<Uint8Array> {
  const wb = createWorkbook();
  wb.creator = settings.contractorName || 'Airavata Business Suite';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(year, month);
  const monthLabel = formatMonthLabel(monthKey);
  const companyName = (settings.contractorName || 'AIRAVATA BUILDERS & CONTRACTORS').toUpperCase();
  const projectLabel = settings.projectName || 'Site Operations';

  const workers = data.workers.filter((w) => options?.includeArchived || w.active);
  const metrics = computeDashboardMetrics(
    workers,
    monthKey,
    data.attendance,
    data.advances,
    data.settlements
  );

  // Build Tab 1, Tab 2, Tab 3 in order so tab order in Excel matches specification
  const wsSummary = safeAddWorksheet(wb, 'PAYMENT SUMMARY', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const wsAttendance = safeAddWorksheet(wb, 'ATTENDANCE REGISTER', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 5 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const wsLog = safeAddWorksheet(wb, 'ADVANCE & PAYOUT LOG', {
    views: [{ state: 'frozen', xSplit: 0, ySplit: 5 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // =========================================================================
  // TAB 3: ADVANCE & PAYOUT LOG (prepare rows first to know exact SUMIFS end)
  // =========================================================================
  styleBanner(
    wsLog,
    'H',
    companyName,
    `ADVANCE & PAYOUT LOG — ${monthLabel}`,
    `Project: ${projectLabel} | Live Ledger powering SUMIFS on PAYMENT SUMMARY`
  );

  const logHeaders = [
    'Date',
    'Worker Name',
    'Designation',
    'Type',
    'Amount (₹)',
    'Payment Mode',
    'Reference / Dates Covered',
    'Remarks',
  ];
  const logHeaderRow = wsLog.getRow(5);
  logHeaderRow.values = logHeaders;
  logHeaderRow.height = 24;
  logHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });

  const workerById = new Map<string, WorkerProfile>(workers.map((w) => [w.id, w]));

  interface LogEntry {
    sortDate: string;
    displayDate: string;
    workerName: string;
    designation: string;
    type: 'Advance' | 'Payout';
    amount: number;
    mode: string;
    reference: string;
    note: string;
  }

  const logEntries: LogEntry[] = [];

  for (const adv of data.advances) {
    if (getMonthKey(adv.date) !== monthKey) continue;
    const w = workerById.get(adv.workerId);
    if (!w) continue;
    logEntries.push({
      sortDate: adv.date,
      displayDate: formatDateDDMMYYYY(adv.date),
      workerName: w.name,
      designation: w.designation,
      type: 'Advance',
      amount: round2(adv.amount),
      mode: adv.mode,
      reference: 'Site Advance',
      note: adv.note || '',
    });
  }

  for (const st of data.settlements) {
    if (st.monthKey !== monthKey) continue;
    const w = workerById.get(st.workerId);
    if (!w) continue;
    const isoDay = st.createdAt.slice(0, 10);
    logEntries.push({
      sortDate: isoDay,
      displayDate: formatDateDDMMYYYY(isoDay),
      workerName: w.name,
      designation: w.designation,
      type: 'Payout',
      amount: round2(st.netPaid),
      mode: st.mode,
      reference: `${formatDateRangeLabel(st.paidDates)} (${st.daysPaid}d${st.advanceDeducted > 0 ? `, Adv Ded ₹${st.advanceDeducted}` : ''})`,
      note: st.note || '',
    });
  }

  logEntries.sort((a, b) => a.sortDate.localeCompare(b.sortDate));

  let logRowIdx = 6;
  for (const entry of logEntries) {
    const row = wsLog.getRow(logRowIdx);
    row.values = [
      entry.displayDate,
      entry.workerName,
      entry.designation,
      entry.type,
      entry.amount,
      entry.mode,
      entry.reference,
      entry.note,
    ];
    row.height = 20;
    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      cell.border = THIN_BORDER;
      if (colNumber === 1 || colNumber === 4 || colNumber === 6) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNumber === 5) {
        cell.numFmt = INR_FMT;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
      if (colNumber === 4) {
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: true,
          color: { argb: entry.type === 'Advance' ? 'FF7E22CE' : 'FF0369A1' },
        };
      }
    });
    logRowIdx += 1;
  }

  const logSumifsEnd = Math.max(200, logRowIdx + 20);
  const logTotalRowIdx = Math.max(logRowIdx + 1, 7);
  const logTotalRow = wsLog.getRow(logTotalRowIdx);
  logTotalRow.getCell(1).value = 'TOTAL LOGGED';
  logTotalRow.getCell(4).value = `${logEntries.length} entries`;
  const totalLoggedSum = round2(logEntries.reduce((s, e) => s + e.amount, 0));
  logTotalRow.getCell(5).value =
    logEntries.length > 0
      ? { formula: `SUM(E6:E${logRowIdx - 1})`, result: totalLoggedSum }
      : 0;
  logTotalRow.getCell(5).numFmt = INR_FMT;
  logTotalRow.height = 22;
  for (let c = 1; c <= 8; c++) {
    const cell = logTotalRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.border = MEDIUM_BOTTOM_BORDER;
  }

  wsLog.columns = [
    { width: 13 },
    { width: 24 },
    { width: 16 },
    { width: 12 },
    { width: 15 },
    { width: 14 },
    { width: 34 },
    { width: 28 },
  ];

  // =========================================================================
  // TAB 2: ATTENDANCE REGISTER (Days 1..31 Status Matrix + Numeric OT Matrix)
  // =========================================================================
  styleBanner(
    wsAttendance,
    'AK',
    companyName,
    `MONTHLY ATTENDANCE REGISTER — ${monthLabel} (${daysInMonth} Days)`,
    `Legend: P = Present | P+Xh = Present + OT hrs | HD = Half Day | A = Absent | Live COUNTIF & SUM linked to PAYMENT SUMMARY`
  );

  const attHeaders: (string | number)[] = ['Sr.', 'Worker Name', 'Designation'];
  for (let d = 1; d <= 31; d++) attHeaders.push(d);
  attHeaders.push('Present', 'Half Day', 'O/T Hrs');

  const attHeaderRow = wsAttendance.getRow(5);
  attHeaderRow.values = attHeaders;
  attHeaderRow.height = 24;
  attHeaderRow.eachCell((cell, colNumber) => {
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
    cell.alignment = {
      horizontal: colNumber <= 3 && colNumber > 1 ? 'left' : 'center',
      vertical: 'middle',
    };
    cell.border = THIN_BORDER;
  });

  const attStartRow = 6;
  const attEndRow = workers.length > 0 ? attStartRow + workers.length - 1 : attStartRow;
  const attTotalRowIdx = attEndRow + 1;

  // Companion Numeric OT Matrix starts cleanly below Attendance Totals
  const otBannerRowIdx = attTotalRowIdx + 2;
  wsAttendance.mergeCells(`A${otBannerRowIdx}:AK${otBannerRowIdx}`);
  const otBannerCell = wsAttendance.getCell(`A${otBannerRowIdx}`);
  otBannerCell.value = `DAILY OVERTIME HOURS REGISTER (NUMERIC) — ${monthLabel} (Referenced by Column AK above)`;
  otBannerCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F294A' } };
  otBannerCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT_AMBER_FILL } };
  otBannerCell.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  wsAttendance.getRow(otBannerRowIdx).height = 21;

  const otHeaderRowIdx = otBannerRowIdx + 1;
  const otHeaders: (string | number)[] = ['Sr.', 'Worker Name', 'Designation'];
  for (let d = 1; d <= 31; d++) otHeaders.push(d);
  otHeaders.push('', '', 'Total OT');
  const otHeaderRow = wsAttendance.getRow(otHeaderRowIdx);
  otHeaderRow.values = otHeaders;
  otHeaderRow.height = 20;
  otHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_HEADER_FILL } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
  });

  const otStartRow = otHeaderRowIdx + 1;

  metrics.rows.forEach(({ worker, summary }, idx) => {
    const attRowIdx = attStartRow + idx;
    const otRowIdx = otStartRow + idx;
    const attRow = wsAttendance.getRow(attRowIdx);
    const otRow = wsAttendance.getRow(otRowIdx);

    attRow.getCell(1).value = idx + 1;
    attRow.getCell(2).value = worker.name;
    attRow.getCell(3).value = worker.designation;

    otRow.getCell(1).value = idx + 1;
    otRow.getCell(2).value = worker.name;
    otRow.getCell(3).value = worker.designation;

    for (let d = 1; d <= 31; d++) {
      const col = 3 + d;
      const attCell = attRow.getCell(col);
      const otCell = otRow.getCell(col);

      if (d > daysInMonth) {
        attCell.value = '';
        otCell.value = 0;
        attCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      } else {
        const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const rec = data.attendance[makeAttendanceKey(worker.id, isoDate)];
        const otVal = rec && (rec.status === 'P' || rec.status === 'HD') && rec.otHours > 0 ? rec.otHours : 0;

        if (!rec || rec.status === 'NONE') {
          attCell.value = '';
        } else if (rec.status === 'P') {
          attCell.value = otVal > 0 ? `P+${otVal}h` : 'P';
          attCell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: otVal > 0 ? ACCENT_AMBER_FILL : ACCENT_GREEN_FILL },
          };
          attCell.font = {
            name: 'Calibri',
            size: 9,
            bold: true,
            color: { argb: otVal > 0 ? 'FF92400E' : 'FF166534' },
          };
        } else if (rec.status === 'HD') {
          attCell.value = otVal > 0 ? `HD+${otVal}h` : 'HD';
          attCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT_BLUE_FILL } };
          attCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF1D4ED8' } };
        } else if (rec.status === 'A') {
          attCell.value = 'A';
          attCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT_RED_FILL } };
          attCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFB91C1C' } };
        }
        otCell.value = otVal;
      }

      attCell.alignment = { horizontal: 'center', vertical: 'middle' };
      attCell.border = THIN_BORDER;
      otCell.alignment = { horizontal: 'center', vertical: 'middle' };
      otCell.border = THIN_BORDER;
      otCell.font = { name: 'Calibri', size: 9, color: { argb: 'FF334155' } };
    }

    // Right-side formula columns on Attendance Matrix
    attRow.getCell(35).value = {
      formula: `COUNTIF(D${attRowIdx}:AH${attRowIdx},"P*")`,
      result: summary.presentCount,
    };
    attRow.getCell(36).value = {
      formula: `COUNTIF(D${attRowIdx}:AH${attRowIdx},"HD*")`,
      result: summary.halfDayCount,
    };
    attRow.getCell(37).value = {
      formula: `SUM(D${otRowIdx}:AH${otRowIdx})`,
      result: round2(summary.totalOtHours),
    };

    otRow.getCell(37).value = {
      formula: `SUM(D${otRowIdx}:AH${otRowIdx})`,
      result: round2(summary.totalOtHours),
    };

    attRow.height = 20;
    otRow.height = 18;

    for (const c of [1, 2, 3, 35, 36, 37]) {
      const cell = attRow.getCell(c);
      cell.border = THIN_BORDER;
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: c === 2 || c >= 35,
        color: { argb: 'FF0F172A' },
      };
      cell.alignment = {
        horizontal: c === 2 || c === 3 ? 'left' : c >= 35 ? 'right' : 'center',
        vertical: 'middle',
      };
    }
    for (const c of [1, 2, 3, 35, 36, 37]) {
      const cell = otRow.getCell(c);
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 9, bold: c === 37, color: { argb: 'FF334155' } };
    }
  });

  // Attendance Totals Footer Row
  const attTotalRow = wsAttendance.getRow(attTotalRowIdx);
  attTotalRow.getCell(2).value = 'TOTAL';
  if (workers.length > 0) {
    attTotalRow.getCell(35).value = {
      formula: `SUM(AI${attStartRow}:AI${attEndRow})`,
      result: metrics.rows.reduce((s, r) => s + r.summary.presentCount, 0),
    };
    attTotalRow.getCell(36).value = {
      formula: `SUM(AJ${attStartRow}:AJ${attEndRow})`,
      result: metrics.rows.reduce((s, r) => s + r.summary.halfDayCount, 0),
    };
    attTotalRow.getCell(37).value = {
      formula: `SUM(AK${attStartRow}:AK${attEndRow})`,
      result: round2(metrics.totalOtHours),
    };
  }
  attTotalRow.height = 22;
  for (let c = 1; c <= 37; c++) {
    const cell = attTotalRow.getCell(c);
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.border = MEDIUM_BOTTOM_BORDER;
  }

  wsAttendance.columns = [
    { width: 5 },
    { width: 22 },
    { width: 15 },
    ...Array.from({ length: 31 }, () => ({ width: 6.2 })),
    { width: 9 },
    { width: 9 },
    { width: 9 },
  ];

  // =========================================================================
  // TAB 1: PAYMENT SUMMARY (100% Live Cross-Sheet Formulas)
  // =========================================================================
  styleBanner(
    wsSummary,
    'P',
    companyName,
    `MONTHLY PAYROLL & WAGE PAYMENT SUMMARY — ${monthLabel}`,
    `Project: ${projectLabel} | Days in Month: ${daysInMonth} | All cells linked via live formulas to ATTENDANCE REGISTER & ADVANCE & PAYOUT LOG`
  );

  const summaryHeaders = [
    'Sr.No',
    'Worker Name',
    'Designation',
    'Pay Type',
    'Base Rate (₹)',
    'Present Days',
    'Half Days',
    'Effective Days',
    'O/T Hrs',
    'O/T Rate (₹)',
    'Basic Wages / Salary (₹)',
    'O/T Pay (₹)',
    'Gross Earned (₹)',
    'Advance Paid (₹)',
    'Already Settled / Paid (₹)',
    'Net Balance Payable (₹)',
  ];
  const sHeaderRow = wsSummary.getRow(5);
  sHeaderRow.values = summaryHeaders;
  sHeaderRow.height = 28;
  sHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });

  const dataStart = 6;
  const dataEnd = workers.length > 0 ? dataStart + workers.length - 1 : dataStart;

  metrics.rows.forEach(({ worker, summary }, idx) => {
    const r = dataStart + idx;
    const attRow = attStartRow + idx;
    const row = wsSummary.getRow(r);
    const payTypeLabel = worker.payType === 'MONTHLY_SALARY' ? 'Monthly Salary' : 'Daily Wage';
    const baseRate =
      worker.payType === 'MONTHLY_SALARY' ? worker.monthlySalary : worker.dailyWageRate;

    const basicFormula =
      worker.payType === 'MONTHLY_SALARY'
        ? worker.fixedMonthlySalaryUnlessAbsent
          ? `MAX(0,E${r}-((COUNTIF('ATTENDANCE REGISTER'!D${attRow}:AH${attRow},"A")+(G${r}*0.5))*(E${r}/${daysInMonth})))`
          : `(E${r}/${daysInMonth})*H${r}`
        : `H${r}*E${r}`;

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = worker.name;
    row.getCell(3).value = worker.designation;
    row.getCell(4).value = payTypeLabel;
    row.getCell(5).value = round2(baseRate);
    row.getCell(6).value = {
      formula: `'ATTENDANCE REGISTER'!AI${attRow}`,
      result: summary.presentCount,
    };
    row.getCell(7).value = {
      formula: `'ATTENDANCE REGISTER'!AJ${attRow}`,
      result: summary.halfDayCount,
    };
    row.getCell(8).value = {
      formula: `F${r}+(G${r}*0.5)`,
      result: round2(summary.effectiveDays),
    };
    row.getCell(9).value = {
      formula: `'ATTENDANCE REGISTER'!AK${attRow}`,
      result: round2(summary.totalOtHours),
    };
    row.getCell(10).value = round2(worker.otHourlyRate);
    row.getCell(11).value = {
      formula: basicFormula,
      result: round2(summary.wageEarned),
    };
    row.getCell(12).value = {
      formula: `I${r}*J${r}`,
      result: round2(summary.otEarned),
    };
    row.getCell(13).value = {
      formula: `K${r}+L${r}`,
      result: round2(summary.grossEarned),
    };
    row.getCell(14).value = {
      formula: `SUMIFS('ADVANCE & PAYOUT LOG'!$E$6:$E$${logSumifsEnd},'ADVANCE & PAYOUT LOG'!$B$6:$B$${logSumifsEnd},B${r},'ADVANCE & PAYOUT LOG'!$D$6:$D$${logSumifsEnd},"Advance")`,
      result: round2(summary.totalAdvance),
    };
    row.getCell(15).value = {
      formula: `SUMIFS('ADVANCE & PAYOUT LOG'!$E$6:$E$${logSumifsEnd},'ADVANCE & PAYOUT LOG'!$B$6:$B$${logSumifsEnd},B${r},'ADVANCE & PAYOUT LOG'!$D$6:$D$${logSumifsEnd},"Payout")`,
      result: round2(summary.alreadyPaid),
    };
    row.getCell(16).value = {
      formula: `M${r}-N${r}-O${r}`,
      result: round2(summary.netPayable),
    };

    row.height = 21;
    const isEven = idx % 2 === 1;
    row.eachCell((cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colNumber === 2 || colNumber === 13 || colNumber === 16,
        color: {
          argb:
            colNumber === 14
              ? 'FF7E22CE'
              : colNumber === 15
                ? 'FF0369A1'
                : colNumber === 16
                  ? summary.netPayable < 0
                    ? 'FFB91C1C'
                    : 'FF166534'
                  : 'FF0F172A',
        },
      };
      if (isEven) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA_FILL } };
      }
      if (colNumber === 1 || colNumber === 4) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (colNumber === 2 || colNumber === 3) {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
      if ([5, 10, 11, 12, 13, 14, 15, 16].includes(colNumber)) {
        cell.numFmt = INR_FMT;
      } else if ([8, 9].includes(colNumber)) {
        cell.numFmt = NUM_FMT;
      }
    });
  });

  // Grand Total Row
  const grandRowIdx = workers.length > 0 ? dataEnd + 1 : 6;
  const grandRow = wsSummary.getRow(grandRowIdx);
  grandRow.getCell(2).value = 'GRAND TOTAL';
  if (workers.length > 0) {
    const sumCols: Array<{ col: number; result: number; fmt?: string }> = [
      { col: 6, result: metrics.rows.reduce((s, r) => s + r.summary.presentCount, 0) },
      { col: 7, result: metrics.rows.reduce((s, r) => s + r.summary.halfDayCount, 0) },
      { col: 8, result: round2(metrics.totalEffectiveDays), fmt: NUM_FMT },
      { col: 9, result: round2(metrics.totalOtHours), fmt: NUM_FMT },
      { col: 11, result: round2(metrics.totalWageEarned), fmt: INR_FMT },
      { col: 12, result: round2(metrics.totalOtEarned), fmt: INR_FMT },
      { col: 13, result: round2(metrics.grandGrossEarned), fmt: INR_FMT },
      { col: 14, result: round2(metrics.totalAdvancePaid), fmt: INR_FMT },
      { col: 15, result: round2(metrics.totalAlreadyPaid), fmt: INR_FMT },
      { col: 16, result: round2(metrics.totalPayable), fmt: INR_FMT },
    ];
    for (const sc of sumCols) {
      const colLetter = getColLetter(sc.col);
      const cell = grandRow.getCell(sc.col);
      cell.value = {
        formula: `SUM(${colLetter}${dataStart}:${colLetter}${dataEnd})`,
        result: sc.result,
      };
      if (sc.fmt) cell.numFmt = sc.fmt;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }
  grandRow.height = 24;
  for (let c = 1; c <= 16; c++) {
    const cell = grandRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.border = MEDIUM_BOTTOM_BORDER;
  }

  // Summary Breakdown Block below Grand Total
  const blockStart = grandRowIdx + 2;
  wsSummary.mergeCells(`B${blockStart}:E${blockStart}`);
  const blkTitle = wsSummary.getCell(`B${blockStart}`);
  blkTitle.value = `PAYROLL SUMMARY BREAKDOWN — ${monthLabel}`;
  blkTitle.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
  blkTitle.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SLATE_HEADER_FILL } };
  blkTitle.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  wsSummary.getRow(blockStart).height = 22;

  const breakdownItems: Array<{ label: string; formula: string; result: number; highlight?: string }> = [
    {
      label: 'Total Daily Wages Paid (Settled Slips)',
      formula: workers.length > 0 ? `SUMIF(D${dataStart}:D${dataEnd},"Daily Wage",O${dataStart}:O${dataEnd})` : '0',
      result: round2(metrics.totalDailyWagesPaid),
    },
    {
      label: 'Total Monthly Salary Paid (Settled Slips)',
      formula: workers.length > 0 ? `SUMIF(D${dataStart}:D${dataEnd},"Monthly Salary",O${dataStart}:O${dataEnd})` : '0',
      result: round2(metrics.totalMonthlySalaryPaid),
    },
    {
      label: 'Total Advance Paid (All Workers)',
      formula: `N${grandRowIdx}`,
      result: round2(metrics.totalAdvancePaid),
    },
    {
      label: 'Total Unpaid Balance Payable',
      formula: `P${grandRowIdx}`,
      result: round2(metrics.totalPayable),
      highlight: ACCENT_GREEN_FILL,
    },
    {
      label: 'Grand Total Gross Earned',
      formula: `M${grandRowIdx}`,
      result: round2(metrics.grandGrossEarned),
      highlight: TOTAL_FILL,
    },
  ];

  breakdownItems.forEach((item, i) => {
    const r = blockStart + 1 + i;
    wsSummary.mergeCells(`B${r}:D${r}`);
    const lbl = wsSummary.getCell(`B${r}`);
    lbl.value = item.label;
    lbl.font = { name: 'Calibri', size: 10, bold: Boolean(item.highlight), color: { argb: 'FF0F172A' } };
    lbl.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };

    const val = wsSummary.getCell(`E${r}`);
    val.value = { formula: item.formula, result: item.result };
    val.numFmt = INR_FMT;
    val.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    val.alignment = { horizontal: 'right', vertical: 'middle' };

    for (let c = 2; c <= 5; c++) {
      const cell = wsSummary.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      if (item.highlight) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: item.highlight } };
      }
    }
    wsSummary.getRow(r).height = 20;
  });

  wsSummary.columns = [
    { width: 6 },
    { width: 22 },
    { width: 15 },
    { width: 14 },
    { width: 14 },
    { width: 11 },
    { width: 10 },
    { width: 12 },
    { width: 10 },
    { width: 12 },
    { width: 18 },
    { width: 14 },
    { width: 16 },
    { width: 15 },
    { width: 18 },
    { width: 18 },
  ];

  return workbookToUint8Array(wb);
}

/**
 * B. Individual Worker Detail Hub -> Worker Monthly Excel (.xlsx)
 * 2 Linked Tabs:
 *   1. MONTHLY SHEET (Worker profile header + Day 1..31 formula table + Net Payable linked to PAYOUTS & ADVANCES)
 *   2. PAYOUTS & ADVANCES (itemized advances & partial/full settlements)
 */
export async function buildWorkerMonthlyWorkbookBuffer(
  worker: WorkerProfile,
  data: WorkforceData,
  monthKey: string,
  settings: ProjectSettings
): Promise<Uint8Array> {
  const wb = createWorkbook();
  wb.creator = settings.contractorName || 'Airavata Business Suite';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(year, month);
  const monthLabel = formatMonthLabel(monthKey);
  const companyName = (settings.contractorName || 'AIRAVATA BUILDERS & CONTRACTORS').toUpperCase();

  const summary = computeWorkerMonthlySummary(
    worker,
    monthKey,
    data.attendance,
    data.advances,
    data.settlements
  );

  const wsSheet = safeAddWorksheet(wb, 'MONTHLY SHEET', {
    views: [{ state: 'frozen', xSplit: 0, ySplit: 8 }],
    pageSetup: { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const wsPayouts = safeAddWorksheet(wb, 'PAYOUTS & ADVANCES', {
    views: [{ state: 'frozen', xSplit: 0, ySplit: 5 }],
    pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  // =========================================================================
  // TAB 2: PAYOUTS & ADVANCES
  // =========================================================================
  styleBanner(
    wsPayouts,
    'G',
    companyName,
    `ADVANCES & PAYOUT BATCHES — ${worker.name} (${worker.designation})`,
    `Month: ${monthLabel} | Referenced live by MONTHLY SHEET`
  );

  const pHeaders = ['Date', 'Type', 'Mode', 'Amount (₹)', 'Advance Adjusted (₹)', 'Dates Covered', 'Remarks'];
  const pHeaderRow = wsPayouts.getRow(5);
  pHeaderRow.values = pHeaders;
  pHeaderRow.height = 24;
  pHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
  });

  const pEntries: Array<{
    sortDate: string;
    date: string;
    type: 'Advance' | 'Payout';
    mode: string;
    amount: number;
    advAdj: number;
    datesCovered: string;
    note: string;
  }> = [];

  for (const adv of summary.monthAdvances) {
    pEntries.push({
      sortDate: adv.date,
      date: formatDateDDMMYYYY(adv.date),
      type: 'Advance',
      mode: adv.mode,
      amount: round2(adv.amount),
      advAdj: 0,
      datesCovered: 'Site Advance',
      note: adv.note || '',
    });
  }

  for (const st of summary.monthSettlements) {
    const isoDay = st.createdAt.slice(0, 10);
    pEntries.push({
      sortDate: isoDay,
      date: formatDateDDMMYYYY(isoDay),
      type: 'Payout',
      mode: st.mode,
      amount: round2(st.netPaid),
      advAdj: round2(st.advanceDeducted),
      datesCovered: formatDateRangeLabel(st.paidDates),
      note: st.note || '',
    });
  }

  pEntries.sort((a, b) => a.sortDate.localeCompare(b.sortDate));

  let pRowIdx = 6;
  for (const e of pEntries) {
    const row = wsPayouts.getRow(pRowIdx);
    row.values = [e.date, e.type, e.mode, e.amount, e.advAdj, e.datesCovered, e.note];
    row.height = 20;
    row.eachCell((cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 10, color: { argb: 'FF0F172A' } };
      if (colNumber === 4 || colNumber === 5) {
        cell.numFmt = INR_FMT;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else if (colNumber <= 3) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
    pRowIdx += 1;
  }

  const pSumEnd = Math.max(100, pRowIdx + 15);
  wsPayouts.columns = [
    { width: 13 },
    { width: 12 },
    { width: 12 },
    { width: 15 },
    { width: 18 },
    { width: 32 },
    { width: 28 },
  ];

  // =========================================================================
  // TAB 1: MONTHLY SHEET
  // =========================================================================
  styleBanner(
    wsSheet,
    'J',
    companyName,
    `WORKER MONTHLY ATTENDANCE & WAGE SHEET — ${monthLabel}`,
    `Project: ${settings.projectName || 'Site Operations'} | Signatory: ${settings.signatory || 'Authorised Signatory'}`
  );

  // Worker Profile Block (Rows 4..6)
  const baseRate = worker.payType === 'MONTHLY_SALARY' ? worker.monthlySalary : worker.dailyWageRate;
  wsSheet.getCell('A4').value = 'Worker Name';
  wsSheet.getCell('B4').value = worker.name;
  wsSheet.mergeCells('B4:C4');
  wsSheet.getCell('D4').value = worker.payType === 'MONTHLY_SALARY' ? 'Monthly Salary' : 'Daily Rate';
  wsSheet.getCell('E4').value = round2(baseRate);
  wsSheet.getCell('E4').numFmt = INR_FMT;
  wsSheet.getCell('F4').value = 'O/T Rate (/hr)';
  wsSheet.getCell('G4').value = round2(worker.otHourlyRate);
  wsSheet.getCell('G4').numFmt = INR_FMT;
  wsSheet.getCell('H4').value = 'Days in Month';
  wsSheet.getCell('I4').value = daysInMonth;

  wsSheet.getCell('A5').value = 'Designation';
  wsSheet.getCell('B5').value = worker.designation;
  wsSheet.mergeCells('B5:C5');
  wsSheet.getCell('D5').value = 'Phone';
  wsSheet.getCell('E5').value = worker.phone || '-';
  wsSheet.getCell('F5').value = 'Bank / UPI';
  wsSheet.getCell('G5').value = [worker.bankAccountNo, worker.ifscOrUpi].filter(Boolean).join(' / ') || '-';
  wsSheet.mergeCells('G5:J5');

  for (const r of [4, 5]) {
    wsSheet.getRow(r).height = 20;
    for (let c = 1; c <= 10; c++) {
      const cell = wsSheet.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      const isLabel = c === 1 || c === 4 || c === 6 || c === 8;
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: isLabel || c === 2 || c === 5 || c === 7,
        color: { argb: isLabel ? 'FF475569' : 'FF0F172A' },
      };
      if (isLabel) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_HEADER_FILL } };
      }
    }
  }

  // Day-by-Day Table Header (Row 8)
  const dayHeaders = [
    'Date',
    'Day',
    'Status',
    'Day Count',
    'O/T Hrs',
    'Wage Earned (₹)',
    'O/T Earned (₹)',
    'Total Day Earning (₹)',
    'Advance Given (₹)',
    'Paid Status',
  ];
  const dHeaderRow = wsSheet.getRow(8);
  dHeaderRow.values = dayHeaders;
  dHeaderRow.height = 24;
  dHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = THIN_BORDER;
  });

  const dayStartRow = 9;
  const dayEndRow = dayStartRow + daysInMonth - 1;
  const perDayRate = summary.perDayRate;

  for (let d = 1; d <= daysInMonth; d++) {
    const r = dayStartRow + d - 1;
    const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const displayDate = formatDateDDMMYYYY(isoDate);
    const rec = data.attendance[makeAttendanceKey(worker.id, isoDate)];
    const status = rec?.status && rec.status !== 'NONE' ? rec.status : '-';
    const dayWeight = status === 'P' ? 1 : status === 'HD' ? 0.5 : 0;
    const otHrs = (status === 'P' || status === 'HD') && rec?.otHours ? rec.otHours : 0;
    const wageVal = round2(dayWeight * perDayRate);
    const otVal = round2(otHrs * worker.otHourlyRate);
    const dayAdvSum = round2(
      summary.monthAdvances
        .filter((a) => a.date === isoDate)
        .reduce((s, a) => s + a.amount, 0)
    );
    const paidStatus =
      status === 'P' || status === 'HD'
        ? rec?.paidBatchId
          ? 'PAID'
          : 'UNPAID'
        : '-';

    const row = wsSheet.getRow(r);
    row.getCell(1).value = displayDate;
    row.getCell(2).value = getWeekdayShort(year, month, d);
    row.getCell(3).value = status;
    row.getCell(4).value = dayWeight;
    row.getCell(5).value = otHrs;
    row.getCell(6).value = {
      formula:
        worker.payType === 'MONTHLY_SALARY'
          ? `D${r}*($E$4/$I$4)`
          : `D${r}*$E$4`,
      result: wageVal,
    };
    row.getCell(7).value = {
      formula: `E${r}*$G$4`,
      result: otVal,
    };
    row.getCell(8).value = {
      formula: `F${r}+G${r}`,
      result: round2(wageVal + otVal),
    };
    row.getCell(9).value = {
      formula: `SUMIFS('PAYOUTS & ADVANCES'!$D$6:$D$${pSumEnd},'PAYOUTS & ADVANCES'!$A$6:$A$${pSumEnd},A${r},'PAYOUTS & ADVANCES'!$B$6:$B$${pSumEnd},"Advance")`,
      result: dayAdvSum,
    };
    row.getCell(10).value = paidStatus;

    row.height = 19;
    row.eachCell((cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      if (colNumber <= 3 || colNumber === 10) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
      if ([6, 7, 8, 9].includes(colNumber)) cell.numFmt = INR_FMT;
      if ([4, 5].includes(colNumber)) cell.numFmt = NUM_FMT;
      if (colNumber === 10 && paidStatus === 'PAID') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ACCENT_GREEN_FILL } };
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF166534' } };
      }
    });
  }

  // Monthly Totals Footer Row
  const totRowIdx = dayEndRow + 1;
  const totRow = wsSheet.getRow(totRowIdx);
  totRow.getCell(1).value = 'TOTAL';
  totRow.getCell(4).value = {
    formula: `SUM(D${dayStartRow}:D${dayEndRow})`,
    result: round2(summary.effectiveDays),
  };
  totRow.getCell(5).value = {
    formula: `SUM(E${dayStartRow}:E${dayEndRow})`,
    result: round2(summary.totalOtHours),
  };
  totRow.getCell(6).value = {
    formula: `SUM(F${dayStartRow}:F${dayEndRow})`,
    result: round2(summary.wageEarned),
  };
  totRow.getCell(7).value = {
    formula: `SUM(G${dayStartRow}:G${dayEndRow})`,
    result: round2(summary.otEarned),
  };
  totRow.getCell(8).value = {
    formula: `SUM(H${dayStartRow}:H${dayEndRow})`,
    result: round2(summary.grossEarned),
  };
  totRow.getCell(9).value = {
    formula: `SUM(I${dayStartRow}:I${dayEndRow})`,
    result: round2(summary.totalAdvance),
  };
  totRow.height = 23;
  for (let c = 1; c <= 10; c++) {
    const cell = totRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.border = MEDIUM_BOTTOM_BORDER;
    if ([6, 7, 8, 9].includes(c)) cell.numFmt = INR_FMT;
    if ([4, 5].includes(c)) cell.numFmt = NUM_FMT;
  }

  // Net Payable Settlement Box (Linked to PAYOUTS & ADVANCES)
  const boxStart = totRowIdx + 2;
  const grossRowIdx = boxStart;
  const advRowIdx = boxStart + 1;
  const paidRowIdx = boxStart + 2;
  const netRowIdx = boxStart + 3;

  const summaryRows: Array<{ r: number; label: string; formula: string; result: number; highlight?: string }> = [
    { r: grossRowIdx, label: 'Total Gross Earned (Wages + O/T)', formula: `H${totRowIdx}`, result: round2(summary.grossEarned) },
    {
      r: advRowIdx,
      label: 'Less: Total Advances Given in Month',
      formula: `SUMIF('PAYOUTS & ADVANCES'!$B$6:$B$${pSumEnd},"Advance",'PAYOUTS & ADVANCES'!$D$6:$D$${pSumEnd})`,
      result: round2(summary.totalAdvance),
    },
    {
      r: paidRowIdx,
      label: 'Less: Already Settled Salary / Wage Slips',
      formula: `SUMIF('PAYOUTS & ADVANCES'!$B$6:$B$${pSumEnd},"Payout",'PAYOUTS & ADVANCES'!$D$6:$D$${pSumEnd})`,
      result: round2(summary.alreadyPaid),
    },
    {
      r: netRowIdx,
      label: 'NET BALANCE PAYABLE',
      formula: `H${grossRowIdx}-H${advRowIdx}-H${paidRowIdx}`,
      result: round2(summary.netPayable),
      highlight: ACCENT_GREEN_FILL,
    },
  ];

  for (const sr of summaryRows) {
    wsSheet.mergeCells(`E${sr.r}:G${sr.r}`);
    const lbl = wsSheet.getCell(`E${sr.r}`);
    lbl.value = sr.label;
    lbl.font = { name: 'Calibri', size: 10, bold: Boolean(sr.highlight), color: { argb: 'FF0F172A' } };
    lbl.alignment = { horizontal: 'right', vertical: 'middle' };

    const val = wsSheet.getCell(`H${sr.r}`);
    val.value = { formula: sr.formula, result: sr.result };
    val.numFmt = INR_FMT;
    val.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
    val.alignment = { horizontal: 'right', vertical: 'middle' };

    for (let c = 5; c <= 8; c++) {
      const cell = wsSheet.getRow(sr.r).getCell(c);
      cell.border = sr.highlight ? MEDIUM_BOTTOM_BORDER : THIN_BORDER;
      if (sr.highlight) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: sr.highlight } };
      }
    }
    wsSheet.getRow(sr.r).height = sr.highlight ? 24 : 20;
  }

  wsSheet.columns = [
    { width: 13 },
    { width: 8 },
    { width: 9 },
    { width: 11 },
    { width: 10 },
    { width: 15 },
    { width: 14 },
    { width: 17 },
    { width: 15 },
    { width: 12 },
  ];

  return workbookToUint8Array(wb);
}

export interface SalarySlipExcelParams {
  worker: WorkerProfile;
  monthKey: string;
  selectedDates: string[];
  attendanceMap: WorkforceData['attendance'];
  advanceDeducted: number;
  mode: PaymentMode;
  note?: string;
  isDraft?: boolean;
  remainingBalanceAfterSlip: number;
  settings: ProjectSettings;
  allowAlreadyPaid?: boolean;
}

/**
 * C. Partial / Full Salary Slip -> 1-Page Formatted Slip Excel (.xlsx) with Live Formulas
 */
export async function buildSalarySlipWorkbookBuffer(
  params: SalarySlipExcelParams
): Promise<Uint8Array> {
  const {
    worker,
    monthKey,
    selectedDates,
    attendanceMap,
    advanceDeducted,
    mode,
    note,
    isDraft,
    remainingBalanceAfterSlip,
    settings,
    allowAlreadyPaid,
  } = params;

  const wb = createWorkbook();
  wb.creator = settings.contractorName || 'Airavata Business Suite';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(year, month);
  const monthLabel = formatMonthLabel(monthKey);
  const companyName = (settings.contractorName || 'AIRAVATA BUILDERS & CONTRACTORS').toUpperCase();

  const breakdown = computeSelectionSlipBreakdown(
    worker,
    monthKey,
    selectedDates,
    attendanceMap,
    advanceDeducted,
    { allowAlreadyPaid: Boolean(allowAlreadyPaid) }
  );

  const ws = safeAddWorksheet(wb, 'SALARY SLIP', {
    pageSetup: { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });

  styleBanner(
    ws,
    'H',
    companyName,
    `${isDraft ? 'DRAFT SALARY / WAGE SLIP' : 'SALARY / WAGE PAYOUT SLIP'} — ${monthLabel}`,
    `${settings.contractorAddress || settings.projectName || 'Site Payroll'} | GSTIN: ${settings.contractorGstin || '-'}`
  );

  const baseRate = worker.payType === 'MONTHLY_SALARY' ? worker.monthlySalary : worker.dailyWageRate;

  // Worker & Rate Metadata Block (Rows 5..8)
  ws.getCell('A5').value = 'Worker Name';
  ws.getCell('B5').value = worker.name;
  ws.mergeCells('B5:D5');
  ws.getCell('E5').value = 'Designation';
  ws.getCell('F5').value = worker.designation;
  ws.mergeCells('F5:H5');

  ws.getCell('A6').value = 'Phone';
  ws.getCell('B6').value = worker.phone || '-';
  ws.mergeCells('B6:D6');
  ws.getCell('E6').value = 'Bank / UPI';
  ws.getCell('F6').value = [worker.bankAccountNo, worker.ifscOrUpi].filter(Boolean).join(' / ') || '-';
  ws.mergeCells('F6:H6');

  ws.getCell('A7').value = 'Dates Covered';
  ws.getCell('B7').value = formatDateRangeLabel(breakdown.selectedDates);
  ws.mergeCells('B7:D7');
  ws.getCell('E7').value = worker.payType === 'MONTHLY_SALARY' ? 'Monthly Salary' : 'Daily Rate';
  ws.getCell('F7').value = round2(baseRate);
  ws.getCell('F7').numFmt = INR_FMT;
  ws.getCell('G7').value = 'Days/Mo';
  ws.getCell('H7').value = daysInMonth;

  ws.getCell('A8').value = 'Payment Mode';
  ws.getCell('B8').value = mode;
  ws.mergeCells('B8:D8');
  ws.getCell('E8').value = 'O/T Hourly Rate';
  ws.getCell('F8').value = round2(worker.otHourlyRate);
  ws.getCell('F8').numFmt = INR_FMT;
  ws.getCell('G8').value = 'Slip Type';
  ws.getCell('H8').value = isDraft ? 'DRAFT' : 'SETTLED';

  for (let r = 5; r <= 8; r++) {
    ws.getRow(r).height = 20;
    for (let c = 1; c <= 8; c++) {
      const cell = ws.getRow(r).getCell(c);
      cell.border = THIN_BORDER;
      const isLabel = c === 1 || c === 5 || c === 7;
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: isLabel || (r === 5 && c === 2) || (c === 6 && r >= 7),
        color: { argb: isLabel ? 'FF475569' : 'FF0F172A' },
      };
      if (isLabel) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUB_HEADER_FILL } };
      }
    }
  }

  // Selected Dates Breakdown Table (Header Row 10, Data 11..end)
  const headers = [
    'Sr.',
    'Date',
    'Status',
    'Day Count',
    'O/T Hrs',
    'Basic Wage (₹)',
    'O/T Pay (₹)',
    'Day Total (₹)',
  ];
  const hRow = ws.getRow(10);
  hRow.values = headers;
  hRow.height = 23;
  hRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY_FILL } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = THIN_BORDER;
  });

  const startRow = 11;
  breakdown.entries.forEach((entry, idx) => {
    const r = startRow + idx;
    const row = ws.getRow(r);
    row.getCell(1).value = idx + 1;
    row.getCell(2).value = formatDateDDMMYYYY(entry.date);
    row.getCell(3).value = entry.status === 'P' ? 'Present' : 'Half Day';
    row.getCell(4).value = entry.dayWeight;
    row.getCell(5).value = entry.otHours;
    row.getCell(6).value = {
      formula:
        worker.payType === 'MONTHLY_SALARY'
          ? `D${r}*($F$7/$H$7)`
          : `D${r}*$F$7`,
      result: round2(entry.wageForDay),
    };
    row.getCell(7).value = {
      formula: `E${r}*$F$8`,
      result: round2(entry.otForDay),
    };
    row.getCell(8).value = {
      formula: `F${r}+G${r}`,
      result: round2(entry.totalForDay),
    };
    row.height = 19;
    row.eachCell((cell, colNumber) => {
      cell.border = THIN_BORDER;
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.alignment = { horizontal: colNumber <= 3 ? 'center' : 'right', vertical: 'middle' };
      if (colNumber >= 6) cell.numFmt = INR_FMT;
      if (colNumber === 4 || colNumber === 5) cell.numFmt = NUM_FMT;
    });
  });

  const endRow = breakdown.entries.length > 0 ? startRow + breakdown.entries.length - 1 : startRow;
  const totRowIdx = breakdown.entries.length > 0 ? endRow + 1 : startRow;
  const totRow = ws.getRow(totRowIdx);
  totRow.getCell(2).value = 'SELECTED DATES TOTAL';
  if (breakdown.entries.length > 0) {
    totRow.getCell(4).value = { formula: `SUM(D${startRow}:D${endRow})`, result: round2(breakdown.effectiveDays) };
    totRow.getCell(5).value = { formula: `SUM(E${startRow}:E${endRow})`, result: round2(breakdown.otHours) };
    totRow.getCell(6).value = { formula: `SUM(F${startRow}:F${endRow})`, result: round2(breakdown.wageAmount) };
    totRow.getCell(7).value = { formula: `SUM(G${startRow}:G${endRow})`, result: round2(breakdown.otAmount) };
    totRow.getCell(8).value = { formula: `SUM(H${startRow}:H${endRow})`, result: round2(breakdown.grossAmount) };
  }
  totRow.height = 23;
  for (let c = 1; c <= 8; c++) {
    const cell = totRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL_FILL } };
    cell.border = MEDIUM_BOTTOM_BORDER;
    if (c >= 6) cell.numFmt = INR_FMT;
    if (c === 4 || c === 5) cell.numFmt = NUM_FMT;
  }

  // Payout Calculation Block
  const grossRowIdx = totRowIdx + 2;
  const advRowIdx = grossRowIdx + 1;
  const netRowIdx = grossRowIdx + 2;
  const remRowIdx = grossRowIdx + 3;

  const slipSummary: Array<{ r: number; label: string; val: ExcelJS.CellValue; highlight?: string }> = [
    {
      r: grossRowIdx,
      label: 'Gross Selected Earnings (Basic Wages + O/T)',
      val: { formula: `H${totRowIdx}`, result: round2(breakdown.grossAmount) },
    },
    {
      r: advRowIdx,
      label: 'Less: Advance Deducted on This Slip',
      val: round2(breakdown.advanceDeducted),
    },
    {
      r: netRowIdx,
      label: 'NET PAYOUT THIS SLIP',
      val: { formula: `H${grossRowIdx}-H${advRowIdx}`, result: round2(breakdown.netPaid) },
      highlight: ACCENT_GREEN_FILL,
    },
    {
      r: remRowIdx,
      label: 'Remaining Unpaid Month Balance (After Slip)',
      val: round2(remainingBalanceAfterSlip),
    },
  ];

  for (const s of slipSummary) {
    ws.mergeCells(`D${s.r}:G${s.r}`);
    const lbl = ws.getCell(`D${s.r}`);
    lbl.value = s.label;
    lbl.font = { name: 'Calibri', size: 10, bold: Boolean(s.highlight), color: { argb: 'FF0F172A' } };
    lbl.alignment = { horizontal: 'right', vertical: 'middle' };

    const cell = ws.getCell(`H${s.r}`);
    cell.value = s.val;
    cell.numFmt = INR_FMT;
    cell.font = { name: 'Calibri', size: s.highlight ? 11 : 10, bold: true, color: { argb: 'FF0F172A' } };
    cell.alignment = { horizontal: 'right', vertical: 'middle' };

    for (let c = 4; c <= 8; c++) {
      const target = ws.getRow(s.r).getCell(c);
      target.border = s.highlight ? MEDIUM_BOTTOM_BORDER : THIN_BORDER;
      if (s.highlight) {
        target.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: s.highlight } };
      }
    }
    ws.getRow(s.r).height = s.highlight ? 24 : 20;
  }

  // Amount in Words + Remarks
  const wordsRowIdx = remRowIdx + 2;
  ws.mergeCells(`A${wordsRowIdx}:H${wordsRowIdx}`);
  const wordsCell = ws.getCell(`A${wordsRowIdx}`);
  wordsCell.value = `Amount in Words: ${numberToIndianWords(Math.max(0, breakdown.netPaid))}${note?.trim() ? `   |   Remarks: ${note.trim()}` : ''}`;
  wordsCell.font = { name: 'Calibri', size: 9.5, italic: true, bold: true, color: { argb: 'FF0F172A' } };
  ws.getRow(wordsRowIdx).height = 20;

  // Dual Signature Block
  const sigRowIdx = wordsRowIdx + 3;
  ws.mergeCells(`A${sigRowIdx}:C${sigRowIdx}`);
  ws.getCell(`A${sigRowIdx}`).value = 'Worker Signature / Thumb Impression';
  ws.getCell(`A${sigRowIdx}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF334155' } };
  ws.getCell(`A${sigRowIdx}`).border = { top: { style: 'thin', color: { argb: 'FF64748B' } } };
  ws.getCell(`A${sigRowIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };

  ws.mergeCells(`F${sigRowIdx}:H${sigRowIdx}`);
  ws.getCell(`F${sigRowIdx}`).value = `Authorised Signatory — ${settings.signatory || 'For Ashok Chavan'}`;
  ws.getCell(`F${sigRowIdx}`).font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF334155' } };
  ws.getCell(`F${sigRowIdx}`).border = { top: { style: 'thin', color: { argb: 'FF64748B' } } };
  ws.getCell(`F${sigRowIdx}`).alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(sigRowIdx).height = 22;

  ws.columns = [
    { width: 6 },
    { width: 14 },
    { width: 13 },
    { width: 12 },
    { width: 11 },
    { width: 15 },
    { width: 14 },
    { width: 16 },
  ];

  return workbookToUint8Array(wb);
}
