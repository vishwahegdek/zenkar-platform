import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';
import type { Block, CarvingArea, EstimateData, EstimateResult, LabourItem, Unit } from './types';
import { NumField, Section, Segmented, SwitchRow, s as ui } from './ui';

type Props = { data: EstimateData; set: (patch: Partial<EstimateData>) => void };

const fmt = (n: number, digits = 2) => (Number.isFinite(n) ? n.toFixed(digits).replace(/\.?0+$/, '') : '0');

/** Smart Door Frame: a few choices produce the whole cut list (same options as the web). */
export function DoorFrameSection({ data, set, result }: Props & { result: EstimateResult }) {
  const toggleBorder = (hasBorder: boolean) =>
    // Same rule as the web's Wood Estimator: a border frame means more fitting work and carving
    set(hasBorder ? { hasBorder, fittingLabour: '2000', hasCarving: true } : { hasBorder, fittingLabour: '1200' });

  return (
    <>
      <Section title="Frame size (outer)">
        <View style={st.row}>
          <NumField label="Width" value={data.dfWidth} onChange={(dfWidth) => set({ dfWidth })} unit={data.dfWidthUnit ?? 'ft'} onUnit={(dfWidthUnit) => set({ dfWidthUnit })} />
          <Text style={st.times}>×</Text>
          <NumField label="Height" value={data.dfHeight} onChange={(dfHeight) => set({ dfHeight })} unit={data.dfHeightUnit ?? 'ft'} onUnit={(dfHeightUnit) => set({ dfHeightUnit })} />
        </View>
        {result.innerDimensions?.innerWidthInches ? (
          <Text style={ui.small}>
            Inner opening ≈ {fmt(result.innerDimensions.innerWidthInches, 1)}″ × {fmt(result.innerDimensions.innerHeightInches ?? 0, 1)}″
          </Text>
        ) : null}
        <Segmented
          label="Frame thickness (W × T, inches)"
          options={[
            { key: '5x3', label: '5 × 3' },
            { key: '6x4', label: '6 × 4' },
            { key: 'custom', label: 'Custom' },
          ]}
          value={data.dfThicknessOption}
          onChange={(dfThicknessOption) => set({ dfThicknessOption })}
        />
        {data.dfThicknessOption === 'custom' && (
          <View style={st.row}>
            <NumField label="Width" value={data.dfCustomW} onChange={(dfCustomW) => set({ dfCustomW })} unit={data.dfCustomWUnit ?? 'in'} onUnit={(dfCustomWUnit) => set({ dfCustomWUnit })} />
            <Text style={st.times}>×</Text>
            <NumField label="Thickness" value={data.dfCustomT} onChange={(dfCustomT) => set({ dfCustomT })} unit={data.dfCustomTUnit ?? 'in'} onUnit={(dfCustomTUnit) => set({ dfCustomTUnit })} />
          </View>
        )}
        <Segmented
          label="Pieces"
          options={[
            { key: 'four', label: '4-piece (with sill)' },
            { key: 'three', label: '3-piece (no sill)' },
          ]}
          value={data.excludeBottomPiece ? 'three' : 'four'}
          onChange={(k) => set({ excludeBottomPiece: k === 'three' })}
        />
      </Section>

      <Section title="Border frame">
        <SwitchRow label="Border frame" hint="Turning it on sets fitting labour to ₹2,000 and adds carving" value={!!data.hasBorder} onChange={toggleBorder} />
        {data.hasBorder && (
          <>
            <Segmented
              label="Border thickness (W × T, inches)"
              options={[
                { key: '4x1.5', label: '4 × 1.5' },
                { key: '3x1.5', label: '3 × 1.5' },
                { key: 'custom', label: 'Custom' },
              ]}
              value={data.borderThicknessOption}
              onChange={(borderThicknessOption) => set({ borderThicknessOption })}
            />
            {data.borderThicknessOption === 'custom' && (
              <View style={st.row}>
                <NumField label="Width" value={data.borderCustomW} onChange={(borderCustomW) => set({ borderCustomW })} unit={data.borderCustomWUnit ?? 'in'} onUnit={(borderCustomWUnit) => set({ borderCustomWUnit })} />
                <Text style={st.times}>×</Text>
                <NumField label="Thickness" value={data.borderCustomT} onChange={(borderCustomT) => set({ borderCustomT })} unit={data.borderCustomTUnit ?? 'in'} onUnit={(borderCustomTUnit) => set({ borderCustomTUnit })} />
              </View>
            )}
            <SwitchRow label="Arch on top" value={!!data.hasArch} onChange={(hasArch) => set({ hasArch })} />
            {data.hasArch && (
              <View style={st.row}>
                <NumField label="Arch height" value={data.archHeight} onChange={(archHeight) => set({ archHeight })} unit={data.archHeightUnit ?? 'ft'} onUnit={(archHeightUnit) => set({ archHeightUnit })} />
                <View style={{ flex: 1 }} />
              </View>
            )}
          </>
        )}
      </Section>

      {result.computedBlocks.length > 0 && (
        <Section title={`Cut list · ${result.computedBlocks.length} pieces`}>
          {result.computedBlocks.map((b) => (
            <View key={b.id} style={st.cutRow}>
              <Text style={st.cutName}>{b.name}</Text>
              <Text style={st.cutDims}>
                {fmt(Number(b.l))}
                {b.lu} × {fmt(Number(b.w))}
                {b.wu} × {fmt(Number(b.t))}
                {b.tu}
              </Text>
            </View>
          ))}
        </Section>
      )}
    </>
  );
}

/** Generic estimator: any list of wood pieces (L × W × T × pieces). */
export function PiecesSection({ data, set }: Props) {
  const blocks = data.blocks ?? [];
  const update = (id: string, patch: Partial<Block>) => set({ blocks: blocks.map((b) => (b.id === id ? { ...b, ...patch } : b)) });
  const add = () => {
    const last = blocks[blocks.length - 1];
    // New pieces start with the previous piece's units (people enter similar pieces in a row)
    set({ blocks: [...blocks, { id: Crypto.randomUUID(), pcs: '1', l: '', lu: last?.lu ?? 'ft', w: '', wu: last?.wu ?? 'in', t: '', tu: last?.tu ?? 'in' }] });
  };
  const remove = (id: string) => set({ blocks: blocks.filter((b) => b.id !== id) });

  return (
    <Section title={`Wood pieces · ${blocks.length}`}>
      {blocks.map((b, i) => (
        <View key={b.id} style={st.piece}>
          <View style={st.pieceHead}>
            <Text style={st.pieceTitle}>Piece {i + 1}</Text>
            <Text style={ui.small}>{fmt(cft(b), 3)} CFT</Text>
            <Pressable onPress={() => remove(b.id)} style={st.del} accessibilityRole="button" accessibilityLabel={`Remove piece ${i + 1}`} hitSlop={6}>
              <Ionicons name="trash-outline" size={18} color={colors.danger} />
            </Pressable>
          </View>
          <View style={st.row}>
            <NumField label="Pcs" value={b.pcs} onChange={(pcs) => update(b.id, { pcs })} integer flex={0.7} placeholder="1" />
            <NumField label="Length" value={b.l} onChange={(l) => update(b.id, { l })} unit={b.lu} onUnit={(lu) => update(b.id, { lu })} />
            <NumField label="Width" value={b.w} onChange={(w) => update(b.id, { w })} unit={b.wu} onUnit={(wu) => update(b.id, { wu })} />
            <NumField label="Thick" value={b.t} onChange={(t) => update(b.id, { t })} unit={b.tu} onUnit={(tu) => update(b.id, { tu })} />
          </View>
        </View>
      ))}
      <AddButton label="Add wood piece" onPress={add} />
    </Section>
  );
}

const cft = (b: Block) => {
  const f = (v: string, u: Unit) => (parseFloat(v) || 0) / (u === 'in' ? 12 : 1);
  const pcs = b.pcs !== undefined && b.pcs !== '' ? parseFloat(b.pcs) || 0 : 1;
  return f(b.l, b.lu) * f(b.w, b.wu) * f(b.t, b.tu) * pcs;
};

/** Carving: door frame = which face is carved; generic = list of carved areas. Rate per sq in. */
export function CarvingSection({ data, set, result }: Props & { result: EstimateResult }) {
  const doorFrame = data.activeTemplate === 'door_frame';
  const areas = data.carvings ?? [];
  const update = (id: string, patch: Partial<CarvingArea>) => set({ carvings: areas.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  return (
    <Section title="Carving">
      <SwitchRow label="Carving work" value={!!data.hasCarving} onChange={(hasCarving) => set({ hasCarving })} />
      {data.hasCarving && (
        <>
          {doorFrame ? (
            <Segmented
              label="Carved face (front)"
              options={[
                { key: 'w', label: 'Width face' },
                { key: 't', label: 'Thickness face' },
              ]}
              value={data.mainCarvingFace ?? 'w'}
              onChange={(mainCarvingFace) => set({ mainCarvingFace })}
            />
          ) : (
            <>
              {areas.map((c, i) => (
                <View key={c.id} style={st.piece}>
                  <View style={st.pieceHead}>
                    <Text style={st.pieceTitle}>Area {i + 1}</Text>
                    <Pressable
                      onPress={() => set({ carvings: areas.filter((x) => x.id !== c.id) })}
                      disabled={areas.length <= 1}
                      style={[st.del, areas.length <= 1 && { opacity: 0.3 }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove carving area ${i + 1}`}
                      hitSlop={6}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                  <View style={st.row}>
                    <NumField label="Length" value={c.l} onChange={(l) => update(c.id, { l })} unit={c.lu} onUnit={(lu) => update(c.id, { lu })} />
                    <NumField label="Width" value={c.w} onChange={(w) => update(c.id, { w })} unit={c.wu} onUnit={(wu) => update(c.id, { wu })} />
                    <NumField label="Pcs" value={c.pcs} onChange={(pcs) => update(c.id, { pcs })} integer flex={0.7} placeholder="1" />
                  </View>
                </View>
              ))}
              <AddButton
                label="Add carving area"
                onPress={() => set({ carvings: [...areas, { id: Crypto.randomUUID(), l: '', lu: 'in', w: '', wu: 'in', pcs: 1 }] })}
              />
            </>
          )}
          <Segmented
            label="Rate (₹ per sq in)"
            options={[
              { key: '5', label: '₹5' },
              { key: '3.5', label: '₹3.5' },
              { key: 'custom', label: 'Custom' },
            ]}
            value={data.carvingRateOption ?? '5'}
            onChange={(carvingRateOption) => set({ carvingRateOption })}
          />
          {data.carvingRateOption === 'custom' && (
            <View style={st.row}>
              <NumField label="₹ per sq in" value={data.carvingRate} onChange={(carvingRate) => set({ carvingRate })} />
              <View style={{ flex: 1 }} />
            </View>
          )}
          <Text style={ui.small}>
            {fmt(result.totalCarvingArea, 0)} sq in · {formatINR(Math.round(result.totalCarvingCost))}
            {result.finishingLabour > 0 ? ` · finishing ${formatINR(Math.round(result.finishingLabour))} (30%)` : ''}
          </Text>
        </>
      )}
    </Section>
  );
}

/** Fitting labour plus any number of labour / consumable lump sums. */
export function LabourSection({ data, set }: Props) {
  const items = data.labourItems ?? [];
  const update = (id: string, patch: Partial<LabourItem>) => set({ labourItems: items.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  return (
    <Section title="Labour & consumables">
      <View style={st.row}>
        <NumField label="Fitting labour (₹)" value={data.fittingLabour} onChange={(fittingLabour) => set({ fittingLabour })} />
        <View style={{ flex: 1 }} />
      </View>
      {items.map((l, i) => (
        <View key={l.id} style={st.lumpRow}>
          <TextInput
            style={[ui.input, { flex: 1.6 }]}
            value={l.desc}
            onChangeText={(desc) => update(l.id, { desc })}
            placeholder="e.g. Polish, Glass, Hardware"
            placeholderTextColor="#9ca3af"
            accessibilityLabel={`Labour or consumable ${i + 1}, description`}
          />
          <TextInput
            style={[ui.input, { flex: 1, textAlign: 'right' }]}
            value={l.amount}
            onChangeText={(amount) => update(l.id, { amount: amount.replace(/[^\d.]/g, '') })}
            keyboardType="decimal-pad"
            placeholder="₹0"
            placeholderTextColor="#9ca3af"
            accessibilityLabel={`Labour or consumable ${i + 1}, amount`}
          />
          <Pressable onPress={() => set({ labourItems: items.filter((x) => x.id !== l.id) })} style={st.del} accessibilityRole="button" accessibilityLabel={`Remove ${l.desc || `line ${i + 1}`}`} hitSlop={6}>
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
          </Pressable>
        </View>
      ))}
      <AddButton label="Add labour / consumable" onPress={() => set({ labourItems: [...items, { id: Crypto.randomUUID(), desc: '', amount: '' }] })} />
    </Section>
  );
}

function AddButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={st.add} accessibilityRole="button">
      <Ionicons name="add" size={18} color={colors.primary} />
      <Text style={st.addText}>{label}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  times: { fontSize: 18, color: colors.textMuted, marginTop: 30 },
  cutRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  cutName: { fontSize: 14, color: colors.text },
  cutDims: { fontSize: 14, color: '#4b5563' },
  piece: { borderWidth: 1, borderColor: '#f3f4f6', borderRadius: 12, padding: 10, gap: 8, backgroundColor: '#fcfcfd' },
  pieceHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pieceTitle: { flex: 1, fontSize: 13, fontWeight: '700', color: '#374151' },
  del: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  lumpRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  add: { height: 44, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addText: { color: colors.primary, fontSize: 14, fontWeight: '500' },
});
