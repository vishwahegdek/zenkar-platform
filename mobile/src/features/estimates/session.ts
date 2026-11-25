import * as Crypto from 'expo-crypto';
import type { useRouter } from 'expo-router';
import type { AppliedEstimate, EstimateData, Template } from './types';

/**
 * Hand-off between an order line and the estimate screen. Estimate data is too big (and
 * callbacks can't go) in route params, so the opener registers a session here and the
 * screen looks it up by id. Sessions live in memory: after an app restart the screen
 * just says the estimate was closed.
 */
export type EstimateSession = {
  /** Shown in the header, e.g. the product name. */
  title: string;
  /** The line's current estimate, or null to start a new one. */
  initial: EstimateData | null;
  savedEstimateId: number | null;
  /** Template to start a new estimate with. */
  template: Template;
  /** Current line price, used as the starting quote when there's no estimate yet. */
  currentPrice?: number;
  /** Save the estimate to the line (may call the server). Throw to keep the screen open. */
  onApply: (a: AppliedEstimate) => void | Promise<void>;
  /** Remove the line's estimate (only offered when there is one). */
  onRemove?: () => void | Promise<void>;
};

const sessions = new Map<string, EstimateSession>();

export function openEstimate(router: ReturnType<typeof useRouter>, session: EstimateSession) {
  const id = Crypto.randomUUID();
  sessions.set(id, session);
  router.push({ pathname: '/estimate', params: { session: id } });
}

export const getEstimateSession = (id: string | undefined) => (id ? sessions.get(id) : undefined);
export const endEstimateSession = (id: string | undefined) => {
  if (id) sessions.delete(id);
};
