import { ConflictException } from '@nestjs/common';

const pos = (v: unknown) => Number(v) > 0;

/**
 * Whether an estimate holds real wood measurements (EST-01). Door-frame estimates need a height
 * and width; block estimates need at least one block with length, width and thickness (both the
 * estimator's `l/w/t` keys and the old quick-edit `length/width/thickness` keys count).
 */
export function hasMeasurements(data: any): boolean {
  if (!data || typeof data !== 'object') return false;
  if (pos(data.totalVolumeCft)) return true;
  if (data.activeTemplate === 'door_frame') return pos(data.dfHeight) && pos(data.dfWidth);
  const blocks = Array.isArray(data.blocks) ? data.blocks : [];
  return blocks.some(
    (b: any) => (pos(b?.l) || pos(b?.length)) && (pos(b?.w) || pos(b?.width)) && (pos(b?.t) || pos(b?.thickness)),
  );
}

/**
 * Refuse to replace an estimate that has measurements with one that has none, unless the client
 * confirmed it (`replaceFilledEstimate`). This is how estimates were being wiped: the web estimator
 * showed a blank form when wood prices were slow to load, and saving put it over the real one.
 * Removing an estimate on purpose (sending `estimateData: null`) is still allowed.
 */
export function assertNotWipingEstimate(existing: any, incoming: any, confirmed: boolean | undefined, label: string) {
  if (confirmed || incoming == null) return;
  if (hasMeasurements(existing) && !hasMeasurements(incoming)) {
    throw new ConflictException(
      `${label} already has an estimate with measurements, and the new one has none.`,
    );
  }
}
