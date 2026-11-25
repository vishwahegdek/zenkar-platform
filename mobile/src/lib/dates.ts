/**
 * Date-only values (order date, due date, expense date) are stored in Postgres `date` columns,
 * which keep the UTC calendar day. Send them as UTC midnight of the *local* day, otherwise
 * local midnight in IST (18:30Z the day before) is saved one day early.
 */
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** 'YYYY-MM-DD' → a local Date at midnight, for pickers and display. */
export const fromYmd = (s: string) => new Date(`${s}T00:00:00`);

/** 'YYYY-MM-DD' → the ISO string the API stores as that calendar day. */
export const ymdToApi = (s: string) => `${s}T00:00:00.000Z`;

/** A date-only value from the API ('2026-11-25T00:00:00.000Z') → 'YYYY-MM-DD'. */
export const apiToYmd = (iso: string) => iso.slice(0, 10);
