import type {
  AdvanceRecord,
  AttendanceRecord,
  AttendanceStatus,
  WorkforceData,
  WorkerProfile,
} from '../types/workers.ts';
import {
  getDaysInMonth,
  getTodayIsoDate,
  makeAttendanceKey,
  parseIsoDate,
} from './workerCalculator.ts';

export const WORKFORCE_STORAGE_KEY = 'airavata_workforce_data_v1';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function createSampleWorkforceData(referenceDate: Date = new Date()): WorkforceData {
  const todayIso = getTodayIsoDate(referenceDate);
  const { year, month, day: todayDay } = parseIsoDate(todayIso);
  const daysInMonth = getDaysInMonth(year, month);
  const seedUpToDay = Math.min(daysInMonth, Math.max(todayDay, 12));

  const isoForDay = (d: number) => `${year}-${pad2(month)}-${pad2(Math.min(daysInMonth, Math.max(1, d)))}`;

  const workers: WorkerProfile[] = [
    {
      id: 'wrk-srikant',
      name: 'Srikant',
      designation: 'Carpenter',
      payType: 'DAILY_WAGE',
      dailyWageRate: 1000,
      monthlySalary: 0,
      otHourlyRate: 125,
      phone: '9820411209',
      birthday: '1991-06-14',
      aadhaarNo: '482190347712',
      bankAccountNo: '32190045011892',
      ifscOrUpi: 'SBIN0004120 / srikant@okaxis',
      joiningDate: `${year}-01-10`,
      active: true,
    },
    {
      id: 'wrk-ramesh',
      name: 'Ramesh',
      designation: 'Mason',
      payType: 'DAILY_WAGE',
      dailyWageRate: 950,
      monthlySalary: 0,
      otHourlyRate: 120,
      phone: '9867123405',
      birthday: '1988-11-03',
      aadhaarNo: '619422883301',
      bankAccountNo: '50100288941203',
      ifscOrUpi: 'HDFC0001822',
      joiningDate: `${year}-02-01`,
      active: true,
    },
    {
      id: 'wrk-sunil',
      name: 'Sunil',
      designation: 'Helper',
      payType: 'DAILY_WAGE',
      dailyWageRate: 650,
      monthlySalary: 0,
      otHourlyRate: 85,
      phone: '9769554120',
      birthday: '1997-03-22',
      aadhaarNo: '750133491822',
      bankAccountNo: '11020034910022',
      ifscOrUpi: 'sunilhelper@ybl',
      joiningDate: `${year}-03-15`,
      active: true,
    },
    {
      id: 'wrk-mahesh',
      name: 'Mahesh',
      designation: 'Supervisor',
      payType: 'MONTHLY_SALARY',
      dailyWageRate: 0,
      monthlySalary: 28000,
      otHourlyRate: 150,
      fixedMonthlySalaryUnlessAbsent: false,
      phone: '9819007741',
      birthday: '1985-08-19',
      aadhaarNo: '391288440915',
      bankAccountNo: '918010045221098',
      ifscOrUpi: 'UTIB0000491',
      joiningDate: `${year - 1}-09-01`,
      active: true,
    },
  ];

  const attendance: Record<string, AttendanceRecord> = {};

  // Deterministic realistic patterns for 10+ days in the current month
  const patterns: Record<
    string,
    Array<{ status: AttendanceStatus; otHours: number; note?: string }>
  > = {
    'wrk-srikant': [
      { status: 'P', otHours: 2, note: 'Tower 2 shuttering formwork' },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 1.5, note: 'Beam bottom alignment' },
      { status: 'P', otHours: 0 },
      { status: 'HD', otHours: 0, note: 'Half day medical visit' },
      { status: 'P', otHours: 2 },
      { status: 'A', otHours: 0, note: 'Weekly off' },
      { status: 'P', otHours: 1 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 2.5, note: 'Lift pit shuttering pour prep' },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 1.5 },
    ],
    'wrk-ramesh': [
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 1.5, note: 'Footing PCC leveling' },
      { status: 'P', otHours: 0 },
      { status: 'A', otHours: 0 },
      { status: 'P', otHours: 2 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
      { status: 'HD', otHours: 0 },
      { status: 'P', otHours: 1 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 2 },
      { status: 'P', otHours: 0 },
    ],
    'wrk-sunil': [
      { status: 'P', otHours: 1 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 2 },
      { status: 'P', otHours: 0 },
      { status: 'A', otHours: 0 },
      { status: 'P', otHours: 1.5 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
      { status: 'HD', otHours: 1, note: 'Material shifting' },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
    ],
    'wrk-mahesh': [
      { status: 'P', otHours: 1, note: 'Concrete pour supervision' },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 2, note: 'Night curing & checklist' },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 1 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 0 },
      { status: 'P', otHours: 1.5 },
      { status: 'P', otHours: 0 },
    ],
  };

  for (const worker of workers) {
    const pat = patterns[worker.id] || [];
    for (let d = 1; d <= seedUpToDay; d++) {
      const entry = pat[(d - 1) % pat.length];
      if (!entry) continue;
      const iso = isoForDay(d);
      attendance[makeAttendanceKey(worker.id, iso)] = {
        workerId: worker.id,
        date: iso,
        status: entry.status,
        otHours: entry.status === 'A' ? 0 : entry.otHours,
        note: entry.note,
      };
    }
  }

  const advances: AdvanceRecord[] = [
    {
      id: 'adv-srikant-1',
      workerId: 'wrk-srikant',
      date: isoForDay(3),
      amount: 3000,
      mode: 'UPI',
      note: 'Mid-week kharchi & tools',
    },
    {
      id: 'adv-srikant-2',
      workerId: 'wrk-srikant',
      date: isoForDay(8),
      amount: 2000,
      mode: 'Cash',
      note: 'Family remittance advance',
    },
    {
      id: 'adv-ramesh-1',
      workerId: 'wrk-ramesh',
      date: isoForDay(5),
      amount: 2000,
      mode: 'Cash',
      note: 'Weekly site advance',
    },
    {
      id: 'adv-sunil-1',
      workerId: 'wrk-sunil',
      date: isoForDay(6),
      amount: 1500,
      mode: 'UPI',
      note: 'Ration & room rent',
    },
    {
      id: 'adv-mahesh-1',
      workerId: 'wrk-mahesh',
      date: isoForDay(4),
      amount: 3000,
      mode: 'Bank',
      note: 'Fuel & personal advance',
    },
  ];

  return {
    version: 1,
    workers,
    attendance,
    advances,
    settlements: [],
  };
}

export function loadWorkforceData(): WorkforceData {
  try {
    const raw = localStorage.getItem(WORKFORCE_STORAGE_KEY);
    if (!raw) return createSampleWorkforceData();
    const parsed = JSON.parse(raw) as Partial<WorkforceData>;
    if (!parsed || !Array.isArray(parsed.workers)) {
      return createSampleWorkforceData();
    }
    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      workers: parsed.workers,
      attendance:
        parsed.attendance && typeof parsed.attendance === 'object' ? parsed.attendance : {},
      advances: Array.isArray(parsed.advances) ? parsed.advances : [],
      settlements: Array.isArray(parsed.settlements) ? parsed.settlements : [],
    };
  } catch {
    return createSampleWorkforceData();
  }
}

export function saveWorkforceData(data: WorkforceData): void {
  try {
    localStorage.setItem(WORKFORCE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function validateImportedWorkforceJson(rawJson: string): WorkforceData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new Error('Invalid JSON file. Please select a valid Airavata Workforce backup.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Backup file must contain a JSON object.');
  }

  const candidate = parsed as Partial<WorkforceData>;
  if (!Array.isArray(candidate.workers)) {
    throw new Error('Backup file is missing the "workers" list.');
  }

  const cleanWorkers: WorkerProfile[] = candidate.workers
    .filter((w): w is WorkerProfile => Boolean(w && typeof w === 'object' && typeof w.id === 'string' && typeof w.name === 'string'))
    .map((w) => ({
      id: w.id,
      name: w.name,
      designation: typeof w.designation === 'string' && w.designation.trim() ? w.designation : 'Helper',
      payType: w.payType === 'MONTHLY_SALARY' ? 'MONTHLY_SALARY' : 'DAILY_WAGE',
      dailyWageRate: Number.isFinite(Number(w.dailyWageRate)) ? Math.max(0, Number(w.dailyWageRate)) : 0,
      monthlySalary: Number.isFinite(Number(w.monthlySalary)) ? Math.max(0, Number(w.monthlySalary)) : 0,
      otHourlyRate: Number.isFinite(Number(w.otHourlyRate)) ? Math.max(0, Number(w.otHourlyRate)) : 0,
      fixedMonthlySalaryUnlessAbsent: Boolean(w.fixedMonthlySalaryUnlessAbsent),
      phone: typeof w.phone === 'string' ? w.phone : '',
      birthday: typeof w.birthday === 'string' ? w.birthday : '',
      aadhaarNo: typeof w.aadhaarNo === 'string' ? w.aadhaarNo : '',
      bankAccountNo: typeof w.bankAccountNo === 'string' ? w.bankAccountNo : '',
      ifscOrUpi: typeof w.ifscOrUpi === 'string' ? w.ifscOrUpi : '',
      joiningDate: typeof w.joiningDate === 'string' ? w.joiningDate : getTodayIsoDate(),
      active: w.active !== false,
    }));

  const cleanAttendance: Record<string, AttendanceRecord> =
    candidate.attendance && typeof candidate.attendance === 'object' && !Array.isArray(candidate.attendance)
      ? (candidate.attendance as Record<string, AttendanceRecord>)
      : {};

  const cleanAdvances: AdvanceRecord[] = Array.isArray(candidate.advances)
    ? candidate.advances.filter(
        (a): a is AdvanceRecord =>
          Boolean(a && typeof a === 'object' && typeof a.id === 'string' && typeof a.workerId === 'string')
      )
    : [];

  const cleanSettlements = Array.isArray(candidate.settlements) ? candidate.settlements : [];

  return {
    version: 1,
    workers: cleanWorkers,
    attendance: cleanAttendance,
    advances: cleanAdvances,
    settlements: cleanSettlements,
  };
}
