export const BBS_DIAMETERS = [8, 10, 12, 16, 20, 25, 32] as const;
export type BbsDiameter = (typeof BBS_DIAMETERS)[number];

export const BBS_VAR_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'H', 'N'] as const;
export type BbsVarKey = (typeof BBS_VAR_KEYS)[number];

export type BbsSvgTemplate =
  | 'stirrup'
  | 'l_bar'
  | 'straight'
  | 'u_bar'
  | 'cranked'
  | 'ring'
  | 'chair'
  | 'custom';

export interface BbsShapeDef {
  id: string;
  shapeNo: number;
  name: string;
  activeVars: BbsVarKey[];
  baseFormula: string;
  bends45: string; // numeric string or expression like "2*N"
  bends90: string;
  bends135: string;
  defaultHookMultiplier?: number; // e.g., 10 for H = 10*d when H is left blank
  svgTemplate: BbsSvgTemplate;
  customSvg?: string;
  isDefault?: boolean;
}

export type BarCountMode = 'manual' | 'spacing';

export interface BbsRow {
  id: string;
  barMark: string;
  description: string;
  shapeNo: number;
  dia: BbsDiameter;
  memberCount: number;
  countMode: BarCountMode;
  manualBars: number;
  spanMm: number;
  spacingMm: number;
  dims: Partial<Record<BbsVarKey, number | null>>;
  includeLap: boolean;
}

export interface BbsMemberGroup {
  id: string;
  title: string;
  elementType: 'footing' | 'beam' | 'column' | 'slab' | 'custom';
  memberCount: number;
  rows: BbsRow[];
}

export interface BbsSettings {
  unitWeightDivisor: 162.2 | 162.0;
  bendDeductionsEnabled: boolean;
  bend45Multiplier: number;
  bend90Multiplier: number;
  bend135Multiplier: number;
  stockBarLengthM: number;
  lapMultiplier: number;
  wastagePercent: number;
  rateMode: 'flat' | 'diameter';
  flatRatePerMt: number;
  diaRatesPerMt: Record<BbsDiameter, number>;
}

export interface BbsDocument {
  project_id: string;
  floor_id: string;
  ra_bill_id: string;
  linkedBoqItemId: string | null;
  hideZeroDiaInMeasurement: boolean;
  settings: BbsSettings;
  shapes: BbsShapeDef[];
  memberGroups: BbsMemberGroup[];
}

export interface ComputedBbsRow extends BbsRow {
  srNo: number;
  groupId: string;
  groupTitle: string;
  shape: BbsShapeDef;
  effectiveDims: Record<BbsVarKey, number>;
  usedDefaultHook: boolean;
  barsPerMember: number;
  totalBars: number;
  baseLengthMm: number;
  bends45Count: number;
  bends90Count: number;
  bends135Count: number;
  bendDeductionMm: number;
  baseCuttingLenM: number;
  exceedsStock: boolean;
  lapCount: number;
  lapLengthM: number;
  cuttingLengthM: number;
  totalLengthM: number;
  unitWeightKgPerM: number;
  weightKg: number;
  diaWeightsKg: Record<BbsDiameter, number>;
}

export interface ComputedBbsDiaSummary {
  dia: BbsDiameter;
  abstractRowNum: number; // Fixed 8..14 on BBS ABSTRACT
  totalLengthM: number;
  unitWeightKgPerM: number;
  totalWeightKg: number;
  totalWeightMt: number;
  wastageMt: number;
  netBillableMt: number;
  ratePerMt: number;
  totalAmount: number;
}

export interface ComputedBbsResult {
  rows: ComputedBbsRow[];
  diaSummaries: ComputedBbsDiaSummary[];
  grandTotalLengthM: number;
  grandTotalWeightKg: number;
  grandTotalWeightMt: number;
  grandWastageMt: number;
  grandNetBillableMt: number;
  grandTotalAmount: number;
}
