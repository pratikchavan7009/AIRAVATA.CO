export type AppModule =
  | 'billing'
  | 'workers'
  | 'payroll_dashboard'
  | 'site_expenses'
  | 'site_profile';

export type PayType = 'DAILY_WAGE' | 'MONTHLY_SALARY';

export type AttendanceStatus = 'P' | 'HD' | 'A' | 'NONE';

export type PaymentMode = 'Cash' | 'UPI' | 'Bank';

export const STANDARD_DESIGNATIONS = [
  'Carpenter',
  'Helper',
  'Supervisor',
  'Mason',
  'Electrician',
  'Bar Bender',
  'Fitter',
  'Plumber',
  'Welder',
] as const;

export interface WorkerProfile {
  id: string;
  name: string;
  designation: string;
  payType: PayType;
  dailyWageRate: number;
  monthlySalary: number;
  otHourlyRate: number;
  /** Optional for MONTHLY_SALARY staff: pay full monthly salary minus absent/half-day deductions */
  fixedMonthlySalaryUnlessAbsent?: boolean;
  phone: string;
  birthday: string; // YYYY-MM-DD
  aadhaarNo: string;
  bankAccountNo: string;
  ifscOrUpi: string;
  joiningDate: string; // YYYY-MM-DD
  active: boolean;
  /** Primary assigned SiteProfile.id (auto-migrated to Site #1 on first load) */
  primarySiteId?: string;
  /** Legacy alias kept in sync with primarySiteId */
  siteId?: string;
}

export interface AttendanceRecord {
  workerId: string;
  date: string; // YYYY-MM-DD
  status: AttendanceStatus;
  otHours: number;
  /** SiteProfile.id where the worker worked on this date (defaults to primarySiteId / activeSiteId) */
  siteId?: string;
  paidBatchId?: string;
  note?: string;
}

export interface AdvanceRecord {
  id: string;
  workerId: string;
  date: string; // YYYY-MM-DD
  amount: number;
  mode: PaymentMode;
  note: string;
  /** SiteProfile.id where this advance was logged */
  siteId?: string;
}

export interface PaymentSettlement {
  id: string;
  workerId: string;
  monthKey: string; // YYYY-MM
  createdAt: string;
  paidDates: string[];
  daysPaid: number;
  otHoursPaid: number;
  wageAmount: number;
  otAmount: number;
  advanceDeducted: number;
  netPaid: number;
  mode: PaymentMode;
  note?: string;
  /** Optional SiteProfile.id scope for site-wise payout tracking */
  siteId?: string;
}

export interface WorkforceData {
  version: number;
  workers: WorkerProfile[];
  /** Keyed by `${workerId}_${YYYY-MM-DD}` for O(1) instant lookups */
  attendance: Record<string, AttendanceRecord>;
  advances: AdvanceRecord[];
  settlements: PaymentSettlement[];
}

export interface UnpaidDateEntry {
  date: string;
  status: 'P' | 'HD';
  dayWeight: number;
  otHours: number;
  wageForDay: number;
  otForDay: number;
  totalForDay: number;
}

export interface WorkerMonthlySummary {
  workerId: string;
  monthKey: string;
  daysInMonth: number;
  perDayRate: number;
  presentCount: number;
  halfDayCount: number;
  absentCount: number;
  effectiveDays: number;
  totalOtHours: number;
  wageEarned: number;
  otEarned: number;
  grossEarned: number;
  totalAdvance: number;
  totalAdvanceDeducted: number;
  pendingAdvance: number;
  alreadyPaid: number;
  netPayable: number;
  paidDatesCount: number;
  unpaidDates: UnpaidDateEntry[];
  monthAdvances: AdvanceRecord[];
  monthSettlements: PaymentSettlement[];
}

export interface AllWorkersMonthlyTotals {
  workerCount: number;
  totalEffectiveDays: number;
  totalOtHours: number;
  totalWageEarned: number;
  totalOtEarned: number;
  totalGrossEarned: number;
  totalAdvance: number;
  totalAlreadyPaid: number;
  totalNetPayable: number;
}

export interface SelectionSlipBreakdown {
  selectedDates: string[];
  entries: UnpaidDateEntry[];
  presentCount: number;
  halfDayCount: number;
  effectiveDays: number;
  otHours: number;
  wageAmount: number;
  otAmount: number;
  grossAmount: number;
  advanceDeducted: number;
  netPaid: number;
}

export interface DashboardWorkerRow {
  worker: WorkerProfile;
  summary: WorkerMonthlySummary;
}

export interface DashboardMetrics {
  monthKey: string;
  rows: DashboardWorkerRow[];
  totalDailyWagesPaid: number;
  totalMonthlySalaryPaid: number;
  totalAdvancePaid: number;
  totalAlreadyPaid: number;
  totalPayable: number;
  grandGrossEarned: number;
  totalWageEarned: number;
  totalOtEarned: number;
  totalEffectiveDays: number;
  totalOtHours: number;
  paidPercent: number;
  unpaidPercent: number;
  allTimePriorCarryForward: number;
  priorMonthsCount: number;
}
