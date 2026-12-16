import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BBS_DIAMETERS,
  type BbsDocument,
  type BbsVarKey,
  type ComputedBbsResult,
  type ComputedBbsRow,
} from '../types/bbs.ts';
import type { ProjectSettings } from '../types/billing.ts';
import { formatDateIN, formatINR } from './indianWords.ts';
import { savePdfDocument } from './fileDownload.ts';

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

/**
 * Draw crisp vector rebar schematic directly inside a jsPDF table cell.
 * Uses strict black-on-white engineering strokes and live dimension labels.
 */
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
  doc.setDrawColor(15, 23, 42);
  doc.setTextColor(15, 23, 42);
  doc.setLineWidth(0.45);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.5);

  const padX = 2.5;
  const padY = 2.2;
  const ix = x + padX;
  const iy = y + padY;
  const iw = Math.max(8, w - padX * 2);
  const ih = Math.max(5, h - padY * 2);
  const cx = ix + iw / 2;
  const cy = iy + ih / 2;

  switch (shapeNo) {
    case 1: {
      // Straight Bar: ---- A ----
      doc.line(ix + 1, cy + 0.8, ix + iw - 1, cy + 0.8);
      const a = dimLabel(dims.A);
      if (a) doc.text(a, cx, cy - 0.8, { align: 'center' });
      break;
    }

    case 2: {
      // L-Bend: vertical B on left, horizontal A along bottom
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
      // U-Bar: vertical B on left, horizontal A on bottom, vertical C on right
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

    case 4: {
      // Closed Rectangular Stirrup with 135° hooks at top-left corner
      const rx = ix + 4.5;
      const ry = iy + 1.5;
      const rw = iw - 9;
      const rh = ih - 3.6;
      doc.rect(rx, ry, rw, rh);
      // 135° hooks inside top-left
      doc.line(rx, ry, rx + 2.2, ry + 2.2);
      doc.line(rx + 1.1, ry, rx + 3.0, ry + 1.9);
      const a = dimLabel(dims.A);
      const b = dimLabel(dims.B);
      if (a) doc.text(a, rx + rw / 2, ry + rh + 2, { align: 'center' });
      if (b) doc.text(b, rx + rw + 0.8, ry + rh / 2 + 0.8, { align: 'left' });
      break;
    }

    case 5: {
      // Cranked / Bent-up Bar: A -> diag B -> C -> diag D -> E
      const yBot = iy + ih - 2.3;
      const yTop = iy + 2.0;
      const x0 = ix + 0.8;
      const x1 = ix + iw * 0.22;
      const x2 = ix + iw * 0.36;
      const x3 = ix + iw * 0.64;
      const x4 = ix + iw * 0.78;
      const x5 = ix + iw - 0.8;
      doc.line(x0, yBot, x1, yBot);
      doc.line(x1, yBot, x2, yTop);
      doc.line(x2, yTop, x3, yTop);
      doc.line(x3, yTop, x4, yBot);
      doc.line(x4, yBot, x5, yBot);
      const a = dimLabel(dims.A);
      const c = dimLabel(dims.C);
      const e = dimLabel(dims.E);
      if (a) doc.text(a, (x0 + x1) / 2, yBot + 1.9, { align: 'center' });
      if (c) doc.text(c, cx, yTop - 0.7, { align: 'center' });
      if (e) doc.text(e, (x4 + x5) / 2, yBot + 1.9, { align: 'center' });
      break;
    }

    case 6: {
      // Chair Bar: feet D/E, legs B/C, top A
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
      if (a) doc.text(a, cx, yTop - 0.7, { align: 'center' });
      if (b) doc.text(b, x1 - 0.8, (yTop + yBot) / 2 + 0.8, { align: 'right' });
      break;
    }

    case 7: {
      // Helical / Spiral Link: 3 compact waves
      const yTop = iy + 1.8;
      const yBot = iy + ih - 2.4;
      const xStart = ix + 2;
      const step = (iw - 4) / 6;
      for (let i = 0; i < 6; i++) {
        const sx = xStart + i * step;
        const ex = sx + step;
        const sy = i % 2 === 0 ? yBot : yTop;
        const ey = i % 2 === 0 ? yTop : yBot;
        doc.line(sx, sy, ex, ey);
      }
      const n = dimLabel(dims.N);
      const a = dimLabel(dims.A);
      const label = [a ? `D${a}` : '', n ? `${n}T` : ''].filter(Boolean).join(' · ');
      if (label) doc.text(label, cx, yBot + 2, { align: 'center' });
      break;
    }

    default: {
      // Custom shape: clean labeled box with shape number & active dimensions
      doc.setLineWidth(0.25);
      doc.rect(ix + 1, iy + 0.8, iw - 2, ih - 1.6);
      doc.setFont('helvetica', 'bold');
      doc.text(`#${shapeNo} ${row.shape.name.slice(0, 14)}`, cx, cy - 0.4, {
        align: 'center',
      });
      doc.setFont('helvetica', 'normal');
      const dimParts = row.shape.activeVars
        .map((k) => (dims[k] ? `${k}:${dimLabel(dims[k])}` : ''))
        .filter(Boolean)
        .slice(0, 3)
        .join(' ');
      if (dimParts) doc.text(dimParts, cx, cy + 2.2, { align: 'center' });
      break;
    }
  }

  doc.restoreGraphicsState();
}

export function downloadBbsA4LandscapePdf(
  settings: ProjectSettings,
  bbs: BbsDocument,
  computed: ComputedBbsResult
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 297 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 210 mm
  const margin = 10;
  const contentWidth = pageWidth - margin * 2; // 277 mm

  // --- Header Box (Strict Black-on-White Engineering Title Block) ---
  let y = margin;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);

  // Title banner
  doc.setFillColor(242, 242, 242);
  doc.rect(margin, y, contentWidth, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);
  doc.text('BAR BENDING SCHEDULE (BBS) & STEEL ABSTRACT', pageWidth / 2, y + 5.1, {
    align: 'center',
  });
  y += 7.5;

  // 2-Column metadata block
  const halfW = contentWidth / 2;
  const metaH = 16;
  doc.rect(margin, y, halfW, metaH);
  doc.rect(margin + halfW, y, halfW, metaH);

  doc.setFontSize(7.5);
  const leftMeta: Array<[string, string]> = [
    ['Client:', settings.buyerName],
    ['Contractor:', settings.contractorName],
    ['Work:', settings.workDescription],
  ];
  const rightMeta: Array<[string, string]> = [
    ['Project / Plant:', `${settings.projectName} (${settings.plantName})`],
    ['WO No / RA Bill:', `${settings.woNo}  |  ${settings.raBillNo}`],
    [
      'Date / Standards:',
      `${formatDateIN(settings.invoiceDate)}  |  Wastage: ${
        bbs.settings.wastagePercent
      }%  |  Unit Wt: d^2/${bbs.settings.unitWeightDivisor}`,
    ],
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

  y += metaH + 3;

  // --- Main BBS Table ---
  const rowMap = new Map<string, ComputedBbsRow>();
  for (const r of computed.rows) rowMap.set(r.id, r);

  type TableRowMeta =
    | { kind: 'group'; title: string }
    | { kind: 'bar'; computedRow: ComputedBbsRow };

  const tableRowsMeta: TableRowMeta[] = [];
  const bodyData: Array<Array<string | { content: string; colSpan?: number; styles?: Record<string, unknown> }>> = [];

  for (const g of bbs.memberGroups) {
    tableRowsMeta.push({ kind: 'group', title: g.title });
    bodyData.push([
      {
        content: `${g.title} (${g.memberCount} Nos)`,
        colSpan: 17,
        styles: {
          fillColor: [238, 240, 244],
          fontStyle: 'bold',
          halign: 'left',
          textColor: [0, 0, 0],
        },
      },
    ]);

    for (const rawRow of g.rows) {
      const c = rowMap.get(rawRow.id);
      if (!c) continue;
      tableRowsMeta.push({ kind: 'bar', computedRow: c });
      bodyData.push([
        String(c.srNo),
        c.barMark,
        c.description,
        '', // Drawn via vector in didDrawCell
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
        'Sr',
        'Mark',
        'Description',
        'Shape Schematic',
        'Dia',
        'Nos',
        'Bars/M',
        'Tot Bars',
        'Cut Len (m)',
        'Tot Len (m)',
        ...BBS_DIAMETERS.map((d) => `${d}mm`),
      ],
    ],
    body: bodyData,
    styles: {
      font: 'helvetica',
      fontSize: 6.8,
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.2,
      cellPadding: { top: 1.4, right: 1.2, bottom: 1.4, left: 1.2 },
      valign: 'middle',
      minCellHeight: 10.5,
    },
    headStyles: {
      fillColor: [235, 235, 235],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
      minCellHeight: 6.5,
    },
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
      if (data.section === 'body') {
        const meta = tableRowsMeta[data.row.index];
        if (meta && meta.kind === 'group') {
          data.cell.styles.minCellHeight = 6;
        }
      }
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 3) {
        const meta = tableRowsMeta[data.row.index];
        if (meta && meta.kind === 'bar') {
          drawShapeVectorInCell(
            doc,
            meta.computedRow,
            data.cell.x,
            data.cell.y,
            data.cell.width,
            data.cell.height
          );
        }
      }
    },
  });

  // --- Diameter-Wise Steel Summary Abstract ---
  const afterBbsY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y;
  let absStartY = afterBbsY + 5;

  // If little space left on page, start Abstract cleanly on next page
  if (absStartY > pageHeight - 75) {
    doc.addPage();
    absStartY = margin;
  }

  doc.setFillColor(238, 240, 244);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.25);
  doc.rect(margin, absStartY, contentWidth, 6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(0, 0, 0);
  doc.text('DIAMETER-WISE STEEL SUMMARY ABSTRACT', margin + 2.5, absStartY + 4.2);

  const absRows = computed.diaSummaries.map((d) => [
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
    'Grand Total',
    formatINR(computed.grandTotalLengthM),
    '-',
    formatINR(computed.grandTotalWeightKg),
    fmt3(computed.grandTotalWeightMt),
    fmt3(computed.grandWastageMt),
    fmt3(computed.grandNetBillableMt),
    '-',
    `Rs. ${formatINR(computed.grandTotalAmount)}`,
  ]);

  autoTable(doc, {
    startY: absStartY + 6,
    margin: { left: margin, right: margin, bottom: 14 },
    theme: 'grid',
    head: [
      [
        'Dia (mm)',
        'Total Len (m)',
        'Unit Wt (kg/m)',
        'Weight (kg)',
        'Weight (MT)',
        `Wastage ${bbs.settings.wastagePercent}% (MT)`,
        'Net Billable (MT)',
        'Rate (Rs./MT)',
        'Amount (Rs.)',
      ],
    ],
    body: absRows,
    styles: {
      font: 'helvetica',
      fontSize: 7.5,
      textColor: [0, 0, 0],
      lineColor: [30, 30, 30],
      lineWidth: 0.2,
      cellPadding: 1.5,
      halign: 'right',
    },
    headStyles: {
      fillColor: [242, 242, 242],
      textColor: [0, 0, 0],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { halign: 'center', fontStyle: 'bold' },
      6: { fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === absRows.length - 1) {
        data.cell.styles.fillColor = [235, 235, 235];
        data.cell.styles.fontStyle = 'bold';
      }
    },
  });

  // --- 4 Signature Blocks ---
  const afterAbsY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ??
    absStartY + 48;
  let sigY = afterAbsY + 8;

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

  // --- Footer with Page Numbers on All Pages ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(80, 80, 80);
    doc.text(
      `Airavata Billing Agent  |  ${settings.projectName}  |  ${settings.raBillNo}`,
      margin,
      pageHeight - 5.5
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 5.5, {
      align: 'right',
    });
  }

  const safeProject = (settings.projectName || 'BBS')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const safeBill = (settings.raBillNo || 'RA01')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const filename = `${safeProject}_BBS_${safeBill}_A4.pdf`;

  savePdfDocument(doc, filename);
}
