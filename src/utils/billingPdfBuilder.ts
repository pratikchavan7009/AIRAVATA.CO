import { jsPDF } from 'jspdf';
import autoTable, { type RowInput } from 'jspdf-autotable';
import type { BillingSummary, ProjectSettings } from '../types/billing.ts';
import { formatDateIN, formatINR, numberToIndianWords } from './indianWords.ts';
import {
  calculateDeductionBreakdown,
  getDeductionConfig,
} from './billingCalculator.ts';
import { savePdfDocument } from './fileDownload.ts';

function sanitizeFilePart(value: string, fallback: string): string {
  const cleaned = (value || fallback)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function createA4LandscapeDoc(): jsPDF {
  return new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });
}

function drawStandardHeaderBlock(
  doc: jsPDF,
  title: string,
  settings: ProjectSettings,
  margin: number
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - margin * 2;
  let y = margin;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.setFillColor(240, 240, 240);
  doc.rect(margin, y, contentWidth, 7.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);
  doc.text(title, pageWidth / 2, y + 5.1, { align: 'center' });
  y += 7.5;

  const halfW = contentWidth / 2;
  const metaH = 16;
  doc.rect(margin, y, halfW, metaH);
  doc.rect(margin + halfW, y, halfW, metaH);

  doc.setFontSize(7.5);
  const leftMeta: Array<[string, string]> = [
    ['Company:', settings.buyerName],
    ['Contractor:', settings.contractorName],
    ['Work:', settings.workDescription],
  ];
  const rightMeta: Array<[string, string]> = [
    ['WO No / Project:', `${settings.woNo}  |  ${settings.projectName}`],
    ['RA Bill / Date:', `${settings.raBillNo}  |  ${formatDateIN(settings.invoiceDate)}`],
    ['Payment Terms:', settings.paymentTerms || '30 Days'],
  ];

  leftMeta.forEach(([lbl, val], idx) => {
    const ry = y + 4.4 + idx * 4.8;
    doc.setFont('helvetica', 'bold');
    doc.text(lbl, margin + 2, ry);
    doc.setFont('helvetica', 'normal');
    doc.text(doc.splitTextToSize(val || '-', halfW - 24)[0] || '-', margin + 21, ry);
  });

  rightMeta.forEach(([lbl, val], idx) => {
    const ry = y + 4.4 + idx * 4.8;
    doc.setFont('helvetica', 'bold');
    doc.text(lbl, margin + halfW + 2, ry);
    doc.setFont('helvetica', 'normal');
    doc.text(
      doc.splitTextToSize(val || '-', halfW - 28)[0] || '-',
      margin + halfW + 25,
      ry
    );
  });

  return y + metaH + 3.5;
}

function drawFourSignatures(doc: jsPDF, afterY: number, margin: number): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - margin * 2;
  let sigY = afterY + 8;

  if (sigY + 22 > pageHeight - 12) {
    doc.addPage();
    sigY = margin + 4;
  }

  const roles = ['Prepared By', 'Billing Engineer', 'Checked By', 'Client Approved'];
  const gap = 5;
  const boxW = (contentWidth - gap * 3) / 4;
  const boxH = 20;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);

  roles.forEach((role, idx) => {
    const bx = margin + idx * (boxW + gap);
    doc.rect(bx, sigY, boxW, boxH);
    doc.line(bx + 4, sigY + boxH - 5.5, bx + boxW - 4, sigY + boxH - 5.5);
    doc.text(role, bx + boxW / 2, sigY + boxH - 2, { align: 'center' });
  });
}

function stampPageFooters(doc: jsPDF, settings: ProjectSettings, sheetLabel: string, margin: number): void {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const totalPages = doc.getNumberOfPages();

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(80, 80, 80);
    doc.text(
      `Airavata Billing Agent  |  ${sheetLabel}  |  ${settings.projectName}  |  ${settings.raBillNo}`,
      margin,
      pageHeight - 5.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 5.5, {
      align: 'right',
    });
  }
}

function getLastTableY(doc: jsPDF, fallback: number): number {
  return (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? fallback;
}

export function downloadMeasurementSheetPdf(
  settings: ProjectSettings,
  summary: BillingSummary
): void {
  const doc = createA4LandscapeDoc();
  const margin = 10;
  const startY = drawStandardHeaderBlock(doc, 'MEASUREMENT SHEET', settings, margin);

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
        content: item.isBbsLinked
          ? `Total Executed Steel Qty (${item.unit})`
          : 'Total Executed Qty',
        colSpan: 8,
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] },
      },
      {
        content: fmtQty(item.totalExecutedQty),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] },
      },
      {
        content: '',
        colSpan: 2,
        styles: { fillColor: [242, 242, 242] },
      },
    ]);

    if (!item.isBbsLinked && item.extraPercent && item.extraPercent > 0) {
      body.push([
        {
          content: `Add Extra @ ${item.extraPercent}%`,
          colSpan: 8,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [246, 246, 246] },
        },
        {
          content: formatINR(item.adjustedExecutedQty),
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [246, 246, 246] },
        },
        {
          content: '',
          colSpan: 2,
          styles: { fillColor: [246, 246, 246] },
        },
      ]);
    }

    body.push([
      {
        content: item.isBbsLinked
          ? `Net Current Bill Qty (${item.unit})`
          : 'Net Current Bill Qty',
        colSpan: 8,
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] },
      },
      {
        content: fmtQty(item.currentQty),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] },
      },
      {
        content: fmtQty(item.previousQty),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] },
      },
      {
        content: fmtQty(item.currentQty),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] },
      },
    ]);
  }

  autoTable(doc, {
    startY,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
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
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.2,
      cellPadding: 1.5,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [235, 235, 235],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 13, halign: 'center' },
      1: { cellWidth: 68, halign: 'left' },
      2: { cellWidth: 44, halign: 'left' },
      3: { cellWidth: 22, halign: 'center' },
      4: { cellWidth: 13, halign: 'center' },
      5: { cellWidth: 18, halign: 'right' },
      6: { cellWidth: 20, halign: 'right' },
      7: { cellWidth: 17, halign: 'right' },
      8: { cellWidth: 20, halign: 'right' },
      9: { cellWidth: 21, halign: 'right' },
      10: { cellWidth: 21, halign: 'right' },
    },
  });

  drawFourSignatures(doc, getLastTableY(doc, startY + 30), margin);
  stampPageFooters(doc, settings, 'MEASUREMENT SHEET', margin);

  const file = `${sanitizeFilePart(settings.projectName, 'Project')}_Measurement_Sheet_${sanitizeFilePart(
    settings.raBillNo,
    'RA01'
  )}_A4.pdf`;
  savePdfDocument(doc, file);
}

export function downloadCumulativePdf(
  settings: ProjectSettings,
  summary: BillingSummary
): void {
  const doc = createA4LandscapeDoc();
  const margin = 10;
  const startY = drawStandardHeaderBlock(
    doc,
    'CUMULATIVE BILLING STATEMENT',
    settings,
    margin
  );

  const body: RowInput[] = summary.items.map((item) => [
    item.srNo,
    item.description,
    item.unit,
    formatINR(item.woQty),
    formatINR(item.rate),
    formatINR(item.woAmount),
    formatINR(item.previousQty),
    formatINR(item.previousAmount),
    formatINR(item.currentQty),
    formatINR(item.currentAmount),
    formatINR(item.cumulativeQty),
    formatINR(item.cumulativeAmount),
    item.remarks || '',
  ]);

  body.push(
    [
      { content: 'Subtotal', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: formatINR(summary.woSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', styles: { fillColor: [242, 242, 242] } },
      { content: formatINR(summary.prevSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', styles: { fillColor: [242, 242, 242] } },
      { content: formatINR(summary.currSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', styles: { fillColor: [242, 242, 242] } },
      { content: formatINR(summary.cumlSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', styles: { fillColor: [242, 242, 242] } },
    ],
    [
      { content: `Add CGST @ ${settings.cgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.woCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.prevCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.currCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.cumlCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
    ],
    [
      { content: `Add SGST @ ${settings.sgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.woSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.prevSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.currSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.cumlSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
    ],
    [
      {
        content: 'Total Amount (Incl. GST)',
        colSpan: 5,
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: formatINR(summary.woTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: '',
        styles: {
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: formatINR(summary.prevTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: '',
        styles: {
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: formatINR(summary.currTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: '',
        styles: {
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: formatINR(summary.cumlTotal),
        styles: {
          halign: 'right',
          fontStyle: 'bold',
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
      {
        content: '',
        styles: {
          fillColor: summary.deductionsEnabled ? [232, 238, 247] : [232, 243, 236],
        },
      },
    ]
  );

  if (summary.retentionEnabled || summary.tdsEnabled) {
    if (summary.retentionEnabled) {
      body.push([
        {
          content: `Less: Retention Money @ ${summary.retentionPercent}%`,
          colSpan: 5,
          styles: { halign: 'right', fillColor: [255, 251, 235], textColor: [120, 53, 15] },
        },
        { content: '', styles: { fillColor: [255, 251, 235] } },
        { content: '', styles: { fillColor: [255, 251, 235] } },
        {
          content: `- ${formatINR(summary.prevRetention)}`,
          styles: { halign: 'right', fillColor: [255, 251, 235], textColor: [120, 53, 15] },
        },
        { content: '', styles: { fillColor: [255, 251, 235] } },
        {
          content: `- ${formatINR(summary.currRetention)}`,
          styles: { halign: 'right', fillColor: [255, 251, 235], textColor: [120, 53, 15] },
        },
        { content: '', styles: { fillColor: [255, 251, 235] } },
        {
          content: `- ${formatINR(summary.cumlRetention)}`,
          styles: { halign: 'right', fillColor: [255, 251, 235], textColor: [120, 53, 15] },
        },
        {
          content: summary.retentionBase === 'GROSS' ? 'On Gross' : 'On Basic',
          styles: { fillColor: [255, 251, 235], textColor: [120, 53, 15] },
        },
      ]);
    }
    if (summary.tdsEnabled) {
      body.push([
        {
          content: `Less: TDS @ ${summary.tdsPercent}% (u/s 393(1) / 194C)`,
          colSpan: 5,
          styles: { halign: 'right', fillColor: [255, 241, 242], textColor: [136, 19, 55] },
        },
        { content: '', styles: { fillColor: [255, 241, 242] } },
        { content: '', styles: { fillColor: [255, 241, 242] } },
        {
          content: `- ${formatINR(summary.prevTds)}`,
          styles: { halign: 'right', fillColor: [255, 241, 242], textColor: [136, 19, 55] },
        },
        { content: '', styles: { fillColor: [255, 241, 242] } },
        {
          content: `- ${formatINR(summary.currTds)}`,
          styles: { halign: 'right', fillColor: [255, 241, 242], textColor: [136, 19, 55] },
        },
        { content: '', styles: { fillColor: [255, 241, 242] } },
        {
          content: `- ${formatINR(summary.cumlTds)}`,
          styles: { halign: 'right', fillColor: [255, 241, 242], textColor: [136, 19, 55] },
        },
        {
          content: 'On Basic',
          styles: { fillColor: [255, 241, 242], textColor: [136, 19, 55] },
        },
      ]);
    }
    body.push([
      {
        content: 'Net Payable Amount (After Deductions)',
        colSpan: 5,
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 243, 236], textColor: [6, 95, 70] },
      },
      { content: '', styles: { fillColor: [232, 243, 236] } },
      { content: '', styles: { fillColor: [232, 243, 236] } },
      {
        content: formatINR(summary.prevNetPayable),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 243, 236], textColor: [6, 95, 70] },
      },
      { content: '', styles: { fillColor: [232, 243, 236] } },
      {
        content: formatINR(summary.currNetPayable),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 243, 236], textColor: [6, 95, 70] },
      },
      { content: '', styles: { fillColor: [232, 243, 236] } },
      {
        content: formatINR(summary.cumlNetPayable),
        styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 243, 236], textColor: [6, 95, 70] },
      },
      { content: '', styles: { fillColor: [232, 243, 236] } },
    ]);
  }

  autoTable(doc, {
    startY,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        { content: 'SR.NO.', rowSpan: 2 },
        { content: 'ITEM DESCRIPTION', rowSpan: 2 },
        { content: 'UOM', rowSpan: 2 },
        { content: 'WO VALUE', colSpan: 3 },
        { content: 'PREVIOUS CERTIFIED', colSpan: 2 },
        { content: 'THIS BILL CERTIFIED', colSpan: 2 },
        { content: 'CUMULATIVE WORKDONE', colSpan: 2 },
        { content: 'REMARKS', rowSpan: 2 },
      ],
      [
        'Qty',
        'Rate',
        'Amount',
        'Prev Qty',
        'Prev Amt',
        'Curr Qty',
        'Curr Amt',
        'Cuml Qty',
        'Cuml Amt',
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 6.8,
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.2,
      cellPadding: 1.4,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [235, 235, 235],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center' },
      1: { cellWidth: 58, halign: 'left' },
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

  drawFourSignatures(doc, getLastTableY(doc, startY + 30), margin);
  stampPageFooters(doc, settings, 'CUMULATIVE STATEMENT', margin);

  const file = `${sanitizeFilePart(settings.projectName, 'Project')}_Cumulative_${sanitizeFilePart(
    settings.raBillNo,
    'RA01'
  )}_A4.pdf`;
  savePdfDocument(doc, file);
}

export function downloadAbstractPdf(
  settings: ProjectSettings,
  summary: BillingSummary
): void {
  const doc = createA4LandscapeDoc();
  const margin = 10;
  const startY = drawStandardHeaderBlock(doc, 'ABSTRACT OF BILL', settings, margin);

  const body: RowInput[] = summary.items.map((item) => [
    item.srNo,
    item.description,
    item.unit,
    formatINR(item.woQty),
    formatINR(item.rate),
    formatINR(item.woAmount),
    formatINR(item.previousQty),
    formatINR(item.currentQty),
    formatINR(item.cumulativeQty),
    formatINR(item.previousAmount),
    formatINR(item.currentAmount),
    formatINR(item.cumulativeAmount),
    item.remarks || '',
  ]);

  body.push(
    [
      { content: 'TOTAL OF AMOUNT', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: formatINR(summary.woSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', colSpan: 3, styles: { fillColor: [242, 242, 242] } },
      { content: formatINR(summary.prevSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: formatINR(summary.currSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: formatINR(summary.cumlSubtotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', styles: { fillColor: [242, 242, 242] } },
    ],
    [
      { content: `CGST ${settings.cgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.woCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', colSpan: 3, styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.prevCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.currCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.cumlCgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
    ],
    [
      { content: `SGST ${settings.sgstPercent}%`, colSpan: 5, styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.woSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', colSpan: 3, styles: { fillColor: [248, 248, 248] } },
      { content: formatINR(summary.prevSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.currSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: formatINR(summary.cumlSgst), styles: { halign: 'right', fillColor: [248, 248, 248] } },
      { content: '', styles: { fillColor: [248, 248, 248] } },
    ],
    [
      { content: 'TOTAL AMOUNT', colSpan: 5, styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] } },
      { content: formatINR(summary.woTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] } },
      { content: '', colSpan: 3, styles: { fillColor: [232, 238, 247] } },
      { content: formatINR(summary.prevTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] } },
      { content: formatINR(summary.currTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] } },
      { content: formatINR(summary.cumlTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 238, 247] } },
      { content: '', styles: { fillColor: [232, 238, 247] } },
    ],
    [
      { content: 'NET PAYABLE AMOUNT (THIS BILL)', colSpan: 10, styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 243, 236] } },
      { content: `Rs. ${formatINR(summary.currTotal)}`, styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 243, 236] } },
      { content: '', colSpan: 2, styles: { fillColor: [232, 243, 236] } },
    ]
  );

  autoTable(doc, {
    startY,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'SR.NO.',
        'ITEM DESCRIPTION',
        'UOM',
        'WO QTY',
        'RATE',
        'WO AMOUNT',
        'PREV QTY',
        'CURR QTY',
        'CUML QTY',
        'PREV AMT',
        'CURR AMT',
        'CUML AMT',
        'REMARKS',
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 6.8,
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.2,
      cellPadding: 1.4,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [235, 235, 235],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center' },
      1: { cellWidth: 58, halign: 'left' },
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

  drawFourSignatures(doc, getLastTableY(doc, startY + 30), margin);
  stampPageFooters(doc, settings, 'ABSTRACT OF BILL', margin);

  const file = `${sanitizeFilePart(settings.projectName, 'Project')}_Abstract_${sanitizeFilePart(
    settings.raBillNo,
    'RA01'
  )}_A4.pdf`;
  savePdfDocument(doc, file);
}

export function downloadTaxInvoicePdf(
  settings: ProjectSettings,
  summary: BillingSummary,
  showZeroQtyItems: boolean
): void {
  const doc = createA4LandscapeDoc();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const contentWidth = pageWidth - margin * 2;

  const cgstDec = (Number(settings.cgstPercent) || 0) / 100;
  const sgstDec = (Number(settings.sgstPercent) || 0) / 100;

  const invoiceItems = summary.items.filter(
    (item) => showZeroQtyItems || item.currentQty > 0
  );

  const taxableTotal = invoiceItems.reduce(
    (sum, item) => sum + item.currentQty * item.rate,
    0
  );
  const cgstTotal = taxableTotal * cgstDec;
  const sgstTotal = taxableTotal * sgstDec;
  const grandTotal = taxableTotal + cgstTotal + sgstTotal;

  // --- TAX INVOICE Title Banner & Party/Invoice Metadata Block ---
  let y = margin;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.setFillColor(240, 240, 240);
  doc.rect(margin, y, contentWidth, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(0, 0, 0);
  doc.text('TAX INVOICE', pageWidth / 2, y + 5.5, { align: 'center' });
  y += 8;

  const halfW = contentWidth / 2;
  const topBoxH = 18;
  const botBoxH = 19;
  const totalMetaH = topBoxH + botBoxH;

  // Left top: Contractor
  doc.rect(margin, y, halfW, topBoxH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(settings.contractorName || '-', margin + 2.5, y + 4.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  const cAddrLines = doc.splitTextToSize(settings.contractorAddress || '', halfW - 5);
  doc.text(cAddrLines.slice(0, 2), margin + 2.5, y + 8.5);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `GSTIN: ${settings.contractorGstin}   |   PAN: ${settings.contractorPan}`,
    margin + 2.5,
    y + 15.8
  );

  // Left bottom: Buyer (Bill To)
  doc.rect(margin, y + topBoxH, halfW, botBoxH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.text('Buyer (Bill To):', margin + 2.5, y + topBoxH + 3.8);
  doc.setFontSize(8);
  doc.text(settings.buyerName || '-', margin + 2.5, y + topBoxH + 7.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  const bAddrLines = doc.splitTextToSize(settings.buyerAddress || '', halfW - 5);
  doc.text(bAddrLines.slice(0, 2), margin + 2.5, y + topBoxH + 11);
  doc.setFont('helvetica', 'bold');
  doc.text(
    `State: ${settings.buyerState} (Code: ${settings.buyerStateCode})   |   GSTIN: ${settings.buyerGstin}`,
    margin + 2.5,
    y + topBoxH + 17
  );

  // Right side: Invoice metadata rows
  doc.rect(margin + halfW, y, halfW, totalMetaH);
  const invMeta: Array<[string, string]> = [
    ['Invoice No:', settings.invoiceNo],
    ['Invoice Date:', formatDateIN(settings.invoiceDate)],
    ['RA Bill No / Terms:', `${settings.raBillNo} (${settings.paymentTerms})`],
    ['WO No:', settings.woNo],
    ['Plant / Project:', `${settings.plantName} / ${settings.projectName}`],
    ['Work Description:', settings.workDescription],
  ];

  const rowH = totalMetaH / invMeta.length;
  invMeta.forEach(([lbl, val], idx) => {
    const ry = y + idx * rowH;
    if (idx > 0) {
      doc.setLineWidth(0.15);
      doc.line(margin + halfW, ry, margin + contentWidth, ry);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.text(lbl, margin + halfW + 2.5, ry + 4.3);
    doc.setFont('helvetica', 'normal');
    doc.text(
      doc.splitTextToSize(val || '-', halfW - 35)[0] || '-',
      margin + halfW + 33,
      ry + 4.3
    );
  });

  const tableStartY = y + totalMetaH + 3.5;

  const body: RowInput[] =
    invoiceItems.length === 0
      ? [
          [
            {
              content: 'No billable items with Current Qty > 0.',
              colSpan: 12,
              styles: { halign: 'center', fontStyle: 'italic' },
            },
          ],
        ]
      : invoiceItems.map((item, idx) => {
          const taxable = item.currentQty * item.rate;
          const cgst = taxable * cgstDec;
          const sgst = taxable * sgstDec;
          return [
            String(idx + 1),
            item.description,
            item.sacCode || settings.defaultSacCode,
            item.unit,
            formatINR(item.currentQty),
            formatINR(item.rate),
            formatINR(taxable),
            formatINR(taxable),
            `${settings.cgstPercent}%`,
            formatINR(cgst),
            `${settings.sgstPercent}%`,
            formatINR(sgst),
          ];
        });

  body.push(
    [
      { content: 'Total', colSpan: 6, styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: formatINR(taxableTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: formatINR(taxableTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', styles: { fillColor: [242, 242, 242] } },
      { content: formatINR(cgstTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
      { content: '', styles: { fillColor: [242, 242, 242] } },
      { content: formatINR(sgstTotal), styles: { halign: 'right', fontStyle: 'bold', fillColor: [242, 242, 242] } },
    ],
    [
      { content: 'Total Invoice Value (In Figure)', colSpan: 9, styles: { halign: 'right', fontStyle: 'bold', fillColor: [232, 243, 236] } },
      { content: `Rs. ${formatINR(grandTotal)}`, colSpan: 3, styles: { halign: 'right', fontStyle: 'bold', fontSize: 8.5, fillColor: [232, 243, 236] } },
    ],
    [
      { content: 'Total Invoice Value (In Words)', colSpan: 3, styles: { halign: 'left', fontStyle: 'bold', fillColor: [248, 248, 248] } },
      { content: numberToIndianWords(grandTotal), colSpan: 9, styles: { halign: 'left', fontStyle: 'bold', fillColor: [248, 248, 248] } },
    ]
  );

  autoTable(doc, {
    startY: tableStartY,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'Sr.No.',
        'Description of Service / Goods',
        'SAC/HSN',
        'UOM',
        'Qty',
        'Rate (Rs.)',
        'Total Value',
        'Taxable Value',
        'CGST %',
        'CGST Amt',
        'SGST %',
        'SGST Amt',
      ],
    ],
    body,
    styles: {
      font: 'helvetica',
      fontSize: 7.2,
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.2,
      cellPadding: 1.6,
      valign: 'middle',
    },
    headStyles: {
      fillColor: [235, 235, 235],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 11, halign: 'center' },
      1: { cellWidth: 72, halign: 'left' },
      2: { cellWidth: 17, halign: 'center' },
      3: { cellWidth: 13, halign: 'center' },
      4: { cellWidth: 18, halign: 'right' },
      5: { cellWidth: 20, halign: 'right' },
      6: { cellWidth: 25, halign: 'right' },
      7: { cellWidth: 25, halign: 'right' },
      8: { cellWidth: 14, halign: 'center' },
      9: { cellWidth: 24, halign: 'right' },
      10: { cellWidth: 14, halign: 'center' },
      11: { cellWidth: 24, halign: 'right' },
    },
  });

  // Deductions & Net Payable block (only when toggle is ON, kept together without clipping)
  const dedCfg = getDeductionConfig(settings);
  let afterContentY = getLastTableY(doc, tableStartY + 35);

  if (dedCfg.enableRetention || dedCfg.enableTds) {
    const invDed = calculateDeductionBreakdown(taxableTotal, grandTotal, dedCfg);
    let dedStartY = afterContentY + 3.5;
    const estHeight =
      22 + (dedCfg.enableRetention ? 7 : 0) + (dedCfg.enableTds ? 7 : 0);
    if (dedStartY + estHeight > pageHeight - 14) {
      doc.addPage();
      dedStartY = margin + 4;
    }

    const dedBody: RowInput[] = [
      [
        {
          content: 'DEDUCTIONS & NET PAYABLE',
          colSpan: 2,
          styles: {
            halign: 'left',
            fontStyle: 'bold',
            fillColor: [235, 235, 235],
            textColor: [0, 0, 0],
          },
        },
      ],
    ];

    if (dedCfg.enableRetention) {
      dedBody.push([
        {
          content: `Less: Retention Money @ ${dedCfg.retentionPercent}% (${
            dedCfg.retentionBase === 'GROSS'
              ? 'on Gross Incl. GST'
              : 'on Basic Excl. GST'
          })`,
          styles: { halign: 'right', fillColor: [255, 251, 235], textColor: [120, 53, 15] },
        },
        {
          content: `- Rs. ${formatINR(invDed.retentionAmount)}`,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [255, 251, 235], textColor: [120, 53, 15] },
        },
      ]);
    }

    if (dedCfg.enableTds) {
      dedBody.push([
        {
          content: `Less: TDS @ ${dedCfg.tdsPercent}% (u/s 393(1) / 194C)`,
          styles: { halign: 'right', fillColor: [255, 241, 242], textColor: [136, 19, 55] },
        },
        {
          content: `- Rs. ${formatINR(invDed.tdsAmount)}`,
          styles: { halign: 'right', fontStyle: 'bold', fillColor: [255, 241, 242], textColor: [136, 19, 55] },
        },
      ]);
    }

    dedBody.push(
      [
        {
          content: 'Net Payable Amount (After Deductions)',
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 8.2, fillColor: [232, 243, 236], textColor: [6, 95, 70] },
        },
        {
          content: `Rs. ${formatINR(invDed.netPayableAfterDeductions)}`,
          styles: { halign: 'right', fontStyle: 'bold', fontSize: 8.5, fillColor: [232, 243, 236], textColor: [6, 95, 70] },
        },
      ],
      [
        {
          content: `Net Payable Amount (In Words):  ${numberToIndianWords(
            invDed.netPayableAfterDeductions
          )}`,
          colSpan: 2,
          styles: { halign: 'left', fontStyle: 'bold', fillColor: [248, 248, 248], textColor: [0, 0, 0] },
        },
      ]
    );

    autoTable(doc, {
      startY: dedStartY,
      margin: { left: margin, right: margin, bottom: 14 },
      theme: 'grid',
      pageBreak: 'avoid',
      body: dedBody,
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        textColor: [0, 0, 0],
        lineColor: [30, 30, 30],
        lineWidth: 0.2,
        cellPadding: 1.8,
        valign: 'middle',
      },
      columnStyles: {
        0: { cellWidth: contentWidth - 62 },
        1: { cellWidth: 62 },
      },
    });
    afterContentY = getLastTableY(doc, dedStartY + estHeight);
  }

  // Authorised Signatory box on bottom-right
  let sigY = afterContentY + 7;
  if (sigY + 24 > pageHeight - 12) {
    doc.addPage();
    sigY = margin + 4;
  }

  const sigW = 68;
  const sigH = 22;
  const sigX = pageWidth - margin - sigW;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.rect(sigX, sigY, sigW, sigH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(settings.signatory || 'For Contractor', sigX + sigW / 2, sigY + 4.8, {
    align: 'center',
  });
  doc.line(sigX + 6, sigY + sigH - 5.5, sigX + sigW - 6, sigY + sigH - 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text('Authorised Signatory', sigX + sigW / 2, sigY + sigH - 2, {
    align: 'center',
  });

  stampPageFooters(doc, settings, `TAX INVOICE (${settings.invoiceNo})`, margin);

  const file = `${sanitizeFilePart(settings.projectName, 'Project')}_Tax_Invoice_${sanitizeFilePart(
    settings.invoiceNo,
    'INV'
  )}_A4.pdf`;
  savePdfDocument(doc, file);
}
