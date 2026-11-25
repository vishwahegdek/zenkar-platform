import { fromYmd, ymd } from '@/lib/dates';

export type PeriodMode = 'day' | 'week' | 'month' | 'custom';
export type Period = { mode: PeriodMode; anchor: string; customFrom: string; customTo: string };
export type Range = { from: string; to: string; title: string; subtitle: string; containsToday: boolean };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const short = (d: Date, now: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}`;
const span = (a: Date, b: Date, now: Date) =>
  a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
    ? `${a.getDate()} – ${short(b, now)}`
    : `${short(a, now)} – ${short(b, now)}`;

export const initialPeriod = (now = new Date()): Period => {
  const today = ymd(now);
  return { mode: 'day', anchor: today, customFrom: ymd(addDays(now, -6)), customTo: today };
};

/** Relative name for a day: Today, Yesterday, or "Mon 23 Nov". */
export function dayName(day: string, now = new Date()): string {
  const d = fromYmd(day);
  const today = ymd(now);
  if (day === today) return 'Today';
  if (day === ymd(addDays(now, -1))) return 'Yesterday';
  return `${DAYS[d.getDay()]} ${short(d, now)}`;
}

/** The from/to (inclusive, YYYY-MM-DD) and labels for a period. Weeks run Monday–Sunday, like the web. */
export function rangeOf(p: Period, now = new Date()): Range {
  const today = ymd(now);
  const a = fromYmd(p.anchor);
  let from: Date;
  let to: Date;
  let title: string;
  let subtitle: string;
  switch (p.mode) {
    case 'day':
      from = to = a;
      title = dayName(p.anchor, now);
      subtitle = `${DAYS_LONG[a.getDay()]}, ${short(a, now)}`;
      break;
    case 'week': {
      from = addDays(a, -((a.getDay() + 6) % 7));
      to = addDays(from, 6);
      const thisWeek = ymd(from) <= today && today <= ymd(to);
      title = thisWeek ? 'This week' : span(from, to, now);
      subtitle = thisWeek ? span(from, to, now) : 'Mon – Sun';
      break;
    }
    case 'month':
      from = new Date(a.getFullYear(), a.getMonth(), 1);
      to = new Date(a.getFullYear(), a.getMonth() + 1, 0);
      title = `${MONTHS_LONG[a.getMonth()]} ${a.getFullYear()}`;
      subtitle = `1 – ${short(to, now)}`;
      break;
    case 'custom': {
      const [f, t] = p.customFrom <= p.customTo ? [p.customFrom, p.customTo] : [p.customTo, p.customFrom];
      from = fromYmd(f);
      to = fromYmd(t);
      title = span(from, to, now);
      subtitle = `${Math.round((to.getTime() - from.getTime()) / 86400000) + 1} days`;
      break;
    }
  }
  const f = ymd(from);
  const t = ymd(to);
  return { from: f, to: t, title, subtitle, containsToday: f <= today && today <= t };
}

/** Move a day/week/month period back (-1) or forward (+1). Custom ranges don't step. */
export function stepPeriod(p: Period, dir: -1 | 1): Period {
  const a = fromYmd(p.anchor);
  const next =
    p.mode === 'day' ? addDays(a, dir) : p.mode === 'week' ? addDays(a, 7 * dir) : p.mode === 'month' ? new Date(a.getFullYear(), a.getMonth() + dir, 1) : a;
  return { ...p, anchor: ymd(next) };
}
