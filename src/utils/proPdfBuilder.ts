import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import type {
  BillingSummary,
  PreviewTab,
  ProjectSettings,
} from '../types/billing.ts';
import {
  BBS_DIAMETERS,
  type BbsDocument,
  type BbsVarKey,
  type ComputedBbsResult,
  type ComputedBbsRow,
} from '../types/bbs.ts';
import { formatDateIN, formatINR, numberToIndianWords } from './indianWords.ts';
import {
  calculateDeductionBreakdown,
  formatDeductionKpiSubline,
  getDeductionConfig,
} from './billingCalculator.ts';
import { savePdfDocument } from './fileDownload.ts';

export type ProPdfScope = 'current' | 'full';

// Executive Pro RGB Palette (Pure White Paper, Print-Safe)
const NAVY: [number, number, number] = [15, 41, 74]; // #0F294A
const SLATE_NAVY: [number, number, number] = [30, 58, 95]; // #1E3A5F
const STEEL: [number, number, number] = [51, 65, 85]; // #334155
const ACCENT_BLUE: [number, number, number] = [37, 99, 235]; // #2563EB
const ZEBRA: [number, number, number] = [248, 250, 252]; // #F8FAFC
const ICE_BLUE: [number, number, number] = [239, 246, 255]; // #EFF6FF
const MINT: [number, number, number] = [236, 253, 245]; // #ECFDF5
const DEEP_GREEN: [number, number, number] = [6, 95, 70]; // #065F46
const BORDER_GRAY: [number, number, number] = [203, 213, 225]; // #CBD5E1
const INK_DARK: [number, number, number] = [15, 23, 42]; // #0F172A
const INK_MUTED: [number, number, number] = [71, 85, 105]; // #475569

function sanitize(value: string, fallback: string): string {
  return (value || fallback).replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || fallback;
}

function fmt2(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(2);
}

function fmt3(n: number): string {
  return (Number.isFinite(n) ? n : 0).toFixed(3);
}

function dimLabel(val: number | undefined): string {
  if (!val || !Number.isFinite(val)) return '';
  return Number.isInteger(val) ? String(val) : val.toFixed(0);
}

function getLastY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;
}

/**
 * Corporate Letterhead + Document Badge + Two Rounded Info Cards
 */
function drawProLetterhead(
  doc: jsPDF,
  badgeTitle: string,
  settings: ProjectSettings,
  margin: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - margin * 2;
  let y = 0;

  // Full-width Deep Navy top accent stripe + thin royal blue underline
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 4.2, 'F');
  doc.setFillColor(...ACCENT_BLUE);
  doc.rect(0, 4.2, pageWidth, 0.8, 'F');

  y = margin;

  // Left: Contractor Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...NAVY);
  doc.text(settings.contractorName || 'Contractor', margin, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK_MUTED);
  const addrLines = doc.splitTextToSize(settings.contractorAddress || '', contentW * 0.54);
  doc.text(addrLines.slice(0, 2), margin, y + 8.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...INK_DARK);
  doc.text(
    `GSTIN: ${settings.contractorGstin}   |   PAN: ${settings.contractorPan}`,
    margin,
    y + 16.5
  );

  // Right: Sharp Document Badge + Metadata
  const badgeW = Math.min(82, contentW * 0.4);
  const badgeX = pageWidth - margin - badgeW;
  doc.setFillColor(...NAVY);
  doc.roundedRect(badgeX, y, badgeW, 7.2, 1.2, 1.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(255, 255, 255);
  doc.text(badgeTitle, badgeX + badgeW / 2, y + 5, { align: 'center' });

  doc.setFontSize(7.2);
  const metaPairs: Array<[string, string]> = [
    ['Invoice / RA Bill:', `${settings.invoiceNo}  ·  ${settings.raBillNo}`],
    ['Date / WO No:', `${formatDateIN(settings.invoiceDate)}  ·  WO ${settings.woNo}`],
  ];
  metaPairs.forEach(([k, v], idx) => {
    const my = y + 11.4 + idx * 4.4;
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...INK_MUTED);
    doc.text(k, badgeX, my);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...INK_DARK);
    doc.text(v, pageWidth - margin, my, { align: 'right' });
  });

  y += 20;

  // Two side-by-side rounded info cards
  const gap = 4;
  const cardW = (contentW - gap) / 2;
  const cardH = 19;

  // Card 1: Buyer / Client Details
  doc.setFillColor(...ZEBRA);
  doc.setDrawColor(...BORDER_GRAY);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, y, cardW, cardH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...ACCENT_BLUE);
  doc.text('BUYER / CLIENT DETAILS', margin + 2.8, y + 4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...INK_DARK);
  doc.text(doc.splitTextToSize(settings.buyerName || '-', cardW - 6)[0] || '-', margin + 2.8, y + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...INK_MUTED);
  const buyerAddr = doc.splitTextToSize(settings.buyerAddress || '', cardW - 6);
  doc.text(buyerAddr.slice(0, 1), margin + 2.8, y + 11.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK_DARK);
  doc.text(
    `State: ${settings.buyerState} (${settings.buyerStateCode})  |  GSTIN: ${settings.buyerGstin}`,
    margin + 2.8,
    y + 16.4
  );

  // Card 2: Project Details
  const c2X = margin + cardW + gap;
  doc.setFillColor(...ZEBRA);
  doc.roundedRect(c2X, y, cardW, cardH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...ACCENT_BLUE);
  doc.text('PROJECT & WORK ORDER DETAILS', c2X + 2.8, y + 4);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...INK_DARK);
  doc.text(
    doc.splitTextToSize(`${settings.projectName}  (${settings.plantName})`, cardW - 6)[0] || '-',
    c2X + 2.8,
    y + 8
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(...INK_MUTED);
  const workLine = doc.splitTextToSize(`Work: ${settings.workDescription || '-'}`, cardW - 6);
  doc.text(workLine.slice(0, 1), c2X + 2.8, y + 11.8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...INK_DARK);
  doc.text(
    `WO No: ${settings.woNo}  |  Payment Terms: ${settings.paymentTerms}`,
    c2X + 2.8,
    y + 16.4
  );

  return y + cardH + 4;
}

/**
 * 4-Card Executive KPI Strip (used on Tax Invoice & Abstract)
 */
function drawProKpiStrip(
  doc: jsPDF,
  settings: ProjectSettings,
  summary: BillingSummary,
  y: number,
  margin: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentW = pageWidth - margin * 2;
  const gap = 3;
  const cardW = (contentW - gap * 3) / 4;
  const cardH = summary.deductionsEnabled ? 16.4 : 14.5;

  const cards = [
    {
      label: 'WORK ORDER VALUE',
      value: `Rs. ${formatINR(summary.woSubtotal)}`,
      sub: `Incl. GST: Rs. ${formatINR(summary.woTotal)}`,
      highlight: false,
    },
    {
      label: 'PREVIOUS CERTIFIED',
      value: `Rs. ${formatINR(summary.prevSubtotal)}`,
      sub: `Cuml: Rs. ${formatINR(summary.cumlSubtotal)}`,
      highlight: false,
    },
    {
      label: 'THIS BILL (TAXABLE + GST)',
      value: `Rs. ${formatINR(summary.currSubtotal)}`,
      sub: `GST ${settings.cgstPercent + settings.sgstPercent}%: Rs. ${formatINR(
        summary.currCgst + summary.currSgst
      )}`,
      highlight: false,
    },
    {
      label: summary.deductionsEnabled
        ? 'NET PAYABLE (AFTER DEDUCTIONS)'
        : 'NET PAYABLE (INCL. GST)',
      value: `Rs. ${formatINR(
        summary.deductionsEnabled
          ? summary.netPayableAfterDeductions
          : summary.currTotal
      )}`,
      sub: summary.deductionsEnabled
        ? formatDeductionKpiSubline(summary, formatINR, 'Rs.')
        : `${settings.raBillNo}  ·  ${settings.invoiceNo}`,
      highlight: true,
    },
  ];

  cards.forEach((c, idx) => {
    const cx = margin + idx * (cardW + gap);
    doc.setFillColor(...(c.highlight ? MINT : [255, 255, 255] as [number, number, number]));
    doc.setDrawColor(...(c.highlight ? DEEP_GREEN : BORDER_GRAY));
    doc.setLineWidth(c.highlight ? 0.4 : 0.25);
    doc.roundedRect(cx, y, cardW, cardH, 1.3, 1.3, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.0);
    doc.setTextColor(...(c.highlight ? DEEP_GREEN : INK_MUTED));
    const lblText = doc.splitTextToSize(c.label, cardW - 4.5)[0] || c.label;
    doc.text(lblText, cx + 2.2, y + 3.9);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.6);
    doc.setTextColor(...(c.highlight ? DEEP_GREEN : NAVY));
    doc.text(c.value, cx + 2.2, y + 8.5);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...INK_MUTED);
    const maxW = cardW - 4.4;
    let subFont = 6.1;
    doc.setFontSize(subFont);
    if (doc.getTextWidth(c.sub) <= maxW) {
      doc.text(c.sub, cx + 2.2, y + 12.4);
    } else {
      subFont = 5.4;
      doc.setFontSize(subFont);
      const wrapped = doc.splitTextToSize(c.sub, maxW).slice(0, 2);
      if (wrapped.length === 1) {
        doc.text(wrapped[0], cx + 2.2, y + 12.4);
      } else {
        doc.text(wrapped[0], cx + 2.2, y + 12.0);
        doc.text(wrapped[1], cx + 2.2, y + 14.5);
      }
    }
  });

  return y + cardH + 4;
}

/**
 * Clean 4-Column Executive Signature Strip
 */
function drawProSignatures(
  doc: jsPDF,
  settings: ProjectSettings,
  afterY: number,
  margin: number
): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentW = pageWidth - margin * 2;
  let sigY = afterY + 7;

  if (sigY + 23 > pageHeight - 12) {
    doc.addPage();
    sigY = margin + 4;
  }

  const roles = [
    'Prepared By',
    'Site Engineer',
    'QS & Billing',
    `Authorised Signatory (${settings.signatory})`,
  ];
  const gap = 4;
  const boxW = (contentW - gap * 3) / 4;
  const boxH = 21;

  roles.forEach((role, idx) => {
    const bx = margin + idx * (boxW + gap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...BORDER_GRAY);
    doc.setLineWidth(0.28);
    doc.roundedRect(bx, sigY, boxW, boxH, 1.2, 1.2, 'FD');

    // Top subtle navy strip inside each signature card
    doc.setFillColor(...ICE_BLUE);
    doc.rect(bx + 0.15, sigY + 0.15, boxW - 0.3, 4.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(...NAVY);
    doc.text(doc.splitTextToSize(role, boxW - 4)[0] || role, bx + boxW / 2, sigY + 3.4, {
      align: 'center',
    });

    doc.setDrawColor(...BORDER_GRAY);
    doc.line(bx + 4, sigY + boxH - 4.5, bx + boxW - 4, sigY + boxH - 4.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...INK_MUTED);
    doc.text('Signature, Stamp & Date', bx + boxW / 2, sigY + boxH - 1.6, {
      align: 'center',
    });
  });
}

function drawShapeVectorInCell(
  doc: jsPDF,
  row: ComputedBbsRow,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const dims: Record<BbsVarKey, number> = row.effectiveDims;
  const shapeNo = row.shape.shapeNo;

  doc.saveGraphicsState();
  doc.setDrawColor(...NAVY);
  doc.setTextColor(...INK_DARK);
  doc.setLineWidth(0.42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.3);

  const padX = 2.4;
  const padY = 2.0;
  const ix = x + padX;
  const iy = y + padY;
  const iw = Math.max(8, w - padX * 2);
  const ih = Math.max(5, h - padY * 2);
  const cx = ix + iw / 2;
  const cy = iy + ih / 2;

  switch (shapeNo) {
    case 1: {
      // Closed Rectangular Stirrup (Shape 1 in default Shape Master)
      const rx = ix + 4.5;
      const ry = iy + 1.5;
      const rw = iw - 9;
      const rh = ih - 3.6;
      doc.rect(rx, ry, rw, rh);
      doc.line(rx, ry, rx + 2.2, ry + 2.2);
      doc.line(rx + 1.1, ry, rx + 3.0, ry + 1.9);
      const a = dimLabel(dims.A);
      const b = dimLabel(dims.B);
      if (a) doc.text(a, rx + rw / 2, ry + rh + 2, { align: 'center' });
      if (b) doc.text(b, rx + rw + 0.8, ry + rh / 2 + 0.8, { align: 'left' });
      break;
    }
    case 2: {
      const leftX = ix + 4.5;
      const topY = iy + 1.2;
      const botY = iy + ih - 2.2;
      const rightX = ix + iw - 1.5;
      doc.line(leftX, topY, leftX, botY);
      doc.line(leftX, botY, rightX, botY);
      const b = dimLabel(dims.B);
      const a = dimLabel(dims.A);
      if (b) doc.text(b, leftX - 1, (topY + botY) / 2 + 0.8, { align: 'right' });
      if (a) doc.text(a, (leftX + rightX) / 2, botY + 2, { align: 'center' });
      break;
    }
    case 3: {
      doc.line(ix + 1, cy + 0.8, ix + iw - 1, cy + 0.8);
      const a = dimLabel(dims.A);
      if (a) doc.text(a, cx, cy - 0.8, { align: 'center' });
      break;
    }
    case 4: {
      const leftX = ix + 4.5;
      const rightX = ix + iw - 4.5;
      const topY = iy + 1.2;
      const botY = iy + ih - 2.2;
      doc.line(leftX, topY, leftX, botY);
      doc.line(leftX, botY, rightX, botY);
      doc.line(rightX, botY, rightX, topY);
      const a = dimLabel(dims.A);
      const b = dimLabel(dims.B);
      const c = dimLabel(dims.C);
      if (b) doc.text(b, leftX - 0.8, (topY + botY) / 2 + 0.8, { align: 'right' });
      if (c) doc.text(c, rightX + 0.8, (topY + botY) / 2 + 0.8, { align: 'left' });
      if (a) doc.text(a, cx, botY + 2, { align: 'center' });
      break;
    }
    case 5: {
      const yBot = iy + ih - 2.2;
      const yTop = iy + 1.8;
      const x0 = ix + 1;
      const x1 = ix + iw * 0.3;
      const x2 = ix + iw * 0.45;
      const x3 = ix + iw - 1;
      doc.line(x0, yBot, x1, yBot);
      doc.line(x1, yBot, x2, yTop);
      doc.line(x2, yTop, x3, yTop);
      const a = dimLabel(dims.A);
      const hh = dimLabel(dims.H);
      if (a) doc.text(a, cx, yBot + 1.8, { align: 'center' });
      if (hh) doc.text(`H:${hh}`, x2 + 1, yTop - 0.5, { align: 'left' });
      break;
    }
    case 6: {
      const r = Math.min(iw, ih) * 0.34;
      doc.circle(cx, cy, r);
      const dVal = dimLabel(dims.D);
      if (dVal) doc.text(`D${dVal}`, cx, cy + 1, { align: 'center' });
      break;
    }
    case 7: {
      const yBot = iy + ih - 2.2;
      const yTop = iy + 2.0;
      const x0 = ix + 1.5;
      const x1 = ix + iw * 0.25;
      const x2 = ix + iw * 0.75;
      const x3 = ix + iw - 1.5;
      doc.line(x0, yBot, x1, yBot);
      doc.line(x1, yBot, x1, yTop);
      doc.line(x1, yTop, x2, yTop);
      doc.line(x2, yTop, x2, yBot);
      doc.line(x2, yBot, x3, yBot);
      const a = dimLabel(dims.A);
      const b = dimLabel(dims.B);
      if (a) doc.text(a, cx, yTop - 0.6, { align: 'center' });
      if (b) doc.text(b, x1 - 0.8, (yTop + yBot) / 2 + 0.8, { align: 'right' });
      break;
    }
    default: {
      doc.setLineWidth(0.25);
      doc.rect(ix + 1, iy + 0.8, iw - 2, ih - 1.6);
      doc.setFont('helvetica', 'bold');
      doc.text(`S${shapeNo} ${row.shape.name.slice(0, 12)}`, cx, cy - 0.4, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      const parts = row.shape.activeVars
        .map((k) => (dims[k] ? `${k}:${dimLabel(dims[k])}` : ''))
        .filter(Boolean)
        .slice(0, 3)
        .join(' ');
      if (parts) doc.text(parts, cx, cy + 2.2, { align: 'center' });
      break;
    }
  }

  doc.restoreGraphicsState();
}

// ============================================================================
// SECTION RENDERERS
// ============================================================================
function renderProTaxInvoiceSection(
  doc: jsPDF,
  settings: ProjectSettings,
  summary: BillingSummary,
  showZeroQtyItems: boolean,
  margin: number
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentW = pageWidth - margin * 2;

  let y = drawProLetterhead(doc, 'TAX INVOICE', settings, margin);
  y = drawProKpiStrip(doc, settings, summary, y, margin);

  const cgstDec = (Number(settings.cgstPercent) || 0) / 100;
  const sgstDec = (Number(settings.sgstPercent) || 0) / 100;
  const invoiceItems = summary.items.filter(
    (item) => showZeroQtyItems || item.currentQty > 0
  );

  const taxableTotal = invoiceItems.reduce((s, item) => s + item.currentQty * item.rate, 0);
  const cgstTotal = taxableTotal * cgstDec;
  const sgstTotal = taxableTotal * sgstDec;
  const grandTotal = taxableTotal + cgstTotal + sgstTotal;

  const isPortrait = pageWidth < pageHeight;
  const body: RowInput[] =
    invoiceItems.length === 0
      ? [[{ content: 'No billable items with Current Qty > 0.', colSpan: 10, styles: { halign: 'center' } }]]
      : invoiceItems.map((item, idx) => {
          const taxable = item.currentQty * item.rate;
          const cgst = taxable * cgstDec;
          const sgst = taxable * sgstDec;
          return [
            String(idx + 1),
            item.description,
            item.sacCode || settings.defaultSacCode,
            item.unit,
            item.isBbsLinked ? item.currentQty.toFixed(3) : formatINR(item.currentQty),
            formatINR(item.rate),
            formatINR(taxable),
            `${settings.cgstPercent}%`,
            formatINR(cgst),
            formatINR(sgst),
          ];
        });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'Sr',
        'Description of Service / Goods',
        'SAC/HSN',
        'UOM',
        'Qty',
        'Rate (Rs.)',
        'Taxable Val',
        'GST%',
        `CGST (${settings.cgstPercent}%)`,
        `SGST (${settings.sgstPercent}%)`,
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: isPortrait ? 6.8 : 7.4,
      textColor: INK_DARK,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
      cellPadding: isPortrait ? 1.4 : 1.7,
      valign: 'middle',
    },
    headStyles: {
      fillColor: SLATE_NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center',
    },
    alternateRowStyles: {
      fillColor: ZEBRA,
    },
    columnStyles: isPortrait
      ? {
          0: { cellWidth: 8, halign: 'center' },
          1: { cellWidth: 54, halign: 'left' },
          2: { cellWidth: 14, halign: 'center' },
          3: { cellWidth: 11, halign: 'center' },
          4: { cellWidth: 14, halign: 'right' },
          5: { cellWidth: 17, halign: 'right' },
          6: { cellWidth: 22, halign: 'right' },
          7: { cellWidth: 11, halign: 'center' },
          8: { cellWidth: 19, halign: 'right' },
          9: { cellWidth: 20, halign: 'right' },
        }
      : {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 88, halign: 'left' },
          2: { cellWidth: 19, halign: 'center' },
          3: { cellWidth: 14, halign: 'center' },
          4: { cellWidth: 20, halign: 'right' },
          5: { cellWidth: 24, halign: 'right' },
          6: { cellWidth: 30, halign: 'right' },
          7: { cellWidth: 16, halign: 'center' },
          8: { cellWidth: 28, halign: 'right' },
          9: { cellWidth: 28, halign: 'right' },
        },
  });

  // Side-by-side bottom box: Amount in Words (left) + Itemized Tax Breakdown (right)
  let boxY = getLastY(doc, y + 35) + 4;
  const boxH = 27;
  if (boxY + boxH + 26 > pageHeight - 10) {
    doc.addPage();
    boxY = margin + 4;
  }

  const gap = 4;
  const leftW = contentW * 0.56;
  const rightW = contentW - leftW - gap;

  // Left: Amount in Words card
  doc.setFillColor(...ZEBRA);
  doc.setDrawColor(...BORDER_GRAY);
  doc.setLineWidth(0.28);
  doc.roundedRect(margin, boxY, leftW, boxH, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...ACCENT_BLUE);
  doc.text('AMOUNT IN WORDS (INDIAN RUPEES)', margin + 3, boxY + 5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  const wordLines = doc.splitTextToSize(numberToIndianWords(grandTotal), leftW - 6);
  doc.text(wordLines.slice(0, 3), margin + 3, boxY + 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(...INK_MUTED);
  doc.text(
    `Payment Terms: ${settings.paymentTerms}  |  Subject to ${settings.buyerState} Jurisdiction`,
    margin + 3,
    boxY + boxH - 2.8
  );

  // Right: Itemized Tax Breakdown card
  const rx = margin + leftW + gap;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(...BORDER_GRAY);
  doc.roundedRect(rx, boxY, rightW, boxH, 1.5, 1.5, 'FD');

  const breakdownRows: Array<[string, string, boolean]> = [
    ['Taxable Value', `Rs. ${formatINR(taxableTotal)}`, false],
    [`Add CGST @ ${settings.cgstPercent}%`, `Rs. ${formatINR(cgstTotal)}`, false],
    [`Add SGST @ ${settings.sgstPercent}%`, `Rs. ${formatINR(sgstTotal)}`, false],
    ['Grand Total (Incl. GST)', `Rs. ${formatINR(grandTotal)}`, true],
  ];

  const dedCfg = getDeductionConfig(settings);

  breakdownRows.forEach(([lbl, val, isGrand], idx) => {
    const ry = boxY + idx * 6.75;
    if (isGrand) {
      doc.setFillColor(...(dedCfg.enabled ? ICE_BLUE : MINT));
      doc.rect(rx + 0.15, ry, rightW - 0.3, 6.6, 'F');
    } else if (idx > 0) {
      doc.setDrawColor(...BORDER_GRAY);
      doc.setLineWidth(0.15);
      doc.line(rx, ry, rx + rightW, ry);
    }
    doc.setFont('helvetica', isGrand ? 'bold' : 'normal');
    doc.setFontSize(isGrand ? 8.2 : 7.3);
    doc.setTextColor(...(isGrand ? (dedCfg.enabled ? NAVY : DEEP_GREEN) : INK_DARK));
    doc.text(lbl, rx + 2.8, ry + 4.5);
    doc.setFont('helvetica', 'bold');
    doc.text(val, rx + rightW - 2.8, ry + 4.5, { align: 'right' });
  });

  let afterBoxY = boxY + boxH;

  // Optional Deductions & Net Payable block (only active rows rendered; never clipped across pages)
  if (dedCfg.enabled) {
    const invDed = calculateDeductionBreakdown(taxableTotal, grandTotal, dedCfg);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    const netWordText = `Net Payable (In Words):  ${numberToIndianWords(
      invDed.netPayableAfterDeductions
    )}`;
    const netWordLines = doc.splitTextToSize(netWordText, contentW - 6).slice(0, 2);
    const wordsStripH = netWordLines.length > 1 ? 10.2 : 6.8;

    const rows: Array<{
      label: string;
      val: string;
      fill: [number, number, number];
      textColor: [number, number, number];
      bold: boolean;
    }> = [];

    if (dedCfg.enableRetention) {
      rows.push({
        label: `Less: Retention Money @ ${dedCfg.retentionPercent}% (${
          dedCfg.retentionBase === 'GROSS'
            ? 'on Gross Incl. GST'
            : 'on Basic Excl. GST'
        })`,
        val: `- Rs. ${formatINR(invDed.retentionAmount)}`,
        fill: [255, 251, 235],
        textColor: [146, 64, 14],
        bold: false,
      });
    }

    if (dedCfg.enableTds) {
      rows.push({
        label: `Less: TDS @ ${dedCfg.tdsPercent}% (u/s 393(1) / 194C)`,
        val: `- Rs. ${formatINR(invDed.tdsAmount)}`,
        fill: [255, 241, 242],
        textColor: [159, 18, 57],
        bold: false,
      });
    }

    rows.push({
      label: 'Net Payable Amount (After Deductions)',
      val: `Rs. ${formatINR(invDed.netPayableAfterDeductions)}`,
      fill: MINT,
      textColor: DEEP_GREEN,
      bold: true,
    });

    const rowsTotalH = rows.reduce((acc, r) => acc + (r.bold ? 6.8 : 5.8), 0);
    const dedBoxH = 6.35 + rowsTotalH + wordsStripH;

    let dedY = afterBoxY + 4;
    if (dedY + dedBoxH + 25 > pageHeight - 10) {
      doc.addPage();
      dedY = margin + 4;
    }

    // Outer framed card
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(...NAVY);
    doc.setLineWidth(0.32);
    doc.roundedRect(margin, dedY, contentW, dedBoxH, 1.5, 1.5, 'FD');

    // Header strip
    doc.setFillColor(...SLATE_NAVY);
    doc.rect(margin + 0.15, dedY + 0.15, contentW - 0.3, 6.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(255, 255, 255);
    doc.text('DEDUCTIONS & NET PAYABLE', margin + 3, dedY + 4.3);

    let curY = dedY + 6.35;
    rows.forEach((r) => {
      const rh = r.bold ? 6.8 : 5.8;
      doc.setFillColor(...r.fill);
      doc.rect(margin + 0.15, curY, contentW - 0.3, rh, 'F');
      doc.setDrawColor(...BORDER_GRAY);
      doc.setLineWidth(0.15);
      doc.line(margin, curY, margin + contentW, curY);

      doc.setFont('helvetica', r.bold ? 'bold' : 'normal');
      doc.setFontSize(r.bold ? 8.1 : 7.3);
      doc.setTextColor(...r.textColor);
      doc.text(r.label, margin + 3, curY + (r.bold ? 4.6 : 4));
      doc.setFont('helvetica', 'bold');
      doc.text(r.val, margin + contentW - 3, curY + (r.bold ? 4.6 : 4), {
        align: 'right',
      });
      curY += rh;
    });

    // Net Payable in words footer strip
    doc.setFillColor(...ZEBRA);
    doc.rect(margin + 0.15, curY, contentW - 0.3, dedY + dedBoxH - curY - 0.15, 'F');
    doc.setDrawColor(...BORDER_GRAY);
    doc.line(margin, curY, margin + contentW, curY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...DEEP_GREEN);
    doc.text(netWordLines, margin + 3, curY + 4.3);

    afterBoxY = dedY + dedBoxH;
  }

  drawProSignatures(doc, settings, afterBoxY, margin);
}

function renderProAbstractSection(
  doc: jsPDF,
  settings: ProjectSettings,
  summary: BillingSummary,
  margin: number
) {
  let y = drawProLetterhead(doc, 'RA BILL ABSTRACT', settings, margin);
  y = drawProKpiStrip(doc, settings, summary, y, margin);

  const body: RowInput[] = summary.items.map((item) => [
    item.srNo,
    item.description,
    item.unit,
    item.isBbsLinked ? item.woQty.toFixed(3) : formatINR(item.woQty),
    formatINR(item.rate),
    formatINR(item.woAmount),
    item.isBbsLinked ? item.previousQty.toFixed(3) : formatINR(item.previousQty),
    item.isBbsLinked ? item.currentQty.toFixed(3) : formatINR(item.currentQty),
    item.isBbsLinked ? item.cumulativeQty.toFixed(3) : formatINR(item.cumulativeQty),
    formatINR(item.previousAmount),
    formatINR(item.currentAmount),
    formatINR(item.cumulativeAmount),
    item.remarks || '',
  ]);

  body.push(
    [
      { content: 'TOTAL OF AMOUNT', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: formatINR(summary.woSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: '', colSpan: 3, styles: { fillColor: ICE_BLUE } },
      { content: formatINR(summary.prevSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: formatINR(summary.currSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: formatINR(summary.cumlSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: '', styles: { fillColor: ICE_BLUE } },
    ],
    [
      { content: `CGST @ ${settings.cgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.woCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', colSpan: 3, styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.prevCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.currCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.cumlCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
    ],
    [
      { content: `SGST @ ${settings.sgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.woSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', colSpan: 3, styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.prevSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.currSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.cumlSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
    ],
    [
      { content: 'NET PAYABLE AMOUNT (INCL. GST)', colSpan: 10, styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
      { content: `Rs. ${formatINR(summary.currTotal)}`, styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
      { content: `Rs. ${formatINR(summary.cumlTotal)}`, styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
      { content: '', styles: { fillColor: MINT } },
    ]
  );

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'SR', 'ITEM DESCRIPTION', 'UOM', 'WO QTY', 'RATE', 'WO AMT',
        'PREV QTY', 'CURR QTY', 'CUML QTY', 'PREV AMT', 'CURR AMT', 'CUML AMT', 'REMARKS',
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 6.7,
      textColor: INK_DARK,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
      cellPadding: 1.4,
      valign: 'middle',
    },
    headStyles: { fillColor: SLATE_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 59, halign: 'left' },
      2: { cellWidth: 11, halign: 'center' },
      3: { cellWidth: 16, halign: 'right' },
      4: { cellWidth: 17, halign: 'right' },
      5: { cellWidth: 22, halign: 'right' },
      6: { cellWidth: 16, halign: 'right' },
      7: { cellWidth: 16, halign: 'right', fontStyle: 'bold' },
      8: { cellWidth: 16, halign: 'right' },
      9: { cellWidth: 22, halign: 'right' },
      10: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      11: { cellWidth: 22, halign: 'right' },
      12: { cellWidth: 28, halign: 'left' },
    },
  });

  drawProSignatures(doc, settings, getLastY(doc, y + 35), margin);
}

function renderProCumulativeSection(
  doc: jsPDF,
  settings: ProjectSettings,
  summary: BillingSummary,
  margin: number
) {
  const y = drawProLetterhead(doc, 'CUMULATIVE STATEMENT', settings, margin);

  const body: RowInput[] = summary.items.map((item) => [
    item.srNo,
    item.description,
    item.unit,
    item.isBbsLinked ? item.woQty.toFixed(3) : formatINR(item.woQty),
    formatINR(item.rate),
    formatINR(item.woAmount),
    item.isBbsLinked ? item.previousQty.toFixed(3) : formatINR(item.previousQty),
    formatINR(item.previousAmount),
    item.isBbsLinked ? item.currentQty.toFixed(3) : formatINR(item.currentQty),
    formatINR(item.currentAmount),
    item.isBbsLinked ? item.cumulativeQty.toFixed(3) : formatINR(item.cumulativeQty),
    formatINR(item.cumulativeAmount),
    item.remarks || '',
  ]);

  body.push(
    [
      { content: 'Subtotal', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: formatINR(summary.woSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: '', styles: { fillColor: ICE_BLUE } },
      { content: formatINR(summary.prevSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: '', styles: { fillColor: ICE_BLUE } },
      { content: formatINR(summary.currSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: '', styles: { fillColor: ICE_BLUE } },
      { content: formatINR(summary.cumlSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: '', styles: { fillColor: ICE_BLUE } },
    ],
    [
      { content: `Add CGST @ ${settings.cgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.woCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.prevCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.currCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.cumlCgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
    ],
    [
      { content: `Add SGST @ ${settings.sgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: ZEBRA } },
      { content: formatINR(summary.woSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.prevSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.currSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
      { content: formatINR(summary.cumlSgst), styles: { halign: 'right', fillColor: ZEBRA } },
      { content: '', styles: { fillColor: ZEBRA } },
    ],
    [
      {
        content: 'TOTAL AMOUNT (INCL. GST)',
        colSpan: 5,
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT,
          textColor: summary.deductionsEnabled ? NAVY : DEEP_GREEN,
        },
      },
      {
        content: formatINR(summary.woTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT,
          textColor: summary.deductionsEnabled ? NAVY : DEEP_GREEN,
        },
      },
      { content: '', styles: { fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT } },
      {
        content: formatINR(summary.prevTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT,
          textColor: summary.deductionsEnabled ? NAVY : DEEP_GREEN,
        },
      },
      { content: '', styles: { fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT } },
      {
        content: formatINR(summary.currTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT,
          textColor: summary.deductionsEnabled ? NAVY : DEEP_GREEN,
        },
      },
      { content: '', styles: { fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT } },
      {
        content: formatINR(summary.cumlTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT,
          textColor: summary.deductionsEnabled ? NAVY : DEEP_GREEN,
        },
      },
      { content: '', styles: { fillColor: summary.deductionsEnabled ? ICE_BLUE : MINT } },
    ]
  );

  if (summary.deductionsEnabled) {
    const amberFill: [number, number, number] = [255, 251, 235];
    const amberText: [number, number, number] = [146, 64, 14];
    const roseFill: [number, number, number] = [255, 241, 242];
    const roseText: [number, number, number] = [159, 18, 57];

    if (summary.retentionEnabled) {
      body.push([
        {
          content: `Less: Retention Money @ ${summary.retentionPercent}%`,
          colSpan: 5,
          styles: { halign: 'right', fillColor: amberFill, textColor: amberText },
        },
        { content: '', styles: { fillColor: amberFill } },
        { content: '', styles: { fillColor: amberFill } },
        {
          content: `- ${formatINR(summary.prevRetention)}`,
          styles: { halign: 'right', fillColor: amberFill, textColor: amberText },
        },
        { content: '', styles: { fillColor: amberFill } },
        {
          content: `- ${formatINR(summary.currRetention)}`,
          styles: { halign: 'right', fillColor: amberFill, textColor: amberText },
        },
        { content: '', styles: { fillColor: amberFill } },
        {
          content: `- ${formatINR(summary.cumlRetention)}`,
          styles: { halign: 'right', fillColor: amberFill, textColor: amberText },
        },
        {
          content: summary.retentionBase === 'GROSS' ? 'On Gross' : 'On Basic',
          styles: { fillColor: amberFill, textColor: amberText },
        },
      ]);
    }

    if (summary.tdsEnabled) {
      body.push([
        {
          content: `Less: TDS @ ${summary.tdsPercent}% (u/s 393(1) / 194C)`,
          colSpan: 5,
          styles: { halign: 'right', fillColor: roseFill, textColor: roseText },
        },
        { content: '', styles: { fillColor: roseFill } },
        { content: '', styles: { fillColor: roseFill } },
        {
          content: `- ${formatINR(summary.prevTds)}`,
          styles: { halign: 'right', fillColor: roseFill, textColor: roseText },
        },
        { content: '', styles: { fillColor: roseFill } },
        {
          content: `- ${formatINR(summary.currTds)}`,
          styles: { halign: 'right', fillColor: roseFill, textColor: roseText },
        },
        { content: '', styles: { fillColor: roseFill } },
        {
          content: `- ${formatINR(summary.cumlTds)}`,
          styles: { halign: 'right', fillColor: roseFill, textColor: roseText },
        },
        {
          content: 'On Basic',
          styles: { fillColor: roseFill, textColor: roseText },
        },
      ]);
    }

    body.push([
      {
        content: 'NET PAYABLE AMOUNT (AFTER DEDUCTIONS)',
        colSpan: 5,
        styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN },
      },
      { content: '', styles: { fillColor: MINT } },
      { content: '', styles: { fillColor: MINT } },
      {
        content: formatINR(summary.prevNetPayable),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN },
      },
      { content: '', styles: { fillColor: MINT } },
      {
        content: formatINR(summary.currNetPayable),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN },
      },
      { content: '', styles: { fillColor: MINT } },
      {
        content: formatINR(summary.cumlNetPayable),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN },
      },
      { content: '', styles: { fillColor: MINT } },
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        { content: 'SR', rowSpan: 2 },
        { content: 'ITEM DESCRIPTION', rowSpan: 2 },
        { content: 'UOM', rowSpan: 2 },
        { content: 'WO VALUE', colSpan: 3 },
        { content: 'PREVIOUS CERTIFIED', colSpan: 2 },
        { content: 'THIS BILL CERTIFIED', colSpan: 2 },
        { content: 'CUMULATIVE WORKDONE', colSpan: 2 },
        { content: 'REMARKS', rowSpan: 2 },
      ],
      ['Qty', 'Rate', 'Amount', 'Prev Qty', 'Prev Amt', 'Curr Qty', 'Curr Amt', 'Cuml Qty', 'Cuml Amt'],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 6.7,
      textColor: INK_DARK,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
      cellPadding: 1.4,
      valign: 'middle',
    },
    headStyles: { fillColor: SLATE_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    didParseCell: (data) => {
      if (data.section === 'head' && data.row.index === 1) {
        data.cell.styles.fillColor = STEEL;
      }
    },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 59, halign: 'left' },
      2: { cellWidth: 11, halign: 'center' },
      3: { cellWidth: 16, halign: 'right' },
      4: { cellWidth: 17, halign: 'right' },
      5: { cellWidth: 22, halign: 'right' },
      6: { cellWidth: 16, halign: 'right' },
      7: { cellWidth: 22, halign: 'right' },
      8: { cellWidth: 16, halign: 'right', fontStyle: 'bold' },
      9: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
      10: { cellWidth: 16, halign: 'right' },
      11: { cellWidth: 22, halign: 'right' },
      12: { cellWidth: 28, halign: 'left' },
    },
  });

  drawProSignatures(doc, settings, getLastY(doc, y + 35), margin);
}

function renderProMeasurementSection(
  doc: jsPDF,
  settings: ProjectSettings,
  summary: BillingSummary,
  margin: number
) {
  const y = drawProLetterhead(doc, 'MEASUREMENT SHEET', settings, margin);
  const body: RowInput[] = [];

  for (const item of summary.items) {
    const fmtQty = (v: number) => (item.isBbsLinked ? v.toFixed(3) : formatINR(v));

    item.computedMeasurements.forEach((m, idx) => {
      body.push([
        idx === 0 ? item.srNo : '',
        idx === 0 ? item.description : '',
        m.location,
        m.block,
        idx === 0 || item.isBbsLinked ? item.unit : '',
        m.nosOrArea !== null ? formatINR(m.nosOrArea) : '',
        m.heightOrBreadth !== null ? formatINR(m.heightOrBreadth) : '',
        m.length !== null ? formatINR(m.length) : '',
        fmtQty(m.computedQty),
        idx === 0 ? fmtQty(item.previousQty) : '',
        '',
      ]);
    });

    body.push([
      {
        content: item.isBbsLinked ? `Total Executed Steel Qty (${item.unit})` : 'Total Executed Qty',
        colSpan: 8,
        styles: { halign: 'right', fontStyle: 'bold', fillColor: ZEBRA, textColor: NAVY },
      },
      { content: fmtQty(item.totalExecutedQty), styles: { halign: 'right', fontStyle: 'bold', fillColor: ZEBRA, textColor: NAVY } },
      { content: '', colSpan: 2, styles: { fillColor: ZEBRA } },
    ]);

    if (!item.isBbsLinked && item.extraPercent && item.extraPercent > 0) {
      body.push([
        {
          content: `Add Extra @ ${item.extraPercent}%`,
          colSpan: 8,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: ZEBRA, textColor: NAVY },
        },
        { content: formatINR(item.adjustedExecutedQty), styles: { halign: 'right', fontStyle: 'bold', fillColor: ZEBRA, textColor: NAVY } },
        { content: '', colSpan: 2, styles: { fillColor: ZEBRA } },
      ]);
    }

    body.push([
      {
        content: item.isBbsLinked ? `Net Current Bill Qty (${item.unit})` : 'Net Current Bill Qty',
        colSpan: 8,
        styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY },
      },
      { content: fmtQty(item.currentQty), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: fmtQty(item.previousQty), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
      { content: fmtQty(item.currentQty), styles: { halign: 'right', fontStyle: 'bold', fillColor: ICE_BLUE, textColor: NAVY } },
    ]);
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'SR.NO.', 'ITEM DESCRIPTION', 'LOCATION', 'TOWER/BLOCK', 'UNIT',
        'NOS/AREA', 'H / B', 'LENGTH', 'QUANTITY', 'PREV QTY', 'CURR BILL QTY',
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 7,
      textColor: INK_DARK,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
      cellPadding: 1.5,
      valign: 'middle',
    },
    headStyles: { fillColor: SLATE_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    columnStyles: {
      0: { cellWidth: 13, halign: 'center' },
      1: { cellWidth: 68, halign: 'left' },
      2: { cellWidth: 44, halign: 'left' },
      3: { cellWidth: 22, halign: 'center' },
      4: { cellWidth: 13, halign: 'center' },
      5: { cellWidth: 18, halign: 'right' },
      6: { cellWidth: 19, halign: 'right' },
      7: { cellWidth: 18, halign: 'right' },
      8: { cellWidth: 20, halign: 'right' },
      9: { cellWidth: 21, halign: 'right' },
      10: { cellWidth: 21, halign: 'right' },
    },
  });

  drawProSignatures(doc, settings, getLastY(doc, y + 35), margin);
}

function renderProBbsSection(
  doc: jsPDF,
  settings: ProjectSettings,
  bbs: BbsDocument,
  computed: ComputedBbsResult,
  margin: number
) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentW = pageWidth - margin * 2;
  const y = drawProLetterhead(doc, 'BAR BENDING SCHEDULE (BBS)', settings, margin);

  const rowMap = new Map<string, ComputedBbsRow>();
  for (const r of computed.rows) rowMap.set(r.id, r);

  type Meta = { kind: 'group' } | { kind: 'bar'; row: ComputedBbsRow };
  const metaList: Meta[] = [];
  const body: RowInput[] = [];

  for (const g of bbs.memberGroups) {
    metaList.push({ kind: 'group' });
    body.push([
      {
        content: `${g.title} (${g.memberCount} Nos)`,
        colSpan: 17,
        styles: { fillColor: ICE_BLUE, textColor: NAVY, fontStyle: 'bold', halign: 'left' },
      },
    ]);
    for (const raw of g.rows) {
      const c = rowMap.get(raw.id);
      if (!c) continue;
      metaList.push({ kind: 'bar', row: c });
      body.push([
        String(c.srNo),
        c.barMark,
        c.description,
        '',
        String(c.dia),
        String(c.memberCount),
        String(c.barsPerMember),
        String(c.totalBars),
        fmt3(c.cuttingLengthM),
        fmt2(c.totalLengthM),
        ...BBS_DIAMETERS.map((d) => (c.diaWeightsKg[d] > 0 ? fmt2(c.diaWeightsKg[d]) : '')),
      ]);
    }
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'Sr', 'Mark', 'Description', 'Shape Schematic', 'Dia', 'Nos', 'Bars/M',
        'Tot Bars', 'Cut Len (m)', 'Tot Len (m)',
        ...BBS_DIAMETERS.map((d) => `${d}mm`),
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 6.7,
      textColor: INK_DARK,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
      cellPadding: 1.3,
      valign: 'middle',
      minCellHeight: 10.5,
    },
    headStyles: { fillColor: SLATE_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center', minCellHeight: 6.5 },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 11, halign: 'center', fontStyle: 'bold' },
      2: { cellWidth: 42, halign: 'left' },
      3: { cellWidth: 32, halign: 'center' },
      4: { cellWidth: 9, halign: 'center' },
      5: { cellWidth: 9, halign: 'right' },
      6: { cellWidth: 12, halign: 'right' },
      7: { cellWidth: 13, halign: 'right' },
      8: { cellWidth: 16, halign: 'right' },
      9: { cellWidth: 16, halign: 'right' },
      10: { cellWidth: 15.7, halign: 'right' },
      11: { cellWidth: 15.7, halign: 'right' },
      12: { cellWidth: 15.7, halign: 'right' },
      13: { cellWidth: 15.7, halign: 'right' },
      14: { cellWidth: 15.7, halign: 'right' },
      15: { cellWidth: 15.7, halign: 'right' },
      16: { cellWidth: 15.8, halign: 'right' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && metaList[data.row.index]?.kind === 'group') {
        data.cell.styles.minCellHeight = 6;
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        const m = metaList[data.row.index];
        if (m && m.kind === 'bar') {
          drawShapeVectorInCell(doc, m.row, data.cell.x, data.cell.y, data.cell.width, data.cell.height);
        }
      }
    },
  });

  let absY = getLastY(doc, y + 35) + 5;
  if (absY > pageHeight - 75) {
    doc.addPage();
    absY = margin;
  }

  doc.setFillColor(...NAVY);
  doc.rect(margin, absY, contentW, 6.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text('DIAMETER-WISE STEEL SUMMARY ABSTRACT', margin + 2.5, absY + 4.3);

  const absRows: RowInput[] = computed.diaSummaries.map((d) => [
    `${d.dia} mm`,
    formatINR(d.totalLengthM),
    fmt3(d.unitWeightKgPerM),
    formatINR(d.totalWeightKg),
    fmt3(d.totalWeightMt),
    fmt3(d.wastageMt),
    fmt3(d.netBillableMt),
    formatINR(d.ratePerMt),
    formatINR(d.totalAmount),
  ]);

  absRows.push([
    { content: 'Grand Total', styles: { halign: 'center', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
    { content: formatINR(computed.grandTotalLengthM), styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
    { content: '-', styles: { halign: 'center', fillColor: MINT } },
    { content: formatINR(computed.grandTotalWeightKg), styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
    { content: fmt3(computed.grandTotalWeightMt), styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
    { content: fmt3(computed.grandWastageMt), styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
    { content: fmt3(computed.grandNetBillableMt), styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
    { content: '-', styles: { halign: 'center', fillColor: MINT } },
    { content: `Rs. ${formatINR(computed.grandTotalAmount)}`, styles: { halign: 'right', fontStyle: 'bold', fillColor: MINT, textColor: DEEP_GREEN } },
  ]);

  autoTable(doc, {
    startY: absY + 6.2,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'Dia (mm)', 'Total Len (m)', 'Unit Wt (kg/m)', 'Weight (kg)', 'Weight (MT)',
        `Wastage ${bbs.settings.wastagePercent}% (MT)`, 'Net Billable (MT)', 'Rate (Rs./MT)', 'Amount (Rs.)',
      ],
    ],
    body: absRows,
    styles: {
      font: 'helvetica',
      fontSize: 7.3,
      textColor: INK_DARK,
      lineColor: BORDER_GRAY,
      lineWidth: 0.2,
      cellPadding: 1.5,
      halign: 'right',
    },
    headStyles: { fillColor: SLATE_NAVY, textColor: [255, 255, 255], fontStyle: 'bold', halign: 'center' },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold' },
      6: { fontStyle: 'bold' },
    },
  });

  drawProSignatures(doc, settings, getLastY(doc, absY + 45), margin);
}

// ============================================================================
// PUBLIC EXECUTIVE PRO PDF DOWNLOADER
// ============================================================================
export function downloadProExecutivePdf(params: {
  scope: ProPdfScope;
  activeTab: PreviewTab;
  settings: ProjectSettings;
  summary: BillingSummary;
  showZeroQtyItems: boolean;
  includeBbs: boolean;
  bbs: BbsDocument;
  computedBbs: ComputedBbsResult;
}): void {
  const {
    scope,
    activeTab,
    settings,
    summary,
    showZeroQtyItems,
    includeBbs,
    bbs,
    computedBbs,
  } = params;

  const isSingleTaxInvoice = scope === 'current' && activeTab === 'Tax Invoice';
  const doc = new jsPDF({
    orientation: isSingleTaxInvoice ? 'portrait' : 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const margin = 10;

  if (scope === 'full') {
    renderProTaxInvoiceSection(doc, settings, summary, showZeroQtyItems, margin);
    doc.addPage('a4', 'landscape');
    renderProAbstractSection(doc, settings, summary, margin);
    doc.addPage('a4', 'landscape');
    renderProCumulativeSection(doc, settings, summary, margin);
    doc.addPage('a4', 'landscape');
    renderProMeasurementSection(doc, settings, summary, margin);
    if (includeBbs) {
      doc.addPage('a4', 'landscape');
      renderProBbsSection(doc, settings, bbs, computedBbs, margin);
    }
  } else {
    switch (activeTab) {
      case 'Tax Invoice':
        renderProTaxInvoiceSection(doc, settings, summary, showZeroQtyItems, margin);
        break;
      case 'Abstract':
        renderProAbstractSection(doc, settings, summary, margin);
        break;
      case 'CUMULATIVE':
        renderProCumulativeSection(doc, settings, summary, margin);
        break;
      case 'MEASUREMENT SHEET':
        renderProMeasurementSection(doc, settings, summary, margin);
        break;
      case 'BBS SHEET':
        renderProBbsSection(doc, settings, bbs, computedBbs, margin);
        break;
    }
  }

  // Subtle corporate footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    doc.setDrawColor(...BORDER_GRAY);
    doc.setLineWidth(0.2);
    doc.line(margin, ph - 9, pw - margin, ph - 9);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...INK_MUTED);
    doc.text(
      `${settings.contractorName}  |  WO No: ${settings.woNo}  |  ${settings.raBillNo}  |  ${settings.projectName}`,
      margin,
      ph - 5.2
    );
    doc.text(`Page ${p} of ${totalPages}`, pw - margin, ph - 5.2, { align: 'right' });
  }

  const safeProj = sanitize(settings.projectName, 'Project');
  const safeBill = sanitize(settings.raBillNo, 'RA01');
  const suffix =
    scope === 'full'
      ? 'Full_Billing_Pack_Pro'
      : `${sanitize(activeTab, 'Sheet')}_Pro`;
  savePdfDocument(doc, `${safeProj}_${safeBill}_${suffix}.pdf`);
}
