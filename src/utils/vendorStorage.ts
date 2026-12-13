import {
  STANDARD_EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type SiteExpense,
  type SiteExpensesData,
  type VendorSettlement,
} from '../types/expenses.ts';
import type {
  VendorDeleteMode,
  VendorMasterLedgerSummary,
  VendorProfile,
} from '../types/vendors.ts';
import {
  getExpensePaidAmount,
  getExpensePendingAmount,
  roundMoney,
} from './expenseCalculator.ts';

export const VENDOR_MASTER_STORAGE_KEY = 'airavata_vendors_v1';

export function normalizeVendorKey(name: string): string {
  return (name || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function inferPrimaryCategoryForVendor(expenses: SiteExpense[]): ExpenseCategory {
  if (expenses.length === 0) return STANDARD_EXPENSE_CATEGORIES[0];
  const counts = new Map<string, number>();
  for (const exp of expenses) {
    const cat = (exp.category || '').trim() || STANDARD_EXPENSE_CATEGORIES[0];
    counts.set(cat, (counts.get(cat) || 0) + 1);
  }
  let best: string = STANDARD_EXPENSE_CATEGORIES[0];
  let bestCount = -1;
  for (const [cat, count] of counts.entries()) {
    if (count > bestCount) {
      best = cat;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Seamless first-load migration: scans all existing SiteExpense records and creates
 * VendorProfile entries for every unique vendorName not already present in Vendor Master.
 */
export function migrateVendorsFromExpenses(
  existingVendors: VendorProfile[],
  expenses: SiteExpense[]
): { vendors: VendorProfile[]; addedCount: number } {
  const existingKeys = new Set<string>(
    existingVendors.map((v) => normalizeVendorKey(v.name))
  );

  // Group expenses by normalized vendor name
  const grouped = new Map<string, { displayName: string; items: SiteExpense[] }>();
  for (const exp of expenses) {
    const rawName = (exp.vendorName || '').trim();
    if (!rawName) continue;
    const key = normalizeVendorKey(rawName);
    if (existingKeys.has(key)) continue;
    const bucket = grouped.get(key);
    if (!bucket) {
      grouped.set(key, { displayName: rawName, items: [exp] });
    } else {
      bucket.items.push(exp);
    }
  }

  if (grouped.size === 0) {
    return { vendors: existingVendors, addedCount: 0 };
  }

  const nowIso = new Date().toISOString();
  const migrated: VendorProfile[] = [];
  let idx = 0;
  for (const [, bucket] of grouped.entries()) {
    idx += 1;
    const earliestDate = bucket.items
      .map((e) => e.date)
      .filter(Boolean)
      .sort()[0];
    migrated.push({
      id: `vnd-mig-${idx}-${normalizeVendorKey(bucket.displayName).replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`,
      name: bucket.displayName,
      tradeCategory: inferPrimaryCategoryForVendor(bucket.items),
      openingUdhaar: 0,
      createdAt: earliestDate ? `${earliestDate}T09:00:00.000Z` : nowIso,
    });
  }

  return {
    vendors: [...existingVendors, ...migrated],
    addedCount: migrated.length,
  };
}

export function loadVendorProfiles(expensesForMigration: SiteExpense[] = []): VendorProfile[] {
  let stored: VendorProfile[] = [];
  let hadSavedList = false;

  try {
    const raw = localStorage.getItem(VENDOR_MASTER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        hadSavedList = true;
        stored = parsed
          .filter((v): v is VendorProfile => Boolean(v && typeof v === 'object' && v.name))
          .map((v) => ({
            ...v,
            id: String(v.id || `vnd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
            name: String(v.name).trim(),
            tradeCategory:
              (typeof v.tradeCategory === 'string' && v.tradeCategory.trim()) ||
              STANDARD_EXPENSE_CATEGORIES[0],
            openingUdhaar: Math.max(0, roundMoney(Number(v.openingUdhaar) || 0)),
            createdAt: v.createdAt || new Date().toISOString(),
          }));
      }
    }
  } catch {
    stored = [];
  }

  // Always auto-migrate on first load (when storage key doesn't exist yet)
  if (!hadSavedList && expensesForMigration.length > 0) {
    const { vendors } = migrateVendorsFromExpenses(stored, expensesForMigration);
    saveVendorProfiles(vendors);
    return vendors;
  }

  return stored;
}

export function saveVendorProfiles(vendors: VendorProfile[]): void {
  try {
    localStorage.setItem(VENDOR_MASTER_STORAGE_KEY, JSON.stringify(vendors));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export interface UpsertVendorInput {
  id?: string;
  name: string;
  tradeCategory: ExpenseCategory;
  phone?: string;
  gstin?: string;
  address?: string;
  bankOrUpi?: string;
  openingUdhaar: number;
  notes?: string;
}

export function upsertVendorProfile(
  vendors: VendorProfile[],
  input: UpsertVendorInput
): {
  vendors: VendorProfile[];
  saved: VendorProfile;
  previousName?: string;
  wasRenamed: boolean;
} {
  const cleanName = input.name.trim();
  const nowIso = new Date().toISOString();
  const existing = input.id ? vendors.find((v) => v.id === input.id) : undefined;

  if (existing) {
    const updated: VendorProfile = {
      ...existing,
      name: cleanName,
      tradeCategory: input.tradeCategory || STANDARD_EXPENSE_CATEGORIES[0],
      phone: input.phone?.trim() || undefined,
      gstin: input.gstin?.trim().toUpperCase() || undefined,
      address: input.address?.trim() || undefined,
      bankOrUpi: input.bankOrUpi?.trim() || undefined,
      openingUdhaar: Math.max(0, roundMoney(Number(input.openingUdhaar) || 0)),
      notes: input.notes?.trim() || undefined,
      updatedAt: nowIso,
    };
    const wasRenamed = normalizeVendorKey(existing.name) !== normalizeVendorKey(cleanName) || existing.name !== cleanName;
    return {
      vendors: vendors.map((v) => (v.id === existing.id ? updated : v)),
      saved: updated,
      previousName: existing.name,
      wasRenamed,
    };
  }

  const created: VendorProfile = {
    id: `vnd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    tradeCategory: input.tradeCategory || STANDARD_EXPENSE_CATEGORIES[0],
    phone: input.phone?.trim() || undefined,
    gstin: input.gstin?.trim().toUpperCase() || undefined,
    address: input.address?.trim() || undefined,
    bankOrUpi: input.bankOrUpi?.trim() || undefined,
    openingUdhaar: Math.max(0, roundMoney(Number(input.openingUdhaar) || 0)),
    notes: input.notes?.trim() || undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return {
    vendors: [...vendors, created],
    saved: created,
    wasRenamed: false,
  };
}

/**
 * Renames a vendor across ALL linked SiteExpenses and VendorSettlements so
 * editing a vendor's name never orphans historical ledger entries.
 */
export function renameVendorAcrossExpensesData(
  data: SiteExpensesData,
  oldName: string,
  newName: string
): { nextData: SiteExpensesData; updatedExpensesCount: number; updatedSettlementsCount: number } {
  const oldKey = normalizeVendorKey(oldName);
  const cleanNew = newName.trim();
  if (!oldKey || !cleanNew) {
    return { nextData: data, updatedExpensesCount: 0, updatedSettlementsCount: 0 };
  }

  let updatedExpensesCount = 0;
  const nextExpenses = data.expenses.map((exp) => {
    if (normalizeVendorKey(exp.vendorName) === oldKey) {
      updatedExpensesCount += 1;
      return { ...exp, vendorName: cleanNew };
    }
    return exp;
  });

  let updatedSettlementsCount = 0;
  const nextSettlements = data.vendorSettlements.map((st) => {
    if (normalizeVendorKey(st.vendorName) === oldKey) {
      updatedSettlementsCount += 1;
      return { ...st, vendorName: cleanNew };
    }
    return st;
  });

  if (updatedExpensesCount === 0 && updatedSettlementsCount === 0) {
    return { nextData: data, updatedExpensesCount: 0, updatedSettlementsCount: 0 };
  }

  return {
    nextData: {
      ...data,
      expenses: nextExpenses,
      vendorSettlements: nextSettlements,
    },
    updatedExpensesCount,
    updatedSettlementsCount,
  };
}

/**
 * Safely deletes a vendor from Vendor Master with explicit support for:
 * - 'PROFILE_ONLY': removes the VendorProfile while keeping historical SiteExpenses intact
 * - 'WITH_LINKED_BILLS': removes the VendorProfile AND all linked SiteExpenses & VendorSettlements
 */
export function deleteVendorFromData(
  vendors: VendorProfile[],
  expensesData: SiteExpensesData,
  target: { vendorId?: string; vendorName: string },
  mode: VendorDeleteMode
): {
  nextVendors: VendorProfile[];
  nextExpensesData: SiteExpensesData;
  removedBillsCount: number;
} {
  const targetKey = normalizeVendorKey(target.vendorName);
  const nextVendors = vendors.filter((v) => {
    if (target.vendorId && v.id === target.vendorId) return false;
    if (normalizeVendorKey(v.name) === targetKey) return false;
    return true;
  });

  if (mode === 'PROFILE_ONLY') {
    return {
      nextVendors,
      nextExpensesData: expensesData,
      removedBillsCount: 0,
    };
  }

  const remainingExpenses = expensesData.expenses.filter(
    (e) => normalizeVendorKey(e.vendorName) !== targetKey
  );
  const removedBillsCount = expensesData.expenses.length - remainingExpenses.length;
  const remainingSettlements = expensesData.vendorSettlements.filter(
    (s) => normalizeVendorKey(s.vendorName) !== targetKey
  );

  return {
    nextVendors,
    nextExpensesData: {
      ...expensesData,
      expenses: remainingExpenses,
      vendorSettlements: remainingSettlements,
    },
    removedBillsCount,
  };
}

/**
 * Computes unallocated settlement amounts (e.g., settlements applied toward openingUdhaar
 * rather than specific bill IDs).
 */
export function computeUnallocatedSettlementAmount(settlement: VendorSettlement): number {
  const totalAmt = Math.max(0, roundMoney(Number(settlement.amount) || 0));
  if (!settlement.allocations || settlement.allocations.length === 0) {
    // If linkedExpenseIds is empty, entire amount is unallocated (applies to openingUdhaar)
    return settlement.linkedExpenseIds.length === 0 ? totalAmt : 0;
  }
  const allocated = roundMoney(
    settlement.allocations.reduce((sum, a) => sum + Math.max(0, Number(a.amount) || 0), 0)
  );
  return Math.max(0, roundMoney(totalAmt - allocated));
}

/**
 * Synchronized Vendor Master + Expenses + Settlements Ledger Engine.
 * Pending Udhaar = max(0, openingUdhaar + sum(pending amounts of vendor's expenses) - unallocated settlements).
 */
export function computeVendorMasterSummaries(params: {
  vendors: VendorProfile[];
  expenses: SiteExpense[];
  settlements: VendorSettlement[];
  onlyWithPending?: boolean;
  includeZeroBillProfiles?: boolean;
}): VendorMasterLedgerSummary[] {
  const {
    vendors,
    expenses,
    settlements,
    onlyWithPending = false,
    includeZeroBillProfiles = true,
  } = params;

  const map = new Map<string, VendorMasterLedgerSummary>();

  // 1. Seed registered Vendor Master profiles first
  if (includeZeroBillProfiles) {
    for (const profile of vendors) {
      const key = normalizeVendorKey(profile.name);
      if (!key) continue;
      const opening = Math.max(0, roundMoney(Number(profile.openingUdhaar) || 0));
      map.set(key, {
        profile,
        vendorName: profile.name,
        tradeCategory: profile.tradeCategory,
        openingUdhaar: opening,
        unallocatedSettlements: 0,
        billsTotal: 0,
        totalBilled: opening,
        totalPaid: 0,
        pendingBalance: opening,
        pendingBillsCount: 0,
        totalBillsCount: 0,
        lastBillDate: '',
      });
    }
  }

  // Lookup profile by normalized name for expenses whose vendor is registered
  const profileByKey = new Map<string, VendorProfile>();
  for (const v of vendors) {
    profileByKey.set(normalizeVendorKey(v.name), v);
  }

  // 2. Accumulate expenses
  for (const exp of expenses) {
    const rawName = (exp.vendorName || '').trim();
    if (!rawName) continue;
    const key = normalizeVendorKey(rawName);
    const amt = Math.max(0, roundMoney(Number(exp.amount) || 0));
    const paid = getExpensePaidAmount(exp);
    const pending = getExpensePendingAmount(exp);

    let entry = map.get(key);
    if (!entry) {
      const matchedProfile = profileByKey.get(key);
      const opening = matchedProfile
        ? Math.max(0, roundMoney(Number(matchedProfile.openingUdhaar) || 0))
        : 0;
      entry = {
        profile: matchedProfile,
        vendorName: matchedProfile?.name || rawName,
        tradeCategory: matchedProfile?.tradeCategory || exp.category,
        openingUdhaar: opening,
        unallocatedSettlements: 0,
        billsTotal: 0,
        totalBilled: opening,
        totalPaid: 0,
        pendingBalance: opening,
        pendingBillsCount: 0,
        totalBillsCount: 0,
        lastBillDate: '',
      };
      map.set(key, entry);
    }

    entry.billsTotal = roundMoney(entry.billsTotal + amt);
    entry.totalBilled = roundMoney(entry.openingUdhaar + entry.billsTotal);
    entry.totalPaid = roundMoney(entry.totalPaid + paid);
    entry.totalBillsCount += 1;
    if (pending > 0) entry.pendingBillsCount += 1;
    if (exp.date && exp.date > entry.lastBillDate) entry.lastBillDate = exp.date;
  }

  // 3. Apply unallocated settlements (payments against openingUdhaar)
  const unallocatedByKey = new Map<string, number>();
  for (const st of settlements) {
    const key = normalizeVendorKey(st.vendorName);
    const unalloc = computeUnallocatedSettlementAmount(st);
    if (unalloc > 0) {
      unallocatedByKey.set(key, roundMoney((unallocatedByKey.get(key) || 0) + unalloc));
    }
  }

  // 4. Finalize synchronized pendingBalance per vendor
  const results: VendorMasterLedgerSummary[] = [];
  for (const [key, entry] of map.entries()) {
    const unalloc = unallocatedByKey.get(key) || 0;
    entry.unallocatedSettlements = unalloc;
    const billsPending = roundMoney(
      expenses
        .filter((e) => normalizeVendorKey(e.vendorName) === key)
        .reduce((sum, e) => sum + getExpensePendingAmount(e), 0)
    );
    entry.totalPaid = roundMoney(entry.totalPaid + unalloc);
    entry.pendingBalance = Math.max(
      0,
      roundMoney(entry.openingUdhaar + billsPending - unalloc)
    );

    if (onlyWithPending && entry.pendingBalance <= 0.004) {
      continue;
    }
    results.push(entry);
  }

  return results.sort((a, b) => {
    if (b.pendingBalance !== a.pendingBalance) {
      return b.pendingBalance - a.pendingBalance;
    }
    if (b.totalBilled !== a.totalBilled) {
      return b.totalBilled - a.totalBilled;
    }
    return a.vendorName.localeCompare(b.vendorName);
  });
}
