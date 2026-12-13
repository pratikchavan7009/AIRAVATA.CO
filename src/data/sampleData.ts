import type { BOQItem, ProjectSettings } from '../types/billing.ts';

export function getTodayISO(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export const DEFAULT_SETTINGS: ProjectSettings = {
  contractorName: 'SS Construction',
  signatory: 'For Ashok Chavan',
  contractorAddress: 'Ground Floor, 319 Karad, Jinti, Satara, Maharashtra, 415111',
  contractorGstin: '27ADBPC0029P1ZQ',
  contractorPan: 'ADBPC0029P',

  buyerName: 'COWTOWN INFOTECH SERVICE LIMITED',
  buyerAddress:
    'Floor-34, 3401 One Lodha Place, Senapati Bapat Marg, Lower Parel, Mumbai, 400013',
  buyerState: 'Maharashtra',
  buyerStateCode: '27',
  buyerGstin: '27AAACC4889L1Z4',

  woNo: '6100042370',
  plantName: 'Infra Alibag G840',
  projectName: 'ALIBAUG T2',
  workDescription: 'SUB STRUCTURE WORKS FOR TOWER 2',
  invoiceNo: 'SS024',
  raBillNo: 'RA-01',
  invoiceDate: getTodayISO(),
  paymentTerms: '30 Days',

  defaultSacCode: '995411',
  cgstPercent: 9,
  sgstPercent: 9,

  enableRetention: false,
  enableTds: false,
  retentionPercent: 5,
  tdsPercent: 1,
  retentionBase: 'BASIC',
};

export const SAMPLE_RAW_INPUT = `1. Earthwork in excavation in hard murum/soil for foundation trenches & footings (Unit: CUM, WO Qty: 850, Rate: 420, Prev Qty: 120)
- Footing F1 (ALIBAUG T2): Area 11.20 sqm x Depth 2.10 m x 4 Nos (or 44.80 x 2.10)
- Footing F2 (ALIBAUG T2): Area 8.40 sqm x Depth 2.10 m x 6 Nos
- Lift Pit Core (ALIBAUG T2): Area 22.68 sqm x Depth 2.60 m x 1 No

2. Providing & laying PCC 1:4:8 (M10) leveling course below footings (Unit: CUM, WO Qty: 110, Rate: 5450, Prev Qty: 15, Extra 2%)
- Footing F1 PCC (ALIBAUG T2): 4 Nos x 12.58 sqm x 0.15 m
- Footing F2 PCC (ALIBAUG T2): 6 Nos x 9.60 sqm x 0.15 m

3. Providing & fixing shuttering/formwork for substructure footings & pedestals (Unit: SQM, WO Qty: 600, Rate: 680, Prev Qty: 0)
- Footing F1 Sides (ALIBAUG T2): 16 Nos x 0.65 m height x 3.20 m length
- Footing F2 Sides (ALIBAUG T2): 24 Nos x 0.60 m height x 2.80 m length

4. Cutting, bending & placing Reinforcement Steel Fe500D in foundation (Unit: MT, WO Qty: 45, Rate: 11500, Prev Qty: 4.5, SAC: 995411)
- Footing Mesh F1 & F2 (BBS Summary - ALIBAUG T2): Direct Qty 8.75 MT
- Pedestal Starter Bars (ALIBAUG T2): Direct Qty 2.40 MT`;

export const INITIAL_BOQ_ITEMS: BOQItem[] = [
  {
    id: 'sample-1',
    srNo: '1',
    description:
      'Earthwork in excavation in hard murum/soil for foundation trenches & footings',
    sacCode: '995411',
    unit: 'CUM',
    woQty: 850,
    rate: 420,
    previousQty: 120,
    remarks: 'Excavation up to 2.60m depth',
    measurements: [
      {
        id: 'sample-1-m1',
        location: 'Footing F1 (4 Nos x 11.20 sqm)',
        block: 'ALIBAUG T2',
        nosOrArea: 4,
        heightOrBreadth: 2.1,
        length: 11.2,
        directQty: null,
      },
      {
        id: 'sample-1-m2',
        location: 'Footing F2 (6 Nos x 8.40 sqm)',
        block: 'ALIBAUG T2',
        nosOrArea: 6,
        heightOrBreadth: 2.1,
        length: 8.4,
        directQty: null,
      },
      {
        id: 'sample-1-m3',
        location: 'Lift Pit Core (Area x Depth)',
        block: 'ALIBAUG T2',
        nosOrArea: 22.68,
        heightOrBreadth: 2.6,
        length: null,
        directQty: null,
      },
    ],
  },
  {
    id: 'sample-2',
    srNo: '2',
    description: 'Providing & laying PCC 1:4:8 (M10) leveling course below footings',
    sacCode: '995411',
    unit: 'CUM',
    woQty: 110,
    rate: 5450,
    previousQty: 15,
    extraPercent: 2,
    remarks: 'Includes 2% site wastage allowance',
    measurements: [
      {
        id: 'sample-2-m1',
        location: 'Footing F1 PCC (4 Nos)',
        block: 'ALIBAUG T2',
        nosOrArea: 12.58,
        heightOrBreadth: 0.15,
        length: 4,
        directQty: null,
      },
      {
        id: 'sample-2-m2',
        location: 'Footing F2 PCC (6 Nos)',
        block: 'ALIBAUG T2',
        nosOrArea: 9.6,
        heightOrBreadth: 0.15,
        length: 6,
        directQty: null,
      },
    ],
  },
  {
    id: 'sample-3',
    srNo: '3',
    description: 'Providing & fixing shuttering/formwork for substructure footings',
    sacCode: '995411',
    unit: 'SQM',
    woQty: 600,
    rate: 680,
    previousQty: 0,
    remarks: '',
    measurements: [
      {
        id: 'sample-3-m1',
        location: 'Footing F1 Sides (16 x 3.20 x 0.65)',
        block: 'ALIBAUG T2',
        nosOrArea: 16,
        heightOrBreadth: 0.65,
        length: 3.2,
        directQty: null,
      },
      {
        id: 'sample-3-m2',
        location: 'Footing F2 Sides (24 x 2.80 x 0.60)',
        block: 'ALIBAUG T2',
        nosOrArea: 24,
        heightOrBreadth: 0.6,
        length: 2.8,
        directQty: null,
      },
    ],
  },
  {
    id: 'sample-4',
    srNo: '4',
    description: 'Cutting, bending & placing Reinforcement Steel Fe500D in foundation',
    sacCode: '995411',
    unit: 'MT',
    woQty: 45,
    rate: 11500,
    previousQty: 4.5,
    remarks: 'As per approved BBS',
    measurements: [
      {
        id: 'sample-4-m1',
        location: 'Footing Mesh F1 & F2 (BBS)',
        block: 'ALIBAUG T2',
        nosOrArea: null,
        heightOrBreadth: null,
        length: null,
        directQty: 8.75,
      },
      {
        id: 'sample-4-m2',
        location: 'Pedestal Starter Bars',
        block: 'ALIBAUG T2',
        nosOrArea: null,
        heightOrBreadth: null,
        length: null,
        directQty: 2.4,
      },
    ],
  },
];
