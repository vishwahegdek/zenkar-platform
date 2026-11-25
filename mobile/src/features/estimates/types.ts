/** Units the estimator uses for lengths. */
export type Unit = 'ft' | 'in';

/** One wood piece (generic estimator) or a computed door-frame piece. */
export type Block = { id: string; name?: string; pcs?: string; l: string; lu: Unit; w: string; wu: Unit; t: string; tu: Unit };
/** One carving area (generic estimator), length × width × pieces. */
export type CarvingArea = { id: string; l: string; lu: Unit; w: string; wu: Unit; pcs: string | number };
/** A labour / consumable lump sum. */
export type LabourItem = { id: string; desc: string; amount: string };

export type Template = 'door_frame' | 'custom';

/**
 * The estimate stored on order items, products and saved estimates (order_items.estimate_data).
 * Same fields as the web's Wood Estimator; the shared engine (packages/shared) prices it.
 */
export type EstimateData = {
  activeTemplate: Template | string;
  selectedWoodId?: string;
  // Smart Door Frame
  dfThicknessOption?: '5x3' | '6x4' | 'custom' | string;
  dfCustomW?: string;
  dfCustomWUnit?: Unit;
  dfCustomT?: string;
  dfCustomTUnit?: Unit;
  dfWidth?: string;
  dfWidthUnit?: Unit;
  dfHeight?: string;
  dfHeightUnit?: Unit;
  excludeBottomPiece?: boolean;
  hasBorder?: boolean;
  borderThicknessOption?: '4x1.5' | '3x1.5' | 'custom' | string;
  borderCustomW?: string;
  borderCustomWUnit?: Unit;
  borderCustomT?: string;
  borderCustomTUnit?: Unit;
  hasArch?: boolean;
  archHeight?: string;
  archHeightUnit?: Unit;
  // Generic
  blocks?: Block[];
  carvings?: CarvingArea[];
  // Carving + labour (both)
  hasCarving?: boolean;
  carvingRateOption?: '5' | '3.5' | 'custom' | string;
  carvingRate?: string;
  mainCarvingFace?: 'w' | 't';
  fittingLabour?: string;
  labourItems?: LabourItem[];
  // Result stamped on save (what the order line shows)
  finalCost?: number;
  quotedAmount?: number;
  totalVolumeCft?: number;
  notes?: string;
  version?: number;
  [key: string]: unknown;
};

export type WoodType = { id: string; name: string; price: string | number };
export type SavedEstimate = { id: number; name: string; data: EstimateData; totalCost: string | number };

/** What the engine returns (packages/shared calculateEstimate). */
export type EstimateResult = {
  computedBlocks: Block[];
  inventoryError: string | null;
  totalVolumeCft: number;
  totalWoodCost: number;
  totalCarvingArea: number;
  totalCarvingCost: number;
  /** Door frame opening in inches (w × h). */
  innerDimensions: { w: number; h: number } | null;
  computedCarvingBlocks: { name: string; l: number; w: number; area: number }[];
  fittingLabour: number;
  finishingLabour: number;
  customLumpsumTotal: number;
  totalLabour: number;
  profitMargin: number;
  finalCost: number;
};

/** What the estimate editor hands back to an order line. */
export type AppliedEstimate = { estimateData: EstimateData; savedEstimateId: number | null; quote: number };
