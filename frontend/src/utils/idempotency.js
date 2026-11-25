/**
 * A unique key for one "create" action (e.g. one order form). Sent as the
 * `Idempotency-Key` header so a double-tap or network retry returns the same
 * order instead of creating a duplicate. [ORD-03]
 */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // Fallback for non-secure contexts (plain http on a LAN IP), where randomUUID is unavailable
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}
