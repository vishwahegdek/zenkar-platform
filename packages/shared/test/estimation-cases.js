// Sample inputs covering the estimation engine's branches. The expected outputs in
// estimation-golden.json were recorded from the engine *before* it moved into
// packages/shared (2026-11-25), so any change in quoted prices shows up as a test failure.
export const WOOD_TYPES = [
  { id: 'wood-teak', name: 'Teak (Sagavani)', price: 3800 },
  { id: 'wood-halasu', name: 'Halasu (Jackfruit)', price: 2400 },
  { id: 'wood-kindal', name: 'Kindal', price: 1500 },
  { id: 'wood-honne', name: 'Honne', price: 3200 },
];

const doorFrame = {
  activeTemplate: 'door_frame', selectedWoodId: 'wood-teak',
  dfThicknessOption: '5x3', dfHeight: '7', dfHeightUnit: 'ft', dfWidth: '3.5', dfWidthUnit: 'ft',
  hasBorder: false, borderThicknessOption: '4x1.5', hasArch: false, archHeight: '1', archHeightUnit: 'ft',
  excludeBottomPiece: false, hasCarving: false, carvingRateOption: '5', carvingRate: '', mainCarvingFace: 'w',
  fittingLabour: '1200', labourItems: [],
};

export const CASES = {
  emptyInput: {},
  customBlocksMixedUnits: {
    activeTemplate: 'custom', selectedWoodId: 'wood-honne', fittingLabour: '800',
    blocks: [
      { id: 'b1', pcs: '2', l: '7', lu: 'ft', w: '4', wu: 'in', t: '2.5', tu: 'in' },
      { id: 'b2', pcs: '', l: '36', lu: 'in', w: '1', wu: 'ft', t: '1.5', tu: 'in' },
    ],
    labourItems: [{ id: 'l1', name: 'Polish', amount: '650' }],
  },
  customWithCarvings: {
    activeTemplate: 'custom', selectedWoodId: 'wood-teak', fittingLabour: '0', hasCarving: true,
    carvingRateOption: '5', carvingRate: '',
    blocks: [{ id: 'b1', pcs: '1', l: '6', lu: 'ft', w: '6', wu: 'in', t: '2', tu: 'in' }],
    carvings: [{ id: 'c1', l: '2', lu: 'ft', w: '10', wu: 'in' }, { id: 'c2', l: '18', lu: 'in', w: '1', wu: 'ft' }],
  },
  doorFrameDefault: { ...doorFrame },
  doorFrame6x4BorderArchCarving: {
    ...doorFrame, dfThicknessOption: '6x4', hasBorder: true, hasArch: true, hasCarving: true,
    carvingRateOption: '5', mainCarvingFace: 'w', labourItems: [{ id: 'x', name: 'Fixing', amount: '500' }],
  },
  doorFrameHalasuNoBottomPiece: { ...doorFrame, selectedWoodId: 'wood-halasu', excludeBottomPiece: true },
  doorFrameHalasuWithBottomPiece: { ...doorFrame, selectedWoodId: 'wood-halasu', hasBorder: true, borderThicknessOption: '3x1.5' },
  doorFrameCustomThicknessInches: {
    ...doorFrame, dfThicknessOption: 'custom', dfCustomW: '5.5', dfCustomWUnit: 'in', dfCustomT: '0.25', dfCustomTUnit: 'ft',
    dfHeight: '84', dfHeightUnit: 'in', dfWidth: '40', dfWidthUnit: 'in',
    hasBorder: true, borderThicknessOption: 'custom', borderCustomW: '3', borderCustomWUnit: 'in', borderCustomT: '1.25', borderCustomTUnit: 'in',
    hasCarving: true, carvingRateOption: 'custom', carvingRate: '7', mainCarvingFace: 't',
  },
  doorFrameExceedsInventory: { ...doorFrame, dfHeight: '12', dfWidth: '9' },
};
