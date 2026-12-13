import {
  BBS_DIAMETERS,
  BBS_VAR_KEYS,
  type BbsDiameter,
  type BbsDocument,
  type BbsShapeDef,
  type BbsVarKey,
  type ComputedBbsDiaSummary,
  type ComputedBbsResult,
  type ComputedBbsRow,
} from '../types/bbs.ts';
import { DEFAULT_BBS_SHAPES } from '../data/bbsShapes.ts';
import { evaluateSafeFormula } from './safeFormula.ts';

function emptyDiaMap(): Record<BbsDiameter, number> {
  return { 8: 0, 10: 0, 12: 0, 16: 0, 20: 0, 25: 0, 32: 0 };
}

export function findShapeByNo(
  shapes: BbsShapeDef[],
  shapeNo: number
): BbsShapeDef {
  return (
    shapes.find((s) => s.shapeNo === shapeNo) ||
    shapes[0] ||
    DEFAULT_BBS_SHAPES[0]
  );
}

export function computeBbsDocument(
  doc: BbsDocument,
  syncedFlatRate?: number
): ComputedBbsResult {
  const { settings, shapes, memberGroups } = doc;
  const divisor = settings.unitWeightDivisor || 162.2;
  const stockLen = settings.stockBarLengthM > 0 ? settings.stockBarLengthM : 12;
  const lapMult = settings.lapMultiplier >= 0 ? settings.lapMultiplier : 50;
  const wastagePct = settings.wastagePercent >= 0 ? settings.wastagePercent : 0;

  const effectiveFlatRate =
    settings.rateMode === 'flat' &&
    typeof syncedFlatRate === 'number' &&
    Number.isFinite(syncedFlatRate)
      ? syncedFlatRate
      : settings.flatRatePerMt;

  const computedRows: ComputedBbsRow[] = [];
  const lengthByDia = emptyDiaMap();
  const weightKgByDia = emptyDiaMap();

  let srCounter = 1;

  for (const group of memberGroups) {
    for (const row of group.rows) {
      const shape = findShapeByNo(shapes, row.shapeNo);
      const d = row.dia;

      const effectiveDims: Record<BbsVarKey, number> = {
        A: 0,
        B: 0,
        C: 0,
        D: 0,
        E: 0,
        F: 0,
        H: 0,
        N: 0,
      };
      let usedDefaultHook = false;

      for (const key of BBS_VAR_KEYS) {
        const raw = row.dims?.[key];
        if (typeof raw === 'number' && Number.isFinite(raw)) {
          effectiveDims[key] = raw;
        } else if (
          key === 'H' &&
          shape.defaultHookMultiplier &&
          shape.activeVars.includes('H')
        ) {
          effectiveDims.H = shape.defaultHookMultiplier * d;
          usedDefaultHook = true;
        } else {
          effectiveDims[key] = 0;
        }
      }

      const vars = { ...effectiveDims, d };

      const barsPerMember =
        row.countMode === 'spacing'
          ? row.spanMm > 0 && row.spacingMm > 0
            ? Math.ceil(row.spanMm / row.spacingMm) + 1
            : 0
          : Math.max(0, Number(row.manualBars) || 0);

      const memberCount = Math.max(0, Number(row.memberCount) || 0);
      const totalBars = memberCount * barsPerMember;

      const baseLengthMm = Math.max(
        0,
        evaluateSafeFormula(shape.baseFormula, vars)
      );
      const bends45Count = Math.max(0, evaluateSafeFormula(shape.bends45, vars));
      const bends90Count = Math.max(0, evaluateSafeFormula(shape.bends90, vars));
      const bends135Count = Math.max(
        0,
        evaluateSafeFormula(shape.bends135, vars)
      );

      const bendDeductionMm = settings.bendDeductionsEnabled
        ? (bends45Count * (settings.bend45Multiplier || 0) +
            bends90Count * (settings.bend90Multiplier || 0) +
            bends135Count * (settings.bend135Multiplier || 0)) *
          d
        : 0;

      const baseCuttingLenM = Math.max(0, (baseLengthMm - bendDeductionMm) / 1000);
      const exceedsStock = baseCuttingLenM > stockLen;
      const lapCount =
        exceedsStock && row.includeLap
          ? Math.max(0, Math.floor((baseCuttingLenM - 0.001) / stockLen))
          : 0;
      const lapLengthM = (lapCount * lapMult * d) / 1000;
      const cuttingLengthM = baseCuttingLenM + lapLengthM;
      const totalLengthM = totalBars * cuttingLengthM;

      const unitWeightKgPerM = (d * d) / divisor;
      const weightKg = totalLengthM * unitWeightKgPerM;

      const diaWeightsKg = emptyDiaMap();
      diaWeightsKg[d] = weightKg;

      lengthByDia[d] += totalLengthM;
      weightKgByDia[d] += weightKg;

      computedRows.push({
        ...row,
        srNo: srCounter++,
        groupId: group.id,
        groupTitle: group.title,
        shape,
        effectiveDims,
        usedDefaultHook,
        barsPerMember,
        totalBars,
        baseLengthMm,
        bends45Count,
        bends90Count,
        bends135Count,
        bendDeductionMm,
        baseCuttingLenM,
        exceedsStock,
        lapCount,
        lapLengthM,
        cuttingLengthM,
        totalLengthM,
        unitWeightKgPerM,
        weightKg,
        diaWeightsKg,
      });
    }
  }

  const diaSummaries: ComputedBbsDiaSummary[] = BBS_DIAMETERS.map(
    (dia, index) => {
      const totalLengthM = lengthByDia[dia];
      const unitWeightKgPerM = (dia * dia) / divisor;
      const totalWeightKg = weightKgByDia[dia];
      const totalWeightMt = totalWeightKg / 1000;
      const wastageMt = totalWeightMt * (wastagePct / 100);
      const netBillableMt = totalWeightMt + wastageMt;
      const ratePerMt =
        settings.rateMode === 'flat'
          ? effectiveFlatRate
          : Number(settings.diaRatesPerMt?.[dia]) || 0;
      const totalAmount = netBillableMt * ratePerMt;

      return {
        dia,
        abstractRowNum: 8 + index, // Fixed rows 8..14 on BBS ABSTRACT
        totalLengthM,
        unitWeightKgPerM,
        totalWeightKg,
        totalWeightMt,
        wastageMt,
        netBillableMt,
        ratePerMt,
        totalAmount,
      };
    }
  );

  const grandTotalLengthM = diaSummaries.reduce((s, r) => s + r.totalLengthM, 0);
  const grandTotalWeightKg = diaSummaries.reduce(
    (s, r) => s + r.totalWeightKg,
    0
  );
  const grandTotalWeightMt = diaSummaries.reduce(
    (s, r) => s + r.totalWeightMt,
    0
  );
  const grandWastageMt = diaSummaries.reduce((s, r) => s + r.wastageMt, 0);
  const grandNetBillableMt = diaSummaries.reduce(
    (s, r) => s + r.netBillableMt,
    0
  );
  const grandTotalAmount = diaSummaries.reduce((s, r) => s + r.totalAmount, 0);

  return {
    rows: computedRows,
    diaSummaries,
    grandTotalLengthM,
    grandTotalWeightKg,
    grandTotalWeightMt,
    grandWastageMt,
    grandNetBillableMt,
    grandTotalAmount,
  };
}
