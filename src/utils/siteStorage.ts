import type { BOQItem, ProjectSettings } from '../types/billing.ts';
import type { BbsDocument } from '../types/bbs.ts';
import type { SiteExpensesData } from '../types/expenses.ts';
import type {
  MultiSiteStore,
  RaBillCachedTotals,
  RaBillSnapshot,
  RaBillType,
  SavedRaBill,
  SiteProfile,
} from '../types/sites.ts';
import { DEFAULT_SETTINGS, INITIAL_BOQ_ITEMS } from '../data/sampleData.ts';
import { INITIAL_BBS_DOCUMENT } from '../data/bbsShapes.ts';
import { computeBillingSummary } from './billingCalculator.ts';
import { computeBbsDocument } from './bbsCalculator.ts';
import { getTodayIsoDate } from './workerCalculator.ts';

export const STORAGE_KEY_SITES = 'airavata_sites_v1';
export const STORAGE_KEY_SITE_BILLS = 'airavata_site_bills_v1';
export const STORAGE_KEY_ACTIVE_SITE = 'airavata_active_site_id_v1';

const STORE_VERSION = 1;

function round2(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

export function cloneDeep<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function suggestSiteCode(name: string): string {
  const cleaned = (name || '').trim().toUpperCase().replace(/[^A-Z0-9\s]/g, '');
  if (!cleaned) return 'SITE-01';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 1) {
    return words[0].slice(0, 6);
  }
  const first = words[0].slice(0, 3);
  const rest = words
    .slice(1)
    .map((w) => (w.length <= 2 ? w : w[0]))
    .join('')
    .slice(0, 4);
  return `${first}-${rest}`;
}

export function applySiteProfileToProjectSettings(
  site: SiteProfile,
  base: ProjectSettings
): ProjectSettings {
  return {
    ...base,
    projectName: site.name,
    plantName: site.name,
    buyerName: site.clientName || base.buyerName,
    buyerGstin: site.clientGstin !== undefined ? site.clientGstin : base.buyerGstin,
    buyerAddress: site.address || base.buyerAddress,
    woNo: site.workOrderNo || base.woNo,
    workDescription: site.workDescription || base.workDescription,
  };
}

export function buildSnapshotFromWorkspace(params: {
  projectSettings: ProjectSettings;
  boqItems: BOQItem[];
  bbsItems: BbsDocument;
  includeBbs: boolean;
  includeProforma: boolean;
}): RaBillSnapshot {
  const s = params.projectSettings;
  return {
    projectSettings: cloneDeep(s),
    boqItems: cloneDeep(params.boqItems),
    bbsItems: cloneDeep(params.bbsItems),
    includeBbs: Boolean(params.includeBbs),
    includeProforma: Boolean(params.includeProforma),
    enableRetention: Boolean(s.enableRetention),
    retentionPercent: typeof s.retentionPercent === 'number' ? s.retentionPercent : 5,
    retentionBase: s.retentionBase === 'GROSS' ? 'GROSS' : 'BASIC',
    enableTds: Boolean(s.enableTds),
    tdsPercent: typeof s.tdsPercent === 'number' ? s.tdsPercent : 1,
  };
}

export function computeCachedTotalsFromSnapshot(
  snapshot: RaBillSnapshot
): RaBillCachedTotals {
  const settings: ProjectSettings = {
    ...snapshot.projectSettings,
    enableRetention: snapshot.enableRetention,
    retentionPercent: snapshot.retentionPercent,
    retentionBase: snapshot.retentionBase,
    enableTds: snapshot.enableTds,
    tdsPercent: snapshot.tdsPercent,
  };

  const linkedSteelItem =
    snapshot.includeBbs && snapshot.bbsItems?.linkedBoqItemId
      ? snapshot.boqItems.find((i) => i.id === snapshot.bbsItems.linkedBoqItemId)
      : undefined;

  const computedBbs = snapshot.includeBbs
    ? computeBbsDocument(snapshot.bbsItems, linkedSteelItem?.rate)
    : undefined;

  const summary = computeBillingSummary(
    snapshot.boqItems,
    settings,
    snapshot.includeBbs && computedBbs
      ? { enabled: true, bbs: snapshot.bbsItems, computedBbs }
      : undefined
  );

  return {
    grossTaxable: round2(summary.currSubtotal),
    gstAmount: round2(summary.currCgst + summary.currSgst),
    totalInclGst: round2(summary.currTotal),
    retentionAmount: round2(summary.retentionAmount),
    tdsAmount: round2(summary.tdsAmount),
    netPayable: round2(
      summary.deductionsEnabled ? summary.netPayableAfterDeductions : summary.currTotal
    ),
  };
}

export function deriveNextRaBillNumber(
  existingBillsForSite: SavedRaBill[],
  billType: RaBillType
): string {
  if (billType === 'FINAL') {
    const hasFinal = existingBillsForSite.some(
      (b) => b.billType === 'FINAL' || b.billNumber.toUpperCase().includes('FINAL')
    );
    return hasFinal ? `FINAL BILL (${existingBillsForSite.length + 1})` : 'FINAL BILL';
  }

  let maxNum = 0;
  for (const bill of existingBillsForSite) {
    const m = bill.billNumber.match(/RA(?:[\s\-]*BILL)?[\s\-]*(\d+)/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const nextNum =
    maxNum > 0 ? maxNum + 1 : Math.max(1, existingBillsForSite.length + 1);
  return `RA-${String(nextNum).padStart(2, '0')}`;
}

function incrementInvoiceNo(prevInvoiceNo: string, nextBillNumber: string): string {
  const trimmed = (prevInvoiceNo || '').trim();
  if (!trimmed) return `INV/${nextBillNumber}`;
  const match = trimmed.match(/^(.*?)(\d+)$/);
  if (match) {
    const prefix = match[1];
    const numStr = match[2];
    const nextVal = parseInt(numStr, 10) + 1;
    return `${prefix}${String(nextVal).padStart(numStr.length, '0')}`;
  }
  return `${trimmed}-${nextBillNumber.replace(/\s+/g, '')}`;
}

export function createStarterBoqForNewSite(site: SiteProfile): BOQItem[] {
  const estRate = site.workOrderValue > 0 ? round2(site.workOrderValue / 100) : 1200;
  return [
    {
      id: `boq-${site.id}-1`,
      srNo: '1',
      description:
        site.workDescription ||
        `Civil & Structural Construction Works at ${site.name}`,
      sacCode: DEFAULT_SETTINGS.defaultSacCode || '995411',
      unit: 'Sqm',
      woQty: 100,
      rate: estRate,
      previousQty: 0,
      remarks: '',
      measurements: [
        {
          id: `m-${site.id}-1`,
          location: 'Block A - Ground Floor',
          block: 'Grid 1-4',
          nosOrArea: 1,
          heightOrBreadth: 10,
          length: 10,
          directQty: null,
        },
      ],
    },
  ];
}

/**
 * Creates the next sequential RA Bill (e.g. RA-01 -> RA-02 or FINAL BILL) for a site.
 * Automatically copies the BOQ structure from the previous bill and rolls its
 * Cumulative Executed Quantity into the new bill's `previousQty`, resetting current
 * measurement entries cleanly for the fresh billing cycle!
 */
export function buildNextRaBillFromPrevious(params: {
  site: SiteProfile;
  existingBillsForSite: SavedRaBill[];
  previousBill: SavedRaBill | null;
  billType: RaBillType;
  billDate?: string;
}): SavedRaBill {
  const { site, existingBillsForSite, previousBill, billType } = params;
  const billDate = params.billDate || getTodayIsoDate();
  const billNumber = deriveNextRaBillNumber(existingBillsForSite, billType);
  const nowIso = new Date().toISOString();

  if (!previousBill) {
    const baseSettings = applySiteProfileToProjectSettings(site, {
      ...DEFAULT_SETTINGS,
      raBillNo: billNumber,
      invoiceNo: `${site.code || 'INV'}/01`,
      invoiceDate: billDate,
      enableRetention: false,
      enableTds: false,
    });
    const starterItems = createStarterBoqForNewSite(site);
    const snapshot = buildSnapshotFromWorkspace({
      projectSettings: baseSettings,
      boqItems: starterItems,
      bbsItems: cloneDeep(INITIAL_BBS_DOCUMENT),
      includeBbs: false,
      includeProforma: true,
    });
    return {
      id: `bill-${site.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      siteId: site.id,
      billNumber,
      billType,
      billDate,
      invoiceNo: baseSettings.invoiceNo,
      status: 'DRAFT',
      receivedAmount: 0,
      snapshot,
      cachedTotals: computeCachedTotalsFromSnapshot(snapshot),
      updatedAt: nowIso,
    };
  }

  // Compute previous bill's exact cumulative quantities per BOQ item
  const prevSnap = previousBill.snapshot;
  const prevLinkedSteel =
    prevSnap.includeBbs && prevSnap.bbsItems?.linkedBoqItemId
      ? prevSnap.boqItems.find((i) => i.id === prevSnap.bbsItems.linkedBoqItemId)
      : undefined;
  const prevComputedBbs = prevSnap.includeBbs
    ? computeBbsDocument(prevSnap.bbsItems, prevLinkedSteel?.rate)
    : undefined;
  const prevSummary = computeBillingSummary(
    prevSnap.boqItems,
    prevSnap.projectSettings,
    prevSnap.includeBbs && prevComputedBbs
      ? { enabled: true, bbs: prevSnap.bbsItems, computedBbs: prevComputedBbs }
      : undefined
  );

  const round4 = (n: number) =>
    Number.isFinite(n) ? Math.round(n * 10000) / 10000 : 0;

  const computedByItemId = new Map<
    string,
    { cumulativeQty: number; totalExecutedQty: number }
  >();
  for (const computedItem of prevSummary.items) {
    computedByItemId.set(computedItem.id, {
      cumulativeQty: computedItem.cumulativeQty,
      totalExecutedQty: computedItem.totalExecutedQty,
    });
  }

  // Roll cumulativeQty -> previousQty.
  // Because Measurement Sheet sums cumulative executed qty (currentQty = executed - previousQty),
  // carry forward a single clean opening "B/F up to <prevBill>" row whenever cumulativeQty > 0.
  // Compute previousQty from the exact carried-forward base qty (with extraPercent applied)
  // so adjustedExecutedQty - previousQty === 0.00 exactly with zero floating-point drift.
  const rolledBoqItems: BOQItem[] = prevSnap.boqItems.map((item) => {
    const prevStats = computedByItemId.get(item.id);
    const extra =
      typeof item.extraPercent === 'number' &&
      Number.isFinite(item.extraPercent) &&
      item.extraPercent > 0
        ? item.extraPercent
        : 0;
    const prevBaseExecuted = prevStats
      ? round4(prevStats.totalExecutedQty)
      : round4(item.previousQty);
    const prevCuml =
      extra > 0 ? prevBaseExecuted * (1 + extra / 100) : prevBaseExecuted;
    return {
      ...cloneDeep(item),
      previousQty: prevCuml,
      measurements:
        prevCuml > 0
          ? [
              {
                id: `bf-${item.id}-${Date.now()}`,
                location: `B/F up to ${previousBill.billNumber}`,
                block: 'Prev. Bill',
                nosOrArea: null,
                heightOrBreadth: null,
                length: null,
                directQty: prevBaseExecuted,
              },
            ]
          : [],
    };
  });

  const nextInvoiceNo = incrementInvoiceNo(
    prevSnap.projectSettings.invoiceNo || previousBill.invoiceNo,
    billNumber
  );

  const nextSettings: ProjectSettings = applySiteProfileToProjectSettings(site, {
    ...cloneDeep(prevSnap.projectSettings),
    raBillNo: billNumber,
    invoiceNo: nextInvoiceNo,
    invoiceDate: billDate,
    enableRetention: prevSnap.enableRetention,
    retentionPercent: prevSnap.retentionPercent,
    retentionBase: prevSnap.retentionBase,
    enableTds: prevSnap.enableTds,
    tdsPercent: prevSnap.tdsPercent,
  });

  // Reset BBS member group rows cleanly if BBS was enabled, keeping Shape Master & settings intact
  const nextBbs: BbsDocument = {
    ...cloneDeep(prevSnap.bbsItems),
    ra_bill_id: billNumber,
    memberGroups: prevSnap.bbsItems.memberGroups.map((g) => ({
      ...cloneDeep(g),
      rows: [],
    })),
  };

  const nextSnapshot: RaBillSnapshot = {
    projectSettings: nextSettings,
    boqItems: rolledBoqItems,
    bbsItems: nextBbs,
    includeBbs: prevSnap.includeBbs,
    includeProforma: prevSnap.includeProforma,
    enableRetention: prevSnap.enableRetention,
    retentionPercent: prevSnap.retentionPercent,
    retentionBase: prevSnap.retentionBase,
    enableTds: prevSnap.enableTds,
    tdsPercent: prevSnap.tdsPercent,
  };

  return {
    id: `bill-${site.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    siteId: site.id,
    billNumber,
    billType,
    billDate,
    invoiceNo: nextInvoiceNo,
    status: 'DRAFT',
    receivedAmount: 0,
    snapshot: nextSnapshot,
    cachedTotals: computeCachedTotalsFromSnapshot(nextSnapshot),
    updatedAt: nowIso,
  };
}

export interface ExistingBillingMigrationInput {
  settings: ProjectSettings;
  items: BOQItem[];
  bbs: BbsDocument;
  includeBbs: boolean;
  includeProforma: boolean;
}

/**
 * Seamless first-load migration:
 * 1. Creates Site #1 from existing Project Settings & saves existing RA-01 into SavedRaBill.
 * 2. Seeds Site #2 ("KARAD COMMERCIAL BLOCK", WO Value Rs. 14,50,000) with 1 realistic RA-01 draft.
 */
export function createInitialSitesAndBills(
  existing?: ExistingBillingMigrationInput
): MultiSiteStore {
  const nowIso = new Date().toISOString();
  const today = getTodayIsoDate();

  const srcSettings = existing?.settings ? cloneDeep(existing.settings) : cloneDeep(DEFAULT_SETTINGS);
  const srcItems =
    existing?.items && existing.items.length > 0
      ? cloneDeep(existing.items)
      : cloneDeep(INITIAL_BOQ_ITEMS);
  const srcBbs = existing?.bbs ? cloneDeep(existing.bbs) : cloneDeep(INITIAL_BBS_DOCUMENT);
  const includeBbs = existing?.includeBbs ?? false;
  const includeProforma = existing?.includeProforma ?? true;

  const site1Summary = computeBillingSummary(srcItems, srcSettings);
  const site1WoValue = round2(site1Summary.woTotal || site1Summary.woSubtotal || 1850000);
  const site1Name = (srcSettings.projectName || 'ALIBAUG T2').trim();

  const site1: SiteProfile = {
    id: 'site-alibaug-t2',
    name: site1Name,
    code: suggestSiteCode(site1Name) || 'ALB-T2',
    address:
      srcSettings.buyerAddress ||
      'Tower 2 Construction Site, Alibaug, Raigad, Maharashtra',
    clientName: srcSettings.buyerName || 'COWTOWN INFOTECH SERVICE LIMITED',
    clientGstin: srcSettings.buyerGstin || '',
    workOrderNo: srcSettings.woNo || '4700010539',
    workOrderValue: site1WoValue,
    workDescription:
      srcSettings.workDescription ||
      'Sub-Structure RCC, Shuttering & Waterproofing Works',
    siteEngineer: 'Supervisor Mahesh',
    startDate: '2026-09-01',
    expectedEndDate: '2027-06-30',
    status: 'ACTIVE',
    notes: 'Primary active tower contract migrated automatically with RA-01 billing data.',
    createdAt: nowIso,
  };

  const bill1Snapshot = buildSnapshotFromWorkspace({
    projectSettings: srcSettings,
    boqItems: srcItems,
    bbsItems: srcBbs,
    includeBbs,
    includeProforma,
  });

  const bill1: SavedRaBill = {
    id: 'bill-alibaug-ra01',
    siteId: site1.id,
    billNumber: (srcSettings.raBillNo || 'RA-01').trim(),
    billType: 'RA',
    billDate: srcSettings.invoiceDate || today,
    invoiceNo: srcSettings.invoiceNo || 'SS/26-27/01',
    status: 'SUBMITTED',
    receivedAmount: 0,
    snapshot: bill1Snapshot,
    cachedTotals: computeCachedTotalsFromSnapshot(bill1Snapshot),
    updatedAt: nowIso,
  };

  // Site #2: Sample Active Site ("KARAD COMMERCIAL BLOCK", WO Value Rs. 14,50,000)
  const site2: SiteProfile = {
    id: 'site-karad-commercial',
    name: 'KARAD COMMERCIAL BLOCK',
    code: 'KRD-CB',
    address: 'Plot 14, MIDC Commercial Corridor, Karad, Satara, Maharashtra',
    clientName: 'SAHYADRI INFRA DEVELOPERS PVT. LTD.',
    clientGstin: '27AAECS8412K1Z9',
    workOrderNo: 'WO/KRD/2026-27/108',
    workOrderValue: 1450000,
    workDescription: 'G+2 Commercial RCC Frame, Column Shuttering & AAC Block Masonry',
    siteEngineer: 'Rohan Patil',
    startDate: '2026-11-01',
    expectedEndDate: '2027-08-31',
    status: 'ACTIVE',
    notes: 'Second active site seeded for multi-site ERP switching & independent RA billing.',
    createdAt: nowIso,
  };

  const site2Settings: ProjectSettings = applySiteProfileToProjectSettings(site2, {
    ...cloneDeep(DEFAULT_SETTINGS),
    raBillNo: 'RA-01',
    invoiceNo: 'SS/KRD/26-27/01',
    invoiceDate: today,
    enableRetention: false,
    enableTds: false,
  });

  const site2BoqItems: BOQItem[] = [
    {
      id: 'krd-boq-1',
      srNo: '1',
      description: 'RCC M25 Grade Concrete & Shuttering for Plinth Beams & Ground Columns',
      sacCode: '995411',
      unit: 'Cum',
      woQty: 140,
      rate: 6200,
      previousQty: 0,
      remarks: 'Ground Floor Grid A-D',
      measurements: [
        {
          id: 'krd-m-1',
          location: 'Plinth Beams PB1-PB8',
          block: 'Grid A-D',
          nosOrArea: 8,
          heightOrBreadth: 0.45,
          length: 6.5,
          directQty: null,
        },
        {
          id: 'krd-m-2',
          location: 'Ground Floor Columns C1-C12',
          block: 'Grid A-D',
          nosOrArea: 12,
          heightOrBreadth: 0.36,
          length: 3.4,
          directQty: null,
        },
      ],
    },
    {
      id: 'krd-boq-2',
      srNo: '2',
      description: '200mm Thick AAC Block Masonry in CM 1:6 with Polymer Adhesive',
      sacCode: '995411',
      unit: 'Sqm',
      woQty: 420,
      rate: 860,
      previousQty: 0,
      remarks: 'External Peripheral Walls',
      measurements: [
        {
          id: 'krd-m-3',
          location: 'East & West External Wall',
          block: 'Ground Floor',
          nosOrArea: 2,
          heightOrBreadth: 3.2,
          length: 18.5,
          directQty: null,
        },
      ],
    },
  ];

  const bill2Snapshot = buildSnapshotFromWorkspace({
    projectSettings: site2Settings,
    boqItems: site2BoqItems,
    bbsItems: cloneDeep(INITIAL_BBS_DOCUMENT),
    includeBbs: false,
    includeProforma: true,
  });

  const bill2: SavedRaBill = {
    id: 'bill-karad-ra01',
    siteId: site2.id,
    billNumber: 'RA-01',
    billType: 'RA',
    billDate: today,
    invoiceNo: site2Settings.invoiceNo,
    status: 'DRAFT',
    receivedAmount: 0,
    snapshot: bill2Snapshot,
    cachedTotals: computeCachedTotalsFromSnapshot(bill2Snapshot),
    updatedAt: nowIso,
  };

  return {
    version: STORE_VERSION,
    activeSiteId: site1.id,
    sites: [site1, site2],
    siteBills: [bill1, bill2],
  };
}

/**
 * Auto-links existing unlinked SiteExpenses to matching SiteProfile.id (falling back to Site #1).
 */
export function migrateExpensesSiteLinks(
  expensesData: SiteExpensesData,
  sites: SiteProfile[]
): { nextData: SiteExpensesData; changed: boolean } {
  if (sites.length === 0) return { nextData: expensesData, changed: false };
  const fallbackSite = sites[0];
  const byName = new Map<string, SiteProfile>();
  for (const s of sites) {
    byName.set(s.name.trim().toLowerCase(), s);
  }

  let changed = false;
  const nextExpenses = expensesData.expenses.map((exp) => {
    if (exp.siteId && sites.some((s) => s.id === exp.siteId)) {
      return exp;
    }
    const matched = byName.get((exp.siteName || '').trim().toLowerCase()) || fallbackSite;
    changed = true;
    return {
      ...exp,
      siteId: matched.id,
      siteName: exp.siteName || matched.name,
    };
  });

  return {
    nextData: changed ? { ...expensesData, expenses: nextExpenses } : expensesData,
    changed,
  };
}

export function loadMultiSiteStore(
  existingMigrationInput?: ExistingBillingMigrationInput
): MultiSiteStore {
  try {
    const rawSites = localStorage.getItem(STORAGE_KEY_SITES);
    const rawBills = localStorage.getItem(STORAGE_KEY_SITE_BILLS);
    const rawActive = localStorage.getItem(STORAGE_KEY_ACTIVE_SITE);

    if (rawSites) {
      const parsedSites = JSON.parse(rawSites) as SiteProfile[];
      const parsedBills = rawBills ? (JSON.parse(rawBills) as SavedRaBill[]) : [];
      if (Array.isArray(parsedSites) && parsedSites.length > 0) {
        const activeSiteId =
          rawActive && parsedSites.some((s) => s.id === rawActive)
            ? rawActive
            : parsedSites[0].id;
        return {
          version: STORE_VERSION,
          activeSiteId,
          sites: parsedSites,
          siteBills: Array.isArray(parsedBills) ? parsedBills : [],
        };
      }
    }
  } catch {
    // Fall back to fresh migration
  }

  const migrated = createInitialSitesAndBills(existingMigrationInput);
  saveMultiSiteStore(migrated);
  return migrated;
}

export function saveMultiSiteStore(store: MultiSiteStore): void {
  try {
    localStorage.setItem(STORAGE_KEY_SITES, JSON.stringify(store.sites));
    localStorage.setItem(STORAGE_KEY_SITE_BILLS, JSON.stringify(store.siteBills));
    localStorage.setItem(STORAGE_KEY_ACTIVE_SITE, store.activeSiteId);
  } catch {
    // Ignore storage quota errors
  }
}
