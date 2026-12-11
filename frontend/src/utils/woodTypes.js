import { api } from '../api';

const KEY = 'zenkar_wood_types_cache';

/**
 * Wood prices from the server, remembered in this browser. When the server can't be reached the
 * last prices seen here are used instead, so estimates can still be worked out (saving them to a
 * product or order still needs the server). Returns { woods, cachedAt } where cachedAt is null for
 * fresh prices, or the time the remembered prices were loaded. Throws if there is nothing to use.
 */
export async function loadWoodTypes() {
  try {
    const woods = await api.get('/wood-types');
    if (Array.isArray(woods) && woods.length > 0) {
      try {
        localStorage.setItem(KEY, JSON.stringify({ at: new Date().toISOString(), woods }));
      } catch { /* storage full or blocked: fresh prices still work */ }
      return { woods, cachedAt: null };
    }
    throw new Error('No wood prices returned');
  } catch (e) {
    const cached = readCache();
    if (cached) return { woods: cached.woods, cachedAt: cached.at };
    throw e;
  }
}

function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) || 'null');
    return c && Array.isArray(c.woods) && c.woods.length > 0 ? c : null;
  } catch {
    return null;
  }
}

export const formatCachedAt = (iso) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
