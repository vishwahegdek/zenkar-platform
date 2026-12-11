import { api } from '../api';

/**
 * Save an estimate to a product or order line. The server refuses (409) to replace an estimate
 * that has wood measurements with one that has none, because that is how estimates were being
 * wiped (EST-01): a blank estimator form saved over a real estimate. This asks before forcing it.
 * Returns the server response, or null if the user chose not to replace.
 */
export async function patchEstimate(url, payload) {
  try {
    return await api.patch(url, payload);
  } catch (e) {
    if (e.status !== 409) throw e;
    const ok = window.confirm(
      `${e.message}\n\nReplace it anyway? The measurements in the current estimate will be lost.`,
    );
    if (!ok) return null;
    return api.patch(url, { ...payload, replaceFilledEstimate: true });
  }
}
