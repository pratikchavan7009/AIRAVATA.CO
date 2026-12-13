export type RetentionBase = 'BASIC' | 'GROSS';

export interface ProjectSettings {
  contractorName: string;
  signatory: string;
  contractorAddress: string;
  contractorGstin: string;
  contractorPan: string;

  buyerName: string;
  buyerAddress: string;
  buyerState: string;
  buyerStateCode: string;
  buyerGstin: string;

  woNo: string;
  plantName: string;
  projectName: string;
  workDescription: string;
  invoiceNo: string;
  raBillNo: string;
  invoiceDate: string; // YYYY-MM-DD
  paymentTerms: string;

  defaultSacCode: string;
  cgstPercent: number;
  sgstPercent: number;

  // Optional Independent Retention & TDS Deduction Controls (default OFF)
  enableRetention?: boolean;
  enableTds?: boolean;
  /** @deprecated Legacy combined flag kept only for backwards compatibility */
  includeDeductions?: boolean;
  retentionPercent?: number;
  tdsPercent?: number;
  retentionBase?: RetentionBase;
}

export interface MeasurementRow {
  id: string;
  location: string;
  block: string;
  nosOrArea: number | null;
  heightOrBreadth: number | null;
  length: number | null;
  directQty: number | null;
}

export interface BOQItem {
  id: string;
  srNo: string;
  description: string;
  sacCode: string;
  unit: string;
  woQty: number;
  rate: number;
  previousQty: number;
  extraPercent?: number;
  remarks?: string;
  measurements: MeasurementRow[];
}

export interface ComputedMeasurementRow extends MeasurementRow {
  computedQty: number;
  formulaMode: 'LBH' | 'LB' | 'SINGLE' | 'DIRECT' | 'ZERO' | 'BBS_LINK';
  bbsAbstractRowNum?: number;
  bbsDia?: number;
}

export interface ComputedBOQItem extends BOQItem {
  isBbsLinked?: boolean;
  computedMeasurements: ComputedMeasurementRow[];
  totalExecutedQty: number;
  adjustedExecutedQty: number;
  currentQty: number;
  cumulativeQty: number;
  woAmount: number;
  previousAmount: number;
  currentAmount: number;
  cumulativeAmount: number;
}

export interface BillingSummary {
  items: ComputedBOQItem[];
  woSubtotal: number;
  woCgst: number;
  woSgst: number;
  woTotal: number;

  prevSubtotal: number;
  prevCgst: number;
  prevSgst: number;
  prevTotal: number;

  currSubtotal: number;
  currCgst: number;
  currSgst: number;
  currTotal: number;

  cumlSubtotal: number;
  cumlCgst: number;
  cumlSgst: number;
  cumlTotal: number;

  // Retention & TDS Deduction Summary
  retentionEnabled: boolean;
  tdsEnabled: boolean;
  deductionsEnabled: boolean;
  retentionPercent: number;
  tdsPercent: number;
  retentionBase: RetentionBase;

  prevRetention: number;
  prevTds: number;
  prevNetPayable: number;

  currRetention: number;
  currTds: number;
  currNetPayable: number;

  cumlRetention: number;
  cumlTds: number;
  cumlNetPayable: number;

  // Convenience aliases for Current Bill / Invoice Net Payable
  retentionAmount: number;
  tdsAmount: number;
  totalDeductions: number;
  netPayableAfterDeductions: number;
}

export type PreviewTab =
  | 'BBS SHEET'
  | 'MEASUREMENT SHEET'
  | 'CUMULATIVE'
  | 'Abstract'
  | 'Tax Invoice';
