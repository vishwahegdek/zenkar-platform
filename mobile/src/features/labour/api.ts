import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { DailyRow, LabourReport, LabourSettlement, PunchDay, WorkGroup } from './types';

export const labourKeys = {
  all: ['labour'] as const,
  daily: (day: string) => ['labour', 'daily', day] as const,
  punches: (day: string) => ['labour', 'punches', day] as const,
  report: (id: number, settlementId?: number | null) => ['labour', 'report', id, settlementId ?? null] as const,
  settlements: (id: number) => ['labour', 'settlements', id] as const,
};

/** Everyone active, with that day's attendance and cash (same call as the web's Labour Entry). */
export function useDaily(day: string) {
  return useQuery({
    queryKey: labourKeys.daily(day),
    queryFn: ({ signal }) => api.get<DailyRow[]>('/labour/daily', { params: { date: day }, signal }),
    placeholderData: keepPreviousData,
  });
}

/** Fingerprint punches for the day, shown under each name. Optional: never blocks the screen. */
export function usePunchDay(day: string) {
  return useQuery({
    queryKey: labourKeys.punches(day),
    queryFn: ({ signal }) => api.get<PunchDay>('/biometric/day', { params: { date: day }, signal }),
    retry: false,
  });
}

export type DayRowUpdate = { contactId: number; attendance: number; amount: number };

/** POST /labour/daily for one or more rows. Returns the ids the server skipped (settled periods). */
export function saveDayRows(day: string, updates: DayRowUpdate[]) {
  return api.post<{ success: boolean; skipped?: number[] }>('/labour/daily', { date: day, updates });
}

export function useReport(id: number, settlementId?: number | null) {
  return useQuery({
    queryKey: labourKeys.report(id, settlementId),
    queryFn: async ({ signal }) => {
      const rows = await api.get<LabourReport[]>('/labour/report', {
        params: { labourerId: id, ...(settlementId ? { settlementId } : {}) },
        signal,
      });
      return rows[0] ?? null;
    },
  });
}

export function useSettlements(id: number) {
  return useQuery({
    queryKey: labourKeys.settlements(id),
    queryFn: ({ signal }) => api.get<LabourSettlement[]>(`/labour/${id}/settlements`, { signal }),
  });
}

function useInvalidateLabour() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: labourKeys.all });
}

export function useRecordLabourPayment(id: number) {
  const invalidate = useInvalidateLabour();
  return useMutation({
    mutationFn: (body: { amount: number; date: string; note?: string; accountId: number | null }) =>
      api.post(`/labour/${id}/payment`, body),
    onSuccess: invalidate,
  });
}

/** "Close Report": settle up to a date, carrying the balance forward (the web's only settle button). */
export function useSettle(id: number) {
  const invalidate = useInvalidateLabour();
  return useMutation({
    mutationFn: (settlementDate: string) => api.post(`/labour/${id}/settle`, { settlementDate, isCarryForward: true }),
    onSuccess: invalidate,
  });
}

export type LabourerBody = { name: string; defaultDailyWage: number; workGroup?: WorkGroup | null };

export function useCreateLabourer() {
  const invalidate = useInvalidateLabour();
  return useMutation({ mutationFn: (body: LabourerBody) => api.post('/labour', body), onSuccess: invalidate });
}

export function useUpdateLabourer() {
  const invalidate = useInvalidateLabour();
  return useMutation({
    mutationFn: ({ id, ...body }: LabourerBody & { id: number }) => api.post(`/labour/${id}`, body),
    onSuccess: invalidate,
  });
}

export function useRemoveLabourer() {
  const invalidate = useInvalidateLabour();
  return useMutation({ mutationFn: (id: number) => api.delete(`/labour/${id}`), onSuccess: invalidate });
}
