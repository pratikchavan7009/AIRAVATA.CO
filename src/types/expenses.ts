export const STANDARD_EXPENSE_CATEGORIES = [
  'Materials',
  'Machinery & Shuttering',
  'Transport & Hamali',
  'Fuel & Diesel',
  'Food & Tea',
  'Tools & Hardware',
  'Site Overheads',
  'Safety & Misc',
] as const;

export type ExpenseCategory =
  | (typeof STANDARD_EXPENSE_CATEGORIES)[number]
  | (string & {});

export type ExpensePaymentStatus = 'PAID' | 'PENDING';

export type ExpensePaymentMode = 'Cash' | 'UPI' | 'Bank' | 'Credit';

export type SettlementPaymentMode = 'Cash' | 'UPI' | 'Bank';

export const EXPENSE_UNITS = [
  'Bags',
  'Kg',
  'MT',
  'Cum',
  'Sqm',
  'Hrs',
  'Days',
  'Trips',
  'Ltr',
  'Nos',
  'LS',
] as const;

export const GST_RATES = [5, 12, 18, 28] as const;

export interface SiteExpense {
  id: string;
  /** Linked SiteProfile.id (auto-migrated for existing records) */
  siteId?: string;
  /** YYYY-MM-DD */
  date: string;
  siteName: string;
  category: ExpenseCategory;
  title: string;
  vendorName: string;
  billNo?: string;
  qty?: number | null;
  unit?: string;
  unitRate?: number | null;
  /** Total invoice/expense amount in INR */
  amount: number;
  hasGst: boolean;
  gstPercent?: number;
  /** Derived taxable base when hasGst is true (amount / (1 + gst%/100)) */
  taxableValue?: number;
  /** Derived GST input credit amount when hasGst is true */
  gstAmount?: number;
  paymentStatus: ExpensePaymentStatus;
  /** Equals amount when PAID, 0 or partial amount (< amount) when PENDING */
  paidAmount: number;
  paymentMode: ExpensePaymentMode;
  paidBy: string;
  note?: string;
  /** Optional canvas-compressed JPEG receipt thumbnail (max 500px width, quality 0.55) */
  receiptThumbDataUrl?: string;
}

export interface PettyCashEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Linked SiteProfile.id for multi-site ERP */
  siteId?: string;
  siteName: string;
  type: 'CASH_IN' | 'CASH_RETURN';
  amount: number;
  givenToOrBy: string;
  mode: SettlementPaymentMode;
  note: string;
}

export interface VendorSettlementAllocation {
  expenseId: string;
  amount: number;
}

export interface VendorSettlement {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  vendorName: string;
  amount: number;
  mode: SettlementPaymentMode;
  linkedExpenseIds: string[];
  /** Optional exact per-expense allocation breakdown for accurate reconciliation */
  allocations?: VendorSettlementAllocation[];
  note?: string;
}

export interface PettyCashLedgerRow {
  id: string;
  date: string;
  siteName: string;
  kind: 'CASH_IN' | 'CASH_RETURN' | 'CASH_EXPENSE' | 'CASH_SETTLEMENT';
  particulars: string;
  partyOrPerson: string;
  mode: SettlementPaymentMode;
  cashIn: number;
  cashOut: number;
  runningBalance: number;
  note?: string;
  sourceId: string;
}

export interface SiteCashflowSnapshot {
  periodLabel: string;
  raBillGross: number;
  raBillNetReceivable: number;
  raBillNo: string;
  workersEarnedTotal: number;
  workersAdvancesTotal: number;
  workersPaidOutTotal: number;
  workersOutflowTotal: number;
  siteExpensesTotal: number;
  siteExpensesPaid: number;
  siteExpensesPending: number;
  totalSiteCost: number;
  estimatedNetMargin: number;
  marginPercent: number;
  costRatioPercent: number;
}

export interface SiteExpensesData {
  version: number;
  expenses: SiteExpense[];
  pettyCash: PettyCashEntry[];
  vendorSettlements: VendorSettlement[];
}

export interface ExpenseKpiMetrics {
  totalExpenses: number;
  expenseCount: number;
  paidOutTotal: number;
  paidCash: number;
  paidUpi: number;
  paidBank: number;
  paidOther: number;
  pendingUdhaarTotal: number;
  pendingCount: number;
  partialCount: number;
  gstItcTotal: number;
  gstBillsCount: number;
}

export interface CategoryBreakdownItem {
  category: string;
  total: number;
  count: number;
  percent: number;
  pending: number;
}

export interface DailySpendPoint {
  date: string; // YYYY-MM-DD
  dayLabel: string; // "01".."31" or "DD MMM"
  total: number;
  paid: number;
  pending: number;
  count: number;
}

export interface VendorUdhaarSummary {
  vendorName: string;
  totalBilled: number;
  totalPaid: number;
  pendingBalance: number;
  pendingBillsCount: number;
  totalBillsCount: number;
  lastBillDate: string;
}

export interface ParsedExpenseDraft {
  id: string;
  date: string;
  siteName: string;
  category: ExpenseCategory;
  title: string;
  vendorName: string;
  billNo?: string;
  qty?: number | null;
  unit?: string;
  unitRate?: number | null;
  amount: number;
  hasGst: boolean;
  gstPercent: number;
  paymentStatus: ExpensePaymentStatus;
  paidAmount: number;
  paymentMode: ExpensePaymentMode;
  paidBy: string;
  note?: string;
  selected: boolean;
}
