import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/lib/api';
import { labourKeys, saveDayRows } from './api';
import { attendanceOf, type DailyRow } from './types';

export type RowStatus = 'saving' | 'saved' | 'error' | 'settled';
type RowValues = { attendance: number; amountText: string };

/** Cash is saved this long after typing stops (or straight away when the field loses focus). */
const CASH_DELAY_MS = 1000;
const RETRY_DELAYS_MS = [2000, 5000, 10000];

export const parseCash = (text: string) => {
  const n = parseFloat(text);
  return Number.isFinite(n) ? n : 0;
};
export const cashText = (amount: number) => (amount ? String(amount) : '');

/**
 * Auto-save for one day of labour entry (L-1): every tick saves at once, cash a moment after
 * typing stops. Each row saves on its own and never overlaps itself; a change made while a save
 * is in flight is sent right after it. Saves keep going if the screen closes. Failed saves retry
 * a few times, then wait for a tap. Same endpoint and rules as the web's SAVE UPDATES.
 */
export function useAutoSaveDay(day: string, rows: DailyRow[] | undefined) {
  const qc = useQueryClient();
  const [values, setValues] = useState<Record<number, RowValues>>({});
  const [status, setStatus] = useState<Record<number, RowStatus>>({});
  const valuesRef = useRef(values);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const inflight = useRef(new Set<number>());
  const again = useRef(new Set<number>());
  const cashTimers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const retries = useRef(new Map<number, number>());
  const mounted = useRef(true);

  const setRowStatus = (id: number, s: RowStatus | null) => {
    if (!mounted.current) return;
    setStatus((prev) => {
      const next = { ...prev };
      if (s) next[id] = s;
      else delete next[id];
      return next;
    });
  };

  /** What the row shows: local edits first, otherwise the server's values. */
  const valueOf = useCallback(
    (r: DailyRow): RowValues => valuesRef.current[r.id] ?? { attendance: attendanceOf(r), amountText: cashText(Number(r.amount) || 0) },
    [],
  );

  const save = useCallback(
    async (id: number) => {
      if (inflight.current.has(id)) {
        again.current.add(id);
        return;
      }
      const v = valuesRef.current[id];
      if (!v) return;
      inflight.current.add(id);
      setRowStatus(id, 'saving');
      const update = { contactId: id, attendance: v.attendance, amount: parseCash(v.amountText) };
      try {
        const res = await saveDayRows(day, [update]);
        retries.current.delete(id);
        if (res?.skipped?.includes(id)) {
          setRowStatus(id, 'settled');
        } else {
          setRowStatus(id, 'saved');
          // Keep the cached day in step without a refetch (rows must not move while entering)
          qc.setQueryData<DailyRow[]>(labourKeys.daily(day), (old) =>
            old?.map((r) =>
              r.id === id
                ? { ...r, attendance: update.attendance, amount: update.amount, attendanceSource: update.attendance > 0 ? 'manual' : r.attendanceSource && 'manual' }
                : r,
            ),
          );
          void qc.invalidateQueries({ queryKey: ['labour', 'report'] });
        }
      } catch (e) {
        setRowStatus(id, 'error');
        const n = retries.current.get(id) ?? 0;
        const offline = e instanceof ApiError && e.status === 0;
        if (n < RETRY_DELAYS_MS.length && (offline || !(e instanceof ApiError) || e.status >= 500)) {
          retries.current.set(id, n + 1);
          setTimeout(() => void save(id), RETRY_DELAYS_MS[n]);
        }
      } finally {
        inflight.current.delete(id);
        if (again.current.delete(id)) void save(id);
      }
    },
    [day, qc],
  );

  const edit = (row: DailyRow, patch: Partial<RowValues>) => {
    const next = { ...valueOf(row), ...patch };
    valuesRef.current = { ...valuesRef.current, [row.id]: next };
    setValues(valuesRef.current);
  };

  /** ½ or 1 ticked / unticked: saves at once. */
  const setAttendance = (row: DailyRow, attendance: number) => {
    edit(row, { attendance });
    const t = cashTimers.current.get(row.id);
    if (t) {
      clearTimeout(t);
      cashTimers.current.delete(row.id);
    }
    retries.current.delete(row.id);
    void save(row.id);
  };

  /** Cash typed: saves when typing stops. */
  const setCash = (row: DailyRow, text: string) => {
    edit(row, { amountText: text });
    const t = cashTimers.current.get(row.id);
    if (t) clearTimeout(t);
    cashTimers.current.set(
      row.id,
      setTimeout(() => {
        cashTimers.current.delete(row.id);
        retries.current.delete(row.id);
        void save(row.id);
      }, CASH_DELAY_MS),
    );
  };

  /** Cash field left: save now instead of waiting. */
  const flushCash = (row: DailyRow) => {
    const t = cashTimers.current.get(row.id);
    if (!t) return;
    clearTimeout(t);
    cashTimers.current.delete(row.id);
    void save(row.id);
  };

  const retry = (row: DailyRow) => {
    retries.current.delete(row.id);
    void save(row.id);
  };

  // Leaving the day (or the screen): send anything still waiting for the typing pause.
  useEffect(() => {
    mounted.current = true;
    const timers = cashTimers.current;
    return () => {
      mounted.current = false;
      for (const [id, t] of timers) {
        clearTimeout(t);
        void save(id);
      }
      timers.clear();
    };
  }, [save]);

  const pending = Object.values(status).filter((s) => s === 'saving').length + cashTimers.current.size;
  const failed = Object.entries(status).filter(([, s]) => s === 'error').map(([id]) => Number(id));

  return { valueOf, status, setAttendance, setCash, flushCash, retry, pending, failed };
}
