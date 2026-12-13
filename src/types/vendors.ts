import type { ExpenseCategory } from './expenses.ts';

export interface VendorProfile {
  id: string;
  name: string;
  tradeCategory: ExpenseCategory;
  phone?: string;
  gstin?: string;
  address?: string;
  bankOrUpi?: string;
  /** Old pending credit / opening Udhaar from before using the app (default 0) */
  openingUdhaar: number;
  notes?: string;
  createdAt: string;
  updatedAt?: string;
}

export type VendorDeleteMode = 'PROFILE_ONLY' | 'WITH_LINKED_BILLS';

export interface VendorMasterLedgerSummary {
  /** Matched VendorProfile when registered in Vendor Master */
  profile?: VendorProfile;
  vendorName: string;
  tradeCategory?: ExpenseCategory;
  openingUdhaar: number;
  unallocatedSettlements: number;
  /** Bills total (excluding openingUdhaar) */
  billsTotal: number;
  /** Opening Udhaar + billsTotal */
  totalBilled: number;
  /** Paid on bills + unallocated settlements */
  totalPaid: number;
  /** Synchronized pending Udhaar = max(0, openingUdhaar + sum(pending bills) - unallocatedSettlements) */
  pendingBalance: number;
  pendingBillsCount: number;
  totalBillsCount: number;
  lastBillDate: string;
}
