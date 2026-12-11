import { ConflictException } from '@nestjs/common';
import { assertNotWipingEstimate, hasMeasurements } from './estimate-guard';

// The real shapes from production (EST-01): Dining Chair's wiped estimate and a filled one.
const blank = { activeTemplate: 'custom', blocks: [{ l: '', w: '', t: '', pcs: '1' }], finalCost: 2400, totalVolumeCft: 0 };
const filled = { activeTemplate: 'custom', blocks: [{ l: '7', w: '5', t: '2', pcs: '2' }], finalCost: 9906 };
const doorFrame = { activeTemplate: 'door_frame', dfHeight: '7', dfWidth: '30', finalCost: 18752 };

describe('estimate guard [EST-01]', () => {
  it('knows which estimates have measurements', () => {
    expect(hasMeasurements(blank)).toBe(false);
    expect(hasMeasurements(filled)).toBe(true);
    expect(hasMeasurements(doorFrame)).toBe(true);
    expect(hasMeasurements({ blocks: [{ length: '7', width: '4', thickness: '1.5' }] })).toBe(true);
    expect(hasMeasurements({ blocks: [{ l: '7', w: '4', t: '' }] })).toBe(false);
    expect(hasMeasurements(null)).toBe(false);
    expect(hasMeasurements({ totalVolumeCft: 1.2 })).toBe(true);
  });

  it('refuses a blank estimate over a filled one', () => {
    expect(() => assertNotWipingEstimate(filled, blank, false, '"Dining Chair"')).toThrow(ConflictException);
    expect(() => assertNotWipingEstimate(doorFrame, blank, undefined, 'x')).toThrow(/already has an estimate/);
  });

  it('allows it when confirmed, allows removing on purpose, and allows normal edits', () => {
    expect(() => assertNotWipingEstimate(filled, blank, true, 'x')).not.toThrow();
    expect(() => assertNotWipingEstimate(filled, null, false, 'x')).not.toThrow();
    expect(() => assertNotWipingEstimate(filled, doorFrame, false, 'x')).not.toThrow();
    expect(() => assertNotWipingEstimate(null, blank, false, 'x')).not.toThrow();
    expect(() => assertNotWipingEstimate(blank, blank, false, 'x')).not.toThrow();
  });
});
