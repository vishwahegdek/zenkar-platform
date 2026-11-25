import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { EstimateData, SavedEstimate, WoodType } from './types';

/** Wood prices from the server (the source of truth); cached on the phone for offline use. */
export function useWoodTypes() {
  return useQuery({
    queryKey: ['estimates', 'wood-types'],
    queryFn: ({ signal }) => api.get<WoodType[]>('/wood-types', { signal }),
    staleTime: 5 * 60 * 1000,
  });
}

/** Saved estimates (the web's Custom Products), used as starting points. */
export function useSavedEstimates(enabled = true) {
  return useQuery({
    queryKey: ['estimates', 'saved'],
    queryFn: ({ signal }) => api.get<SavedEstimate[]>('/saved-estimates', { signal }),
    staleTime: 5 * 60 * 1000,
    enabled,
  });
}

/**
 * Attach / replace / remove an existing order item's estimate. The server sets the line price to
 * the quote (updateLinePrice), recalculates the order total and rewrites the ledger in one go.
 */
export function useItemEstimate(orderId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, estimateData, savedEstimateId }: { itemId: number; estimateData: EstimateData | null; savedEstimateId: number | null }) =>
      api.patch(`/orders/items/${itemId}/estimate`, {
        estimateData,
        savedEstimateId,
        updateLinePrice: estimateData !== null,
      }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ['orders', 'detail', orderId] }),
        qc.invalidateQueries({ queryKey: ['orders', 'list'] }),
      ]),
  });
}
