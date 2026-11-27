import { attendanceOf, type DailyRow } from './types';

export type GroupKey = 'sawmill' | 'present' | 'absent' | 'unset';
export type DayLayout = Record<GroupKey, number[]>;

export const GROUP_TITLES: Record<GroupKey, string> = {
  sawmill: 'Sawmill',
  present: 'Factory floor · Present',
  absent: 'Factory floor · Absent',
  unset: 'Group not set (set it in Manage)',
};
export const GROUP_ORDER: GroupKey[] = ['sawmill', 'present', 'absent', 'unset'];

/**
 * Which group a person is in for the day (L-1):
 *  - Sawmill: set in Manage (no fingerprint device there).
 *  - Factory floor: set in Manage, or not set but enrolled on the fingerprint device.
 *    Present = punched in on the device that day, or already marked present.
 *  - Not set: neither, until someone sets the group in Manage.
 */
export function groupOf(r: DailyRow, punched: Set<number>): GroupKey {
  if (r.workGroup === 'SAWMILL') return 'sawmill';
  if (r.workGroup === 'FACTORY' || (r.workGroup == null && r.hasFingerprint)) {
    return punched.has(r.id) || attendanceOf(r) > 0 ? 'present' : 'absent';
  }
  return 'unset';
}

/** A–Z inside each group, like the web's list. */
export function buildLayout(rows: DailyRow[], punched: Set<number>): DayLayout {
  const layout: DayLayout = { sawmill: [], present: [], absent: [], unset: [] };
  const sorted = [...rows].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  for (const r of sorted) layout[groupOf(r, punched)].push(r.id);
  return layout;
}

/**
 * Keep a layout made earlier (so rows don't jump while someone is entering), dropping people who
 * are gone and adding new ones to their group.
 */
export function mergeLayout(frozen: DayLayout, rows: DailyRow[], punched: Set<number>): DayLayout {
  const ids = new Set(rows.map((r) => r.id));
  const placed = new Set<number>();
  const out = {} as DayLayout;
  for (const g of GROUP_ORDER) {
    out[g] = frozen[g].filter((id) => ids.has(id));
    out[g].forEach((id) => placed.add(id));
  }
  for (const r of rows) if (!placed.has(r.id)) out[groupOf(r, punched)].push(r.id);
  return out;
}
