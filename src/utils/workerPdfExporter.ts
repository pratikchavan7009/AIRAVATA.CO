import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import type { ProjectSettings } from '../types/billing.ts';
import type {
  AdvanceRecord,
  AttendanceRecord,
  DashboardMetrics,
  PaymentMode,
  PaymentSettlement,
  WorkerProfile,
} from '../types/workers.ts';
import {
  MONTH_NAMES,
  computeSelectionSlipBreakdown,
  computeWorkerMonthlySummary,
  formatDateDDMMYYYY,
  formatDateRangeLabel,
  formatMonthLabel,
  getDaysInMonth,
  getMonthCalendarGrid,
  getTodayIsoDate,
  makeAttendanceKey,
  maskAadhaar,
  parseIsoDate,
  parseMonthKey,
} from './workerCalculator.ts';
import { numberToIndianWords } from './indianWords.ts';
import { savePdfDocument } from './fileDownload.ts';

// ---------------------------------------------------------------------------
// Palette & ASCII / Indian Currency Formatting Helpers (Zero Unicode "₹"!)
// ---------------------------------------------------------------------------

const CHARCOAL: [number, number, number] = [17, 24, 39]; // #111827
const SLATE_900: [number, number, number] = [15, 23, 42];
const SLATE_700: [number, number, number] = [51, 65, 85];
const SLATE_500: [number, number, number] = [100, 116, 139];
const BORDER_LIGHT: [number, number, number] = [203, 213, 225];
const BORDER_DARK: [number, number, number] = [51, 65, 85];
const ROW_ZEBRA: [number, number, number] = [248, 250, 252];
const TOTAL_BG: [number, number, number] = [241, 245, 249];

const GREEN_TEXT: [number, number, number] = [21, 128, 61];
const GREEN_BG: [number, number, number] = [236, 253, 245];
const BLUE_TEXT: [number, number, number] = [29, 78, 216];
const BLUE_BG: [number, number, number] = [239, 246, 255];
const RED_TEXT: [number, number, number] = [185, 28, 28];
const RED_BG: [number, number, number] = [254, 242, 242];
const AMBER_TEXT: [number, number, number] = [180, 83, 9];
const AMBER_BG: [number, number, number] = [255, 251, 235];
const PURPLE_TEXT: [number, number, number] = [107, 33, 168];
const SKY_ACCENT: [number, number, number] = [2, 132, 199];
const INDIGO_ACCENT: [number, number, number] = [79, 70, 229];
const PURPLE_ACCENT: [number, number, number] = [147, 51, 234];
const EMERALD_ACCENT: [number, number, number] = [5, 150, 105];

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/**
 * Sanitizes text for built-in jsPDF Helvetica fonts (pure WinAnsi/ASCII)
 * so symbols like ₹, em-dash, or middle-dot never render as garbled glyphs.
 */
export function pdfSafeText(value: string | null | undefined, fallback = '-'): string {
  const raw = (value ?? '').trim();
  if (!raw) return fallback;
  return raw
    .replace(/₹/g, 'Rs. ')
    .replace(/[—–]/g, '-')
    .replace(/·/g, ' | ')
    .replace(/…/g, '...')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\n]/g, '');
}

/**
 * Formats Indian Rupee currency strictly using "Rs. " with en-IN comma grouping
 * (e.g. "Rs. 12,500.00") so standard jsPDF fonts render razor-sharp.
 */
export function formatPdfRs(amount: number, decimals: 0 | 2 = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const neg = safe < -0.004;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safe));
  return `${neg ? '-Rs. ' : 'Rs. '}${formatted}`;
}

export function formatPdfNumber(value: number, maxDecimals = 2): string {
  const safe = Number.isFinite(value) ? value : 0;
  const rounded = Math.round(safe * 100) / 100;
  const isWhole = Math.abs(rounded - Math.round(rounded)) < 0.005;
  return isWhole ? String(Math.round(rounded)) : rounded.toFixed(Math.min(maxDecimals, 2));
}

function sanitizeFilenamePart(value: string, fallback: string): string {
  const cleaned = pdfSafeText(value, fallback)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function getContractorName(settings: ProjectSettings): string {
  return pdfSafeText(settings.contractorName, 'Airavata Builders & Contractors');
}

function getSignatoryLabel(settings: ProjectSettings): string {
  const raw = pdfSafeText(settings.signatory, 'For Ashok Chavan');
  if (raw.toLowerCase().startsWith('for ')) {
    return `Authorised Signatory - ${raw}`;
  }
  return `Authorised Signatory - For ${raw}`;
}

function formatShortDayMonth(isoDate: string): string {
  const { day, month } = parseIsoDate(isoDate);
  const dd = String(day).padStart(2, '0');
  const mon = SHORT_MONTHS[month - 1] ?? String(month);
  return `${dd} ${mon}`;
}

function getLastTableY(doc: jsPDF, fallbackY: number): number {
  const d = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return typeof d.lastAutoTable?.finalY === 'number' ? d.lastAutoTable.finalY : fallbackY;
}

function stampPageFooters(
  doc: jsPDF,
  leftLabel: string,
  margin: number
): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const generated = formatDateDDMMYYYY(getTodayIsoDate());

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 9.5, pageWidth - margin, pageHeight - 9.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_500);
    doc.text(pdfSafeText(leftLabel), margin, pageHeight - 5.8);
    doc.text(
      `Generated on ${generated}  |  Page ${p} of ${totalPages}`,
      pageWidth - margin,
      pageHeight - 5.8,
      { align: 'right' }
    );
  }
}

function drawThreeColumnSignatures(
  doc: jsPDF,
  afterY: number,
  margin: number,
  labels: [string, string, string]
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  const sigHeight = 19;
  let y = afterY + 7;

  if (y + sigHeight > pageHeight - 13) {
    doc.addPage();
    y = margin + 4;
  }

  const gap = 8;
  const colW = (contentWidth - gap * 2) / 3;

  doc.setDrawColor(...BORDER_DARK);
  doc.setLineWidth(0.28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_900);

  labels.forEach((label, idx) => {
    const x = margin + idx * (colW + gap);
    doc.line(x + 4, y + 12, x + colW - 4, y + 12);
    const wrapped = doc.splitTextToSize(pdfSafeText(label), colW - 4);
    doc.text(wrapped[0] || pdfSafeText(label), x + colW / 2, y + 16, { align: 'center' });
  });

  return y + sigHeight;
}

function normalizeAttendanceMap(
  records: Record<string, AttendanceRecord> | AttendanceRecord[]
): Record<string, AttendanceRecord> {
  if (!Array.isArray(records)) {
    return records || {};
  }
  const map: Record<string, AttendanceRecord> = {};
  for (const rec of records) {
    map[makeAttendanceKey(rec.workerId, rec.date)] = rec;
  }
  return map;
}

// ---------------------------------------------------------------------------
// 1. DAILY ATTENDANCE MUSTER ROLL PDF (A4 Landscape)
// ---------------------------------------------------------------------------

export function buildAttendanceMusterPdf(
  workers: WorkerProfile[],
  attendanceMap: Record<string, AttendanceRecord>,
  monthKey: string,
  settings: ProjectSettings
): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const margin = 8;
  const pageWidth = doc.internal.pageSize.getWidth(); // 297
  const contentWidth = pageWidth - margin * 2; // 281
  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(year, month);
  const monthLabel = `${MONTH_NAMES[month - 1] ?? 'Month'} ${year}`;
  const contractor = getContractorName(settings);
  const siteName = pdfSafeText(settings.projectName || settings.plantName, 'Site Operations');
  const generatedDate = formatDateDDMMYYYY(getTodayIsoDate());

  // Dark Charcoal Header Bar (#111827)
  let y = margin;
  const headerH = 18;
  doc.setFillColor(...CHARCOAL);
  doc.rect(margin, y, contentWidth, headerH, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(contractor.toUpperCase(), margin + 4, y + 7.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text('MONTHLY ATTENDANCE MUSTER ROLL', margin + 4, y + 13.2);

  // Right-side metadata inside header bar
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(monthLabel.toUpperCase(), pageWidth - margin - 4, y + 6.8, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Site / Project: ${siteName}  |  Generated: ${generatedDate}`,
    pageWidth - margin - 4,
    y + 13.2,
    { align: 'right' }
  );

  y += headerH + 3;

  // Compact Legend Strip
  doc.setFillColor(...ROW_ZEBRA);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.2);
  doc.rect(margin, y, contentWidth, 6, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE_700);
  doc.text('LEGEND:', margin + 3, y + 4);

  doc.setTextColor(...GREEN_TEXT);
  doc.text('P = Present', margin + 18, y + 4);
  doc.setTextColor(...BLUE_TEXT);
  doc.text('HD = Half Day (0.5)', margin + 40, y + 4);
  doc.setTextColor(...RED_TEXT);
  doc.text('A = Absent', margin + 74, y + 4);
  doc.setTextColor(...AMBER_TEXT);
  doc.text('P+N = Present + OT Hrs', margin + 98, y + 4);
  doc.setTextColor(...SLATE_500);
  doc.text('- = Not Marked', margin + 138, y + 4);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...SLATE_700);
  doc.text(
    `Total Staff Listed: ${workers.length}  |  Calendar Days: ${daysInMonth}`,
    pageWidth - margin - 3,
    y + 4,
    { align: 'right' }
  );

  y += 8;

  // Build 31-day grid rows
  const dayHeaders = Array.from({ length: 31 }, (_, i) => String(i + 1));
  const headRow = ['Sr', 'Worker Name', 'Designation', ...dayHeaders, 'P', 'HD', 'Eff.', 'OT(h)'];

  let grandPresent = 0;
  let grandHalf = 0;
  let grandEff = 0;
  let grandOt = 0;
  const perDayPresentTotals = Array.from({ length: 31 }, () => 0);

  const bodyRows: RowInput[] = workers.map((worker, idx) => {
    let presentCount = 0;
    let halfCount = 0;
    let otTotal = 0;
    const dayCells: string[] = [];

    for (let d = 1; d <= 31; d++) {
      if (d > daysInMonth) {
        dayCells.push('');
        continue;
      }
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const rec = attendanceMap[makeAttendanceKey(worker.id, iso)];
      if (!rec || rec.status === 'NONE') {
        dayCells.push('-');
        continue;
      }
      const ot = Number.isFinite(rec.otHours) && rec.otHours > 0 ? rec.otHours : 0;
      if (rec.status === 'P') {
        presentCount += 1;
        perDayPresentTotals[d - 1] += 1;
        otTotal += ot;
        dayCells.push(ot > 0 ? `P+${formatPdfNumber(ot, 1)}` : 'P');
      } else if (rec.status === 'HD') {
        halfCount += 1;
        perDayPresentTotals[d - 1] += 0.5;
        otTotal += ot;
        dayCells.push(ot > 0 ? `HD+${formatPdfNumber(ot, 1)}` : 'HD');
      } else if (rec.status === 'A') {
        dayCells.push('A');
      } else {
        dayCells.push('-');
      }
    }

    const effDays = presentCount + halfCount * 0.5;
    grandPresent += presentCount;
    grandHalf += halfCount;
    grandEff += effDays;
    grandOt += otTotal;

    return [
      String(idx + 1),
      pdfSafeText(worker.name),
      pdfSafeText(worker.designation),
      ...dayCells,
      String(presentCount),
      String(halfCount),
      formatPdfNumber(effDays, 1),
      formatPdfNumber(otTotal, 1),
    ];
  });

  if (bodyRows.length === 0) {
    bodyRows.push([
      '-',
      'No workers available',
      '-',
      ...Array.from({ length: 31 }, () => ''),
      '0',
      '0',
      '0',
      '0',
    ]);
  }

  const footRow: string[] = [
    '',
    'GRAND TOTAL',
    `${workers.length} Staff`,
    ...perDayPresentTotals.map((cnt, idx) =>
      idx + 1 > daysInMonth ? '' : cnt > 0 ? formatPdfNumber(cnt, 1) : '-'
    ),
    String(grandPresent),
    String(grandHalf),
    formatPdfNumber(grandEff, 1),
    formatPdfNumber(grandOt, 1),
  ];

  // Exact column widths summing to 281mm (A4 landscape usable width)
  const columnStyles: Record<number, { cellWidth: number; halign?: 'left' | 'center' | 'right' }> = {
    0: { cellWidth: 6.5, halign: 'center' },
    1: { cellWidth: 26.5, halign: 'left' },
    2: { cellWidth: 18, halign: 'left' },
    34: { cellWidth: 7.5, halign: 'center' },
    35: { cellWidth: 7.5, halign: 'center' },
    36: { cellWidth: 8.3, halign: 'center' },
    37: { cellWidth: 8.3, halign: 'center' },
  };
  for (let c = 3; c <= 33; c++) {
    columnStyles[c] = { cellWidth: 6.4, halign: 'center' };
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    head: [headRow],
    body: bodyRows,
    foot: [footRow],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 5.5,
      cellPadding: { top: 1.4, bottom: 1.4, left: 0.5, right: 0.5 },
      lineColor: BORDER_LIGHT,
      lineWidth: 0.15,
      textColor: SLATE_900,
      valign: 'middle',
      overflow: 'ellipsize',
    },
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 5.8,
      halign: 'center',
      cellPadding: { top: 1.8, bottom: 1.8, left: 0.5, right: 0.5 },
    },
    footStyles: {
      fillColor: TOTAL_BG,
      textColor: SLATE_900,
      fontStyle: 'bold',
      fontSize: 5.7,
      lineColor: BORDER_DARK,
      lineWidth: 0.25,
    },
    alternateRowStyles: {
      fillColor: ROW_ZEBRA,
    },
    columnStyles,
    didParseCell: (hookData) => {
      if (hookData.section === 'body') {
        const col = hookData.column.index;
        if (col === 1) {
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.fontSize = 6.3;
        } else if (col === 2) {
          hookData.cell.styles.fontSize = 5.9;
          hookData.cell.styles.textColor = SLATE_700;
        } else if (col >= 3 && col <= 33) {
          const dayNum = col - 2;
          const raw = String(hookData.cell.raw ?? '');
          if (dayNum > daysInMonth) {
            hookData.cell.styles.fillColor = [238, 242, 246];
          } else if (raw.startsWith('P+')) {
            hookData.cell.styles.textColor = AMBER_TEXT;
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.fillColor = AMBER_BG;
          } else if (raw === 'P') {
            hookData.cell.styles.textColor = GREEN_TEXT;
            hookData.cell.styles.fontStyle = 'bold';
          } else if (raw.startsWith('HD')) {
            hookData.cell.styles.textColor = BLUE_TEXT;
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.fillColor = BLUE_BG;
          } else if (raw === 'A') {
            hookData.cell.styles.textColor = RED_TEXT;
            hookData.cell.styles.fontStyle = 'bold';
            hookData.cell.styles.fillColor = RED_BG;
          } else {
            hookData.cell.styles.textColor = [148, 163, 184];
          }
        } else if (col >= 34) {
          hookData.cell.styles.fontStyle = 'bold';
          hookData.cell.styles.fontSize = 6.1;
          if (col === 37) hookData.cell.styles.textColor = AMBER_TEXT;
        }
      }
    },
  });

  const tableEndY = getLastTableY(doc, y + 40);
  drawThreeColumnSignatures(doc, tableEndY, margin, [
    'Site Supervisor',
    'Billing / Accounts',
    getSignatoryLabel(settings),
  ]);

  stampPageFooters(
    doc,
    `${contractor}  |  Monthly Attendance Muster Roll (${monthLabel})`,
    margin
  );

  const filename = `Airavata_Attendance_${monthKey}.pdf`;
  return { doc, filename };
}

export function exportAttendanceMusterPdf(
  workers: WorkerProfile[],
  attendanceMap: Record<string, AttendanceRecord>,
  monthKey: string,
  settings: ProjectSettings
): string {
  const { doc, filename } = buildAttendanceMusterPdf(workers, attendanceMap, monthKey, settings);
  savePdfDocument(doc, filename);
  return filename;
}

// ---------------------------------------------------------------------------
// 2. MAIN PAYMENT DASHBOARD PDF (A4 Landscape)
// ---------------------------------------------------------------------------

export function buildPaymentDashboardPdf(
  summaryData: DashboardMetrics,
  monthKey: string,
  settings: ProjectSettings
): { doc: jsPDF; filename: string } {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const margin = 10;
  const pageWidth = doc.internal.pageSize.getWidth(); // 297
  const contentWidth = pageWidth - margin * 2; // 277
  const monthLabel = formatMonthLabel(monthKey);
  const contractor = getContractorName(settings);
  const siteName = pdfSafeText(settings.projectName || settings.plantName, 'All Active Sites');
  const generatedDate = formatDateDDMMYYYY(getTodayIsoDate());

  // Monochrome Corporate Header Bar
  let y = margin;
  const headerH = 19;
  doc.setFillColor(...CHARCOAL);
  doc.rect(margin, y, contentWidth, headerH, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12.5);
  doc.text(contractor.toUpperCase(), margin + 4.5, y + 7.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(226, 232, 240);
  doc.text('PAYMENT DASHBOARD - MASTER WORKFORCE PAYROLL SUMMARY', margin + 4.5, y + 13.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(monthLabel.toUpperCase(), pageWidth - margin - 4.5, y + 7.2, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Project: ${siteName}  |  Generated: ${generatedDate}`,
    pageWidth - margin - 4.5,
    y + 13.8,
    { align: 'right' }
  );

  y += headerH + 4;

  // Top 4 KPI Summary Boxes
  const kpiGap = 4;
  const kpiW = (contentWidth - kpiGap * 3) / 4;
  const kpiH = 18;
  const kpis: Array<{
    title: string;
    value: string;
    sub: string;
    accent: [number, number, number];
    bg?: [number, number, number];
  }> = [
    {
      title: 'TOTAL DAILY WAGES PAID',
      value: formatPdfRs(summaryData.totalDailyWagesPaid),
      sub: 'Settled daily-wage payouts',
      accent: SKY_ACCENT,
    },
    {
      title: 'TOTAL MONTHLY SALARY PAID',
      value: formatPdfRs(summaryData.totalMonthlySalaryPaid),
      sub: 'Settled monthly staff payouts',
      accent: INDIGO_ACCENT,
    },
    {
      title: 'TOTAL ADVANCE PAID',
      value: formatPdfRs(summaryData.totalAdvancePaid),
      sub: `Advances given in ${monthLabel}`,
      accent: PURPLE_ACCENT,
    },
    {
      title: 'NET BALANCE PAYABLE (UNPAID)',
      value: formatPdfRs(summaryData.totalPayable),
      sub: `${summaryData.unpaidPercent}% remaining unpaid`,
      accent: EMERALD_ACCENT,
      bg: GREEN_BG,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (kpiW + kpiGap);
    doc.setFillColor(...(kpi.bg ?? [255, 255, 255]));
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.rect(x, y, kpiW, kpiH, 'FD');

    // Top accent strip
    doc.setFillColor(...kpi.accent);
    doc.rect(x, y, kpiW, 1.4, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...SLATE_500);
    doc.text(kpi.title, x + 3, y + 5.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...(idx === 3 ? GREEN_TEXT : SLATE_900));
    doc.text(kpi.value, x + 3, y + 11.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...SLATE_500);
    doc.text(kpi.sub, x + 3, y + 15.8);
  });

  y += kpiH + 4.5;

  // Master Table
  const head = [
    [
      'Sr.',
      'Worker Name',
      'Designation',
      'Pay Type & Rate',
      'Eff. Days',
      'OT Hrs',
      'Gross Earned (Rs.)',
      'Advance Paid (Rs.)',
      'Settled / Paid (Rs.)',
      'Net Balance Payable (Rs.)',
    ],
  ];

  const body: RowInput[] = summaryData.rows.map(({ worker, summary }, idx) => {
    const rateLabel =
      worker.payType === 'MONTHLY_SALARY'
        ? `Monthly - ${formatPdfRs(worker.monthlySalary, 0)}/mo`
        : `Daily - ${formatPdfRs(worker.dailyWageRate, 0)}/day`;
    return [
      String(idx + 1),
      pdfSafeText(worker.name),
      pdfSafeText(worker.designation),
      rateLabel,
      formatPdfNumber(summary.effectiveDays, 1),
      formatPdfNumber(summary.totalOtHours, 1),
      formatPdfRs(summary.grossEarned),
      formatPdfRs(summary.totalAdvance),
      formatPdfRs(summary.alreadyPaid),
      formatPdfRs(summary.netPayable),
    ];
  });

  if (body.length === 0) {
    body.push([
      '-',
      'No worker payroll rows for selected month',
      '-',
      '-',
      '0',
      '0',
      'Rs. 0.00',
      'Rs. 0.00',
      'Rs. 0.00',
      'Rs. 0.00',
    ]);
  }

  const foot = [
    [
      '',
      `GRAND TOTAL (${summaryData.rows.length} Workers)`,
      '',
      '',
      formatPdfNumber(summaryData.totalEffectiveDays, 1),
      formatPdfNumber(summaryData.totalOtHours, 1),
      formatPdfRs(summaryData.grandGrossEarned),
      formatPdfRs(summaryData.totalAdvancePaid),
      formatPdfRs(summaryData.totalAlreadyPaid),
      formatPdfRs(summaryData.totalPayable),
    ],
  ];

  // Widths sum to 277mm
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    head,
    body,
    foot,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      cellPadding: { top: 2.3, bottom: 2.3, left: 2.2, right: 2.2 },
      lineColor: BORDER_LIGHT,
      lineWidth: 0.18,
      textColor: SLATE_900,
      valign: 'middle',
    },
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.4,
      halign: 'center',
    },
    footStyles: {
      fillColor: TOTAL_BG,
      textColor: SLATE_900,
      fontStyle: 'bold',
      fontSize: 7.8,
      lineColor: BORDER_DARK,
      lineWidth: 0.3,
    },
    alternateRowStyles: {
      fillColor: ROW_ZEBRA,
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 34, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 27, halign: 'left' },
      3: { cellWidth: 38, halign: 'left' },
      4: { cellWidth: 16, halign: 'center' },
      5: { cellWidth: 15, halign: 'right' },
      6: { cellWidth: 34, halign: 'right' },
      7: { cellWidth: 33, halign: 'right' },
      8: { cellWidth: 34, halign: 'right' },
      9: { cellWidth: 36, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section === 'body' || hookData.section === 'foot') {
        const col = hookData.column.index;
        if (col === 5) hookData.cell.styles.textColor = AMBER_TEXT;
        if (col === 7) hookData.cell.styles.textColor = PURPLE_TEXT;
        if (col === 8) hookData.cell.styles.textColor = BLUE_TEXT;
        if (col === 9) {
          const text = String(hookData.cell.raw ?? '');
          hookData.cell.styles.textColor = text.startsWith('-') ? RED_TEXT : GREEN_TEXT;
          if (hookData.section === 'foot') {
            hookData.cell.styles.fillColor = GREEN_BG;
          }
        }
      }
    },
  });

  // Paid vs Unpaid Summary Strip
  let afterTableY = getLastTableY(doc, y + 50) + 4;
  const pageHeight = doc.internal.pageSize.getHeight();
  if (afterTableY + 34 > pageHeight - 12) {
    doc.addPage();
    afterTableY = margin + 2;
  }

  const totalDisbursed = summaryData.totalAlreadyPaid + summaryData.totalAdvancePaid;
  doc.setFillColor(...ROW_ZEBRA);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.25);
  doc.rect(margin, afterTableY, contentWidth, 10, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE_900);
  doc.text(
    `PAID vs. UNPAID SUMMARY (${monthLabel}):`,
    margin + 3.5,
    afterTableY + 4.3
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(...SLATE_700);
  const summaryLine =
    `Grand Gross Earned: ${formatPdfRs(summaryData.grandGrossEarned)}   |   ` +
    `Total Disbursed (Settled + Advance): ${formatPdfRs(totalDisbursed)} (${summaryData.paidPercent}%)   |   ` +
    `Remaining Unpaid Balance: ${formatPdfRs(summaryData.totalPayable)} (${summaryData.unpaidPercent}%)   |   ` +
    `Prior Months Carry-Forward: ${formatPdfRs(summaryData.allTimePriorCarryForward)}`;
  doc.text(summaryLine, margin + 3.5, afterTableY + 8.3);

  drawThreeColumnSignatures(doc, afterTableY + 11, margin, [
    'Prepared By (Site / HR)',
    'Checked By (Accounts)',
    getSignatoryLabel(settings),
  ]);

  stampPageFooters(
    doc,
    `${contractor}  |  Payment Dashboard Master Payroll (${monthLabel})`,
    margin
  );

  const filename = `Airavata_Payment_Dashboard_${monthKey}.pdf`;
  return { doc, filename };
}

export function exportPaymentDashboardPdf(
  summaryData: DashboardMetrics,
  monthKey: string,
  settings: ProjectSettings
): string {
  const { doc, filename } = buildPaymentDashboardPdf(summaryData, monthKey, settings);
  savePdfDocument(doc, filename);
  return filename;
}

// ---------------------------------------------------------------------------
// 3. INDIVIDUAL WORKER MONTHLY REPORT PDF (A4 Portrait)
// ---------------------------------------------------------------------------

export function buildWorkerMonthlyPdf(
  worker: WorkerProfile,
  monthRecords: Record<string, AttendanceRecord> | AttendanceRecord[],
  advances: AdvanceRecord[],
  settlements: PaymentSettlement[],
  monthKey: string,
  settings: ProjectSettings
): { doc: jsPDF; filename: string } {
  const attendanceMap = normalizeAttendanceMap(monthRecords);
  const summary = computeWorkerMonthlySummary(
    worker,
    monthKey,
    attendanceMap,
    advances,
    settlements
  );

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const margin = 12;
  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const contentWidth = pageWidth - margin * 2; // 186
  const { year, month } = parseMonthKey(monthKey);
  const monthLabel = formatMonthLabel(monthKey);
  const contractor = getContractorName(settings);
  const generatedDate = formatDateDDMMYYYY(getTodayIsoDate());

  // Top Header Bar
  let y = margin;
  const headerH = 18;
  doc.setFillColor(...CHARCOAL);
  doc.rect(margin, y, contentWidth, headerH, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(contractor.toUpperCase(), margin + 4, y + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(226, 232, 240);
  doc.text('WORKER MONTHLY ATTENDANCE & WAGE STATEMENT', margin + 4, y + 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(monthLabel.toUpperCase(), pageWidth - margin - 4, y + 7, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(203, 213, 225);
  doc.text(`Generated: ${generatedDate}`, pageWidth - margin - 4, y + 13, { align: 'right' });

  y += headerH + 3.5;

  // Worker Profile Box (2-column bordered grid)
  const profileH = 22;
  const halfW = contentWidth / 2;
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.25);
  doc.rect(margin, y, contentWidth, profileH, 'FD');
  doc.line(margin + halfW, y, margin + halfW, y + profileH);

  const payRateText =
    worker.payType === 'MONTHLY_SALARY'
      ? `Monthly Salary (${formatPdfRs(worker.monthlySalary, 0)} / mo)`
      : `Daily Wage (${formatPdfRs(worker.dailyWageRate, 0)} / day)`;

  const leftFields: Array<[string, string]> = [
    ['Worker Name:', pdfSafeText(worker.name)],
    ['Designation:', pdfSafeText(worker.designation)],
    ['Pay Type & Rate:', payRateText],
    ['OT Hourly Rate:', `${formatPdfRs(worker.otHourlyRate, 0)} / hr`],
  ];

  const bankAndUpi = [worker.bankAccountNo, worker.ifscOrUpi]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' / ');

  const rightFields: Array<[string, string]> = [
    ['Phone:', pdfSafeText(worker.phone, 'Not provided')],
    ['Bank A/c / UPI:', pdfSafeText(bankAndUpi, 'Not provided')],
    ['Aadhaar (Masked):', pdfSafeText(maskAadhaar(worker.aadhaarNo))],
    ['Joining Date:', worker.joiningDate ? formatDateDDMMYYYY(worker.joiningDate) : '-'],
  ];

  doc.setFontSize(7.5);
  leftFields.forEach(([label, val], i) => {
    const ry = y + 4.8 + i * 5;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_700);
    doc.text(label, margin + 3, ry);
    doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
    doc.setTextColor(...SLATE_900);
    doc.text(doc.splitTextToSize(val, halfW - 31)[0] || val, margin + 28, ry);
  });

  rightFields.forEach(([label, val], i) => {
    const ry = y + 4.8 + i * 5;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_700);
    doc.text(label, margin + halfW + 3, ry);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE_900);
    doc.text(doc.splitTextToSize(val, halfW - 33)[0] || val, margin + halfW + 30, ry);
  });

  y += profileH + 4;

  // Visual 7-Column Calendar Grid (Sun..Sat) drawn directly with jsPDF rectangles
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_900);
  doc.text(`ATTENDANCE CALENDAR - ${monthLabel.toUpperCase()}`, margin, y + 3);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE_500);
  doc.text(
    'Green: P | Blue: HD | Amber: P+OT | Red: A | PAID tag: Settled',
    pageWidth - margin,
    y + 3,
    { align: 'right' }
  );
  y += 4.5;

  const grid = getMonthCalendarGrid(year, month);
  const weekRows = Math.ceil(grid.length / 7);
  const colW = contentWidth / 7;
  const wdHeaderH = 5.5;
  const cellH = weekRows >= 6 ? 11.2 : 12.6;

  // Weekday header strip
  WEEKDAYS.forEach((wd, idx) => {
    const cx = margin + idx * colW;
    doc.setFillColor(...CHARCOAL);
    doc.setDrawColor(...CHARCOAL);
    doc.rect(cx, y, colW, wdHeaderH, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(255, 255, 255);
    doc.text(wd, cx + colW / 2, y + 3.8, { align: 'center' });
  });
  y += wdHeaderH;

  // Date boxes
  grid.forEach((cell, idx) => {
    const rowIdx = Math.floor(idx / 7);
    const colIdx = idx % 7;
    const cx = margin + colIdx * colW;
    const cy = y + rowIdx * cellH;

    if (!cell.isoDate || !cell.dayNumber) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(...BORDER_LIGHT);
      doc.setLineWidth(0.18);
      doc.rect(cx, cy, colW, cellH, 'FD');
      return;
    }

    const rec = attendanceMap[makeAttendanceKey(worker.id, cell.isoDate)];
    const status = rec?.status ?? 'NONE';
    const ot = rec && Number.isFinite(rec.otHours) && rec.otHours > 0 ? rec.otHours : 0;
    const isPaid = Boolean(rec && (status === 'P' || status === 'HD') && rec.paidBatchId);

    let bg: [number, number, number] = [255, 255, 255];
    let textCol: [number, number, number] = SLATE_500;
    let statusLabel = '-';

    if (status === 'P' && ot > 0) {
      bg = AMBER_BG;
      textCol = AMBER_TEXT;
      statusLabel = `P +${formatPdfNumber(ot, 1)}h`;
    } else if (status === 'P') {
      bg = GREEN_BG;
      textCol = GREEN_TEXT;
      statusLabel = 'P';
    } else if (status === 'HD') {
      bg = BLUE_BG;
      textCol = BLUE_TEXT;
      statusLabel = ot > 0 ? `HD +${formatPdfNumber(ot, 1)}h` : 'HD';
    } else if (status === 'A') {
      bg = RED_BG;
      textCol = RED_TEXT;
      statusLabel = 'A';
    }

    doc.setFillColor(...bg);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.2);
    doc.rect(cx, cy, colW, cellH, 'FD');

    // Day Number top-left
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_900);
    doc.text(String(cell.dayNumber), cx + 1.8, cy + 3.8);

    // Small PAID badge top-right for settled dates
    if (isPaid) {
      doc.setFillColor(...GREEN_TEXT);
      doc.roundedRect(cx + colW - 9.8, cy + 1.1, 8.6, 3.2, 0.7, 0.7, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5);
      doc.setTextColor(255, 255, 255);
      doc.text('PAID', cx + colW - 5.5, cy + 3.3, { align: 'center' });
    }

    // Status centered below
    doc.setFont('helvetica', status === 'NONE' ? 'normal' : 'bold');
    doc.setFontSize(statusLabel.length > 5 ? 6.8 : 7.8);
    doc.setTextColor(...textCol);
    doc.text(statusLabel, cx + colW / 2, cy + cellH - 2.6, { align: 'center' });
  });

  y += weekRows * cellH + 4.5;

  // Summary Totals Box (4 x 2 grid)
  const metricCols = 4;
  const metricW = contentWidth / metricCols;
  const metricRowH = 11.5;
  const metricsGrid: Array<{
    label: string;
    value: string;
    color?: [number, number, number];
    bg?: [number, number, number];
  }> = [
    {
      label: 'Effective Days',
      value: `${formatPdfNumber(summary.effectiveDays, 1)}d (${summary.presentCount}P, ${summary.halfDayCount}HD)`,
    },
    {
      label: 'Total OT Hours',
      value: `${formatPdfNumber(summary.totalOtHours, 1)} hrs`,
      color: AMBER_TEXT,
    },
    { label: 'Basic Wages', value: formatPdfRs(summary.wageEarned) },
    { label: 'Overtime Pay', value: formatPdfRs(summary.otEarned), color: AMBER_TEXT },
    { label: 'Gross Earned', value: formatPdfRs(summary.grossEarned) },
    { label: 'Total Advance', value: formatPdfRs(summary.totalAdvance), color: PURPLE_TEXT },
    { label: 'Already Settled', value: formatPdfRs(summary.alreadyPaid), color: BLUE_TEXT },
    {
      label: 'NET BALANCE PAYABLE',
      value: formatPdfRs(summary.netPayable),
      color: summary.netPayable < 0 ? RED_TEXT : GREEN_TEXT,
      bg: summary.netPayable < 0 ? RED_BG : GREEN_BG,
    },
  ];

  metricsGrid.forEach((m, idx) => {
    const r = Math.floor(idx / metricCols);
    const c = idx % metricCols;
    const mx = margin + c * metricW;
    const my = y + r * metricRowH;

    doc.setFillColor(...(m.bg ?? (r === 0 ? ROW_ZEBRA : [255, 255, 255])));
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.22);
    doc.rect(mx, my, metricW, metricRowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE_500);
    doc.text(m.label.toUpperCase(), mx + 2.5, my + 4.1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(idx === 7 ? 9 : 8.2);
    doc.setTextColor(...(m.color ?? SLATE_900));
    doc.text(m.value, mx + 2.5, my + 9.2);
  });

  y += metricRowH * 2 + 5;

  // Table 1: Itemized Advances
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_900);
  doc.text(`ADVANCES LEDGER - ${monthLabel.toUpperCase()} (${summary.monthAdvances.length})`, margin, y);
  y += 2;

  const advBody: RowInput[] =
    summary.monthAdvances.length > 0
      ? summary.monthAdvances.map((adv, idx) => [
          String(idx + 1),
          formatDateDDMMYYYY(adv.date),
          pdfSafeText(adv.mode),
          pdfSafeText(adv.note, 'Advance payment'),
          formatPdfRs(adv.amount),
        ])
      : [['-', '-', '-', `No advances recorded in ${monthLabel}`, 'Rs. 0.00']];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    head: [['Sr.', 'Date', 'Mode', 'Remarks / Note', 'Amount (Rs.)']],
    body: advBody,
    foot:
      summary.monthAdvances.length > 0
        ? [['', '', '', 'TOTAL ADVANCES GIVEN', formatPdfRs(summary.totalAdvance)]]
        : undefined,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 },
      lineColor: BORDER_LIGHT,
      lineWidth: 0.16,
      textColor: SLATE_900,
    },
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.1,
    },
    footStyles: {
      fillColor: TOTAL_BG,
      textColor: PURPLE_TEXT,
      fontStyle: 'bold',
      lineColor: BORDER_DARK,
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center' },
      1: { cellWidth: 25, halign: 'center' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 96, halign: 'left' },
      4: { cellWidth: 34, halign: 'right', fontStyle: 'bold' },
    },
  });

  y = getLastTableY(doc, y + 20) + 5;
  if (y + 26 > pageHeight - 14) {
    doc.addPage();
    y = margin + 4;
  }

  // Table 2: Settled Payout Batches
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_900);
  doc.text(
    `SETTLED PAYOUT BATCHES - ${monthLabel.toUpperCase()} (${summary.monthSettlements.length})`,
    margin,
    y
  );
  y += 2;

  const settleBody: RowInput[] =
    summary.monthSettlements.length > 0
      ? summary.monthSettlements.map((st, idx) => [
          `Batch #${idx + 1}`,
          formatDateDDMMYYYY(st.createdAt.slice(0, 10)),
          pdfSafeText(formatDateRangeLabel(st.paidDates)),
          `${formatPdfNumber(st.daysPaid, 1)}d`,
          `${formatPdfNumber(st.otHoursPaid, 1)}h`,
          formatPdfRs(st.advanceDeducted),
          formatPdfRs(st.netPaid),
          pdfSafeText(st.mode),
        ])
      : [['-', '-', `No payout batches settled yet for ${monthLabel}`, '-', '-', 'Rs. 0.00', 'Rs. 0.00', '-']];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    head: [
      ['Batch', 'Paid On', 'Covered Dates', 'Days', 'OT', 'Adv. Ded. (Rs.)', 'Net Paid (Rs.)', 'Mode'],
    ],
    body: settleBody,
    foot:
      summary.monthSettlements.length > 0
        ? [
            [
              'TOTAL',
              '',
              `${summary.paidDatesCount} dates settled`,
              '',
              '',
              formatPdfRs(summary.totalAdvanceDeducted),
              formatPdfRs(summary.alreadyPaid),
              '',
            ],
          ]
        : undefined,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 6.9,
      cellPadding: { top: 1.7, bottom: 1.7, left: 1.6, right: 1.6 },
      lineColor: BORDER_LIGHT,
      lineWidth: 0.16,
      textColor: SLATE_900,
    },
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 6.9,
    },
    footStyles: {
      fillColor: TOTAL_BG,
      textColor: SLATE_900,
      fontStyle: 'bold',
      lineColor: BORDER_DARK,
      lineWidth: 0.25,
    },
    columnStyles: {
      0: { cellWidth: 16, halign: 'center', fontStyle: 'bold' },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 53, halign: 'left' },
      3: { cellWidth: 13, halign: 'center' },
      4: { cellWidth: 13, halign: 'center' },
      5: { cellWidth: 27, halign: 'right' },
      6: { cellWidth: 29, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 15, halign: 'center' },
    },
  });

  const endY = getLastTableY(doc, y + 22);
  drawThreeColumnSignatures(doc, endY, margin, [
    `Worker Signature (${pdfSafeText(worker.name)})`,
    'Prepared By (Site / Accounts)',
    getSignatoryLabel(settings),
  ]);

  stampPageFooters(
    doc,
    `${contractor}  |  ${pdfSafeText(worker.name)} Monthly Report (${monthLabel})`,
    margin
  );

  const safeWorker = sanitizeFilenamePart(worker.name, 'Worker');
  const filename = `${safeWorker}_Monthly_Report_${monthKey}.pdf`;
  return { doc, filename };
}

export function exportWorkerMonthlyPdf(
  worker: WorkerProfile,
  monthRecords: Record<string, AttendanceRecord> | AttendanceRecord[],
  advances: AdvanceRecord[],
  settlements: PaymentSettlement[],
  monthKey: string,
  settings: ProjectSettings
): string {
  const { doc, filename } = buildWorkerMonthlyPdf(
    worker,
    monthRecords,
    advances,
    settlements,
    monthKey,
    settings
  );
  savePdfDocument(doc, filename);
  return filename;
}

// ---------------------------------------------------------------------------
// 4. PARTIAL / FULL SALARY & WAGE SLIP PDF (A4 Portrait)
// ---------------------------------------------------------------------------

export interface SalarySlipPdfData {
  monthKey: string;
  selectedDates?: string[];
  paidDates?: string[];
  attendanceMap?: Record<string, AttendanceRecord>;
  advanceDeducted: number;
  mode: PaymentMode;
  note?: string;
  isDraft?: boolean;
  remainingBalanceAfterSlip?: number;
  allowAlreadyPaid?: boolean;
  batchLabel?: string;
  createdAt?: string;
  id?: string;
  // Optional direct numeric fields when passing a PaymentSettlement directly
  daysPaid?: number;
  otHoursPaid?: number;
  wageAmount?: number;
  otAmount?: number;
  netPaid?: number;
}

export function buildSalarySlipPdf(
  worker: WorkerProfile,
  settlementOrDraft: PaymentSettlement | SalarySlipPdfData,
  settings: ProjectSettings
): { doc: jsPDF; filename: string } {
  const slipData = settlementOrDraft as SalarySlipPdfData;
  const monthKey = slipData.monthKey;
  const attendanceMap = slipData.attendanceMap ?? {};
  const rawDates = slipData.paidDates ?? slipData.selectedDates ?? [];
  const isDraft = Boolean(slipData.isDraft);
  const allowAlreadyPaid = slipData.allowAlreadyPaid ?? !isDraft;

  const computed = computeSelectionSlipBreakdown(
    worker,
    monthKey,
    rawDates,
    attendanceMap,
    slipData.advanceDeducted,
    { allowAlreadyPaid }
  );

  const hasMapBreakdown = computed.entries.length > 0;
  const effectiveDays = hasMapBreakdown
    ? computed.effectiveDays
    : (slipData.daysPaid ?? rawDates.length);
  const otHours = hasMapBreakdown ? computed.otHours : (slipData.otHoursPaid ?? 0);
  const wageAmount = hasMapBreakdown ? computed.wageAmount : (slipData.wageAmount ?? 0);
  const otAmount = hasMapBreakdown ? computed.otAmount : (slipData.otAmount ?? 0);
  const grossAmount = wageAmount + otAmount;
  const advanceDeducted = Math.max(0, Number.isFinite(slipData.advanceDeducted) ? slipData.advanceDeducted : 0);
  const netPaid = hasMapBreakdown
    ? computed.netPaid
    : typeof slipData.netPaid === 'number'
      ? slipData.netPaid
      : grossAmount - advanceDeducted;
  const presentCount = hasMapBreakdown ? computed.presentCount : Math.floor(effectiveDays);
  const halfDayCount = hasMapBreakdown
    ? computed.halfDayCount
    : Math.abs(effectiveDays - Math.floor(effectiveDays)) >= 0.4
      ? 1
      : 0;

  const { year, month } = parseMonthKey(monthKey);
  const daysInMonth = getDaysInMonth(year, month);
  const perDayRate =
    worker.payType === 'MONTHLY_SALARY'
      ? Math.max(0, worker.monthlySalary) / daysInMonth
      : Math.max(0, worker.dailyWageRate);

  const issueIsoDate = slipData.createdAt ? slipData.createdAt.slice(0, 10) : getTodayIsoDate();
  const issueDateStr = formatDateDDMMYYYY(issueIsoDate);
  const monthLabel = formatMonthLabel(monthKey);
  const contractor = getContractorName(settings);
  const refLabel = slipData.batchLabel
    ? pdfSafeText(slipData.batchLabel)
    : isDraft
      ? 'DRAFT PREVIEW'
      : slipData.id
        ? pdfSafeText(slipData.id.slice(-8).toUpperCase())
        : 'SETTLED';

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const margin = 12;
  const pageWidth = doc.internal.pageSize.getWidth(); // 210
  const pageHeight = doc.internal.pageSize.getHeight(); // 297
  const contentWidth = pageWidth - margin * 2; // 186

  // Executive Outer Border Frame
  doc.setDrawColor(...CHARCOAL);
  doc.setLineWidth(0.5);
  doc.rect(margin - 2, margin - 2, contentWidth + 4, pageHeight - margin * 2 + 2);

  let y = margin + 1;

  // Header Split: Left Contractor Info | Right Badge + Meta
  const badgeW = 66;
  const leftW = contentWidth - badgeW - 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...CHARCOAL);
  doc.text(contractor.toUpperCase(), margin + 2, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE_700);
  const addrLines = doc.splitTextToSize(
    pdfSafeText(settings.contractorAddress, 'Construction & Civil Works Contractor'),
    leftW
  );
  let leftY = y + 10.2;
  addrLines.slice(0, 2).forEach((ln: string) => {
    doc.text(ln, margin + 2, leftY);
    leftY += 3.8;
  });
  const taxParts: string[] = [];
  if (settings.contractorGstin?.trim()) taxParts.push(`GSTIN: ${pdfSafeText(settings.contractorGstin)}`);
  if (settings.contractorPan?.trim()) taxParts.push(`PAN: ${pdfSafeText(settings.contractorPan)}`);
  if (settings.projectName?.trim()) taxParts.push(`Site: ${pdfSafeText(settings.projectName)}`);
  if (taxParts.length > 0) {
    doc.setFontSize(7.1);
    doc.setTextColor(...SLATE_500);
    doc.text(
      doc.splitTextToSize(taxParts.join('  |  '), leftW)[0] || '',
      margin + 2,
      leftY + 0.5
    );
  }

  // Right Badge & Meta Box
  const badgeX = pageWidth - margin - badgeW - 1;
  doc.setFillColor(...(isDraft ? SLATE_700 : CHARCOAL));
  doc.rect(badgeX, y, badgeW, 7.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(255, 255, 255);
  doc.text(
    isDraft ? 'WAGE / SALARY SLIP (DRAFT)' : 'WAGE / SALARY SLIP',
    badgeX + badgeW / 2,
    y + 5.1,
    { align: 'center' }
  );

  doc.setDrawColor(...BORDER_LIGHT);
  doc.setFillColor(...ROW_ZEBRA);
  doc.setLineWidth(0.22);
  doc.rect(badgeX, y + 7.5, badgeW, 17, 'FD');

  const metaLines: Array<[string, string]> = [
    ['Slip / Ref:', refLabel],
    ['Month:', monthLabel],
    ['Slip Date:', issueDateStr],
    ['Pay Mode:', pdfSafeText(slipData.mode, 'Cash')],
  ];
  doc.setFontSize(7.2);
  metaLines.forEach(([k, v], i) => {
    const my = y + 11.4 + i * 3.9;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_700);
    doc.text(k, badgeX + 2.5, my);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_900);
    doc.text(v, badgeX + badgeW - 2.5, my, { align: 'right' });
  });

  y += 27.5;
  doc.setDrawColor(...CHARCOAL);
  doc.setLineWidth(0.35);
  doc.line(margin, y, pageWidth - margin, y);
  y += 4;

  // Worker Info Grid (2 cols x 3 rows)
  const infoH = 19.5;
  const halfW = contentWidth / 2;
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.22);
  doc.rect(margin, y, contentWidth, infoH, 'FD');
  doc.line(margin + halfW, y, margin + halfW, y + infoH);

  const payRateDesc =
    worker.payType === 'MONTHLY_SALARY'
      ? `${formatPdfRs(worker.monthlySalary, 0)} / month (${formatPdfRs(perDayRate)} / day)`
      : `${formatPdfRs(worker.dailyWageRate, 0)} / day`;
  const acctUpi = [worker.bankAccountNo, worker.ifscOrUpi]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(' / ');

  const wLeft: Array<[string, string]> = [
    ['Worker Name:', pdfSafeText(worker.name)],
    ['Designation:', pdfSafeText(worker.designation)],
    ['Pay Rate:', payRateDesc],
  ];
  const wRight: Array<[string, string]> = [
    ['OT Rate:', `${formatPdfRs(worker.otHourlyRate, 0)} / hr`],
    ['Phone:', pdfSafeText(worker.phone, 'Not provided')],
    ['Account / UPI:', pdfSafeText(acctUpi, 'Not provided')],
  ];

  doc.setFontSize(7.8);
  wLeft.forEach(([lbl, val], i) => {
    const ry = y + 5.2 + i * 5.6;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_700);
    doc.text(lbl, margin + 3, ry);
    doc.setFont('helvetica', i === 0 ? 'bold' : 'normal');
    doc.setTextColor(...SLATE_900);
    doc.text(doc.splitTextToSize(val, halfW - 29)[0] || val, margin + 26, ry);
  });

  wRight.forEach(([lbl, val], i) => {
    const ry = y + 5.2 + i * 5.6;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...SLATE_700);
    doc.text(lbl, margin + halfW + 3, ry);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE_900);
    doc.text(doc.splitTextToSize(val, halfW - 29)[0] || val, margin + halfW + 26, ry);
  });

  y += infoH + 4.5;

  // Selected Worked Dates Section
  const dateDescriptors = hasMapBreakdown
    ? computed.entries.map((entry) => {
        const tag =
          entry.otHours > 0
            ? `${entry.status}+${formatPdfNumber(entry.otHours, 1)}h`
            : entry.status;
        return `${formatShortDayMonth(entry.date)} (${tag})`;
      })
    : [...rawDates]
        .sort((a, b) => a.localeCompare(b))
        .map((d) => formatShortDayMonth(d));

  const datesPrefix = `Paid Dates (${dateDescriptors.length}): `;
  const datesFullText =
    dateDescriptors.length > 0 ? `${datesPrefix}${dateDescriptors.join(', ')}` : 'No worked dates selected';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  const wrappedDates = doc.splitTextToSize(datesFullText, contentWidth - 7);
  const datesBoxH = Math.max(17, 10.5 + wrappedDates.length * 3.8);

  doc.setFillColor(...ROW_ZEBRA);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.22);
  doc.rect(margin, y, contentWidth, datesBoxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...CHARCOAL);
  doc.text('SELECTED WORKED DATES COVERED BY THIS SLIP', margin + 3.5, y + 4.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.3);
  doc.setTextColor(...BLUE_TEXT);
  doc.text(
    `Present: ${presentCount}  |  Half Day: ${halfDayCount}  |  Effective Days: ${formatPdfNumber(effectiveDays, 1)}  |  OT: ${formatPdfNumber(otHours, 1)} hrs`,
    pageWidth - margin - 3.5,
    y + 4.8,
    { align: 'right' }
  );

  doc.setDrawColor(...BORDER_LIGHT);
  doc.line(margin + 3, y + 6.6, pageWidth - margin - 3, y + 6.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(...SLATE_900);
  wrappedDates.forEach((line: string, i: number) => {
    doc.text(line, margin + 3.5, y + 10.5 + i * 3.8);
  });

  y += datesBoxH + 5;

  // Earnings & Deductions Table (autoTable)
  const netRowLabel = isDraft ? 'NET PAYABLE THIS SLIP (DRAFT)' : 'NET AMOUNT PAID';
  const earningsBody: RowInput[] = [
    [
      'Basic Wages / Salary (Selected Days)',
      `${formatPdfNumber(effectiveDays, 1)} eff. days x ${formatPdfRs(perDayRate)}`,
      formatPdfRs(wageAmount),
    ],
    [
      'Overtime Pay (Selected OT Hrs)',
      `${formatPdfNumber(otHours, 1)} hrs x ${formatPdfRs(worker.otHourlyRate, 0)}/hr`,
      formatPdfRs(otAmount),
    ],
    [
      'Gross Payout Subtotal',
      `${presentCount} Present + ${halfDayCount} Half Day`,
      formatPdfRs(grossAmount),
    ],
    [
      'Less: Advance Deducted on This Slip',
      advanceDeducted === 0 ? 'Carried Forward (Rs. 0 deducted)' : 'Adjusted against pending advance',
      `- ${formatPdfRs(advanceDeducted)}`,
    ],
    [
      netRowLabel,
      `Payment Mode: ${pdfSafeText(slipData.mode, 'Cash')}`,
      formatPdfRs(netPaid),
    ],
  ];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    head: [['Particulars (Earnings & Deductions)', 'Calculation / Basis', 'Amount (Rs.)']],
    body: earningsBody,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.2,
      cellPadding: { top: 2.8, bottom: 2.8, left: 3, right: 3 },
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: SLATE_900,
    },
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
    },
    columnStyles: {
      0: { cellWidth: 82, halign: 'left' },
      1: { cellWidth: 64, halign: 'left' },
      2: { cellWidth: 40, halign: 'right', fontStyle: 'bold' },
    },
    didParseCell: (hookData) => {
      if (hookData.section !== 'body') return;
      const r = hookData.row.index;
      if (r === 2) {
        // Gross Payout Subtotal
        hookData.cell.styles.fillColor = TOTAL_BG;
        hookData.cell.styles.fontStyle = 'bold';
      } else if (r === 3) {
        // Advance Deduction
        hookData.cell.styles.textColor = PURPLE_TEXT;
      } else if (r === 4) {
        // NET AMOUNT PAID highlighted bold row
        hookData.cell.styles.fillColor = GREEN_BG;
        hookData.cell.styles.textColor = GREEN_TEXT;
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.fontSize = 9.5;
        hookData.cell.styles.lineColor = EMERALD_ACCENT;
        hookData.cell.styles.lineWidth = 0.35;
      }
    },
  });

  y = getLastTableY(doc, y + 48) + 4.5;

  // Amount in Words Box
  const wordsStr = pdfSafeText(numberToIndianWords(Math.max(0, netPaid)));
  doc.setFillColor(...ROW_ZEBRA);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.22);
  doc.rect(margin, y, contentWidth, 10, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...SLATE_700);
  doc.text('AMOUNT IN WORDS:', margin + 3.5, y + 6.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_900);
  doc.text(doc.splitTextToSize(wordsStr, contentWidth - 38)[0] || wordsStr, margin + 35, y + 6.2);

  y += 13;

  // Remarks / Note (if present)
  if (slipData.note && slipData.note.trim()) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_700);
    doc.text('Remarks:', margin + 2, y + 3.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...SLATE_900);
    const noteLines = doc.splitTextToSize(pdfSafeText(slipData.note), contentWidth - 22);
    doc.text(noteLines.slice(0, 2), margin + 18, y + 3.5);
    y += 5 + Math.min(2, noteLines.length) * 3.8;
  }

  // Remaining Unpaid Balance for the Month Box
  const remBal =
    typeof slipData.remainingBalanceAfterSlip === 'number' &&
    Number.isFinite(slipData.remainingBalanceAfterSlip)
      ? slipData.remainingBalanceAfterSlip
      : 0;

  const isCarryForwardAdv = remBal < -0.005;
  doc.setFillColor(...(isCarryForwardAdv ? AMBER_BG : BLUE_BG));
  doc.setDrawColor(...(isCarryForwardAdv ? AMBER_TEXT : BLUE_TEXT));
  doc.setLineWidth(0.28);
  doc.rect(margin, y, contentWidth, 14.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...(isCarryForwardAdv ? AMBER_TEXT : CHARCOAL));
  doc.text(
    isCarryForwardAdv
      ? `UNADJUSTED ADVANCE CARRIED FORWARD (${monthLabel.toUpperCase()})`
      : `REMAINING UNPAID BALANCE FOR ${monthLabel.toUpperCase()}`,
    margin + 3.5,
    y + 5.6
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...(isCarryForwardAdv ? PURPLE_TEXT : BLUE_TEXT));
  doc.text(formatPdfRs(Math.abs(remBal)), pageWidth - margin - 3.5, y + 6.2, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_700);
  doc.text(
    isDraft
      ? 'Draft preview only - dates are not yet marked as paid until confirmed.'
      : 'Settled dates listed above are locked as PAID in payroll records to prevent double payment.',
    margin + 3.5,
    y + 11.4
  );

  // Dual Signature Boxes anchored cleanly near bottom of the executive payslip
  const sigBoxH = 28;
  const sigGap = 10;
  const sigW = (contentWidth - sigGap) / 2;
  let sigY = Math.max(y + 22, pageHeight - margin - sigBoxH - 12);

  if (sigY + sigBoxH > pageHeight - 13) {
    doc.addPage();
    sigY = margin + 8;
  }

  doc.setDrawColor(...BORDER_DARK);
  doc.setLineWidth(0.25);

  // Left: Worker Signature / Thumb Impression
  doc.setFillColor(255, 255, 255);
  doc.rect(margin, sigY, sigW, sigBoxH, 'FD');
  doc.line(margin + 8, sigY + 17.5, margin + sigW - 8, sigY + 17.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE_900);
  doc.text('Worker Signature / Thumb Impression', margin + sigW / 2, sigY + 21.8, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_500);
  doc.text(pdfSafeText(worker.name), margin + sigW / 2, sigY + 25.5, { align: 'center' });

  // Right: Authorised Signatory
  const rightSigX = margin + sigW + sigGap;
  doc.setFillColor(255, 255, 255);
  doc.rect(rightSigX, sigY, sigW, sigBoxH, 'FD');
  doc.line(rightSigX + 8, sigY + 17.5, rightSigX + sigW - 8, sigY + 17.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...SLATE_900);
  doc.text(getSignatoryLabel(settings), rightSigX + sigW / 2, sigY + 21.8, {
    align: 'center',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...SLATE_500);
  doc.text(contractor, rightSigX + sigW / 2, sigY + 25.5, { align: 'center' });

  stampPageFooters(
    doc,
    `${contractor}  |  Salary Slip - ${pdfSafeText(worker.name)} (${monthLabel})`,
    margin
  );

  const safeWorker = sanitizeFilenamePart(worker.name, 'Worker');
  const filename = `${safeWorker}_Salary_Slip_${monthKey}_${issueIsoDate}.pdf`;
  return { doc, filename };
}

export function exportSalarySlipPdf(
  worker: WorkerProfile,
  settlementOrDraft: PaymentSettlement | SalarySlipPdfData,
  settings: ProjectSettings
): string {
  const { doc, filename } = buildSalarySlipPdf(worker, settlementOrDraft, settings);
  savePdfDocument(doc, filename);
  return filename;
}
