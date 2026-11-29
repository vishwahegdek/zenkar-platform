import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { ymd } from '@/lib/dates';

/**
 * Today's date (YYYY-MM-DD) that stays right while the app is left open: it is checked again when
 * the app comes back to the foreground and at midnight. `onNewDay(previous, today)` runs when the
 * date moves on, so a screen that was showing "today" can follow it.
 */
export function useToday(onNewDay?: (previous: string, today: string) => void): string {
  const [today, setToday] = useState(() => ymd(new Date()));
  const current = useRef(today);
  const cb = useRef(onNewDay);
  cb.current = onNewDay;

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const now = ymd(new Date());
      const prev = current.current;
      if (prev === now) return;
      current.current = now;
      setToday(now);
      cb.current?.(prev, now);
    };
    const armMidnight = () => {
      clearTimeout(timer);
      const next = new Date();
      next.setHours(24, 0, 5, 0); // a few seconds past midnight
      timer = setTimeout(() => {
        check();
        armMidnight();
      }, next.getTime() - Date.now());
    };
    armMidnight();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') {
        check();
        armMidnight(); // timers don't run reliably while in the background
      }
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

  return today;
}
