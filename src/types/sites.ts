import type { BOQItem, ProjectSettings, RetentionBase } from './billing.ts';
import type { BbsDocument } from './bbs.ts';

export type SiteStatus = 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';

export type RaBillType = 'RA' | 'FINAL';

export type RaBillStatus = 'DRAFT' | 'SUBMITTED' | 'CERTIFIED' | 'PAID';

export interface SiteProfile {
  id: string;
  name: string;
  code: string;
  address: string;
  clientName: string;
  clientGstin?: string;
  workOrderNo: string;
  workOrderValue: number;
  workDescription: string;
  siteEngineer: string;
  /** YYYY-MM-DD */
  startDate: string;
  /** YYYY-MM-DD */
  expectedEndDate?: string;
  status: SiteStatus;
  notes?: string;
  /** Optional compressed JPEG thumbnail data URL */
  coverPhotoDataUrl?: string;
  createdAt: string;
}

export interface RaBillSnapshot {
  projectSettings: ProjectSettings;
  boqItems: BOQItem[];
  bbsItems: BbsDocument;
  includeBbs: boolean;
  includeProforma: boolean;
  enableRetention: boolean;
  retentionPercent: number;
  retentionBase: RetentionBase;
  enableTds: boolean;
  tdsPercent: number;
}

export interface RaBillCachedTotals {
  grossTaxable: number;
  gstAmount: number;
  totalInclGst: number;
  retentionAmount: number;
  tdsAmount: number;
  netPayable: number;
}

export interface SavedRaBill {
  id: string;
  siteId: string;
  /** e.g., "RA-01", "RA-02", "FINAL BILL" */
  billNumber: string;
  billType: RaBillType;
  /** YYYY-MM-DD */
  billDate: string;
  invoiceNo: string;
  status: RaBillStatus;
  /** Actual payment received from client for this bill */
  receivedAmount: number;
  snapshot: RaBillSnapshot;
  cachedTotals: RaBillCachedTotals;
  updatedAt: string;
}

export interface MultiSiteStore {
  version: number;
  activeSiteId: string;
  sites: SiteProfile[];
  siteBills: SavedRaBill[];
}
