import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import type { ProjectSettings } from '../types/billing.ts';
import type {
  SiteExpense,
  SiteExpensesData,
  VendorSettlement,
} from '../types/expenses.ts';
import {
  buildPettyCashLedger,
  computeCategoryBreakdown,
  computeExpenseKpis,
  computeVendorUdhaarSummaries,
  getExpenseDisplayStatus,
  getExpensePaidAmount,
  getExpensePendingAmount,
  roundMoney,
} from './expenseCalculator.ts';
import { numberToIndianWords } from './indianWords.ts';
import { formatDateDDMMYYYY, formatMonthLabel, getTodayIsoDate } from './workerCalculator.ts';
import { savePdfDocument } from './fileDownload.ts';

// ---------------------------------------------------------------------------
// Monochrome Print-Friendly Palette & Safe "Rs. " Currency Formatting
// ---------------------------------------------------------------------------

const CHARCOAL: [number, number, number] = [17, 24, 39];
const SLATE_700: [number, number, number] = [51, 65, 85];
const SLATE_500: [number, number, number] = [100, 116, 139];
const BORDER_LIGHT: [number, number, number] = [203, 213, 225];
const ROW_ZEBRA: [number, number, number] = [248, 250, 252];
const TOTAL_BG: [number, number, number] = [241, 245, 249];
const GREEN_TEXT: [number, number, number] = [21, 128, 61];
const AMBER_TEXT: [number, number, number] = [180, 83, 9];
const RED_TEXT: [number, number, number] = [185, 28, 28];

/**
 * Strips any non-WinAnsi/Unicode symbols (like raw "₹", em-dash, middle-dot)
 * so standard jsPDF Helvetica fonts render razor-sharp without garbled glyphs.
 */
export function pdfSafeExpenseText(value: string | null | undefined, fallback = '-'): string {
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
 * (e.g., "Rs. 14,500.00") — NEVER raw Unicode "₹".
 */
export function formatExpensePdfRs(amount: number, decimals: 0 | 2 = 2): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const neg = safe < -0.004;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(safe));
  return `${neg ? '-Rs. ' : 'Rs. '}${formatted}`;
}

function sanitizeFileSegment(value: string, fallback: string): string {
  const cleaned = pdfSafeExpenseText(value, fallback)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function getFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof last?.finalY === 'number' ? last.finalY : fallback;
}

function addPageFooters(doc: jsPDF, leftLabel: string) {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(12, pageH - 11, pageW - 12, pageH - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text(pdfSafeExpenseText(leftLabel), 12, pageH - 6.8);
    doc.text(`Page ${p} of ${totalPages}`, pageW - 12, pageH - 6.8, { align: 'right' });
  }
}

// ---------------------------------------------------------------------------
// 1. MONTHLY SITE EXPENSE REPORT PDF (A4 LANDSCAPE)
// ---------------------------------------------------------------------------

export interface ExportSiteExpensesPdfParams {
  data: SiteExpensesData;
  periodExpenses: SiteExpense[];
  settings: ProjectSettings;
  monthKey: string;
  allMonths: boolean;
  siteFilter: string;
}

export function buildSiteExpensesPdfDoc(
  params: ExportSiteExpensesPdfParams
): { doc: jsPDF; filename: string } {
  const { data, periodExpenses, settings, monthKey, allMonths, siteFilter } = params;
  const periodTag = allMonths ? 'All_Months' : monthKey;
  const periodLabel = allMonths ? 'All Months' : formatMonthLabel(monthKey);
  const siteLabel = siteFilter === 'ALL' ? settings.projectName || 'All Sites' : siteFilter;
  const contractor = pdfSafeExpenseText(settings.contractorName, 'SS Construction');
  const signatory = pdfSafeExpenseText(settings.signatory, 'Ashok Chavan');
  const filename = `Airavata_Site_Expenses_${periodTag}.pdf`;

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 12;

  const kpis = computeExpenseKpis(periodExpenses, data.vendorSettlements);
  const categoryBreakdown = computeCategoryBreakdown(periodExpenses);
  const vendorSummaries = computeVendorUdhaarSummaries(periodExpenses).filter(
    (v) => v.pendingBalance > 0
  );
  const pettyLedger = buildPettyCashLedger(data, {
    monthKey,
    allMonths,
    siteName: siteFilter,
  });

  // Dark Monochrome Corporate Letterhead
  doc.setFillColor(...CHARCOAL);
  doc.rect(margin, 10, pageW - margin * 2, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(`${contractor.toUpperCase()} - SITE EXPENSES REPORT`, margin + 5, 18.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    pdfSafeExpenseText(
      `Project / Site: ${siteLabel}  |  Period: ${periodLabel}  |  WO No.: ${settings.woNo || '-'}`
    ),
    margin + 5,
    24.2
  );
  doc.text(
    pdfSafeExpenseText(
      `GSTIN: ${settings.contractorGstin || '-'}  |  Generated: ${formatDateDDMMYYYY(
        getTodayIsoDate()
      )}`
    ),
    pageW - margin - 5,
    24.2,
    { align: 'right' }
  );

  // 4 Monochrome KPI Boxes
  const kpiTop = 34;
  const kpiGap = 4;
  const kpiW = (pageW - margin * 2 - kpiGap * 3) / 4;
  const kpiH = 18;
  const kpiCards = [
    {
      label: 'TOTAL SITE EXPENSES',
      value: formatExpensePdfRs(kpis.totalExpenses, 2),
      sub: `${kpis.expenseCount} bills | GST ITC: ${formatExpensePdfRs(kpis.gstItcTotal, 2)}`,
      color: CHARCOAL,
    },
    {
      label: 'TOTAL PAID OUT',
      value: formatExpensePdfRs(kpis.paidOutTotal, 2),
      sub: `Cash ${formatExpensePdfRs(kpis.paidCash, 0)} | UPI ${formatExpensePdfRs(
        kpis.paidUpi,
        0
      )} | Bank ${formatExpensePdfRs(kpis.paidBank, 0)}`,
      color: GREEN_TEXT,
    },
    {
      label: 'PENDING UDHAAR / CREDIT',
      value: formatExpensePdfRs(kpis.pendingUdhaarTotal, 2),
      sub: `${kpis.pendingCount} unpaid bills (${kpis.partialCount} partial)`,
      color: kpis.pendingUdhaarTotal > 0 ? AMBER_TEXT : CHARCOAL,
    },
    {
      label: 'PETTY CASH BALANCE',
      value: formatExpensePdfRs(pettyLedger.balanceInHand, 2),
      sub: `In ${formatExpensePdfRs(pettyLedger.totalCashIn, 0)} | Out ${formatExpensePdfRs(
        pettyLedger.totalCashOut,
        0
      )}`,
      color: pettyLedger.balanceInHand >= 0 ? GREEN_TEXT : RED_TEXT,
    },
  ];

  kpiCards.forEach((card, i) => {
    const x = margin + i * (kpiW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, kpiTop, kpiW, kpiH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_500);
    doc.text(card.label, x + 3.5, kpiTop + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...card.color);
    doc.text(card.value, x + 3.5, kpiTop + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_700);
    doc.text(pdfSafeExpenseText(card.sub), x + 3.5, kpiTop + 15.5);
  });

  // Compact Category Summary Table
  let y = kpiTop + kpiH + 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text('1. CATEGORY-WISE EXPENSE SUMMARY', margin, y);

  const catBody: RowInput[] = categoryBreakdown.map((c) => [
    pdfSafeExpenseText(c.category),
    String(c.count),
    formatExpensePdfRs(c.total, 2),
    formatExpensePdfRs(roundMoney(c.total - c.pending), 2),
    formatExpensePdfRs(c.pending, 2),
    `${c.percent.toFixed(1)}%`,
  ]);
  catBody.push([
    { content: 'TOTAL', styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
    { content: String(kpis.expenseCount), styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
    {
      content: formatExpensePdfRs(kpis.totalExpenses, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(kpis.paidOutTotal, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(kpis.pendingUdhaarTotal, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    { content: '100.0%', styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
  ]);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [['Category', 'Bills', 'Total Spend', 'Paid Amount', 'Pending Udhaar', 'Share']],
    body: catBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.8,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.6,
      cellPadding: 2,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'right', cellWidth: 36 },
      3: { halign: 'right', cellWidth: 36 },
      4: { halign: 'right', cellWidth: 36 },
      5: { halign: 'right', cellWidth: 22 },
    },
  });

  // Full Itemized Expense Register Table
  y = getFinalY(doc, y + 30) + 7;
  if (y > pageH - 42) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text('2. ITEMIZED SITE EXPENSE REGISTER', margin, y);

  const sortedExpenses = [...periodExpenses].sort((a, b) => a.date.localeCompare(b.date));
  const regBody: RowInput[] = sortedExpenses.map((exp, idx) => {
    const paid = getExpensePaidAmount(exp);
    const pending = getExpensePendingAmount(exp);
    const st = getExpenseDisplayStatus(exp);
    const qtyRate =
      exp.qty && exp.unitRate
        ? `${exp.qty} ${exp.unit || ''} @ ${formatExpensePdfRs(exp.unitRate, 0)}`
        : exp.qty
          ? `${exp.qty} ${exp.unit || ''}`
          : '-';

    return [
      String(idx + 1),
      formatDateDDMMYYYY(exp.date),
      pdfSafeExpenseText(exp.category),
      pdfSafeExpenseText(exp.billNo ? `${exp.title} (#${exp.billNo})` : exp.title),
      pdfSafeExpenseText(exp.vendorName),
      pdfSafeExpenseText(qtyRate),
      pdfSafeExpenseText(exp.paymentMode),
      st === 'PAID' ? 'Paid' : st === 'PARTIAL' ? 'Partial' : 'Pending',
      formatExpensePdfRs(exp.amount, 2),
      formatExpensePdfRs(paid, 2),
      formatExpensePdfRs(pending, 2),
    ];
  });

  regBody.push([
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: '', styles: { fillColor: TOTAL_BG } },
    {
      content: `GRAND TOTAL (${sortedExpenses.length} BILLS)`,
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: '', styles: { fillColor: TOTAL_BG } },
    {
      content: formatExpensePdfRs(kpis.totalExpenses, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(kpis.paidOutTotal, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(kpis.pendingUdhaarTotal, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
  ]);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [
      [
        '#',
        'Date',
        'Category',
        'Item / Description',
        'Vendor / Party',
        'Qty / Rate',
        'Mode',
        'Status',
        'Total',
        'Paid',
        'Pending',
      ],
    ],
    body: regBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.4,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.2,
      cellPadding: 1.8,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 20 },
      2: { cellWidth: 28 },
      3: { cellWidth: 50 },
      4: { cellWidth: 34 },
      5: { cellWidth: 26 },
      6: { halign: 'center', cellWidth: 14 },
      7: { halign: 'center', cellWidth: 15 },
      8: { halign: 'right', cellWidth: 26 },
      9: { halign: 'right', cellWidth: 26 },
      10: { halign: 'right', cellWidth: 26 },
    },
  });

  // Pending Vendor Payables Summary (if any pending)
  y = getFinalY(doc, y + 40) + 7;
  if (vendorSummaries.length > 0) {
    if (y > pageH - 46) {
      doc.addPage();
      y = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...CHARCOAL);
    doc.text('3. PENDING VENDOR PAYABLES (UDHAAR SUMMARY)', margin, y);

    const venBody: RowInput[] = vendorSummaries.map((v, i) => [
      String(i + 1),
      pdfSafeExpenseText(v.vendorName),
      String(v.pendingBillsCount),
      formatExpensePdfRs(v.totalBilled, 2),
      formatExpensePdfRs(v.totalPaid, 2),
      formatExpensePdfRs(v.pendingBalance, 2),
    ]);

    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
      head: [
        ['#', 'Supplier / Vendor Name', 'Pending Bills', 'Total Billed', 'Paid', 'Pending Udhaar'],
      ],
      body: venBody,
      theme: 'grid',
      headStyles: {
        fillColor: CHARCOAL,
        textColor: [255, 255, 255],
        fontSize: 7.6,
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        lineColor: BORDER_LIGHT,
        lineWidth: 0.2,
        textColor: CHARCOAL,
      },
      alternateRowStyles: { fillColor: ROW_ZEBRA },
      columnStyles: {
        0: { halign: 'center', cellWidth: 10 },
        2: { halign: 'center', cellWidth: 24 },
        3: { halign: 'right', cellWidth: 36 },
        4: { halign: 'right', cellWidth: 36 },
        5: { halign: 'right', cellWidth: 36 },
      },
    });
    y = getFinalY(doc, y + 25) + 8;
  }

  // 3-Column Corporate Signature Block
  if (y > pageH - 34) {
    doc.addPage();
    y = 22;
  }
  const sigY = Math.max(y + 10, pageH - 32);
  const colW = (pageW - margin * 2) / 3;
  const sigLabels = [
    'Site Supervisor',
    'Accounts / Billing',
    `Authorised Signatory - For ${signatory}`,
  ];
  sigLabels.forEach((label, idx) => {
    const cx = margin + idx * colW + colW / 2;
    doc.setDrawColor(...SLATE_500);
    doc.setLineWidth(0.3);
    doc.line(cx - 32, sigY, cx + 32, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    doc.text(pdfSafeExpenseText(label), cx, sigY + 4.8, { align: 'center' });
  });

  addPageFooters(doc, `${contractor} | Site Expenses Report (${periodLabel})`);
  return { doc, filename };
}

export function exportSiteExpensesPdf(params: ExportSiteExpensesPdfParams): string {
  const { doc, filename } = buildSiteExpensesPdfDoc(params);
  savePdfDocument(doc, filename);
  return filename;
}

// ---------------------------------------------------------------------------
// 2. INDIVIDUAL VENDOR STATEMENT PDF (A4 PORTRAIT)
// ---------------------------------------------------------------------------

export interface ExportVendorStatementPdfParams {
  vendorName: string;
  bills: SiteExpense[];
  settlements: VendorSettlement[];
  settings: ProjectSettings;
  monthKey: string;
  allMonths: boolean;
  periodLabel: string;
  siteLabel: string;
}

export function buildVendorStatementPdfDoc(
  params: ExportVendorStatementPdfParams
): { doc: jsPDF; filename: string } {
  const { vendorName, bills, settlements, settings, monthKey, allMonths, periodLabel, siteLabel } =
    params;

  const contractor = pdfSafeExpenseText(settings.contractorName, 'SS Construction');
  const signatory = pdfSafeExpenseText(settings.signatory, 'Ashok Chavan');
  const safeVendor = sanitizeFileSegment(vendorName, 'Vendor');
  const periodTag = allMonths ? 'All_Months' : monthKey;
  const filename = `${safeVendor}_Statement_${periodTag}.pdf`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210mm
  const pageH = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 14;

  const totalBilled = roundMoney(bills.reduce((s, b) => s + b.amount, 0));
  const totalPaid = roundMoney(bills.reduce((s, b) => s + getExpensePaidAmount(b), 0));
  const pendingUdhaar = roundMoney(bills.reduce((s, b) => s + getExpensePendingAmount(b), 0));

  // Monochrome Corporate Header
  doc.setFillColor(...CHARCOAL);
  doc.rect(margin, 12, pageW - margin * 2, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(contractor.toUpperCase(), margin + 5, 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('SUPPLIER / VENDOR ACCOUNT STATEMENT', margin + 5, 26.5);
  doc.text(
    `Date: ${formatDateDDMMYYYY(getTodayIsoDate())}`,
    pageW - margin - 5,
    20.5,
    { align: 'right' }
  );
  doc.text(
    pdfSafeExpenseText(`Period: ${periodLabel}`),
    pageW - margin - 5,
    26.5,
    { align: 'right' }
  );

  // Addressed To Block + Account Summary Box
  let y = 40;
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setFillColor(250, 250, 252);
  doc.roundedRect(margin, y, pageW - margin * 2, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_500);
  doc.text('STATEMENT ADDRESSED TO (SUPPLIER / VENDOR)', margin + 4, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...CHARCOAL);
  doc.text(pdfSafeExpenseText(vendorName), margin + 4, y + 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_700);
  doc.text(
    pdfSafeExpenseText(`Project / Site: ${siteLabel}  |  WO No.: ${settings.woNo || '-'}`),
    margin + 4,
    y + 19.5
  );

  // Right-aligned Summary Inside Header Box
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_700);
  doc.text(`Total Billed: ${formatExpensePdfRs(totalBilled, 2)}`, pageW - margin - 4, y + 7.5, {
    align: 'right',
  });
  doc.text(`Total Paid: ${formatExpensePdfRs(totalPaid, 2)}`, pageW - margin - 4, y + 13, {
    align: 'right',
  });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...(pendingUdhaar > 0 ? AMBER_TEXT : GREEN_TEXT));
  doc.text(
    `Pending Udhaar: ${formatExpensePdfRs(pendingUdhaar, 2)}`,
    pageW - margin - 4,
    y + 19.5,
    { align: 'right' }
  );

  // 1. Itemized Bills Table
  y += 31;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text(`1. ITEMIZED BILLS (${bills.length})`, margin, y);

  const sortedBills = [...bills].sort((a, b) => a.date.localeCompare(b.date));
  const billBody: RowInput[] = sortedBills.map((b, i) => {
    const paid = getExpensePaidAmount(b);
    const due = getExpensePendingAmount(b);
    const st = getExpenseDisplayStatus(b);
    return [
      String(i + 1),
      formatDateDDMMYYYY(b.date),
      pdfSafeExpenseText(b.billNo || '-'),
      pdfSafeExpenseText(`${b.title} (${b.category})`),
      formatExpensePdfRs(b.amount, 2),
      formatExpensePdfRs(paid, 2),
      formatExpensePdfRs(due, 2),
      st === 'PAID' ? 'Paid' : st === 'PARTIAL' ? 'Partial' : 'Pending',
    ];
  });

  billBody.push([
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: '', styles: { fillColor: TOTAL_BG } },
    { content: 'TOTAL', styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
    {
      content: formatExpensePdfRs(totalBilled, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(totalPaid, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(pendingUdhaar, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    { content: '', styles: { fillColor: TOTAL_BG } },
  ]);

  autoTable(doc, {
    startY: y + 2.5,
    margin: { left: margin, right: margin },
    head: [['#', 'Date', 'Bill No.', 'Particulars', 'Bill Amt', 'Paid', 'Pending', 'Status']],
    body: billBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.5,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.4,
      cellPadding: 2,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      0: { halign: 'center', cellWidth: 8 },
      1: { halign: 'center', cellWidth: 20 },
      2: { halign: 'center', cellWidth: 18 },
      4: { halign: 'right', cellWidth: 25 },
      5: { halign: 'right', cellWidth: 24 },
      6: { halign: 'right', cellWidth: 24 },
      7: { halign: 'center', cellWidth: 15 },
    },
  });

  // 2. Settlements Paid History
  y = getFinalY(doc, y + 35) + 8;
  if (y > pageH - 65) {
    doc.addPage();
    y = 18;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text(`2. SETTLEMENTS / PAYMENTS RECORDED (${settlements.length})`, margin, y);

  if (settlements.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(...SLATE_500);
    doc.text('No separate ledger settlements logged yet.', margin, y + 6);
    y += 12;
  } else {
    const sortedSettlements = [...settlements].sort((a, b) => a.date.localeCompare(b.date));
    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: margin, right: margin },
      head: [['#', 'Date', 'Mode', 'Bills Covered', 'Reference / Note', 'Amount Paid']],
      body: sortedSettlements.map((s, i) => [
        String(i + 1),
        formatDateDDMMYYYY(s.date),
        pdfSafeExpenseText(s.mode),
        String(s.linkedExpenseIds.length || 1),
        pdfSafeExpenseText(s.note, '-'),
        formatExpensePdfRs(s.amount, 2),
      ]),
      theme: 'grid',
      headStyles: {
        fillColor: CHARCOAL,
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        lineColor: BORDER_LIGHT,
        lineWidth: 0.2,
        textColor: CHARCOAL,
      },
      alternateRowStyles: { fillColor: ROW_ZEBRA },
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { halign: 'center', cellWidth: 22 },
        2: { halign: 'center', cellWidth: 18 },
        3: { halign: 'center', cellWidth: 22 },
        5: { halign: 'right', cellWidth: 30 },
      },
    });
    y = getFinalY(doc, y + 20) + 8;
  }

  // Remaining Pending Udhaar Box with Amount in Indian Rupees Words
  if (y > pageH - 56) {
    doc.addPage();
    y = 18;
  }
  doc.setFillColor(...TOTAL_BG);
  doc.setDrawColor(...CHARCOAL);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, y, pageW - margin * 2, 22, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_700);
  doc.text('NET PENDING BALANCE (UDHAAR PAYABLE)', margin + 4, y + 6.5);
  doc.setFontSize(12);
  doc.setTextColor(...(pendingUdhaar > 0 ? AMBER_TEXT : GREEN_TEXT));
  doc.text(formatExpensePdfRs(pendingUdhaar, 2), pageW - margin - 4, y + 7.5, {
    align: 'right',
  });

  const words = pdfSafeExpenseText(
    pendingUdhaar > 0
      ? `In Words: ${numberToIndianWords(pendingUdhaar)}`
      : 'In Words: Rupees Zero Only (Account Settled in Full)'
  );
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(...CHARCOAL);
  const splitWords = doc.splitTextToSize(words, pageW - margin * 2 - 8);
  doc.text(splitWords, margin + 4, y + 14.5);

  // Dual Signature Lines
  const sigY = Math.max(y + 42, pageH - 34);
  const leftCx = margin + 42;
  const rightCx = pageW - margin - 42;
  doc.setDrawColor(...SLATE_500);
  doc.setLineWidth(0.35);
  doc.line(leftCx - 34, sigY, leftCx + 34, sigY);
  doc.line(rightCx - 34, sigY, rightCx + 34, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...CHARCOAL);
  doc.text('Supplier / Vendor Confirmation', leftCx, sigY + 5, { align: 'center' });
  doc.text(pdfSafeExpenseText(`Authorised Signatory - For ${signatory}`), rightCx, sigY + 5, {
    align: 'center',
  });

  addPageFooters(doc, `${contractor} | Vendor Statement - ${vendorName}`);
  return { doc, filename };
}

export function exportVendorStatementPdf(params: ExportVendorStatementPdfParams): string {
  const { doc, filename } = buildVendorStatementPdfDoc(params);
  savePdfDocument(doc, filename);
  return filename;
}

// ---------------------------------------------------------------------------
// 3. ALL-SITES CONSOLIDATED EXPENSES & PAYABLES PDF (A4 LANDSCAPE)
// ---------------------------------------------------------------------------

export interface ExportAllSitesExpensesPdfParams {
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

export function buildAllSitesExpensesPdfDoc(
  params: ExportAllSitesExpensesPdfParams
): { doc: jsPDF; filename: string } {
  const { sites, data, settings, monthKey, allMonths } = params;
  const periodTag = allMonths ? 'All_Time' : monthKey;
  const periodLabel = allMonths ? 'All Time' : formatMonthLabel(monthKey);
  const contractor = pdfSafeExpenseText(settings.contractorName, 'SS Construction');
  const signatory = pdfSafeExpenseText(settings.signatory, 'Ashok Chavan');
  const filename = `Airavata_AllSites_Expenses_${periodTag}.pdf`;

  // Compute consolidated site rows directly using shared calculator logic
  const periodExpenses = data.expenses.filter((exp) =>
    allMonths || !monthKey || monthKey === 'ALL' ? true : exp.date.startsWith(monthKey)
  );

  const siteById = new Map(sites.map((s) => [s.id, s]));
  const siteByName = new Map(sites.map((s) => [s.name.trim().toLowerCase(), s]));
  const siteByCode = new Map(sites.map((s) => [s.code.trim().toLowerCase(), s]));

  const buckets = new Map<
    string,
    {
      name: string;
      code: string;
      status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
      expenses: SiteExpense[];
    }
  >();
  for (const s of sites) {
    buckets.set(s.id, { name: s.name, code: s.code, status: s.status, expenses: [] });
  }
  for (const exp of periodExpenses) {
    const low = exp.siteName.trim().toLowerCase();
    const matched =
      (exp.siteId ? siteById.get(exp.siteId) : undefined) ||
      siteByName.get(low) ||
      siteByCode.get(low);
    if (matched) {
      buckets.get(matched.id)!.expenses.push(exp);
    } else {
      const k = `custom:${low || 'unassigned'}`;
      if (!buckets.has(k)) {
        const display = exp.siteName.trim() || 'Unassigned Site';
        buckets.set(k, {
          name: display,
          code: display.slice(0, 6).toUpperCase().replace(/\s+/g, '-'),
          status: 'ACTIVE',
          expenses: [],
        });
      }
      buckets.get(k)!.expenses.push(exp);
    }
  }

  let grandTotal = 0;
  let grandPaid = 0;
  let grandPending = 0;
  let grandBills = 0;
  let grandPendingCount = 0;
  let grandGstItc = 0;
  let grandPettyCash = 0;

  const siteRows = Array.from(buckets.values())
    .map((b) => {
      const k = computeExpenseKpis(b.expenses, data.vendorSettlements);
      const p = buildPettyCashLedger(data, { monthKey, allMonths, siteName: b.name });
      grandTotal = roundMoney(grandTotal + k.totalExpenses);
      grandPaid = roundMoney(grandPaid + k.paidOutTotal);
      grandPending = roundMoney(grandPending + k.pendingUdhaarTotal);
      grandBills += k.expenseCount;
      grandPendingCount += k.pendingCount;
      grandGstItc = roundMoney(grandGstItc + k.gstItcTotal);
      grandPettyCash = roundMoney(grandPettyCash + p.balanceInHand);
      return {
        name: b.name,
        code: b.code,
        status: b.status,
        bills: k.expenseCount,
        total: k.totalExpenses,
        paid: k.paidOutTotal,
        pending: k.pendingUdhaarTotal,
        petty: p.balanceInHand,
      };
    })
    .sort((a, b) => b.total - a.total);

  const paidPct = grandTotal > 0 ? Math.round((grandPaid / grandTotal) * 1000) / 10 : 0;
  const categoryBreakdown = computeCategoryBreakdown(periodExpenses);
  const pendingVendors = computeVendorUdhaarSummaries(periodExpenses).filter(
    (v) => v.pendingBalance > 0
  );

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 297mm
  const pageH = doc.internal.pageSize.getHeight(); // 210mm
  const margin = 12;

  // Dark Monochrome Header
  doc.setFillColor(...CHARCOAL);
  doc.rect(margin, 10, pageW - margin * 2, 20, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text('ALL-SITES EXPENSE & PAYABLES SUMMARY', margin + 5, 18.2);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    pdfSafeExpenseText(
      `${contractor}  |  Sites Covered: ${siteRows.length}  |  Period: ${periodLabel}`
    ),
    margin + 5,
    24.2
  );
  doc.text(
    pdfSafeExpenseText(
      `GSTIN: ${settings.contractorGstin || '-'}  |  Generated: ${formatDateDDMMYYYY(
        getTodayIsoDate()
      )}`
    ),
    pageW - margin - 5,
    24.2,
    { align: 'right' }
  );

  // 4 KPI Summary Boxes
  const kpiTop = 34;
  const kpiGap = 4;
  const kpiW = (pageW - margin * 2 - kpiGap * 3) / 4;
  const kpiH = 18;
  const kpiCards = [
    {
      label: 'GRAND TOTAL EXPENSES',
      value: formatExpensePdfRs(grandTotal, 2),
      sub: `${grandBills} bills across ${siteRows.length} sites`,
      color: CHARCOAL,
    },
    {
      label: 'TOTAL PAID OUT',
      value: formatExpensePdfRs(grandPaid, 2),
      sub: `${paidPct.toFixed(1)}% of total spend settled`,
      color: GREEN_TEXT,
    },
    {
      label: 'TOTAL PENDING UDHAAR',
      value: formatExpensePdfRs(grandPending, 2),
      sub: `${grandPendingCount} unpaid / partial bills`,
      color: grandPending > 0 ? AMBER_TEXT : CHARCOAL,
    },
    {
      label: 'PETTY CASH & GST ITC',
      value: formatExpensePdfRs(grandPettyCash, 2),
      sub: `GST ITC Tracked: ${formatExpensePdfRs(grandGstItc, 2)}`,
      color: grandPettyCash >= 0 ? CHARCOAL : RED_TEXT,
    },
  ];

  kpiCards.forEach((card, i) => {
    const x = margin + i * (kpiW + kpiGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, kpiTop, kpiW, kpiH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_500);
    doc.text(card.label, x + 3.5, kpiTop + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...card.color);
    doc.text(card.value, x + 3.5, kpiTop + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...SLATE_700);
    doc.text(pdfSafeExpenseText(card.sub), x + 3.5, kpiTop + 15.5);
  });

  // 1. Site-Wise Breakdown Table
  let y = kpiTop + kpiH + 7;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text('1. SITE-WISE EXPENSE & PAYABLES BREAKDOWN', margin, y);

  const siteBody: RowInput[] = siteRows.map((s, idx) => {
    const pct = grandTotal > 0 ? (s.total / grandTotal) * 100 : 0;
    const statusLabel =
      s.status === 'ACTIVE' ? 'Active' : s.status === 'ON_HOLD' ? 'On Hold' : 'Completed';
    return [
      String(idx + 1),
      pdfSafeExpenseText(`${s.name} (${s.code})`),
      statusLabel,
      String(s.bills),
      formatExpensePdfRs(s.total, 2),
      formatExpensePdfRs(s.paid, 2),
      formatExpensePdfRs(s.pending, 2),
      formatExpensePdfRs(s.petty, 2),
      `${pct.toFixed(1)}%`,
    ];
  });

  siteBody.push([
    { content: '', styles: { fillColor: TOTAL_BG } },
    {
      content: `GRAND TOTAL (${siteRows.length} SITES)`,
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    { content: '-', styles: { fillColor: TOTAL_BG } },
    { content: String(grandBills), styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
    {
      content: formatExpensePdfRs(grandTotal, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(grandPaid, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(grandPending, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: formatExpensePdfRs(grandPettyCash, 2),
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
    {
      content: grandTotal > 0 ? '100.0%' : '0.0%',
      styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
    },
  ]);

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [
      [
        '#',
        'Site Name & Code',
        'Status',
        'Bills',
        'Total Expense',
        'Paid Amount',
        'Pending Udhaar',
        'Petty Cash Bal.',
        '% Share',
      ],
    ],
    body: siteBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.8,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.6,
      cellPadding: 2.1,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      2: { halign: 'center', cellWidth: 20 },
      3: { halign: 'center', cellWidth: 15 },
      4: { halign: 'right', cellWidth: 34 },
      5: { halign: 'right', cellWidth: 34 },
      6: { halign: 'right', cellWidth: 34 },
      7: { halign: 'right', cellWidth: 34 },
      8: { halign: 'right', cellWidth: 20 },
    },
  });

  // 2. Category Breakdown Summary
  y = getFinalY(doc, y + 30) + 7;
  if (y > pageH - 46) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text('2. CATEGORY-WISE BREAKDOWN (ALL SITES)', margin, y);

  const catBody: RowInput[] =
    categoryBreakdown.length > 0
      ? categoryBreakdown.map((c) => [
          pdfSafeExpenseText(c.category),
          String(c.count),
          formatExpensePdfRs(c.total, 2),
          formatExpensePdfRs(roundMoney(c.total - c.pending), 2),
          formatExpensePdfRs(c.pending, 2),
          `${c.percent.toFixed(1)}%`,
        ])
      : [['No expenses recorded for this period', '0', 'Rs. 0.00', 'Rs. 0.00', 'Rs. 0.00', '0.0%']];

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [['Category', 'Bills', 'Total Spend', 'Paid Amount', 'Pending Udhaar', '% Share']],
    body: catBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.6,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      1: { halign: 'center', cellWidth: 16 },
      2: { halign: 'right', cellWidth: 36 },
      3: { halign: 'right', cellWidth: 36 },
      4: { halign: 'right', cellWidth: 36 },
      5: { halign: 'right', cellWidth: 22 },
    },
  });

  // 3. Pending Vendor Udhaar Summary
  y = getFinalY(doc, y + 28) + 7;
  if (y > pageH - 46) {
    doc.addPage();
    y = 16;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text('3. PENDING VENDOR UDHAAR SUMMARY (ALL SITES)', margin, y);

  const venBody: RowInput[] =
    pendingVendors.length > 0
      ? pendingVendors.map((v, i) => [
          String(i + 1),
          pdfSafeExpenseText(v.vendorName),
          String(v.pendingBillsCount),
          formatExpensePdfRs(v.totalBilled, 2),
          formatExpensePdfRs(v.totalPaid, 2),
          formatExpensePdfRs(v.pendingBalance, 2),
        ])
      : [['-', 'No pending vendor Udhaar across sites for this period', '0', 'Rs. 0.00', 'Rs. 0.00', 'Rs. 0.00']];

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [
      ['#', 'Supplier / Vendor Name', 'Pending Bills', 'Total Billed', 'Paid', 'Pending Udhaar'],
    ],
    body: venBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.6,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      2: { halign: 'center', cellWidth: 24 },
      3: { halign: 'right', cellWidth: 36 },
      4: { halign: 'right', cellWidth: 36 },
      5: { halign: 'right', cellWidth: 36 },
    },
  });

  // 3-Column Corporate Signature Block
  y = getFinalY(doc, y + 25) + 10;
  if (y > pageH - 32) {
    doc.addPage();
    y = 22;
  }
  const sigY = Math.max(y + 8, pageH - 30);
  const colW = (pageW - margin * 2) / 3;
  const sigLabels = [
    'Site Supervisor',
    'Accounts / Billing',
    `Authorised Signatory - For ${signatory}`,
  ];
  sigLabels.forEach((label, idx) => {
    const cx = margin + idx * colW + colW / 2;
    doc.setDrawColor(...SLATE_500);
    doc.setLineWidth(0.3);
    doc.line(cx - 34, sigY, cx + 34, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    doc.text(pdfSafeExpenseText(label), cx, sigY + 4.8, { align: 'center' });
  });

  addPageFooters(doc, `${contractor} | All-Sites Expense & Payables Summary (${periodLabel})`);
  return { doc, filename };
}

export function exportAllSitesExpensesPdf(params: ExportAllSitesExpensesPdfParams): string {
  const { doc, filename } = buildAllSitesExpensesPdfDoc(params);
  savePdfDocument(doc, filename);
  return filename;
}

