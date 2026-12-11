// Typed wrappers around the shared estimation code (packages/shared), the same code the web runs.
import { calculateEstimate, ESTIMATION_ENGINE_VERSION } from '@zenkar/shared/estimationEngine.js';
import { formatEstimateBadge, isDoorFrameProduct, takesEstimate } from '@zenkar/shared/estimateHelpers.js';
import type { EstimateData, EstimateResult, WoodType } from './types';

export const ENGINE_VERSION: number = ESTIMATION_ENGINE_VERSION;

export function estimate(data: EstimateData, woods: WoodType[]): EstimateResult {
  return calculateEstimate(data, woods) as EstimateResult;
}

/** "Door Frame · 3.5ft × 7ft · 2.1 CFT · ₹38,500" (the web's badge text). */
export function estimateBadge(data: EstimateData | null | undefined): string {
  return formatEstimateBadge(data ?? null) as string;
}

type ProductLike = { name?: string; productName?: string; category?: { name: string } | string | null; product?: ProductLike | null };

/** Doors & Frames or Furniture (by category), or a door/window seed product. */
export const canEstimate = (item: ProductLike | null | undefined): boolean => takesEstimate(item ?? null) as boolean;

/** The fixed "Door Frame" product opens the Smart Door Frame template straight away. */
export const isDoorFrame = (item: ProductLike | null | undefined): boolean => isDoorFrameProduct(item ?? null) as boolean;

/** A real estimate (some rows hold a JSON null or a non-object). */
export const hasEstimate = (data: unknown): data is EstimateData => !!data && typeof data === 'object' && !Array.isArray(data);

/** Defaults for a new Smart Door Frame (same as the web's getDefaultDoorFrameData). */
export const newDoorFrame = (woodId = ''): EstimateData => ({
  activeTemplate: 'door_frame',
  dfThicknessOption: '5x3',
  dfWidth: '3.5',
  dfWidthUnit: 'ft',
  dfHeight: '7',
  dfHeightUnit: 'ft',
  excludeBottomPiece: false,
  hasBorder: false,
  borderThicknessOption: '4x1.5',
  hasArch: false,
  archHeight: '1',
  archHeightUnit: 'ft',
  selectedWoodId: woodId,
  fittingLabour: '1200',
  hasCarving: false,
  carvingRateOption: '5',
  mainCarvingFace: 'w',
  labourItems: [],
  notes: '',
  version: ENGINE_VERSION,
});

/** Defaults for a new generic (Custom Blocks) estimate: one empty piece. */
export const newGeneric = (woodId = ''): EstimateData => ({
  activeTemplate: 'custom',
  selectedWoodId: woodId,
  blocks: [{ id: 'b1', pcs: '1', l: '', lu: 'ft', w: '', wu: 'in', t: '', tu: 'in' }],
  hasCarving: false,
  carvings: [{ id: 'c1', l: '', lu: 'in', w: '', wu: 'in', pcs: 1 }],
  carvingRateOption: '5',
  mainCarvingFace: 'w',
  fittingLabour: '1200',
  labourItems: [],
  notes: '',
  version: ENGINE_VERSION,
});

/** The price an estimate quotes: the typed quote if set, else the calculated total. 0 when unknown. */
export function estimateQuote(data: unknown): number {
  if (!hasEstimate(data)) return 0;
  const d = data as Record<string, unknown>;
  const q = Number(d.quotedAmount);
  if (q > 0) return q;
  const f = Number(d.finalCost ?? d.totalCost);
  return f > 0 ? f : 0;
}
