/**
 * Complete Unified Backup & Restore JSON Engine for Airavata Business Suite
 *
 * Exports and restores ALL application records in a single schema-validated `.json`
 * snapshot:
 *  - Sites & Active Site ID
 *  - Saved Multi-RA Bills (RA-01, RA-02, Final Bill)
 *  - Project Settings, BOQ Items, BBS Document & Custom Shapes
 *  - Workers, Daily Attendance, Advances & Salary Settlements
 *  - Site Expenses, Vendor Settlements & Petty Cash Book
 *  - Vendor Master Profiles
 *
 * Guarantees strict schema validation BEFORE modifying any state or localStorage
 * so a corrupt or truncated file can NEVER wipe existing records.
 */

import type { BOQItem, ProjectSettings } from '../types/billing.ts';
import type { BbsDocument } from '../types/bbs.ts';
import type { SiteExpensesData } from '../types/expenses.ts';
import type { MultiSiteStore, SavedRaBill, SiteProfile } from '../types/sites.ts';
import type { VendorProfile } from '../types/vendors.ts';
import type { WorkforceData } from '../types/workers.ts';
import { getTodayLocalDate } from './dateUtils.ts';
import { validateImportedExpensesJson } from './expenseStorage.ts';
import { saveBlobFile } from './fileDownload.ts';
import { validateImportedWorkforceJson } from './workerStorage.ts';

export const UNIFIED_BACKUP_FORMAT = 'AIRAVATA_BUSINESS_SUITE_FULL_BACKUP';
export const UNIFIED_BACKUP_VERSION = 2;

export interface UnifiedBackupPayload {
  format: typeof UNIFIED_BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  sites: SiteProfile[];
  activeSiteId: string;
  siteBills: SavedRaBill[];
  projectSettings: ProjectSettings;
  boqItems: BOQItem[];
  bbsDocument: BbsDocument;
  includeBbs: boolean;
  workforce: WorkforceData;
  siteExpenses: SiteExpensesData;
  vendors: VendorProfile[];
}

export interface UnifiedBackupSummary {
  sitesCount: number;
  billsCount: number;
  workersCount: number;
  expensesCount: number;
  vendorsCount: number;
}

export function createUnifiedBackupPayload(input: {
  sites: SiteProfile[];
  activeSiteId: string;
  siteBills: SavedRaBill[];
  projectSettings: ProjectSettings;
  boqItems: BOQItem[];
  bbsDocument: BbsDocument;
  includeBbs: boolean;
  workforce: WorkforceData;
  siteExpenses: SiteExpensesData;
  vendors: VendorProfile[];
}): UnifiedBackupPayload {
  return {
    format: UNIFIED_BACKUP_FORMAT,
    version: UNIFIED_BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    sites: input.sites,
    activeSiteId: input.activeSiteId,
    siteBills: input.siteBills,
    projectSettings: input.projectSettings,
    boqItems: input.boqItems,
    bbsDocument: input.bbsDocument,
    includeBbs: Boolean(input.includeBbs),
    workforce: input.workforce,
    siteExpenses: input.siteExpenses,
    vendors: input.vendors,
  };
}

export function downloadUnifiedBackupJson(payload: UnifiedBackupPayload): string {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const filename = `Airavata_Full_Suite_Backup_${getTodayLocalDate()}.json`;
  const res = saveBlobFile(blob, filename, { extension: '.json' });
  return res.filename;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

/**
 * Strictly validates a parsed or raw JSON string for Unified Suite Backup.
 * Throws a descriptive Error without mutating any app state if invalid.
 */
export function validateUnifiedBackupJson(
  rawJson: string
): {
  payload: UnifiedBackupPayload;
  multiSiteStore: MultiSiteStore;
  summary: UnifiedBackupSummary;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Could not parse backup contents.');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Backup file must contain a valid JSON object.');
  }

  if (parsed.format !== UNIFIED_BACKUP_FORMAT) {
    throw new Error(
      'This file is not an Airavata Full Suite Backup (.json). Use the module-specific restore if importing a single-module backup.'
    );
  }

  if (!Array.isArray(parsed.sites) || parsed.sites.length === 0) {
    throw new Error('Backup file is missing valid Sites records.');
  }
  const validSites = (parsed.sites as unknown[]).filter(
    (s): s is SiteProfile =>
      isPlainObject(s) &&
      typeof s.id === 'string' &&
      s.id.trim().length > 0 &&
      typeof s.name === 'string' &&
      s.name.trim().length > 0
  );
  if (validSites.length === 0) {
    throw new Error('Backup file contains zero valid site profiles.');
  }

  if (!Array.isArray(parsed.siteBills)) {
    throw new Error('Backup file is missing the saved RA Bills array.');
  }
  const validSiteIds = new Set(validSites.map((s) => s.id));
  const validBills = (parsed.siteBills as unknown[]).filter(
    (b): b is SavedRaBill =>
      isPlainObject(b) &&
      typeof b.id === 'string' &&
      typeof b.siteId === 'string' &&
      validSiteIds.has(b.siteId) &&
      isPlainObject(b.snapshot)
  );

  const activeSiteId =
    typeof parsed.activeSiteId === 'string' && validSiteIds.has(parsed.activeSiteId)
      ? parsed.activeSiteId
      : validSites[0].id;

  if (!isPlainObject(parsed.projectSettings)) {
    throw new Error('Backup file is missing valid Project Settings.');
  }
  if (!Array.isArray(parsed.boqItems)) {
    throw new Error('Backup file is missing valid BOQ items.');
  }
  if (!isPlainObject(parsed.bbsDocument)) {
    throw new Error('Backup file is missing valid BBS document data.');
  }

  // Validate nested workforce & expenses payloads using their strict validators
  const workforce = validateImportedWorkforceJson(
    JSON.stringify(parsed.workforce ?? {})
  );
  const siteExpenses = validateImportedExpensesJson(parsed.siteExpenses ?? {});
  if (!siteExpenses) {
    throw new Error('Backup file is missing valid Site Expenses data.');
  }

  const vendors: VendorProfile[] = Array.isArray(parsed.vendors)
    ? (parsed.vendors as unknown[]).filter(
        (v): v is VendorProfile =>
          isPlainObject(v) &&
          typeof v.id === 'string' &&
          typeof v.name === 'string' &&
          v.name.trim().length > 0
      )
    : [];

  const validatedPayload: UnifiedBackupPayload = {
    format: UNIFIED_BACKUP_FORMAT,
    version:
      typeof parsed.version === 'number' && Number.isFinite(parsed.version)
        ? parsed.version
        : UNIFIED_BACKUP_VERSION,
    exportedAt:
      typeof parsed.exportedAt === 'string'
        ? parsed.exportedAt
        : new Date().toISOString(),
    sites: validSites,
    activeSiteId,
    siteBills: validBills,
    projectSettings: parsed.projectSettings as unknown as ProjectSettings,
    boqItems: parsed.boqItems as BOQItem[],
    bbsDocument: parsed.bbsDocument as unknown as BbsDocument,
    includeBbs: Boolean(parsed.includeBbs),
    workforce,
    siteExpenses,
    vendors,
  };

  return {
    payload: validatedPayload,
    multiSiteStore: {
      version: 1,
      sites: validSites,
      activeSiteId,
      siteBills: validBills,
    },
    summary: {
      sitesCount: validSites.length,
      billsCount: validBills.length,
      workersCount: workforce.workers.length,
      expensesCount: siteExpenses.expenses.length,
      vendorsCount: vendors.length,
    },
  };
}
