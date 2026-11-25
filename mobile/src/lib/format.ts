import { formatINR as sharedFormatINR } from '@zenkar/shared/format.js';

/** ₹ with Indian grouping (₹1,23,456), same as the web and the estimator. */
export const formatINR = (amount: number | string | null | undefined): string => sharedFormatINR(amount);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "30 Nov" (this year) or "30 Nov 2025". Dates from the API are ISO strings. */
export function formatShortDate(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? base : `${base} ${d.getFullYear()}`;
}

/** True if a due date (date-only, stored as UTC midnight) is before today. */
export function isOverdue(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) return false;
  const due = new Date(iso);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueDay = new Date(due.getUTCFullYear(), due.getUTCMonth(), due.getUTCDate());
  return dueDay < today;
}

export function isToday(iso: string | null | undefined, now = new Date()): boolean {
  if (!iso) return false;
  const d = new Date(iso);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
}
