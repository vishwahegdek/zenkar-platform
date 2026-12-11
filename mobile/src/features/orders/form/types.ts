/** A customer chosen in a form: an existing customer, or a contact the backend will turn into one. */
export type PickedCustomer = {
  id: number | null; // customer id
  contactId: number | null;
  name: string;
  phone?: string | null;
  address?: string | null;
};

export type LineItem = {
  key: string; // local row id
  /** Server id of a saved line; sent back on edit so the line is updated in place and keeps its delivery status [ORD-20] */
  id?: number;
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  estimateData?: Record<string, unknown> | null;
  savedEstimateId?: number | null;
  /** Product category name: decides whether the line takes an estimate (Doors & Frames, Furniture) */
  category?: string | null;
  /** Per-item note (the web's "Notes" line under each product), stored as order_items.description */
  description?: string;
};

export const lineTotal = (l: LineItem) => l.quantity * l.unitPrice;
export const linesTotal = (lines: LineItem[]) => lines.reduce((s, l) => s + lineTotal(l), 0);

/** Order line payload, same fields the web's OrderForm/QuickSale send. */
export const toOrderItems = (lines: LineItem[]) =>
  lines.map((l) => ({
    ...(l.id != null ? { id: l.id } : {}),
    productId: l.productId,
    productName: l.productName,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    lineTotal: lineTotal(l),
    description: l.description?.trim() || undefined,
    estimateData: l.estimateData ?? undefined,
    savedEstimateId: l.savedEstimateId ?? undefined,
  }));
