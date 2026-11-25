import { describe, it, expect } from 'vitest';
import { takesEstimate, isEstimateCategoryOrProduct } from '../src/estimateHelpers.js';

// Production categories/products (2026-11-25)
const furniture = { name: 'Dining table', category: { name: 'Furniture' } };
const cot = { name: 'Cot', category: { name: 'Furniture' } };
const doorFrame = { name: 'Door Frame', category: { name: 'Doors & Frames' } };
const windowProduct = { name: 'Window', category: { name: 'Doors & Frames' } };
const beebox = { name: 'Beebox - 8 Frame', category: { name: 'Bee boxes' } };
const honey = { name: 'Honey 1kg', category: { name: 'Honey' } };

describe('takesEstimate', () => {
  it('Furniture and Doors & Frames products take an estimate', () => {
    for (const p of [furniture, cot, doorFrame, windowProduct]) expect(takesEstimate(p)).toBe(true);
  });
  it('other categories do not', () => {
    for (const p of [beebox, honey]) expect(takesEstimate(p)).toBe(false);
  });
  it('works on an order line (product nested) and a line without a product (seed name)', () => {
    expect(takesEstimate({ productName: 'Dining table', product: furniture })).toBe(true);
    expect(takesEstimate({ productName: 'Beebox - 8 Frame', product: beebox })).toBe(false);
    expect(takesEstimate({ productName: 'Door Frame' })).toBe(true);
    expect(takesEstimate({ productName: 'Teapoy' })).toBe(false);
  });
  it('accepts a plain category string', () => {
    expect(takesEstimate({ name: 'Sofa', category: 'Furniture' })).toBe(true);
  });
  it('documents ORD-22: the old helper misses Furniture products', () => {
    expect(isEstimateCategoryOrProduct(furniture)).toBe(false);
  });
});
