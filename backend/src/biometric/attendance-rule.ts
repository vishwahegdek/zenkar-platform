/**
 * Owner's rule (2026-11-26): the time between a labourer's first and last punch of the day decides
 * attendance. More than 6 hours = full day; more than 3 hours = half day; otherwise nothing
 * (including a day with a single punch, which shows as "no out punch" to fix by hand). [BIO-02]
 */
export const FULL_DAY_HOURS = 6;
export const HALF_DAY_HOURS = 3;

/** Hours between the first and last punch (null with fewer than two punches). */
export function workedHours(punchTimes: Date[]): number | null {
  if (punchTimes.length < 2) return null;
  const ms = punchTimes.map((d) => d.getTime());
  return (Math.max(...ms) - Math.min(...ms)) / 3_600_000;
}

/** 1, 0.5 or 0 days for the hours worked. */
export function attendanceFromHours(hours: number | null): 0 | 0.5 | 1 {
  if (hours === null) return 0;
  if (hours > FULL_DAY_HOURS) return 1;
  if (hours > HALF_DAY_HOURS) return 0.5;
  return 0;
}
