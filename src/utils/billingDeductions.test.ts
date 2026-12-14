import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { DEFAULT_SETTINGS, INITIAL_BOQ_ITEMS } from '../data/sampleData.ts';
import { INITIAL_BBS_DOCUMENT } from '../data/bbsShapes.ts';
import {
  calculateDeductionBreakdown,
  computeBillingSummary,
  formatDeductionKpiSubline,
  getDeductionConfig,
} from './billingCalculator.ts';
import { buildLinkedBillingWorkbookBuffer } from '../server/excelExporter.ts';
import { buildProLinkedBillingWorkbookBuffer } from './excelProExporter.ts';
import { formatINR, numberToIndianWords } from './indianWords.ts';
import type { ProjectSettings } from '../types/billing.ts';

function approxEqual(actual: number, expected: number, eps = 1e-6) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `Expected ${actual} to be within ${eps} of ${expected}`
  );
}

function getFormula(cell: ExcelJS.Cell): string | undefined {
  const v = cell.value;
  if (v && typeof v === 'object' && 'formula' in v) {
    return String(v.formula);
  }
  return undefined;
}

async function loadWorkbook(buffer: Uint8Array): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  return wb;
}

test('Both OFF (default) yields zero deductions and exact currTotal as netPayable', () => {
  const settings: ProjectSettings = {
    ...DEFAULT_SETTINGS,
    enableRetention: false,
    enableTds: false,
    retentionPercent: 5,
    tdsPercent: 1,
    retentionBase: 'BASIC',
  };

  const summary = computeBillingSummary(INITIAL_BOQ_ITEMS, settings);

  assert.equal(summary.retentionEnabled, false);
  assert.equal(summary.tdsEnabled, false);
  assert.equal(summary.deductionsEnabled, false);
  assert.equal(summary.retentionAmount, 0);
  assert.equal(summary.tdsAmount, 0);
  assert.equal(summary.totalDeductions, 0);
  approxEqual(summary.netPayableAfterDeductions, summary.currTotal);
  assert.equal(formatDeductionKpiSubline(summary, formatINR), '');

  assert.equal(summary.prevRetention, 0);
  assert.equal(summary.prevTds, 0);
  approxEqual(summary.prevNetPayable, summary.prevTotal);

  assert.equal(summary.cumlRetention, 0);
  assert.equal(summary.cumlTds, 0);
  approxEqual(summary.cumlNetPayable, summary.cumlTotal);
});

test('Retention ONLY (BASIC and GROSS) computes retentionAmount while tdsAmount stays 0', () => {
  const basicSettings: ProjectSettings = {
    ...DEFAULT_SETTINGS,
    enableRetention: true,
    enableTds: false,
    retentionPercent: 5,
    tdsPercent: 2,
    retentionBase: 'BASIC',
  };
  const grossSettings: ProjectSettings = {
    ...basicSettings,
    retentionBase: 'GROSS',
  };

  const basicSummary = computeBillingSummary(INITIAL_BOQ_ITEMS, basicSettings);
  assert.equal(basicSummary.retentionEnabled, true);
  assert.equal(basicSummary.tdsEnabled, false);
  assert.equal(basicSummary.deductionsEnabled, true);
  approxEqual(basicSummary.retentionAmount, basicSummary.currSubtotal * 0.05);
  assert.equal(basicSummary.tdsAmount, 0);
  approxEqual(basicSummary.totalDeductions, basicSummary.retentionAmount);
  approxEqual(
    basicSummary.netPayableAfterDeductions,
    basicSummary.currTotal - basicSummary.retentionAmount
  );
  assert.equal(basicSummary.prevTds, 0);
  assert.equal(basicSummary.cumlTds, 0);

  const basicSubline = formatDeductionKpiSubline(basicSummary, formatINR, '₹');
  assert.ok(basicSubline.includes('Ret: -₹'));
  assert.ok(!basicSubline.includes('TDS:'));

  const grossSummary = computeBillingSummary(INITIAL_BOQ_ITEMS, grossSettings);
  approxEqual(grossSummary.retentionAmount, grossSummary.currTotal * 0.05);
  assert.equal(grossSummary.tdsAmount, 0);
  approxEqual(
    grossSummary.netPayableAfterDeductions,
    grossSummary.currTotal - grossSummary.retentionAmount
  );
});

test('TDS ONLY (1% and 2%) computes tdsAmount strictly on Basic while retentionAmount stays 0', () => {
  const tds1Settings: ProjectSettings = {
    ...DEFAULT_SETTINGS,
    enableRetention: false,
    enableTds: true,
    retentionPercent: 5,
    tdsPercent: 1,
    retentionBase: 'GROSS',
  };
  const tds2Settings: ProjectSettings = {
    ...tds1Settings,
    tdsPercent: 2,
  };

  const s1 = computeBillingSummary(INITIAL_BOQ_ITEMS, tds1Settings);
  assert.equal(s1.retentionEnabled, false);
  assert.equal(s1.tdsEnabled, true);
  assert.equal(s1.deductionsEnabled, true);
  assert.equal(s1.retentionAmount, 0);
  assert.equal(s1.prevRetention, 0);
  assert.equal(s1.cumlRetention, 0);
  approxEqual(s1.tdsAmount, s1.currSubtotal * 0.01);
  approxEqual(s1.totalDeductions, s1.tdsAmount);
  approxEqual(s1.netPayableAfterDeductions, s1.currTotal - s1.tdsAmount);

  const subline = formatDeductionKpiSubline(s1, formatINR, '₹');
  assert.ok(subline.includes('TDS: -₹'));
  assert.ok(!subline.includes('Ret:'));

  const s2 = computeBillingSummary(INITIAL_BOQ_ITEMS, tds2Settings);
  assert.equal(s2.retentionAmount, 0);
  approxEqual(s2.tdsAmount, s2.currSubtotal * 0.02);
  approxEqual(s2.netPayableAfterDeductions, s2.currTotal - s2.tdsAmount);
});

test('Both ON (BASIC and GROSS) preserves GST on 100% taxable value and computes both deductions accurately', () => {
  const offSummary = computeBillingSummary(INITIAL_BOQ_ITEMS, {
    ...DEFAULT_SETTINGS,
    enableRetention: false,
    enableTds: false,
  });

  const bothBasicSettings: ProjectSettings = {
    ...DEFAULT_SETTINGS,
    enableRetention: true,
    enableTds: true,
    retentionPercent: 5,
    tdsPercent: 1,
    retentionBase: 'BASIC',
  };
  const bothBasic = computeBillingSummary(INITIAL_BOQ_ITEMS, bothBasicSettings);

  // CGST & SGST must remain 100% identical to OFF mode
  approxEqual(bothBasic.currSubtotal, offSummary.currSubtotal);
  approxEqual(bothBasic.currCgst, offSummary.currCgst);
  approxEqual(bothBasic.currSgst, offSummary.currSgst);
  approxEqual(bothBasic.currTotal, offSummary.currTotal);

  approxEqual(bothBasic.currRetention, bothBasic.currSubtotal * 0.05);
  approxEqual(bothBasic.currTds, bothBasic.currSubtotal * 0.01);
  approxEqual(bothBasic.totalDeductions, bothBasic.currRetention + bothBasic.currTds);
  approxEqual(
    bothBasic.currNetPayable,
    bothBasic.currTotal - bothBasic.currRetention - bothBasic.currTds
  );

  const subline = formatDeductionKpiSubline(bothBasic, formatINR, '₹');
  assert.ok(subline.includes('Gross: ₹'));
  assert.ok(subline.includes('Ret: -₹'));
  assert.ok(subline.includes('TDS: -₹'));

  const bothGrossSettings: ProjectSettings = {
    ...bothBasicSettings,
    tdsPercent: 2,
    retentionBase: 'GROSS',
  };
  const cfg = getDeductionConfig(bothGrossSettings);
  const b = calculateDeductionBreakdown(100000, 118000, cfg);
  approxEqual(b.retentionAmount, 5900); // 5% of 118,000
  approxEqual(b.tdsAmount, 2000); // 2% of 100,000
  approxEqual(b.totalDeductions, 7900);
  approxEqual(b.netPayableAfterDeductions, 110100);
});

for (const mode of ['classic', 'pro'] as const) {
  test(`${mode.toUpperCase()} Excel builds clean dynamic row indices & live formulas for all 4 states (OFF, RET-only, TDS-only, BOTH)`, async () => {
    const builder =
      mode === 'classic'
        ? buildLinkedBillingWorkbookBuffer
        : buildProLinkedBillingWorkbookBuffer;

    const baseOff: ProjectSettings = {
      ...DEFAULT_SETTINGS,
      enableRetention: false,
      enableTds: false,
      retentionPercent: 5,
      tdsPercent: 1,
      retentionBase: 'BASIC',
    };
    const retOnlyGross: ProjectSettings = {
      ...baseOff,
      enableRetention: true,
      enableTds: false,
      retentionPercent: 5,
      retentionBase: 'GROSS',
    };
    const tdsOnly2: ProjectSettings = {
      ...baseOff,
      enableRetention: false,
      enableTds: true,
      tdsPercent: 2,
    };
    const bothBasic: ProjectSettings = {
      ...baseOff,
      enableRetention: true,
      enableTds: true,
      retentionPercent: 5,
      tdsPercent: 1,
      retentionBase: 'BASIC',
    };

    const [offWb, retWb, tdsWb, bothWb] = await Promise.all([
      loadWorkbook(
        await builder(INITIAL_BOQ_ITEMS, baseOff, {
          includeProforma: true,
          showZeroQtyItems: false,
        })
      ),
      loadWorkbook(
        await builder(INITIAL_BOQ_ITEMS, retOnlyGross, {
          includeProforma: true,
          showZeroQtyItems: false,
        })
      ),
      loadWorkbook(
        await builder(INITIAL_BOQ_ITEMS, tdsOnly2, {
          includeProforma: true,
          showZeroQtyItems: false,
        })
      ),
      loadWorkbook(
        await builder(INITIAL_BOQ_ITEMS, bothBasic, {
          includeProforma: true,
          showZeroQtyItems: false,
        })
      ),
    ]);

    const subRow = 9 + INITIAL_BOQ_ITEMS.length; // 13
    const totRow = subRow + 3; // 16

    // --- 1. CUMULATIVE SHEET ---
    const offCum = offWb.getWorksheet('CUMULATIVE')!;
    const retCum = retWb.getWorksheet('CUMULATIVE')!;
    const tdsCum = tdsWb.getWorksheet('CUMULATIVE')!;
    const bothCum = bothWb.getWorksheet('CUMULATIVE')!;

    // Verify BOQ row indices and cross-sheet formulas remain 100% untouched across all modes
    for (const wbCum of [retCum, tdsCum, bothCum]) {
      for (let r = 9; r < 9 + INITIAL_BOQ_ITEMS.length; r++) {
        assert.equal(wbCum.getRow(r).getCell(2).value, offCum.getRow(r).getCell(2).value);
        assert.equal(getFormula(wbCum.getRow(r).getCell(9)), getFormula(offCum.getRow(r).getCell(9)));
      }
    }

    // Both OFF: zero deduction rows
    assert.notEqual(
      String(offCum.getRow(totRow + 1).getCell(2).value || '').startsWith('Less:'),
      true
    );

    // Retention ONLY (GROSS): Row totRow+1 is Retention, Row totRow+2 is Net Payable (NO TDS row!)
    assert.equal(retCum.getRow(totRow + 1).getCell(2).value, 'Less: Retention Money @ 5%');
    assert.equal(retCum.getRow(totRow + 1).getCell(6).value, null);
    assert.equal(getFormula(retCum.getRow(totRow + 1).getCell(8)), `H${totRow}*0.05`);
    assert.equal(getFormula(retCum.getRow(totRow + 1).getCell(10)), `J${totRow}*0.05`);
    assert.equal(getFormula(retCum.getRow(totRow + 1).getCell(12)), `L${totRow}*0.05`);

    assert.equal(
      retCum.getRow(totRow + 2).getCell(2).value,
      'Net Payable Amount (After Deductions)'
    );
    assert.equal(getFormula(retCum.getRow(totRow + 2).getCell(8)), `H${totRow}-H${totRow + 1}`);
    assert.equal(getFormula(retCum.getRow(totRow + 2).getCell(10)), `J${totRow}-J${totRow + 1}`);
    assert.equal(getFormula(retCum.getRow(totRow + 2).getCell(12)), `L${totRow}-L${totRow + 1}`);

    // TDS ONLY (2%): Row totRow+1 is TDS, Row totRow+2 is Net Payable (NO Retention row!)
    assert.equal(
      tdsCum.getRow(totRow + 1).getCell(2).value,
      'Less: TDS @ 2% (u/s 393(1) / 194C)'
    );
    assert.equal(tdsCum.getRow(totRow + 1).getCell(6).value, null);
    assert.equal(getFormula(tdsCum.getRow(totRow + 1).getCell(8)), `H${subRow}*0.02`);
    assert.equal(getFormula(tdsCum.getRow(totRow + 1).getCell(10)), `J${subRow}*0.02`);
    assert.equal(getFormula(tdsCum.getRow(totRow + 1).getCell(12)), `L${subRow}*0.02`);

    assert.equal(
      tdsCum.getRow(totRow + 2).getCell(2).value,
      'Net Payable Amount (After Deductions)'
    );
    assert.equal(getFormula(tdsCum.getRow(totRow + 2).getCell(8)), `H${totRow}-H${totRow + 1}`);
    assert.equal(getFormula(tdsCum.getRow(totRow + 2).getCell(10)), `J${totRow}-J${totRow + 1}`);
    assert.equal(getFormula(tdsCum.getRow(totRow + 2).getCell(12)), `L${totRow}-L${totRow + 1}`);

    // BOTH ON (BASIC): Row totRow+1 = Retention, totRow+2 = TDS, totRow+3 = Net Payable
    assert.equal(bothCum.getRow(totRow + 1).getCell(2).value, 'Less: Retention Money @ 5%');
    assert.equal(getFormula(bothCum.getRow(totRow + 1).getCell(10)), `J${subRow}*0.05`);
    assert.equal(
      bothCum.getRow(totRow + 2).getCell(2).value,
      'Less: TDS @ 1% (u/s 393(1) / 194C)'
    );
    assert.equal(getFormula(bothCum.getRow(totRow + 2).getCell(10)), `J${subRow}*0.01`);
    assert.equal(
      bothCum.getRow(totRow + 3).getCell(2).value,
      'Net Payable Amount (After Deductions)'
    );
    assert.equal(
      getFormula(bothCum.getRow(totRow + 3).getCell(10)),
      `J${totRow}-J${totRow + 1}-J${totRow + 2}`
    );

    // --- 2. TAX INVOICE & PROFORMA TAX INVOICE ---
    const retSummary = computeBillingSummary(INITIAL_BOQ_ITEMS, retOnlyGross);
    const tdsSummary = computeBillingSummary(INITIAL_BOQ_ITEMS, tdsOnly2);
    const bothSummary = computeBillingSummary(INITIAL_BOQ_ITEMS, bothBasic);

    for (const sheetName of ['Tax Invoice', 'PROFORMA TAX INVOICE'] as const) {
      const offInv = offWb.getWorksheet(sheetName)!;
      const retInv = retWb.getWorksheet(sheetName)!;
      const tdsInv = tdsWb.getWorksheet(sheetName)!;
      const bothInv = bothWb.getWorksheet(sheetName)!;

      const invTotRow = 10 + INITIAL_BOQ_ITEMS.length; // 14
      const figRow = invTotRow + 1; // 15
      const wordsRow = invTotRow + 2; // 16

      // Both OFF: blank row after wordsRow, no deductions header
      assert.equal(offInv.getCell(`A${wordsRow + 1}`).value, null);

      // Retention ONLY (GROSS): wordsRow+1 = header, +2 = Retention, +3 = Net Payable, +4 = Words
      assert.equal(getFormula(retInv.getCell(`J${wordsRow + 2}`)), `J${figRow}*0.05`);
      assert.equal(
        getFormula(retInv.getCell(`J${wordsRow + 3}`)),
        `J${figRow}-J${wordsRow + 2}`
      );
      assert.equal(
        retInv.getCell(`D${wordsRow + 4}`).value,
        numberToIndianWords(retSummary.netPayableAfterDeductions)
      );

      // TDS ONLY (2%): wordsRow+1 = header, +2 = TDS, +3 = Net Payable, +4 = Words
      assert.equal(getFormula(tdsInv.getCell(`J${wordsRow + 2}`)), `H${invTotRow}*0.02`);
      assert.equal(
        getFormula(tdsInv.getCell(`J${wordsRow + 3}`)),
        `J${figRow}-J${wordsRow + 2}`
      );
      assert.equal(
        tdsInv.getCell(`D${wordsRow + 4}`).value,
        numberToIndianWords(tdsSummary.netPayableAfterDeductions)
      );

      // BOTH ON (BASIC): wordsRow+1 = header, +2 = Retention, +3 = TDS, +4 = Net Payable, +5 = Words
      assert.equal(getFormula(bothInv.getCell(`J${wordsRow + 2}`)), `H${invTotRow}*0.05`);
      assert.equal(getFormula(bothInv.getCell(`J${wordsRow + 3}`)), `H${invTotRow}*0.01`);
      assert.equal(
        getFormula(bothInv.getCell(`J${wordsRow + 4}`)),
        `J${figRow}-J${wordsRow + 2}-J${wordsRow + 3}`
      );
      assert.equal(
        bothInv.getCell(`D${wordsRow + 5}`).value,
        numberToIndianWords(bothSummary.netPayableAfterDeductions)
      );
    }
  });
}

test('BBS-linked Excel export remains intact with independent TDS-only toggle ON', async () => {
  const settings: ProjectSettings = {
    ...DEFAULT_SETTINGS,
    enableRetention: false,
    enableTds: true,
    retentionPercent: 5,
    tdsPercent: 2,
    retentionBase: 'BASIC',
  };

  const buf = await buildLinkedBillingWorkbookBuffer(INITIAL_BOQ_ITEMS, settings, {
    includeProforma: true,
    showZeroQtyItems: false,
    includeBbs: true,
    bbs: INITIAL_BBS_DOCUMENT,
  });

  const wb = await loadWorkbook(buf);
  assert.ok(wb.getWorksheet('BBS ABSTRACT'));
  assert.ok(wb.getWorksheet('BBS SHEET'));
  assert.ok(wb.getWorksheet('MEASUREMENT SHEET'));
  assert.ok(wb.getWorksheet('CUMULATIVE'));
  assert.ok(wb.getWorksheet('Tax Invoice'));
  assert.ok(wb.getWorksheet('PROFORMA TAX INVOICE'));
});
