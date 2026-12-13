import {
  STANDARD_EXPENSE_CATEGORIES,
  type CategoryBreakdownItem,
  type DailySpendPoint,
  type ExpenseKpiMetrics,
  type ExpensePaymentMode,
  type ExpensePaymentStatus,
  type PettyCashEntry,
  type PettyCashLedgerRow,
  type SettlementPaymentMode,
  type SiteCashflowSnapshot,
  type SiteExpense,
  type SiteExpensesData,
  type VendorSettlement,
  type VendorSettlementAllocation,
  type VendorUdhaarSummary,
} from '../types/expenses.ts';

export function roundMoney(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function computeExpenseGstBreakdown(
  amount: number,
  hasGst: boolean,
  gstPercent = 18
): { taxableValue: number; gstAmount: number } {
  const safeAmt = Math.max(0, roundMoney(Number(amount) || 0));
  if (!hasGst || safeAmt <= 0) {
    return { taxableValue: safeAmt, gstAmount: 0 };
  }
  const pct = Math.max(0, Math.min(100, Number(gstPercent) || 0));
  if (pct <= 0) {
    return { taxableValue: safeAmt, gstAmount: 0 };
  }
  const taxableValue = roundMoney(safeAmt / (1 + pct / 100));
  const gstAmount = roundMoney(safeAmt - taxableValue);
  return { taxableValue, gstAmount };
}

export function getExpensePaidAmount(expense: SiteExpense): number {
  const amt = Math.max(0, roundMoney(Number(expense.amount) || 0));
  if (expense.paymentStatus === 'PAID') return amt;
  const rawPaid = Math.max(0, roundMoney(Number(expense.paidAmount) || 0));
  return Math.min(amt, rawPaid);
}

export function getExpensePendingAmount(expense: SiteExpense): number {
  const amt = Math.max(0, roundMoney(Number(expense.amount) || 0));
  const paid = getExpensePaidAmount(expense);
  return Math.max(0, roundMoney(amt - paid));
}

export type ExpenseDisplayStatus = 'PAID' | 'PARTIAL' | 'PENDING';

export function getExpenseDisplayStatus(expense: SiteExpense): ExpenseDisplayStatus {
  const pending = getExpensePendingAmount(expense);
  if (pending <= 0 || expense.paymentStatus === 'PAID') return 'PAID';
  const paid = getExpensePaidAmount(expense);
  return paid > 0 ? 'PARTIAL' : 'PENDING';
}

export function normalizeExpenseRecord(
  input: Omit<SiteExpense, 'taxableValue' | 'gstAmount'> & {
    taxableValue?: number;
    gstAmount?: number;
  }
): SiteExpense {
  const qty =
    typeof input.qty === 'number' && Number.isFinite(input.qty) && input.qty > 0
      ? input.qty
      : null;
  const unitRate =
    typeof input.unitRate === 'number' &&
    Number.isFinite(input.unitRate) &&
    input.unitRate > 0
      ? input.unitRate
      : null;

  const rawAmount =
    Number.isFinite(input.amount) && input.amount > 0
      ? input.amount
      : qty !== null && unitRate !== null
        ? qty * unitRate
        : 0;
  const amount = Math.max(0, roundMoney(rawAmount));

  const hasGst = Boolean(input.hasGst);
  const gstPercent = hasGst ? Number(input.gstPercent) || 18 : 0;
  const { taxableValue, gstAmount } = computeExpenseGstBreakdown(
    amount,
    hasGst,
    gstPercent
  );

  let paymentStatus: ExpensePaymentStatus =
    input.paymentStatus === 'PENDING' ? 'PENDING' : 'PAID';
  let paidAmount =
    paymentStatus === 'PAID'
      ? amount
      : Math.min(amount, Math.max(0, roundMoney(Number(input.paidAmount) || 0)));

  if (paymentStatus === 'PENDING' && amount > 0 && paidAmount >= amount) {
    paymentStatus = 'PAID';
    paidAmount = amount;
  }

  let paymentMode: ExpensePaymentMode = input.paymentMode || 'Cash';
  if (paymentStatus === 'PAID' && paymentMode === 'Credit') {
    paymentMode = 'Cash';
  }

  return {
    ...input,
    qty,
    unitRate,
    amount,
    hasGst,
    gstPercent: hasGst ? gstPercent : undefined,
    taxableValue,
    gstAmount,
    paymentStatus,
    paidAmount,
    paymentMode,
    siteName: (input.siteName || '').trim() || 'Default Site',
    category: (input.category || '').trim() || STANDARD_EXPENSE_CATEGORIES[0],
    title: (input.title || '').trim() || 'Site Expense',
    vendorName: (input.vendorName || '').trim() || 'Local Vendor',
    paidBy: (input.paidBy || '').trim() || 'Self',
  };
}

export interface ExpenseFilterCriteria {
  /** YYYY-MM or 'ALL' */
  monthKey: string;
  allMonths: boolean;
  siteName: string; // 'ALL' or exact site name
  searchQuery: string;
  category: string; // 'ALL' or category
  status: 'ALL' | 'PAID' | 'PENDING';
  paymentMode: 'ALL' | ExpensePaymentMode;
}

export function filterExpenses(
  expenses: SiteExpense[],
  criteria: ExpenseFilterCriteria
): SiteExpense[] {
  const q = criteria.searchQuery.trim().toLowerCase();
  return expenses
    .filter((exp) => {
      if (!criteria.allMonths && criteria.monthKey && criteria.monthKey !== 'ALL') {
        if (!exp.date.startsWith(criteria.monthKey)) return false;
      }
      if (criteria.siteName && criteria.siteName !== 'ALL') {
        if (exp.siteName.toLowerCase() !== criteria.siteName.toLowerCase()) {
          return false;
        }
      }
      if (criteria.category && criteria.category !== 'ALL') {
        if (exp.category !== criteria.category) return false;
      }
      if (criteria.status === 'PAID' && getExpensePendingAmount(exp) > 0) {
        return false;
      }
      if (criteria.status === 'PENDING' && getExpensePendingAmount(exp) <= 0) {
        return false;
      }
      if (criteria.paymentMode && criteria.paymentMode !== 'ALL') {
        if (exp.paymentMode !== criteria.paymentMode) return false;
      }
      if (q) {
        const hay = [
          exp.title,
          exp.vendorName,
          exp.billNo || '',
          exp.category,
          exp.paidBy,
          exp.siteName,
          exp.note || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return b.id.localeCompare(a.id);
    });
}

export function computeExpenseKpis(
  expenses: SiteExpense[],
  vendorSettlements: VendorSettlement[] = []
): ExpenseKpiMetrics {
  let totalExpenses = 0;
  let paidOutTotal = 0;
  let paidCash = 0;
  let paidUpi = 0;
  let paidBank = 0;
  let paidOther = 0;
  let pendingUdhaarTotal = 0;
  let pendingCount = 0;
  let partialCount = 0;
  let gstItcTotal = 0;
  let gstBillsCount = 0;

  // Map settlement amounts by expenseId so settled portions on Credit bills are attributed
  // to the actual settlement payment mode (Cash / UPI / Bank) without double-counting.
  const settledByExp = new Map<string, { total: number; cash: number; upi: number; bank: number }>();
  for (const s of vendorSettlements) {
    if (s.allocations && s.allocations.length > 0) {
      for (const alloc of s.allocations) {
        const cur = settledByExp.get(alloc.expenseId) || {
          total: 0,
          cash: 0,
          upi: 0,
          bank: 0,
        };
        cur.total = roundMoney(cur.total + alloc.amount);
        if (s.mode === 'Cash') cur.cash = roundMoney(cur.cash + alloc.amount);
        else if (s.mode === 'UPI') cur.upi = roundMoney(cur.upi + alloc.amount);
        else if (s.mode === 'Bank') cur.bank = roundMoney(cur.bank + alloc.amount);
        settledByExp.set(alloc.expenseId, cur);
      }
    }
  }

  for (const exp of expenses) {
    const amt = Math.max(0, roundMoney(Number(exp.amount) || 0));
    const paid = getExpensePaidAmount(exp);
    const pending = getExpensePendingAmount(exp);

    totalExpenses += amt;
    paidOutTotal += paid;
    pendingUdhaarTotal += pending;

    if (paid > 0) {
      const settledInfo = settledByExp.get(exp.id);
      if (settledInfo && settledInfo.total > 0) {
        const directPaid = roundMoney(Math.max(0, paid - settledInfo.total));
        paidCash += settledInfo.cash;
        paidUpi += settledInfo.upi;
        paidBank += settledInfo.bank;
        if (directPaid > 0) {
          if (exp.paymentMode === 'Cash') paidCash += directPaid;
          else if (exp.paymentMode === 'UPI') paidUpi += directPaid;
          else if (exp.paymentMode === 'Bank') paidBank += directPaid;
          else paidOther += directPaid;
        }
      } else if (exp.paymentMode === 'Cash') paidCash += paid;
      else if (exp.paymentMode === 'UPI') paidUpi += paid;
      else if (exp.paymentMode === 'Bank') paidBank += paid;
      else paidOther += paid;
    }

    if (pending > 0) {
      pendingCount += 1;
      if (paid > 0) partialCount += 1;
    }

    if (exp.hasGst) {
      const { gstAmount } = computeExpenseGstBreakdown(amt, true, exp.gstPercent ?? 18);
      if (gstAmount > 0) {
        gstItcTotal += gstAmount;
        gstBillsCount += 1;
      }
    }
  }

  return {
    totalExpenses: roundMoney(totalExpenses),
    expenseCount: expenses.length,
    paidOutTotal: roundMoney(paidOutTotal),
    paidCash: roundMoney(paidCash),
    paidUpi: roundMoney(paidUpi),
    paidBank: roundMoney(paidBank),
    paidOther: roundMoney(paidOther),
    pendingUdhaarTotal: roundMoney(pendingUdhaarTotal),
    pendingCount,
    partialCount,
    gstItcTotal: roundMoney(gstItcTotal),
    gstBillsCount,
  };
}

export function computeCategoryBreakdown(
  expenses: SiteExpense[]
): CategoryBreakdownItem[] {
  const map = new Map<string, { total: number; count: number; pending: number }>();
  let grandTotal = 0;

  for (const exp of expenses) {
    const amt = Math.max(0, roundMoney(Number(exp.amount) || 0));
    const pending = getExpensePendingAmount(exp);
    grandTotal += amt;
    const prev = map.get(exp.category) || { total: 0, count: 0, pending: 0 };
    map.set(exp.category, {
      total: roundMoney(prev.total + amt),
      count: prev.count + 1,
      pending: roundMoney(prev.pending + pending),
    });
  }

  return Array.from(map.entries())
    .map(([category, info]) => ({
      category,
      total: info.total,
      count: info.count,
      pending: info.pending,
      percent: grandTotal > 0 ? Math.round((info.total / grandTotal) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.total - a.total);
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

export function computeDailySpendTrend(
  expenses: SiteExpense[],
  monthKey: string,
  allMonths: boolean
): DailySpendPoint[] {
  if (!allMonths && /^\d{4}-\d{2}$/.test(monthKey)) {
    const [yStr, mStr] = monthKey.split('-');
    const year = Number(yStr);
    const month = Number(mStr);
    const daysInMonth = new Date(year, month, 0).getDate();

    const byDate = new Map<
      string,
      { total: number; paid: number; pending: number; count: number }
    >();
    for (const exp of expenses) {
      if (!exp.date.startsWith(monthKey)) continue;
      const amt = Math.max(0, roundMoney(Number(exp.amount) || 0));
      const paid = getExpensePaidAmount(exp);
      const pending = getExpensePendingAmount(exp);
      const prev = byDate.get(exp.date) || { total: 0, paid: 0, pending: 0, count: 0 };
      byDate.set(exp.date, {
        total: roundMoney(prev.total + amt),
        paid: roundMoney(prev.paid + paid),
        pending: roundMoney(prev.pending + pending),
        count: prev.count + 1,
      });
    }

    const points: DailySpendPoint[] = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const dd = String(day).padStart(2, '0');
      const iso = `${monthKey}-${dd}`;
      const bucket = byDate.get(iso) || { total: 0, paid: 0, pending: 0, count: 0 };
      points.push({
        date: iso,
        dayLabel: dd,
        total: bucket.total,
        paid: bucket.paid,
        pending: bucket.pending,
        count: bucket.count,
      });
    }
    return points;
  }

  // All Months: group chronologically by active expense dates (up to last 31 active days)
  const byDate = new Map<
    string,
    { total: number; paid: number; pending: number; count: number }
  >();
  for (const exp of expenses) {
    const amt = Math.max(0, roundMoney(Number(exp.amount) || 0));
    const paid = getExpensePaidAmount(exp);
    const pending = getExpensePendingAmount(exp);
    const prev = byDate.get(exp.date) || { total: 0, paid: 0, pending: 0, count: 0 };
    byDate.set(exp.date, {
      total: roundMoney(prev.total + amt),
      paid: roundMoney(prev.paid + paid),
      pending: roundMoney(prev.pending + pending),
      count: prev.count + 1,
    });
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-31)
    .map(([iso, bucket]) => {
      const parts = iso.split('-');
      const mIdx = Math.max(0, Math.min(11, Number(parts[1]) - 1));
      const dayLabel = `${parts[2]} ${SHORT_MONTHS[mIdx]}`;
      return {
        date: iso,
        dayLabel,
        total: bucket.total,
        paid: bucket.paid,
        pending: bucket.pending,
        count: bucket.count,
      };
    });
}

export function computeVendorUdhaarSummaries(
  expenses: SiteExpense[]
): VendorUdhaarSummary[] {
  const map = new Map<string, VendorUdhaarSummary>();
  for (const exp of expenses) {
    const key = exp.vendorName.trim().toLowerCase();
    const amt = Math.max(0, roundMoney(Number(exp.amount) || 0));
    const paid = getExpensePaidAmount(exp);
    const pending = getExpensePendingAmount(exp);
    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        vendorName: exp.vendorName.trim(),
        totalBilled: amt,
        totalPaid: paid,
        pendingBalance: pending,
        pendingBillsCount: pending > 0 ? 1 : 0,
        totalBillsCount: 1,
        lastBillDate: exp.date,
      });
    } else {
      existing.totalBilled = roundMoney(existing.totalBilled + amt);
      existing.totalPaid = roundMoney(existing.totalPaid + paid);
      existing.pendingBalance = roundMoney(existing.pendingBalance + pending);
      if (pending > 0) existing.pendingBillsCount += 1;
      existing.totalBillsCount += 1;
      if (exp.date > existing.lastBillDate) existing.lastBillDate = exp.date;
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    if (b.pendingBalance !== a.pendingBalance) {
      return b.pendingBalance - a.pendingBalance;
    }
    return b.totalBilled - a.totalBilled;
  });
}

export function computePettyCashNetFloat(
  entries: PettyCashEntry[],
  cashExpensesPaid: number
): { totalCashIn: number; totalCashReturn: number; cashSpent: number; balanceInHand: number } {
  let totalCashIn = 0;
  let totalCashReturn = 0;
  for (const entry of entries) {
    const amt = Math.max(0, roundMoney(Number(entry.amount) || 0));
    if (entry.type === 'CASH_IN') totalCashIn += amt;
    else totalCashReturn += amt;
  }
  const cashSpent = Math.max(0, roundMoney(cashExpensesPaid));
  return {
    totalCashIn: roundMoney(totalCashIn),
    totalCashReturn: roundMoney(totalCashReturn),
    cashSpent,
    balanceInHand: roundMoney(totalCashIn - totalCashReturn - cashSpent),
  };
}

export function formatIndianMoney(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const isWhole = Math.abs(safe - Math.round(safe)) < 0.005;
  return safe.toLocaleString('en-IN', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Compresses an uploaded receipt image on an offscreen HTMLCanvasElement to
 * max 500px width, JPEG quality 0.55 so localStorage stays lightweight.
 */
export function compressReceiptImageToDataUrl(
  file: File,
  maxWidth = 500,
  quality = 0.55
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read receipt image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid or corrupted image file.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable for image compression.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        try {
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          resolve(dataUrl);
        } catch {
          reject(new Error('Failed to compress receipt image.'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------------------
// PART 2: VENDOR SETTLEMENT ENGINE (FIFO OR SELECTED BILLS)
// ---------------------------------------------------------------------------

export interface ApplyVendorSettlementInput {
  vendorName: string;
  amount: number;
  date: string;
  mode: SettlementPaymentMode;
  note?: string;
  /** Optional explicit bill IDs to pay; when omitted or empty, applies FIFO (oldest pending first) */
  selectedExpenseIds?: string[];
  /** When true, allows payment amount exceeding pending bills to remain unallocated (reducing Opening Udhaar) */
  allowUnallocatedOverflow?: boolean;
}

export interface ApplyVendorSettlementResult {
  nextData: SiteExpensesData;
  settlement: VendorSettlement;
  appliedTotal: number;
  allocations: VendorSettlementAllocation[];
}

export function applyVendorSettlement(
  data: SiteExpensesData,
  input: ApplyVendorSettlementInput
): ApplyVendorSettlementResult {
  const vendorKey = input.vendorName.trim().toLowerCase();
  const requestedAmount = Math.max(0, roundMoney(Number(input.amount) || 0));
  const selectedSet =
    input.selectedExpenseIds && input.selectedExpenseIds.length > 0
      ? new Set(input.selectedExpenseIds)
      : null;

  // Identify eligible pending bills for this vendor in FIFO order (oldest date first)
  const pendingTargets = data.expenses
    .filter((exp) => {
      if (exp.vendorName.trim().toLowerCase() !== vendorKey) return false;
      if (getExpensePendingAmount(exp) <= 0) return false;
      if (selectedSet && !selectedSet.has(exp.id)) return false;
      return true;
    })
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return a.id.localeCompare(b.id);
    });

  let remaining = requestedAmount;
  const allocations: VendorSettlementAllocation[] = [];
  const allocationById = new Map<string, number>();

  for (const bill of pendingTargets) {
    if (remaining <= 0.004) break;
    const due = getExpensePendingAmount(bill);
    const applyAmt = roundMoney(Math.min(remaining, due));
    if (applyAmt > 0) {
      allocations.push({ expenseId: bill.id, amount: applyAmt });
      allocationById.set(bill.id, applyAmt);
      remaining = roundMoney(remaining - applyAmt);
    }
  }

  const appliedTotal = roundMoney(
    allocations.reduce((sum, a) => sum + a.amount, 0)
  );
  const effectiveAmount = input.allowUnallocatedOverflow
    ? requestedAmount
    : appliedTotal > 0
      ? appliedTotal
      : requestedAmount;

  const updatedExpenses = data.expenses.map((exp) => {
    const addPaid = allocationById.get(exp.id);
    if (!addPaid) return exp;
    const nextPaid = roundMoney(Math.min(exp.amount, getExpensePaidAmount(exp) + addPaid));
    const isFullyPaid = nextPaid >= roundMoney(exp.amount) - 0.004;
    return {
      ...exp,
      paidAmount: isFullyPaid ? roundMoney(exp.amount) : nextPaid,
      paymentStatus: (isFullyPaid ? 'PAID' : 'PENDING') as ExpensePaymentStatus,
      // Keep original paymentMode intact (e.g. 'Credit') so Cash settlements
      // recorded in vendorSettlements are never double-counted in Petty Cash Book.
    };
  });

  const settlement: VendorSettlement = {
    id: `vset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: input.date,
    vendorName: input.vendorName.trim(),
    amount: effectiveAmount,
    mode: input.mode,
    linkedExpenseIds: allocations.map((a) => a.expenseId),
    allocations,
    note: input.note?.trim() || undefined,
  };

  return {
    nextData: {
      ...data,
      expenses: updatedExpenses,
      vendorSettlements: [settlement, ...data.vendorSettlements],
    },
    settlement,
    appliedTotal,
    allocations,
  };
}

// ---------------------------------------------------------------------------
// PART 2: CHRONOLOGICAL PETTY CASH RUNNING-BALANCE LEDGER
// ---------------------------------------------------------------------------

export interface PettyCashBookSummary {
  rows: PettyCashLedgerRow[];
  totalCashIn: number;
  totalCashReturn: number;
  cashExpensesOut: number;
  cashSettlementsOut: number;
  totalCashOut: number;
  balanceInHand: number;
}

export interface PettyCashFilterOptions {
  monthKey?: string;
  allMonths?: boolean;
  siteName?: string;
}

export function buildPettyCashLedger(
  data: SiteExpensesData,
  options: PettyCashFilterOptions = {}
): PettyCashBookSummary {
  const { monthKey = '', allMonths = true, siteName = 'ALL' } = options;

  const matchesPeriod = (isoDate: string) => {
    if (allMonths || !monthKey || monthKey === 'ALL') return true;
    return isoDate.startsWith(monthKey);
  };

  const matchesSite = (rowSite: string) => {
    if (!siteName || siteName === 'ALL') return true;
    return rowSite.trim().toLowerCase() === siteName.trim().toLowerCase();
  };

  // Track total settlement allocations per expense so partial-cash bills never double-count
  const settledPerExpense = new Map<string, number>();
  const expenseById = new Map<string, SiteExpense>();
  for (const exp of data.expenses) {
    expenseById.set(exp.id, exp);
  }

  for (const s of data.vendorSettlements) {
    if (s.allocations && s.allocations.length > 0) {
      for (const alloc of s.allocations) {
        settledPerExpense.set(
          alloc.expenseId,
          roundMoney((settledPerExpense.get(alloc.expenseId) || 0) + alloc.amount)
        );
      }
    }
  }

  const rawRows: Array<Omit<PettyCashLedgerRow, 'runningBalance'> & { sortOrder: number }> = [];

  // 1. Petty Cash-In / Cash-Return Float Entries
  for (const entry of data.pettyCash) {
    if (!matchesPeriod(entry.date) || !matchesSite(entry.siteName)) continue;
    const amt = Math.max(0, roundMoney(Number(entry.amount) || 0));
    if (amt <= 0) continue;
    const isIn = entry.type === 'CASH_IN';
    rawRows.push({
      id: `pc-${entry.id}`,
      date: entry.date,
      siteName: entry.siteName,
      kind: isIn ? 'CASH_IN' : 'CASH_RETURN',
      particulars: isIn
        ? `Site Cash / Imprest Given (${entry.mode})`
        : `Site Cash Returned (${entry.mode})`,
      partyOrPerson: entry.givenToOrBy,
      mode: entry.mode,
      cashIn: isIn ? amt : 0,
      cashOut: isIn ? 0 : amt,
      note: entry.note,
      sourceId: entry.id,
      sortOrder: isIn ? 0 : 1,
    });
  }

  // 2. Cash-Mode Site Expenses (net of any settlement allocations on the same bill)
  for (const exp of data.expenses) {
    if (exp.paymentMode !== 'Cash') continue;
    if (!matchesPeriod(exp.date) || !matchesSite(exp.siteName)) continue;
    const paid = getExpensePaidAmount(exp);
    const settledAmt = settledPerExpense.get(exp.id) || 0;
    const directCash = roundMoney(Math.max(0, paid - settledAmt));
    if (directCash <= 0) continue;
    rawRows.push({
      id: `exp-${exp.id}`,
      date: exp.date,
      siteName: exp.siteName,
      kind: 'CASH_EXPENSE',
      particulars: `${exp.title} (${exp.category})`,
      partyOrPerson: exp.vendorName,
      mode: 'Cash',
      cashIn: 0,
      cashOut: directCash,
      note: exp.billNo ? `Bill #${exp.billNo}${exp.note ? ` - ${exp.note}` : ''}` : exp.note,
      sourceId: exp.id,
      sortOrder: 2,
    });
  }

  // 3. Cash-Mode Vendor Settlements
  for (const s of data.vendorSettlements) {
    if (s.mode !== 'Cash') continue;
    if (!matchesPeriod(s.date)) continue;
    const linkedSite =
      s.linkedExpenseIds.length > 0
        ? expenseById.get(s.linkedExpenseIds[0])?.siteName || ''
        : '';
    if (siteName !== 'ALL' && linkedSite && !matchesSite(linkedSite)) continue;
    const amt = Math.max(0, roundMoney(Number(s.amount) || 0));
    if (amt <= 0) continue;
    rawRows.push({
      id: `set-${s.id}`,
      date: s.date,
      siteName: linkedSite || 'All Sites',
      kind: 'CASH_SETTLEMENT',
      particulars: `Vendor Udhaar Settlement (${s.linkedExpenseIds.length || 1} ${
        s.linkedExpenseIds.length === 1 ? 'bill' : 'bills'
      })`,
      partyOrPerson: s.vendorName,
      mode: 'Cash',
      cashIn: 0,
      cashOut: amt,
      note: s.note,
      sourceId: s.id,
      sortOrder: 3,
    });
  }

  // Chronological sort: oldest date first, Cash-In before Cash-Out on same date
  rawRows.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.id.localeCompare(b.id);
  });

  let running = 0;
  let totalCashIn = 0;
  let totalCashReturn = 0;
  let cashExpensesOut = 0;
  let cashSettlementsOut = 0;

  const rows: PettyCashLedgerRow[] = rawRows.map(({ sortOrder: _s, ...row }) => {
    running = roundMoney(running + row.cashIn - row.cashOut);
    if (row.kind === 'CASH_IN') totalCashIn = roundMoney(totalCashIn + row.cashIn);
    else if (row.kind === 'CASH_RETURN')
      totalCashReturn = roundMoney(totalCashReturn + row.cashOut);
    else if (row.kind === 'CASH_EXPENSE')
      cashExpensesOut = roundMoney(cashExpensesOut + row.cashOut);
    else if (row.kind === 'CASH_SETTLEMENT')
      cashSettlementsOut = roundMoney(cashSettlementsOut + row.cashOut);

    return {
      ...row,
      runningBalance: running,
    };
  });

  const totalCashOut = roundMoney(totalCashReturn + cashExpensesOut + cashSettlementsOut);

  return {
    rows,
    totalCashIn,
    totalCashReturn,
    cashExpensesOut,
    cashSettlementsOut,
    totalCashOut,
    balanceInHand: roundMoney(totalCashIn - totalCashOut),
  };
}

// ---------------------------------------------------------------------------
// PART 2: WHATSAPP VENDOR LEDGER FORMATTER (CLEAN PLAIN TEXT)
// ---------------------------------------------------------------------------

export function formatVendorWhatsAppLedger(params: {
  contractorName: string;
  projectName: string;
  periodLabel: string;
  vendor: VendorUdhaarSummary;
  bills: SiteExpense[];
  settlements: VendorSettlement[];
}): string {
  const { contractorName, projectName, periodLabel, vendor, bills, settlements } = params;
  const formatD = (iso: string) => {
    const p = iso.split('-');
    return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : iso;
  };

  const lines: string[] = [
    `*${contractorName || 'SS Construction'} - Vendor Account Statement*`,
    `Project: ${projectName || 'Site'}`,
    `Supplier: *${vendor.vendorName}*`,
    `Period: ${periodLabel}`,
    `--------------------------------`,
    `Total Billed (${vendor.totalBillsCount} bills): Rs. ${formatIndianMoney(vendor.totalBilled)}`,
    `Total Paid: Rs. ${formatIndianMoney(vendor.totalPaid)}`,
    `*Pending Balance (Udhaar): Rs. ${formatIndianMoney(vendor.pendingBalance)}*`,
  ];

  const pendingBills = bills
    .filter((b) => getExpensePendingAmount(b) > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (pendingBills.length > 0) {
    lines.push('', '*Pending Bills:*');
    pendingBills.forEach((b, idx) => {
      const due = getExpensePendingAmount(b);
      const ref = b.billNo ? ` (#${b.billNo})` : '';
      lines.push(
        `${idx + 1}. ${formatD(b.date)} - ${b.title}${ref}: Bill Rs. ${formatIndianMoney(
          b.amount
        )} | Due Rs. ${formatIndianMoney(due)}`
      );
    });
  }

  if (settlements.length > 0) {
    lines.push('', '*Recent Settlements Paid:*');
    settlements.slice(0, 5).forEach((s) => {
      lines.push(
        `- ${formatD(s.date)}: Rs. ${formatIndianMoney(s.amount)} via ${s.mode}${
          s.note ? ` (${s.note})` : ''
        }`
      );
    });
  }

  lines.push('', 'Please verify and confirm. Thank you.');
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// PART 2: READ-ONLY COMBINED SITE CASHFLOW & MARGIN SNAPSHOT
// ---------------------------------------------------------------------------

export function computeSiteCashflowSnapshot(params: {
  periodLabel: string;
  raBillNo: string;
  raBillGross: number;
  raBillNetReceivable: number;
  workersEarnedTotal: number;
  workersAdvancesTotal: number;
  workersPaidOutTotal: number;
  siteExpensesTotal: number;
  siteExpensesPaid: number;
  siteExpensesPending: number;
}): SiteCashflowSnapshot {
  const raBillGross = Math.max(0, roundMoney(params.raBillGross));
  const raBillNetReceivable = Math.max(0, roundMoney(params.raBillNetReceivable));
  const workersEarnedTotal = Math.max(0, roundMoney(params.workersEarnedTotal));
  const workersAdvancesTotal = Math.max(0, roundMoney(params.workersAdvancesTotal));
  const workersPaidOutTotal = Math.max(0, roundMoney(params.workersPaidOutTotal));
  // Total monthly workforce cost = total wages/salaries earned + any extra advance outflow beyond earned
  const workersOutflowTotal = Math.max(
    workersEarnedTotal,
    roundMoney(workersPaidOutTotal + workersAdvancesTotal)
  );
  const siteExpensesTotal = Math.max(0, roundMoney(params.siteExpensesTotal));
  const siteExpensesPaid = Math.max(0, roundMoney(params.siteExpensesPaid));
  const siteExpensesPending = Math.max(0, roundMoney(params.siteExpensesPending));

  const totalSiteCost = roundMoney(workersOutflowTotal + siteExpensesTotal);
  const referenceRaValue = raBillNetReceivable > 0 ? raBillNetReceivable : raBillGross;
  const estimatedNetMargin = roundMoney(referenceRaValue - totalSiteCost);
  const marginPercent =
    referenceRaValue > 0 ? Math.round((estimatedNetMargin / referenceRaValue) * 1000) / 10 : 0;
  const costRatioPercent =
    referenceRaValue > 0
      ? Math.min(100, Math.max(0, Math.round((totalSiteCost / referenceRaValue) * 1000) / 10))
      : 0;

  return {
    periodLabel: params.periodLabel,
    raBillGross,
    raBillNetReceivable,
    raBillNo: params.raBillNo,
    workersEarnedTotal,
    workersAdvancesTotal,
    workersPaidOutTotal,
    workersOutflowTotal,
    siteExpensesTotal,
    siteExpensesPaid,
    siteExpensesPending,
    totalSiteCost,
    estimatedNetMargin,
    marginPercent,
    costRatioPercent,
  };
}

// ---------------------------------------------------------------------------
// PART 4: MULTI-SITE CONSOLIDATED EXPENSE SUMMARY (OVERVIEW — ALL SITES)
// ---------------------------------------------------------------------------

export interface SiteSummarySourceProfile {
  id: string;
  name: string;
  code: string;
  status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
}

export interface SiteExpenseSummaryRow {
  siteId?: string;
  siteName: string;
  siteCode: string;
  status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
  billsCount: number;
  totalExpense: number;
  paidAmount: number;
  pendingUdhaar: number;
  pendingBillsCount: number;
  gstItc: number;
  gstBillsCount: number;
  pettyCashBalance: number;
  sharePercent: number;
}

export interface AllSitesExpenseSummary {
  rows: SiteExpenseSummaryRow[];
  periodExpenses: SiteExpense[];
  grandTotalExpenses: number;
  totalBillsCount: number;
  grandTotalPaid: number;
  paidPercent: number;
  grandTotalPending: number;
  pendingBillsCount: number;
  grandTotalGstItc: number;
  gstBillsCount: number;
  grandTotalPettyCash: number;
}

export function computeAllSitesExpenseSummary(params: {
  sites: SiteSummarySourceProfile[];
  data: SiteExpensesData;
  monthKey: string;
  allMonths: boolean;
}): AllSitesExpenseSummary {
  const { sites, data, monthKey, allMonths } = params;

  const periodExpenses = filterExpenses(data.expenses, {
    monthKey,
    allMonths,
    siteName: 'ALL',
    searchQuery: '',
    category: 'ALL',
    status: 'ALL',
    paymentMode: 'ALL',
  });

  // Index known sites by id, lowercase name, and lowercase code
  const siteById = new Map<string, SiteSummarySourceProfile>();
  const siteByName = new Map<string, SiteSummarySourceProfile>();
  const siteByCode = new Map<string, SiteSummarySourceProfile>();
  for (const s of sites) {
    siteById.set(s.id, s);
    siteByName.set(s.name.trim().toLowerCase(), s);
    siteByCode.set(s.code.trim().toLowerCase(), s);
  }

  const bucketMap = new Map<
    string,
    {
      siteId?: string;
      siteName: string;
      siteCode: string;
      status: 'ACTIVE' | 'ON_HOLD' | 'COMPLETED';
      expenses: SiteExpense[];
    }
  >();

  // Seed all registered SiteProfiles first so zero-spend sites still appear
  for (const s of sites) {
    bucketMap.set(s.id, {
      siteId: s.id,
      siteName: s.name,
      siteCode: s.code,
      status: s.status,
      expenses: [],
    });
  }

  // Group period expenses into their matching site bucket
  for (const exp of periodExpenses) {
    const nameKey = exp.siteName.trim().toLowerCase();
    const matched =
      (exp.siteId ? siteById.get(exp.siteId) : undefined) ||
      siteByName.get(nameKey) ||
      siteByCode.get(nameKey);

    if (matched) {
      bucketMap.get(matched.id)!.expenses.push(exp);
    } else {
      const customKey = `custom:${nameKey || 'unassigned'}`;
      let existing = bucketMap.get(customKey);
      if (!existing) {
        const displayName = exp.siteName.trim() || 'Unassigned Site';
        existing = {
          siteId: undefined,
          siteName: displayName,
          siteCode: displayName.slice(0, 6).toUpperCase().replace(/\s+/g, '-'),
          status: 'ACTIVE',
          expenses: [],
        };
        bucketMap.set(customKey, existing);
      }
      existing.expenses.push(exp);
    }
  }

  const rawRows: Omit<SiteExpenseSummaryRow, 'sharePercent'>[] = [];
  let grandTotalExpenses = 0;
  let totalBillsCount = 0;
  let grandTotalPaid = 0;
  let grandTotalPending = 0;
  let pendingBillsCount = 0;
  let grandTotalGstItc = 0;
  let gstBillsCount = 0;
  let grandTotalPettyCash = 0;

  for (const bucket of bucketMap.values()) {
    const kpi = computeExpenseKpis(bucket.expenses, data.vendorSettlements);
    const petty = buildPettyCashLedger(data, {
      monthKey,
      allMonths,
      siteName: bucket.siteName,
    });

    grandTotalExpenses = roundMoney(grandTotalExpenses + kpi.totalExpenses);
    totalBillsCount += kpi.expenseCount;
    grandTotalPaid = roundMoney(grandTotalPaid + kpi.paidOutTotal);
    grandTotalPending = roundMoney(grandTotalPending + kpi.pendingUdhaarTotal);
    pendingBillsCount += kpi.pendingCount;
    grandTotalGstItc = roundMoney(grandTotalGstItc + kpi.gstItcTotal);
    gstBillsCount += kpi.gstBillsCount;
    grandTotalPettyCash = roundMoney(grandTotalPettyCash + petty.balanceInHand);

    rawRows.push({
      siteId: bucket.siteId,
      siteName: bucket.siteName,
      siteCode: bucket.siteCode,
      status: bucket.status,
      billsCount: kpi.expenseCount,
      totalExpense: kpi.totalExpenses,
      paidAmount: kpi.paidOutTotal,
      pendingUdhaar: kpi.pendingUdhaarTotal,
      pendingBillsCount: kpi.pendingCount,
      gstItc: kpi.gstItcTotal,
      gstBillsCount: kpi.gstBillsCount,
      pettyCashBalance: petty.balanceInHand,
    });
  }

  const rows: SiteExpenseSummaryRow[] = rawRows
    .map((r) => ({
      ...r,
      sharePercent:
        grandTotalExpenses > 0
          ? Math.round((r.totalExpense / grandTotalExpenses) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => {
      if (b.totalExpense !== a.totalExpense) return b.totalExpense - a.totalExpense;
      if (b.pendingUdhaar !== a.pendingUdhaar) return b.pendingUdhaar - a.pendingUdhaar;
      return a.siteName.localeCompare(b.siteName);
    });

  const paidPercent =
    grandTotalExpenses > 0
      ? Math.min(100, Math.round((grandTotalPaid / grandTotalExpenses) * 1000) / 10)
      : 0;

  return {
    rows,
    periodExpenses,
    grandTotalExpenses,
    totalBillsCount,
    grandTotalPaid,
    paidPercent,
    grandTotalPending,
    pendingBillsCount,
    grandTotalGstItc,
    gstBillsCount,
    grandTotalPettyCash,
  };
}
