// Shapes returned by the backend's /labour and /biometric endpoints (only the fields the app uses).

export type WorkGroup = 'SAWMILL' | 'FACTORY';

/** One row of GET /labour/daily?date= */
export type DailyRow = {
  id: number;
  name: string;
  defaultDailyWage: string | number | null;
  /** 0, 0.5 or 1 (Decimal from the server, may come as a string) */
  attendance: string | number;
  /** "manual" or "device" (filled in from fingerprint punches), null when there is no row */
  attendanceSource: 'manual' | 'device' | null;
  /** Cash paid that day (from the Cash account) */
  amount: number;
  lastSettlementDate: string | null;
  workGroup: WorkGroup | null;
  hasFingerprint: boolean;
};

/** One person in GET /biometric/day?date= */
export type PunchRow = {
  labourer: { id: number; name: string } | null;
  firstIn: string | null;
  lastOut: string | null;
  hours: number | null;
};
export type PunchDay = { rows: PunchRow[] };

/** GET /labour/report?labourerId=&settlementId= (one element) */
export type LabourReport = {
  id: number;
  name: string;
  salary: number;
  totalDays: number;
  totalSalary: number;
  totalPaid: number;
  balance: number;
  openingBalance: number;
  lastSettlementDate: string | null;
  records: { date: string; attendance: number; payments: { amount: number; accountName: string | null; note: string | null }[] }[];
};

export type LabourSettlement = {
  id: number;
  settlementDate: string;
  totalAttendance: string | number;
  totalPayable: string | number;
  totalPaid: string | number;
  netBalance: string | number;
  wageSnapshot: string | number;
  isCarryForward: boolean;
};

export const attendanceOf = (r: Pick<DailyRow, 'attendance'>) => Number(r.attendance) || 0;

/** Settled on or before this day: locked, like the web (LAB-01). Dates compare as YYYY-MM-DD. */
export const isSettled = (r: Pick<DailyRow, 'lastSettlementDate'>, day: string) =>
  !!r.lastSettlementDate && day <= r.lastSettlementDate.slice(0, 10);
