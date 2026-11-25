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
  productId: number;
  productName: string;
  quantity: number;
  unitPrice: number;
  estimateData?: Record<string, unknown> | null;
  savedEstimateId?: number | null;
};

export const lineTotal = (l: LineItem) => l.quantity * l.unitPrice;
export const linesTotal = (lines: LineItem[]) => lines.reduce((s, l) => s + lineTotal(l), 0);

/** Order line payload, same fields the web's OrderForm/QuickSale send. */
export const toOrderItems = (lines: LineItem[]) =>
  lines.map((l) => ({
    productId: l.productId,
    productName: l.productName,
    quantity: l.quantity,
    unitPrice: l.unitPrice,
    lineTotal: lineTotal(l),
    estimateData: l.estimateData ?? undefined,
    savedEstimateId: l.savedEstimateId ?? undefined,
  }));
