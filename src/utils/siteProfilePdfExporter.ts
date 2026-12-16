import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import type { SavedRaBill, SiteProfile } from '../types/sites.ts';
import type { SiteExpense } from '../types/expenses.ts';
import type { SiteDrawingMeta, SiteItrMeta, SitePhotoMeta } from '../types/siteVault.ts';
import type { WorkerProfile } from '../types/workers.ts';
import {
  computeCategoryBreakdown,
  getExpensePaidAmount,
  getExpensePendingAmount,
  roundMoney,
} from './expenseCalculator.ts';
import { formatExpensePdfRs, pdfSafeExpenseText } from './expensePdfExporter.ts';
import { formatBytesHuman } from './siteVaultDb.ts';
import { formatDateDDMMYYYY, getTodayIsoDate } from './workerCalculator.ts';
import { savePdfDocument } from './fileDownload.ts';

const CHARCOAL: [number, number, number] = [17, 24, 39];
const SLATE_700: [number, number, number] = [51, 65, 85];
const SLATE_500: [number, number, number] = [100, 116, 139];
const BORDER_LIGHT: [number, number, number] = [203, 213, 225];
const ROW_ZEBRA: [number, number, number] = [248, 250, 252];
const TOTAL_BG: [number, number, number] = [241, 245, 249];
const GREEN_TEXT: [number, number, number] = [21, 128, 61];
const AMBER_TEXT: [number, number, number] = [180, 83, 9];
const RED_TEXT: [number, number, number] = [185, 28, 28];

export interface SiteProfilePdfManpowerRow {
  worker: WorkerProfile;
  effectiveDays: number;
  totalOtHours: number;
  grossEarned: number;
  totalAdvance: number;
  alreadyPaid: number;
  netPayable: number;
}

export interface SiteProfileExecutivePdfParams {
  site: SiteProfile;
  contractorName?: string;
  contractorGstin?: string;
  signatory?: string;
  raBills: SavedRaBill[];
  expenses: SiteExpense[];
  manpowerRows: SiteProfilePdfManpowerRow[];
  manpowerAllTimeCost: number;
  photos: SitePhotoMeta[];
  itrs: SiteItrMeta[];
  drawings: SiteDrawingMeta[];
  totalVaultBytes: number;
  reportDate?: string;
}

function sanitizeCode(code: string): string {
  const cleaned = pdfSafeExpenseText(code, 'SITE')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'SITE';
}

function getFinalY(doc: jsPDF, fallback: number): number {
  const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof last?.finalY === 'number' ? last.finalY : fallback;
}

function addFooters(doc: jsPDF, leftLabel: string) {
  const totalPages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.25);
    doc.line(14, pageH - 12, pageW - 14, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...SLATE_500);
    doc.text(pdfSafeExpenseText(leftLabel), 14, pageH - 7.5);
    doc.text(`Page ${p} of ${totalPages}`, pageW - 14, pageH - 7.5, { align: 'right' });
  }
}

export function buildSiteProfileExecutivePdfDoc(
  params: SiteProfileExecutivePdfParams
): { doc: jsPDF; filename: string } {
  const {
    site,
    contractorName = 'SS Construction',
    contractorGstin = '-',
    signatory = 'Ashok Chavan',
    raBills,
    expenses,
    manpowerRows,
    manpowerAllTimeCost,
    photos,
    itrs,
    drawings,
    totalVaultBytes,
    reportDate = getTodayIsoDate(),
  } = params;

  const safeSiteCode = sanitizeCode(site.code || site.name);
  const filename = `${safeSiteCode}_Site_Profile_Report_${reportDate}.pdf`;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth(); // 210mm
  const pageH = doc.internal.pageSize.getHeight(); // 297mm
  const margin = 14;
  const contentW = pageW - margin * 2;

  const contractorSafe = pdfSafeExpenseText(contractorName, 'SS Construction');
  const signatorySafe = pdfSafeExpenseText(signatory, 'Ashok Chavan');

  // Aggregates
  let raTaxable = 0;
  let raGst = 0;
  let raRet = 0;
  let raTds = 0;
  let raNetPayable = 0;
  let raReceived = 0;
  for (const b of raBills) {
    raTaxable = roundMoney(raTaxable + b.cachedTotals.grossTaxable);
    raGst = roundMoney(raGst + b.cachedTotals.gstAmount);
    raRet = roundMoney(raRet + b.cachedTotals.retentionAmount);
    raTds = roundMoney(raTds + b.cachedTotals.tdsAmount);
    raNetPayable = roundMoney(raNetPayable + b.cachedTotals.netPayable);
    raReceived = roundMoney(raReceived + (b.receivedAmount || 0));
  }

  let expTotal = 0;
  let expPaid = 0;
  let expPending = 0;
  for (const e of expenses) {
    expTotal = roundMoney(expTotal + e.amount);
    expPaid = roundMoney(expPaid + getExpensePaidAmount(e));
    expPending = roundMoney(expPending + getExpensePendingAmount(e));
  }
  const expCategories = computeCategoryBreakdown(expenses);

  let mpDays = 0;
  let mpOt = 0;
  let mpGross = 0;
  let mpAdvance = 0;
  let mpPaid = 0;
  let mpPending = 0;
  for (const r of manpowerRows) {
    mpDays += r.effectiveDays;
    mpOt += r.totalOtHours;
    mpGross = roundMoney(mpGross + r.grossEarned);
    mpAdvance = roundMoney(mpAdvance + r.totalAdvance);
    mpPaid = roundMoney(mpPaid + r.alreadyPaid);
    mpPending = roundMoney(mpPending + r.netPayable);
  }
  const effectiveManpowerCost = roundMoney(Math.max(manpowerAllTimeCost, mpGross));
  const estimatedMargin = roundMoney(raNetPayable - effectiveManpowerCost - expTotal);

  const ensureSpace = (neededMm: number, currentY: number): number => {
    if (currentY + neededMm > pageH - 18) {
      doc.addPage();
      return 16;
    }
    return currentY;
  };

  // =========================================================================
  // 1. MONOCHROME CORPORATE LETTERHEAD
  // =========================================================================
  doc.setFillColor(...CHARCOAL);
  doc.rect(margin, 12, contentW, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('MASTER SITE PROFILE - EXECUTIVE REPORT', margin + 5, 20.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(
    pdfSafeExpenseText(`${contractorSafe}  |  GSTIN: ${contractorGstin || '-'}`),
    margin + 5,
    27.2
  );
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(pdfSafeExpenseText(site.code || 'SITE'), pageW - margin - 5, 20.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Date: ${formatDateDDMMYYYY(reportDate)}`, pageW - margin - 5, 27.2, {
    align: 'right',
  });

  // =========================================================================
  // 2. SITE METADATA BLOCK
  // =========================================================================
  let y = 39;
  doc.setFillColor(250, 250, 252);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentW, 33, 2, 2, 'FD');

  const statusText =
    site.status === 'ACTIVE' ? 'ACTIVE' : site.status === 'ON_HOLD' ? 'ON HOLD' : 'COMPLETED';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...CHARCOAL);
  doc.text(pdfSafeExpenseText(`${site.name} (${site.code})`), margin + 4, y + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...(site.status === 'ACTIVE' ? GREEN_TEXT : AMBER_TEXT));
  doc.text(`STATUS: ${statusText}`, pageW - margin - 4, y + 7, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...SLATE_700);
  const leftColX = margin + 4;
  const rightColX = margin + contentW / 2 + 2;

  doc.text(pdfSafeExpenseText(`Client: ${site.clientName}`), leftColX, y + 13.5);
  doc.text(pdfSafeExpenseText(`Client GSTIN: ${site.clientGstin || '-'}`), rightColX, y + 13.5);

  doc.text(pdfSafeExpenseText(`Work Order No.: ${site.workOrderNo || '-'}`), leftColX, y + 19);
  doc.text(
    `Work Order Value: ${formatExpensePdfRs(site.workOrderValue || 0, 2)}`,
    rightColX,
    y + 19
  );

  doc.text(pdfSafeExpenseText(`Site Engineer: ${site.siteEngineer || '-'}`), leftColX, y + 24.5);
  doc.text(
    pdfSafeExpenseText(
      `Duration: ${site.startDate ? formatDateDDMMYYYY(site.startDate) : '-'} to ${
        site.expectedEndDate ? formatDateDDMMYYYY(site.expectedEndDate) : 'Ongoing'
      }`
    ),
    rightColX,
    y + 24.5
  );

  doc.text(
    pdfSafeExpenseText(`Site Address: ${site.address || '-'}`),
    leftColX,
    y + 30
  );

  // =========================================================================
  // 3. FINANCIAL SNAPSHOT BOX (5 METRICS)
  // =========================================================================
  y += 38;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text('1. SITE FINANCIAL SNAPSHOT', margin, y);
  y += 2.5;

  const finCards = [
    { label: 'TOTAL RA BILLED', val: formatExpensePdfRs(raNetPayable, 2), color: CHARCOAL },
    { label: 'CLIENT RECEIVED', val: formatExpensePdfRs(raReceived, 2), color: GREEN_TEXT },
    { label: 'MANPOWER COST', val: formatExpensePdfRs(effectiveManpowerCost, 2), color: CHARCOAL },
    { label: 'SITE EXPENSES', val: formatExpensePdfRs(expTotal, 2), color: AMBER_TEXT },
    {
      label: 'EST. SITE MARGIN',
      val: formatExpensePdfRs(estimatedMargin, 2),
      color: estimatedMargin >= 0 ? GREEN_TEXT : RED_TEXT,
    },
  ];
  const cardGap = 2.5;
  const cardW = (contentW - cardGap * 4) / 5;
  const cardH = 16;

  finCards.forEach((fc, idx) => {
    const x = margin + idx * (cardW + cardGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_LIGHT);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, cardW, cardH, 1.8, 1.8, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...SLATE_500);
    doc.text(fc.label, x + 2.5, y + 5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...fc.color);
    doc.text(fc.val, x + 2.5, y + 12);
  });

  y += cardH + 7;

  // =========================================================================
  // 4. RA BILLS SUMMARY TABLE
  // =========================================================================
  y = ensureSpace(32, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text(`2. RA BILLS & PAYMENT HISTORY (${raBills.length})`, margin, y);

  const raBody: RowInput[] =
    raBills.length > 0
      ? raBills.map((b) => [
          pdfSafeExpenseText(b.billNumber),
          pdfSafeExpenseText(b.billDate ? formatDateDDMMYYYY(b.billDate) : '-'),
          formatExpensePdfRs(b.cachedTotals.grossTaxable, 0),
          formatExpensePdfRs(b.cachedTotals.gstAmount, 0),
          formatExpensePdfRs(b.cachedTotals.retentionAmount, 0),
          formatExpensePdfRs(b.cachedTotals.tdsAmount, 0),
          formatExpensePdfRs(b.cachedTotals.netPayable, 0),
          pdfSafeExpenseText(b.status),
        ])
      : [['No RA bills saved for this site yet', '-', '-', '-', '-', '-', '-', '-']];

  if (raBills.length > 0) {
    raBody.push([
      { content: 'TOTAL', styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
      { content: `${raBills.length} Bills`, styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
      {
        content: formatExpensePdfRs(raTaxable, 0),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      {
        content: formatExpensePdfRs(raGst, 0),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      {
        content: formatExpensePdfRs(raRet, 0),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      {
        content: formatExpensePdfRs(raTds, 0),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      {
        content: formatExpensePdfRs(raNetPayable, 0),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      {
        content: `Rcvd ${formatExpensePdfRs(raReceived, 0)}`,
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
    ]);
  }

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [['Bill No.', 'Date', 'Taxable', 'GST', 'Retention', 'TDS', 'Net Payable', 'Status']],
    body: raBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.2,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7,
      cellPadding: 1.7,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      1: { halign: 'center', cellWidth: 19 },
      2: { halign: 'right', cellWidth: 22 },
      3: { halign: 'right', cellWidth: 20 },
      4: { halign: 'right', cellWidth: 20 },
      5: { halign: 'right', cellWidth: 19 },
      6: { halign: 'right', cellWidth: 25 },
      7: { halign: 'center', cellWidth: 24 },
    },
  });

  // =========================================================================
  // 5. SITE EXPENSES CATEGORY SUMMARY & PENDING UDHAAR
  // =========================================================================
  y = getFinalY(doc, y + 25) + 7;
  y = ensureSpace(32, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text(
    `3. SITE EXPENSES SUMMARY (${expenses.length} BILLS | PENDING UDHAAR: ${formatExpensePdfRs(
      expPending,
      2
    )})`,
    margin,
    y
  );

  const expBody: RowInput[] =
    expCategories.length > 0
      ? expCategories.map((c) => [
          pdfSafeExpenseText(c.category),
          String(c.count),
          formatExpensePdfRs(c.total, 2),
          formatExpensePdfRs(roundMoney(c.total - c.pending), 2),
          formatExpensePdfRs(c.pending, 2),
          `${c.percent.toFixed(1)}%`,
        ])
      : [['No site expenses recorded yet', '0', 'Rs. 0.00', 'Rs. 0.00', 'Rs. 0.00', '0.0%']];

  if (expCategories.length > 0) {
    expBody.push([
      { content: 'TOTAL SITE EXPENSES', styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
      { content: String(expenses.length), styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
      {
        content: formatExpensePdfRs(expTotal, 2),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      {
        content: formatExpensePdfRs(expPaid, 2),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      {
        content: formatExpensePdfRs(expPending, 2),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      { content: '100.0%', styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
    ]);
  }

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [['Category', 'Bills', 'Total Spend', 'Paid Amount', 'Pending Udhaar', 'Share']],
    body: expBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.3,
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
      1: { halign: 'center', cellWidth: 14 },
      2: { halign: 'right', cellWidth: 30 },
      3: { halign: 'right', cellWidth: 30 },
      4: { halign: 'right', cellWidth: 30 },
      5: { halign: 'right', cellWidth: 18 },
    },
  });

  // =========================================================================
  // 6. SITE MANPOWER SUMMARY
  // =========================================================================
  y = getFinalY(doc, y + 25) + 7;
  y = ensureSpace(34, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text(
    `4. SITE MANPOWER & PAYROLL SUMMARY (${manpowerRows.length} ASSIGNED WORKERS)`,
    margin,
    y
  );

  const mpBody: RowInput[] =
    manpowerRows.length > 0
      ? manpowerRows.map((r) => [
          pdfSafeExpenseText(r.worker.name),
          pdfSafeExpenseText(r.worker.designation),
          `${r.effectiveDays}d / ${r.totalOtHours}h`,
          formatExpensePdfRs(r.grossEarned, 0),
          formatExpensePdfRs(r.totalAdvance, 0),
          formatExpensePdfRs(r.alreadyPaid, 0),
          formatExpensePdfRs(r.netPayable, 0),
        ])
      : [['No workers assigned to this site yet', '-', '0d', 'Rs. 0', 'Rs. 0', 'Rs. 0', 'Rs. 0']];

  if (manpowerRows.length > 0) {
    mpBody.push([
      {
        content: `TOTAL (${manpowerRows.length} WORKERS)`,
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      { content: '-', styles: { fillColor: TOTAL_BG } },
      { content: `${mpDays}d / ${mpOt}h`, styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
      { content: formatExpensePdfRs(mpGross, 0), styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
      {
        content: formatExpensePdfRs(mpAdvance, 0),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
      { content: formatExpensePdfRs(mpPaid, 0), styles: { fontStyle: 'bold', fillColor: TOTAL_BG } },
      {
        content: formatExpensePdfRs(mpPending, 0),
        styles: { fontStyle: 'bold', fillColor: TOTAL_BG },
      },
    ]);
  }

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [['Worker Name', 'Designation', 'Days / OT', 'Earned', 'Advances', 'Wages Paid', 'Pending']],
    body: mpBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.2,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.1,
      cellPadding: 1.7,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      2: { halign: 'center', cellWidth: 22 },
      3: { halign: 'right', cellWidth: 24 },
      4: { halign: 'right', cellWidth: 24 },
      5: { halign: 'right', cellWidth: 24 },
      6: { halign: 'right', cellWidth: 24 },
    },
  });

  // =========================================================================
  // 7. DOCUMENTATION INDEX (PHOTOS + ITR REGISTER + DRAWINGS REGISTER)
  // =========================================================================
  y = getFinalY(doc, y + 25) + 7;
  y = ensureSpace(40, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...CHARCOAL);
  doc.text('5. SITE DOCUMENTATION & VAULT INDEX', margin, y);

  y += 3;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(...BORDER_LIGHT);
  doc.setLineWidth(0.3);
  doc.roundedRect(margin, y, contentW, 10.5, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...CHARCOAL);
  doc.text(
    pdfSafeExpenseText(
      `Progress Photos Archived: ${photos.length}  |  ITR Records: ${itrs.length}  |  Engineering Drawings: ${drawings.length}  |  Offline Vault Size: ${formatBytesHuman(totalVaultBytes)}`
    ),
    margin + 3.5,
    y + 6.5
  );

  // 5A. ITR Register Table
  y += 15;
  y = ensureSpace(28, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_700);
  doc.text(`5A. ITR / QUALITY INSPECTION REGISTER (${itrs.length})`, margin, y);

  const itrBody: RowInput[] =
    itrs.length > 0
      ? itrs.map((i) => [
          pdfSafeExpenseText(i.itrNumber || '-'),
          pdfSafeExpenseText(i.elementActivity || i.fileName),
          pdfSafeExpenseText(i.date ? formatDateDDMMYYYY(i.date) : '-'),
          pdfSafeExpenseText(i.status),
        ])
      : [['-', 'No ITR documents archived in Site Vault yet', '-', '-']];

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [['ITR No.', 'Element / Activity', 'Inspection Date', 'Status']],
    body: itrBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.2,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.1,
      cellPadding: 1.7,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      0: { cellWidth: 32 },
      2: { halign: 'center', cellWidth: 26 },
      3: { halign: 'center', cellWidth: 26 },
    },
  });

  // 5B. Drawings Register Table
  y = getFinalY(doc, y + 20) + 6;
  y = ensureSpace(28, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...SLATE_700);
  doc.text(`5B. ENGINEERING DRAWINGS REGISTER (${drawings.length})`, margin, y);

  const dwgBody: RowInput[] =
    drawings.length > 0
      ? drawings.map((d) => [
          pdfSafeExpenseText(d.drawingNo || '-'),
          pdfSafeExpenseText(d.title || d.fileName),
          pdfSafeExpenseText(d.revision || 'R0'),
          pdfSafeExpenseText(d.discipline || '-'),
          pdfSafeExpenseText(d.fileKind || 'CAD'),
          pdfSafeExpenseText(d.approvalStatus || 'GFC'),
        ])
      : [['-', 'No engineering drawings archived in Site Vault yet', '-', '-', '-', '-']];

  autoTable(doc, {
    startY: y + 2,
    margin: { left: margin, right: margin },
    head: [['Drawing No.', 'Title', 'Rev', 'Discipline', 'File Type', 'Status']],
    body: dwgBody,
    theme: 'grid',
    headStyles: {
      fillColor: CHARCOAL,
      textColor: [255, 255, 255],
      fontSize: 7.2,
      fontStyle: 'bold',
    },
    styles: {
      fontSize: 7.1,
      cellPadding: 1.7,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      textColor: CHARCOAL,
    },
    alternateRowStyles: { fillColor: ROW_ZEBRA },
    columnStyles: {
      0: { cellWidth: 28 },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'center', cellWidth: 24 },
      4: { halign: 'center', cellWidth: 18 },
      5: { halign: 'center', cellWidth: 22 },
    },
  });

  // =========================================================================
  // 8. AUTHORISED SIGNATORY FOOTER ("For Ashok Chavan")
  // =========================================================================
  y = getFinalY(doc, y + 20) + 12;
  y = ensureSpace(28, y);
  const sigY = Math.max(y + 10, pageH - 32);
  const leftCx = margin + 40;
  const rightCx = pageW - margin - 42;

  doc.setDrawColor(...SLATE_500);
  doc.setLineWidth(0.35);
  doc.line(leftCx - 30, sigY, leftCx + 30, sigY);
  doc.line(rightCx - 34, sigY, rightCx + 34, sigY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...CHARCOAL);
  doc.text('Site Engineer / Billing', leftCx, sigY + 4.8, { align: 'center' });
  doc.text(pdfSafeExpenseText(`For ${signatorySafe}`), rightCx, sigY + 4.8, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_500);
  doc.text('Authorised Signatory', rightCx, sigY + 9, { align: 'center' });

  addFooters(doc, `${contractorSafe} | Master Site Profile Report - ${site.name} (${site.code})`);
  return { doc, filename };
}

export function exportSiteProfileExecutivePdf(params: SiteProfileExecutivePdfParams): string {
  const { doc, filename } = buildSiteProfileExecutivePdfDoc(params);
  savePdfDocument(doc, filename);
  return filename;
}
