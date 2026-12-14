import type {
  PettyCashEntry,
  SiteExpense,
  SiteExpensesData,
  VendorSettlement,
} from '../types/expenses.ts';
import { getTodayIsoDate } from './workerCalculator.ts';
import { normalizeExpenseRecord } from './expenseCalculator.ts';

export const STORAGE_KEY_SITE_EXPENSES = 'airavata_site_expenses_v1';

function buildMonthDate(monthKey: string, dayOffsetFromEnd: number, todayDay: number): string {
  const safeDay = Math.max(1, Math.min(todayDay, todayDay - dayOffsetFromEnd));
  return `${monthKey}-${String(safeDay).padStart(2, '0')}`;
}

/**
 * Seeds 7 realistic Indian construction site expenses for the current month
 * plus 1 initial Rs. 25,000 Petty Cash Cash-In entry.
 */
export function createSampleSiteExpensesData(
  defaultSiteName = 'ALIBAUG T2',
  todayIso = getTodayIsoDate()
): SiteExpensesData {
  const site = (defaultSiteName || 'ALIBAUG T2').trim();
  const monthKey = todayIso.slice(0, 7);
  const todayDay = Math.max(1, Number(todayIso.slice(8, 10)) || 12);

  const rawExpenses: Omit<SiteExpense, 'taxableValue' | 'gstAmount'>[] = [
    {
      id: 'exp-sample-1',
      date: buildMonthDate(monthKey, 0, todayDay),
      siteName: site,
      category: 'Tools & Hardware',
      title: 'Binding Wire 40kg & Cover Blocks',
      vendorName: 'Shinde Hardware',
      billNo: 'SH-418',
      qty: 40,
      unit: 'Kg',
      unitRate: 115,
      amount: 4600,
      hasGst: false,
      paymentStatus: 'PENDING',
      paidAmount: 0,
      paymentMode: 'Credit',
      paidBy: 'Supervisor Mahesh',
      note: '18-gauge binding wire + 40mm/50mm cover blocks for footing steel',
    },
    {
      id: 'exp-sample-2',
      date: buildMonthDate(monthKey, 1, todayDay),
      siteName: site,
      category: 'Transport & Hamali',
      title: 'River Sand Unloading & Shifting',
      vendorName: 'Local Tempo',
      billNo: 'TMP-09',
      qty: 2,
      unit: 'Trips',
      unitRate: 1600,
      amount: 3200,
      hasGst: false,
      paymentStatus: 'PAID',
      paidAmount: 3200,
      paymentMode: 'Cash',
      paidBy: 'Supervisor Mahesh',
      note: 'Unloading near Tower 2 batching yard',
    },
    {
      id: 'exp-sample-3',
      date: buildMonthDate(monthKey, 2, todayDay),
      siteName: site,
      category: 'Fuel & Diesel',
      title: 'Diesel 35 Ltr for Concrete Mixer & Vibrator',
      vendorName: 'HP Petrol Pump',
      billNo: 'HP-8821',
      qty: 35,
      unit: 'Ltr',
      unitRate: 95,
      amount: 3325,
      hasGst: false,
      paymentStatus: 'PAID',
      paidAmount: 3325,
      paymentMode: 'UPI',
      paidBy: 'Self',
      note: 'Two 20L cans filled for PCC & footing concreting',
    },
    {
      id: 'exp-sample-4',
      date: buildMonthDate(monthKey, 2, todayDay),
      siteName: site,
      category: 'Food & Tea',
      title: 'Workers Morning & Evening Tea',
      vendorName: 'Site Chai & Snacks',
      qty: null,
      unit: 'LS',
      unitRate: null,
      amount: 480,
      hasGst: false,
      paymentStatus: 'PAID',
      paidAmount: 480,
      paymentMode: 'Cash',
      paidBy: 'Supervisor Mahesh',
      note: 'Chai & vada pav during late concreting shift',
    },
    {
      id: 'exp-sample-5',
      date: buildMonthDate(monthKey, 4, todayDay),
      siteName: site,
      category: 'Machinery & Shuttering',
      title: 'Acro Spans & Props 15-Day Hire',
      vendorName: 'Patil Shuttering Works',
      billNo: 'PSW-104',
      qty: 15,
      unit: 'Days',
      unitRate: null,
      amount: 12500,
      hasGst: false,
      paymentStatus: 'PENDING',
      paidAmount: 5000,
      paymentMode: 'Credit',
      paidBy: 'Self',
      note: 'Rs. 5,000 advance paid via UPI; balance Rs. 7,500 on return',
    },
    {
      id: 'exp-sample-6',
      date: buildMonthDate(monthKey, 5, todayDay),
      siteName: site,
      category: 'Materials',
      title: 'OPC 53 Grade Cement 30 Bags',
      vendorName: 'Mahavir Traders',
      billNo: 'MT/26-27/119',
      qty: 30,
      unit: 'Bags',
      unitRate: 380,
      amount: 11400,
      hasGst: true,
      gstPercent: 18,
      paymentStatus: 'PAID',
      paidAmount: 11400,
      paymentMode: 'Bank',
      paidBy: 'Office',
      note: 'GST tax invoice received for ITC claim',
    },
    {
      id: 'exp-sample-7',
      date: buildMonthDate(monthKey, 6, todayDay),
      siteName: site,
      category: 'Site Overheads',
      title: 'Site Room Rent & Drinking Water Tanker',
      vendorName: 'Alibaug Site Utilities',
      billNo: 'UTL-12',
      qty: null,
      unit: 'LS',
      unitRate: null,
      amount: 4500,
      hasGst: false,
      paymentStatus: 'PAID',
      paidAmount: 4500,
      paymentMode: 'UPI',
      paidBy: 'Self',
      note: 'Labour store room monthly rent + 2000L drinking water',
    },
  ];

  const pettyCash: PettyCashEntry[] = [
    {
      id: 'pc-sample-1',
      date: buildMonthDate(monthKey, 7, todayDay),
      siteName: site,
      type: 'CASH_IN',
      amount: 25000,
      givenToOrBy: 'Supervisor Mahesh',
      mode: 'Cash',
      note: 'Initial monthly site petty cash float handed over to site',
    },
  ];

  return {
    version: 1,
    expenses: rawExpenses.map((e) => normalizeExpenseRecord(e)),
    pettyCash,
    vendorSettlements: [],
  };
}

export function loadSiteExpensesData(defaultSiteName = 'ALIBAUG T2'): SiteExpensesData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SITE_EXPENSES);
    if (!raw) {
      const seed = createSampleSiteExpensesData(defaultSiteName);
      localStorage.setItem(STORAGE_KEY_SITE_EXPENSES, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as Partial<SiteExpensesData>;
    const validated = validateImportedExpensesJson(parsed);
    if (validated) return validated;
    return createSampleSiteExpensesData(defaultSiteName);
  } catch {
    return createSampleSiteExpensesData(defaultSiteName);
  }
}

export function saveSiteExpensesData(data: SiteExpensesData): void {
  try {
    localStorage.setItem(STORAGE_KEY_SITE_EXPENSES, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function validateImportedExpensesJson(
  payload: unknown
): SiteExpensesData | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Partial<SiteExpensesData>;
  if (!Array.isArray(obj.expenses)) return null;

  const expenses: SiteExpense[] = [];
  for (const item of obj.expenses) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<SiteExpense>;
    if (!e.id || !e.date || typeof e.amount !== 'number') continue;
    expenses.push(
      normalizeExpenseRecord({
        id: String(e.id),
        date: String(e.date),
        siteId:
          typeof e.siteId === 'string' && e.siteId.trim() ? e.siteId : undefined,
        siteName: String(e.siteName || 'Default Site'),
        category: String(e.category || 'Materials'),
        title: String(e.title || 'Site Expense'),
        vendorName: String(e.vendorName || 'Local Vendor'),
        billNo: e.billNo ? String(e.billNo) : undefined,
        qty: typeof e.qty === 'number' ? e.qty : null,
        unit: e.unit ? String(e.unit) : undefined,
        unitRate: typeof e.unitRate === 'number' ? e.unitRate : null,
        amount: Number(e.amount) || 0,
        hasGst: Boolean(e.hasGst),
        gstPercent: typeof e.gstPercent === 'number' ? e.gstPercent : 18,
        paymentStatus: e.paymentStatus === 'PENDING' ? 'PENDING' : 'PAID',
        paidAmount: typeof e.paidAmount === 'number' ? e.paidAmount : Number(e.amount) || 0,
        paymentMode:
          e.paymentMode === 'UPI' ||
          e.paymentMode === 'Bank' ||
          e.paymentMode === 'Credit'
            ? e.paymentMode
            : 'Cash',
        paidBy: String(e.paidBy || 'Self'),
        note: e.note ? String(e.note) : undefined,
        receiptThumbDataUrl:
          typeof e.receiptThumbDataUrl === 'string' &&
          e.receiptThumbDataUrl.startsWith('data:image/')
            ? e.receiptThumbDataUrl
            : undefined,
      })
    );
  }

  const pettyCash: PettyCashEntry[] = Array.isArray(obj.pettyCash)
    ? obj.pettyCash
        .filter((p): p is PettyCashEntry => Boolean(p && typeof p === 'object' && p.id && p.date))
        .map((p) => ({
          id: String(p.id),
          date: String(p.date),
          siteId:
            typeof p.siteId === 'string' && p.siteId.trim() ? p.siteId : undefined,
          siteName: String(p.siteName || 'Default Site'),
          type: p.type === 'CASH_RETURN' ? 'CASH_RETURN' : 'CASH_IN',
          amount: Math.max(0, Number(p.amount) || 0),
          givenToOrBy: String(p.givenToOrBy || 'Site'),
          mode: p.mode === 'UPI' || p.mode === 'Bank' ? p.mode : 'Cash',
          note: String(p.note || ''),
        }))
    : [];

  const vendorSettlements: VendorSettlement[] = Array.isArray(obj.vendorSettlements)
    ? obj.vendorSettlements
        .filter((v): v is VendorSettlement => Boolean(v && typeof v === 'object' && v.id && v.date))
        .map((v) => ({
          id: String(v.id),
          date: String(v.date),
          vendorName: String(v.vendorName || 'Vendor'),
          amount: Math.max(0, Number(v.amount) || 0),
          mode: v.mode === 'UPI' || v.mode === 'Bank' ? v.mode : 'Cash',
          linkedExpenseIds: Array.isArray(v.linkedExpenseIds)
            ? v.linkedExpenseIds.map(String)
            : [],
          note: v.note ? String(v.note) : undefined,
        }))
    : [];

  return {
    version: 1,
    expenses,
    pettyCash,
    vendorSettlements,
  };
}
