import type {
  BOQItem,
  BillingSummary,
  ComputedBOQItem,
  ComputedMeasurementRow,
  MeasurementRow,
  ProjectSettings,
} from '../types/billing.ts';
import type { BbsDocument, ComputedBbsResult } from '../types/bbs.ts';

function isNum(val: number | null | undefined): val is number {
  return typeof val === 'number' && Number.isFinite(val);
}

export function computeMeasurementRow(m: MeasurementRow): ComputedMeasurementRow {
  const f = m.nosOrArea;
  const g = m.heightOrBreadth;
  const h = m.length;
  const direct = m.directQty;

  if (isNum(f) && isNum(g) && isNum(h)) {
    return {
      ...m,
      computedQty: f * g * h,
      formulaMode: 'LBH',
    };
  }
  if (isNum(f) && isNum(g)) {
    return {
      ...m,
      computedQty: f * g,
      formulaMode: 'LB',
    };
  }
  if (isNum(direct)) {
    return {
      ...m,
      computedQty: direct,
      formulaMode: 'DIRECT',
    };
  }
  if (isNum(f)) {
    return {
      ...m,
      computedQty: f,
      formulaMode: 'SINGLE',
    };
  }
  return {
    ...m,
    computedQty: 0,
    formulaMode: 'ZERO',
  };
}

export interface BbsBillingLinkContext {
  enabled: boolean;
  bbs: BbsDocument;
  computedBbs: ComputedBbsResult;
}

export function computeBillingSummary(
  items: BOQItem[],
  settings: ProjectSettings,
  bbsLink?: BbsBillingLinkContext
): BillingSummary {
  const rawCgst = Number(settings.cgstPercent);
  const rawSgst = Number(settings.sgstPercent);
  const cgstDec = (Number.isFinite(rawCgst) ? Math.max(0, rawCgst) : 0) / 100;
  const sgstDec = (Number.isFinite(rawSgst) ? Math.max(0, rawSgst) : 0) / 100;

  const computedItems: ComputedBOQItem[] = items.map((item) => {
    const isLinkedSteel = Boolean(
      bbsLink?.enabled &&
        bbsLink.bbs.linkedBoqItemId &&
        item.id === bbsLink.bbs.linkedBoqItemId
    );

    if (isLinkedSteel && bbsLink) {
      const allDias = Array.isArray(bbsLink.computedBbs?.diaSummaries)
        ? bbsLink.computedBbs.diaSummaries
        : [];
      const activeDias = allDias.filter((d) =>
        bbsLink.bbs.hideZeroDiaInMeasurement ? d.netBillableMt > 0 : true
      );
      const effectiveDias =
        activeDias.length > 0
          ? activeDias
          : allDias.length > 0
            ? [allDias[0]]
            : [];

      const computedMeasurements: ComputedMeasurementRow[] = effectiveDias.map(
        (diaSummary) => ({
          id: `${item.id}-bbs-${diaSummary.dia}`,
          location: `${diaSummary.dia} mm Dia Reinforcement Steel (As per BBS Sheet)`,
          block: 'BBS ABSTRACT',
          nosOrArea: null,
          heightOrBreadth: null,
          length: null,
          directQty: null,
          computedQty: diaSummary.netBillableMt,
          formulaMode: 'BBS_LINK',
          bbsAbstractRowNum: diaSummary.abstractRowNum,
          bbsDia: diaSummary.dia,
        })
      );

      const totalExecutedQty = computedMeasurements.reduce(
        (sum, row) => sum + row.computedQty,
        0
      );
      // Do NOT double-apply extraPercent because Wastage/Rolling Margin % is already in BBS ABSTRACT
      const adjustedExecutedQty = totalExecutedQty;

      const prevQty = isNum(item.previousQty) ? item.previousQty : 0;
      const currentQty = adjustedExecutedQty - prevQty;
      const cumulativeQty = prevQty + currentQty;

      const woQty = isNum(item.woQty) ? item.woQty : 0;
      const rate = isNum(item.rate) ? item.rate : 0;

      const woAmount = woQty * rate;
      const previousAmount = prevQty * rate;
      const currentAmount = currentQty * rate;
      const cumulativeAmount = previousAmount + currentAmount;

      return {
        ...item,
        isBbsLinked: true,
        computedMeasurements,
        totalExecutedQty,
        adjustedExecutedQty,
        currentQty,
        cumulativeQty,
        woAmount,
        previousAmount,
        currentAmount,
        cumulativeAmount,
      };
    }

    const sourceRows: MeasurementRow[] =
      item.measurements && item.measurements.length > 0
        ? item.measurements
        : [
            {
              id: `${item.id}-placeholder`,
              location: '-',
              block: settings.projectName || '-',
              nosOrArea: null,
              heightOrBreadth: null,
              length: null,
              directQty: 0,
            },
          ];

    const computedMeasurements = sourceRows.map(computeMeasurementRow);
    const totalExecutedQty = computedMeasurements.reduce(
      (sum, row) => sum + row.computedQty,
      0
    );
    const extra =
      typeof item.extraPercent === 'number' &&
      Number.isFinite(item.extraPercent) &&
      item.extraPercent > 0
        ? item.extraPercent
        : 0;
    const adjustedExecutedQty =
      extra > 0 ? totalExecutedQty * (1 + extra / 100) : totalExecutedQty;

    const prevQty = isNum(item.previousQty) ? item.previousQty : 0;
    const currentQty = adjustedExecutedQty - prevQty;
    const cumulativeQty = prevQty + currentQty;

    const woQty = isNum(item.woQty) ? item.woQty : 0;
    const rate = isNum(item.rate) ? item.rate : 0;

    const woAmount = woQty * rate;
    const previousAmount = prevQty * rate;
    const currentAmount = currentQty * rate;
    const cumulativeAmount = previousAmount + currentAmount;

    return {
      ...item,
      isBbsLinked: false,
      measurements: sourceRows,
      computedMeasurements,
      totalExecutedQty,
      adjustedExecutedQty,
      currentQty,
      cumulativeQty,
      woAmount,
      previousAmount,
      currentAmount,
      cumulativeAmount,
    };
  });

  const woSubtotal = computedItems.reduce((s, i) => s + i.woAmount, 0);
  const prevSubtotal = computedItems.reduce((s, i) => s + i.previousAmount, 0);
  const currSubtotal = computedItems.reduce((s, i) => s + i.currentAmount, 0);
  const cumlSubtotal = computedItems.reduce((s, i) => s + i.cumulativeAmount, 0);

  const woCgst = woSubtotal * cgstDec;
  const woSgst = woSubtotal * sgstDec;
  const prevCgst = prevSubtotal * cgstDec;
  const prevSgst = prevSubtotal * sgstDec;
  const currCgst = currSubtotal * cgstDec;
  const currSgst = currSubtotal * sgstDec;
  const cumlCgst = cumlSubtotal * cgstDec;
  const cumlSgst = cumlSubtotal * sgstDec;

  const woTotal = woSubtotal + woCgst + woSgst;
  const prevTotal = prevSubtotal + prevCgst + prevSgst;
  const currTotal = currSubtotal + currCgst + currSgst;
  const cumlTotal = cumlSubtotal + cumlCgst + cumlSgst;

  const dedCfg = getDeductionConfig(settings);
  const prevDed = calculateDeductionBreakdown(prevSubtotal, prevTotal, dedCfg);
  const currDed = calculateDeductionBreakdown(currSubtotal, currTotal, dedCfg);
  const cumlDed = calculateDeductionBreakdown(cumlSubtotal, cumlTotal, dedCfg);

  return {
    items: computedItems,
    woSubtotal,
    woCgst,
    woSgst,
    woTotal,
    prevSubtotal,
    prevCgst,
    prevSgst,
    prevTotal,
    currSubtotal,
    currCgst,
    currSgst,
    currTotal,
    cumlSubtotal,
    cumlCgst,
    cumlSgst,
    cumlTotal,

    retentionEnabled: dedCfg.enableRetention,
    tdsEnabled: dedCfg.enableTds,
    deductionsEnabled: dedCfg.enabled,
    retentionPercent: dedCfg.retentionPercent,
    tdsPercent: dedCfg.tdsPercent,
    retentionBase: dedCfg.retentionBase,

    prevRetention: prevDed.retentionAmount,
    prevTds: prevDed.tdsAmount,
    prevNetPayable: prevDed.netPayableAfterDeductions,

    currRetention: currDed.retentionAmount,
    currTds: currDed.tdsAmount,
    currNetPayable: currDed.netPayableAfterDeductions,

    cumlRetention: cumlDed.retentionAmount,
    cumlTds: cumlDed.tdsAmount,
    cumlNetPayable: cumlDed.netPayableAfterDeductions,

    retentionAmount: currDed.retentionAmount,
    tdsAmount: currDed.tdsAmount,
    totalDeductions: currDed.totalDeductions,
    netPayableAfterDeductions: currDed.netPayableAfterDeductions,
  };
}

export interface NormalizedDeductionConfig {
  enableRetention: boolean;
  enableTds: boolean;
  enabled: boolean;
  retentionPercent: number;
  tdsPercent: number;
  retentionBase: 'BASIC' | 'GROSS';
}

export function getDeductionConfig(
  settings: ProjectSettings
): NormalizedDeductionConfig {
  const retRaw = settings.retentionPercent;
  const tdsRaw = settings.tdsPercent;
  const hasExplicitSplit =
    settings.enableRetention !== undefined || settings.enableTds !== undefined;
  const enableRetention = hasExplicitSplit
    ? Boolean(settings.enableRetention)
    : Boolean(settings.includeDeductions);
  const enableTds = hasExplicitSplit
    ? Boolean(settings.enableTds)
    : Boolean(settings.includeDeductions);

  return {
    enableRetention,
    enableTds,
    enabled: enableRetention || enableTds,
    retentionPercent:
      typeof retRaw === 'number' && Number.isFinite(retRaw)
        ? Math.max(0, retRaw)
        : 5,
    tdsPercent:
      typeof tdsRaw === 'number' && Number.isFinite(tdsRaw)
        ? Math.max(0, tdsRaw)
        : 1,
    retentionBase: settings.retentionBase === 'GROSS' ? 'GROSS' : 'BASIC',
  };
}

export function calculateDeductionBreakdown(
  subtotalExclGst: number,
  totalInclGst: number,
  config: NormalizedDeductionConfig
): {
  retentionAmount: number;
  tdsAmount: number;
  totalDeductions: number;
  netPayableAfterDeductions: number;
} {
  const safeSub = Number.isFinite(subtotalExclGst) ? subtotalExclGst : 0;
  const safeGross = Number.isFinite(totalInclGst) ? totalInclGst : 0;
  const safeRetPct = Number.isFinite(config.retentionPercent) ? Math.max(0, config.retentionPercent) : 0;
  const safeTdsPct = Number.isFinite(config.tdsPercent) ? Math.max(0, config.tdsPercent) : 0;
  const retentionBaseAmount =
    config.retentionBase === 'GROSS' ? safeGross : safeSub;
  const retentionAmount = config.enableRetention
    ? retentionBaseAmount * (safeRetPct / 100)
    : 0;
  // TDS is strictly calculated on Basic / Taxable Value (Excl. GST)
  const tdsAmount = config.enableTds
    ? safeSub * (safeTdsPct / 100)
    : 0;
  const totalDeductions = retentionAmount + tdsAmount;
  const netPayableAfterDeductions = safeGross - totalDeductions;
  return {
    retentionAmount,
    tdsAmount,
    totalDeductions,
    netPayableAfterDeductions,
  };
}

export function formatDeductionKpiSubline(
  summary: Pick<
    BillingSummary,
    'currTotal' | 'retentionEnabled' | 'tdsEnabled' | 'retentionAmount' | 'tdsAmount'
  >,
  formatAmount: (n: number) => string,
  currencyPrefix = '₹'
): string {
  if (!summary.retentionEnabled && !summary.tdsEnabled) {
    return '';
  }
  const parts: string[] = [`Gross: ${currencyPrefix}${formatAmount(summary.currTotal)}`];
  if (summary.retentionEnabled) {
    parts.push(`Ret: -${currencyPrefix}${formatAmount(summary.retentionAmount)}`);
  }
  if (summary.tdsEnabled) {
    parts.push(`TDS: -${currencyPrefix}${formatAmount(summary.tdsAmount)}`);
  }
  return parts.join(' | ');
}
