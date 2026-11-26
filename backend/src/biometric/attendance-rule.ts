/**
 * Owner's rule (2026-11-26): the time between a labourer's first and last punch of the day decides
 * attendance. More than 6 hours = full day; more than 3 hours = half day; otherwise nothing
 * (including a day with a single punch, which shows as "no out punch" to fix by hand). [BIO-02]
 */
export const FULL_DAY_HOURS = 6;
export const HALF_DAY_HOURS = 3;
/** A punch within this many minutes of the previous counted punch is a repeat tap, not a check-out (owner, 2026-11-26). */
export const REPEAT_MINUTES = 5;

/**
 * The punches that count, in time order: a punch within 5 minutes of the previous *counted* punch
 * is a repeat tap and is skipped (it stays stored and visible). [BIO-03]
 */
export function countedPunches<T extends Date>(punchTimes: T[]): T[] {
  const sorted = [...punchTimes].sort((a, b) => a.getTime() - b.getTime());
  const kept: T[] = [];
  for (const t of sorted) {
    const prev = kept[kept.length - 1];
    if (!prev || t.getTime() - prev.getTime() > REPEAT_MINUTES * 60_000) kept.push(t);
  }
  return kept;
}

/** Hours between the first and last counted punch (null with fewer than two counted punches). */
export function workedHours(punchTimes: Date[]): number | null {
  const counted = countedPunches(punchTimes);
  if (counted.length < 2) return null;
  return (counted[counted.length - 1].getTime() - counted[0].getTime()) / 3_600_000;
}

/** 1, 0.5 or 0 days for the hours worked. */
export function attendanceFromHours(hours: number | null): 0 | 0.5 | 1 {
  if (hours === null) return 0;
  if (hours > FULL_DAY_HOURS) return 1;
  if (hours > HALF_DAY_HOURS) return 0.5;
  return 0;
}
