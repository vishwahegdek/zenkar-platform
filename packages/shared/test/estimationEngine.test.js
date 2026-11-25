import { describe, expect, it } from 'vitest';
import { calculateEstimate, ESTIMATION_ENGINE_VERSION, formatINR } from '../src/index.js';
import { calculateEstimate as viaWebShim } from '../../../frontend/src/utils/estimationEngine.js';
import { CASES, WOOD_TYPES } from './estimation-cases.js';
// Outputs recorded from the engine before it moved here (2026-11-25).
import GOLDEN from './estimation-golden.json';

describe('estimation engine golden results [MOB-02] [MOB-08]', () => {
  it('has a golden result for every case', () => {
    expect(Object.keys(GOLDEN).sort()).toEqual(Object.keys(CASES).sort());
  });

  for (const [name, input] of Object.entries(CASES)) {
    it(`${name} matches the recorded quote`, () => {
      expect(calculateEstimate(input, WOOD_TYPES)).toEqual(GOLDEN[name]);
    });
  }

  it('the web re-export is the same engine', () => {
    expect(viaWebShim).toBe(calculateEstimate);
  });

  it('engine version is unchanged', () => {
    expect(ESTIMATION_ENGINE_VERSION).toBe(1);
  });
});

describe('formatINR', () => {
  it.each([
    [123456.4, '₹1,23,456'],
    ['999.5', '₹1,000'],
    [0, '₹0'],
    [null, '₹0'],
    ['abc', '₹0'],
  ])('%p -> %s', (input, out) => {
    expect(formatINR(input)).toBe(out);
  });
});
