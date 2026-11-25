import { useState, type ReactNode } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '@/components/ui/Sheet';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';
import type { EstimateData, EstimateResult, WoodType } from './types';

/**
 * Door Frame estimate, laid out like the web's "Detailed Estimate" (Custom Products):
 * Frame Dimensions → Wood & Volume → Labour & Lumpsum → Carving Details. Sizes in inches.
 */
export function DoorFrameEstimate({
  data,
  set,
  result,
  woods,
}: {
  data: EstimateData;
  set: (patch: Partial<EstimateData>) => void;
  result: EstimateResult;
  woods: WoodType[];
}) {
  const [pickingWood, setPickingWood] = useState(false);
  const wood = woods.find((w) => w.id === data.selectedWoodId);

  let mainW = 5;
  let mainT = 3;
  if (data.dfThicknessOption === '6x4') {
    mainW = 6;
    mainT = 4;
  } else if (data.dfThicknessOption === 'custom') {
    mainW = parseFloat(data.dfCustomW ?? '') || 0;
    mainT = parseFloat(data.dfCustomT ?? '') || 0;
  }
  // Shown and edited in inches, like the web (editing switches the stored unit to inches)
  const inches = (v: string | undefined, u: string | undefined) => (u === 'ft' ? round2((parseFloat(v ?? '') || 0) * 12) : v ?? '');
  const inner = result.innerDimensions as { w?: number; h?: number } | null;

  return (
    <>
      <Block title="Frame Dimensions" tone="gray">
        <Line label="Outer Size">
          <View style={st.inline}>
            <SmallInput value={inches(data.dfWidth, data.dfWidthUnit)} onChange={(v) => set({ dfWidth: v, dfWidthUnit: 'in' })} label="Outer width in inches" />
            <Text style={st.unit}>in</Text>
            <Text style={st.x}>×</Text>
            <SmallInput value={inches(data.dfHeight, data.dfHeightUnit)} onChange={(v) => set({ dfHeight: v, dfHeightUnit: 'in' })} label="Outer height in inches" />
            <Text style={st.unit}>in</Text>
          </View>
        </Line>
        <Line label="Frame Thickness">
          <Pills
            options={[
              { key: '5x3', label: '5x3' },
              { key: '6x4', label: '6x4' },
              { key: 'custom', label: 'Custom' },
            ]}
            value={data.dfThicknessOption ?? '5x3'}
            onChange={(dfThicknessOption) => set({ dfThicknessOption })}
            label="Frame thickness"
          />
        </Line>
        {data.dfThicknessOption === 'custom' && (
          <Line label="">
            <View style={st.inline}>
              <SmallInput value={data.dfCustomW ?? ''} onChange={(dfCustomW) => set({ dfCustomW, dfCustomWUnit: 'in' })} label="Frame width in inches" />
              <Text style={st.x}>×</Text>
              <SmallInput value={data.dfCustomT ?? ''} onChange={(dfCustomT) => set({ dfCustomT, dfCustomTUnit: 'in' })} label="Frame thickness in inches" />
              <Text style={st.unit}>in</Text>
            </View>
          </Line>
        )}
        <Line label="Front Face">
          <Pills
            options={[
              { key: 'w', label: `${fmt(mainW)}in` },
              { key: 't', label: `${fmt(mainT)}in` },
            ]}
            value={data.mainCarvingFace ?? 'w'}
            onChange={(mainCarvingFace) => set({ mainCarvingFace: mainCarvingFace as 'w' | 't' })}
            label="Front face"
          />
        </Line>
        <Line label="Bottom Piece">
          <YesNo value={!data.excludeBottomPiece} onChange={(yes) => set({ excludeBottomPiece: !yes })} noTone="red" label="Bottom piece" />
        </Line>
        <Line label="Carving">
          <YesNo value={!!data.hasCarving} onChange={(hasCarving) => set({ hasCarving })} label="Carving" />
        </Line>
        <View style={st.divider} />
        <Line label="Border Frame">
          <YesNo
            value={!!data.hasBorder}
            // As on the web's Detailed Estimate: a border frame is carved
            onChange={(hasBorder) => set(hasBorder ? { hasBorder, hasCarving: true } : { hasBorder })}
            label="Border frame"
          />
        </Line>
        {data.hasBorder && (
          <>
            <Line label="Border Thickness">
              <Pills
                options={[
                  { key: '4x1.5', label: '4x1.5' },
                  { key: '3x1.5', label: '3x1.5' },
                  { key: 'custom', label: 'Custom' },
                ]}
                value={data.borderThicknessOption ?? '3x1.5'}
                onChange={(borderThicknessOption) => set({ borderThicknessOption })}
                label="Border thickness"
              />
            </Line>
            {data.borderThicknessOption === 'custom' && (
              <Line label="">
                <View style={st.inline}>
                  <SmallInput value={data.borderCustomW ?? ''} onChange={(borderCustomW) => set({ borderCustomW, borderCustomWUnit: 'in' })} label="Border width in inches" />
                  <Text style={st.x}>×</Text>
                  <SmallInput value={data.borderCustomT ?? ''} onChange={(borderCustomT) => set({ borderCustomT, borderCustomTUnit: 'in' })} label="Border thickness in inches" />
                  <Text style={st.unit}>in</Text>
                </View>
              </Line>
            )}
            {data.hasArch && (
              <Line label="Arch">
                <Text style={st.value}>
                  {data.archHeight}
                  {data.archHeightUnit ?? 'ft'} (set on the web)
                </Text>
              </Line>
            )}
          </>
        )}
        {inner && (inner.w ?? 0) > 0 && (
          <>
            <View style={st.divider} />
            <Line label="Calculated Inner Size" labelStyle={st.innerText}>
              <Text style={[st.value, st.innerText]}>
                {feetInches(inner.w ?? 0)} x {feetInches(inner.h ?? 0)}
              </Text>
            </Line>
          </>
        )}
        {result.inventoryError ? <Text style={st.error}>{result.inventoryError}</Text> : null}
      </Block>

      <Block title="Wood & Volume" tone="green">
        <Line label="Wood Type" labelStyle={st.green}>
          <Pressable onPress={() => setPickingWood(true)} style={[st.select, st.selectGreen]} accessibilityRole="button" accessibilityLabel={`Wood type: ${wood?.name ?? 'not chosen'}. Change`}>
            <Text style={[st.selectText, st.greenStrong]}>{wood?.name ?? 'Choose'}</Text>
            <Ionicons name="chevron-down" size={14} color="#065f46" />
          </Pressable>
        </Line>
        <Line label="Total Volume" labelStyle={st.green}>
          <Text style={[st.value, st.greenStrong]}>{result.totalVolumeCft.toFixed(3)} CFT</Text>
        </Line>
        <Total label="Total Wood Cost" value={formatINR(Math.round(result.totalWoodCost))} tone="green" />
      </Block>

      <Block title="Labour & Lumpsum" tone="blue">
        <Line label="Fitting Labour" labelStyle={st.blue}>
          <View style={st.inline}>
            <Text style={[st.unit, st.blue]}>₹</Text>
            <SmallInput value={data.fittingLabour ?? ''} onChange={(fittingLabour) => set({ fittingLabour })} label="Fitting labour" wide tone="blue" />
          </View>
        </Line>
        {result.finishingLabour > 0 && (
          <Line label="Finishing Labour (30% Carving)" labelStyle={st.blue}>
            <Text style={[st.value, st.blueStrong]}>{formatINR(Math.round(result.finishingLabour))}</Text>
          </Line>
        )}
        {result.customLumpsumTotal > 0 && (
          <Line label="Custom Lumpsums" labelStyle={st.blue}>
            <Text style={[st.value, st.blueStrong]}>{formatINR(Math.round(result.customLumpsumTotal))}</Text>
          </Line>
        )}
        <Total label="Total Labour Cost" value={formatINR(Math.round(result.totalLabour))} tone="blue" />
      </Block>

      {data.hasCarving && (
        <Block title="Carving Details" tone="amber">
          <Line label="Carving Area" labelStyle={[st.amber, { fontWeight: '700' }]}>
            <Text style={[st.value, st.amberStrong]}>{result.totalCarvingArea.toFixed(2)} sq.in</Text>
          </Line>
          <Line label="Rate per sq.in" labelStyle={st.amber}>
            <Pills
              options={[
                { key: '5', label: '₹5.0' },
                { key: '3.5', label: '₹3.5' },
                { key: 'custom', label: 'Custom' },
              ]}
              value={data.carvingRateOption ?? '5'}
              onChange={(carvingRateOption) => set({ carvingRateOption })}
              label="Carving rate"
              tone="amber"
            />
          </Line>
          {data.carvingRateOption === 'custom' && (
            <Line label="" labelStyle={st.amber}>
              <View style={st.inline}>
                <Text style={[st.unit, st.amber]}>₹</Text>
                <SmallInput value={data.carvingRate ?? ''} onChange={(carvingRate) => set({ carvingRate })} label="Carving rate per square inch" tone="amber" />
              </View>
            </Line>
          )}
          <Total label="Carving Cost" value={formatINR(Math.round(result.totalCarvingCost))} tone="amber" />
        </Block>
      )}

      <Sheet visible={pickingWood} onClose={() => setPickingWood(false)} title="Wood type">
        <FlatList
          style={{ flexGrow: 0, flexShrink: 1, maxHeight: 440 }}
          data={woods}
          keyExtractor={(w) => w.id}
          renderItem={({ item }) => {
            const on = item.id === data.selectedWoodId;
            return (
              <Pressable
                onPress={() => {
                  set({ selectedWoodId: item.id });
                  setPickingWood(false);
                }}
                style={({ pressed }) => [st.woodRow, on && st.woodRowOn, pressed && { backgroundColor: '#f3f4f6' }]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <Text style={[st.woodName, on && { color: '#065f46' }]}>{item.name}</Text>
                <Text style={st.woodPrice}>{formatINR(item.price)} / CFT</Text>
                {on && <Ionicons name="checkmark" size={20} color="#047857" />}
              </Pressable>
            );
          }}
        />
      </Sheet>
    </>
  );
}

// ---------- pieces ----------

const round2 = (n: number) => String(Math.round(n * 100) / 100);
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));

/** 42 → "3ft 6in", 6 → "6in" (the web's formatDimension). */
function feetInches(totalInches: number) {
  const t = Math.round(totalInches * 100) / 100;
  const ft = Math.floor(t / 12);
  const inch = t % 12;
  let out = ft > 0 ? `${ft}ft ` : '';
  if (inch > 0 || ft === 0) out += `${Number.isInteger(inch) ? inch : inch.toFixed(1).replace(/\.0$/, '')}in`;
  return out.trim();
}

type Tone = 'gray' | 'green' | 'blue' | 'amber';
const TONES: Record<Tone, { bg: string; border: string; line: string }> = {
  gray: { bg: '#f9fafb', border: '#e5e7eb', line: '#e5e7eb' },
  green: { bg: '#ecfdf5', border: '#d1fae5', line: '#a7f3d0' },
  blue: { bg: '#eff6ff', border: '#dbeafe', line: '#bfdbfe' },
  amber: { bg: '#fffbeb', border: '#fef3c7', line: '#fde68a' },
};

function Block({ title, tone, children }: { title: string; tone: Tone; children: ReactNode }) {
  const t = TONES[tone];
  return (
    <View style={{ gap: 8 }}>
      <Text style={st.blockTitle}>{title}</Text>
      <View style={[st.block, { backgroundColor: t.bg, borderColor: t.border }]}>{children}</View>
    </View>
  );
}

function Line({ label, labelStyle, children }: { label: string; labelStyle?: object | object[]; children: ReactNode }) {
  return (
    <View style={st.line}>
      <Text style={[st.label, labelStyle]}>{label ? `${label}:` : ''}</Text>
      <View style={st.control}>{children}</View>
    </View>
  );
}

function Total({ label, value, tone }: { label: string; value: string; tone: 'green' | 'blue' | 'amber' }) {
  const color = tone === 'green' ? '#064e3b' : tone === 'blue' ? '#1e3a8a' : '#78350f';
  const lab = tone === 'green' ? '#047857' : tone === 'blue' ? '#1d4ed8' : '#b45309';
  return (
    <View style={[st.line, st.totalLine, { borderTopColor: TONES[tone].line }]}>
      <Text style={[st.label, { color: lab, fontWeight: '700' }]}>{label}:</Text>
      <Text style={[st.totalValue, { color }]}>{value}</Text>
    </View>
  );
}

function SmallInput({ value, onChange, label, wide, tone }: { value: string; onChange: (v: string) => void; label: string; wide?: boolean; tone?: 'blue' | 'amber' }) {
  return (
    <TextInput
      style={[st.small, wide && { width: 92, textAlign: 'right' }, tone === 'blue' && { borderColor: '#bfdbfe', color: '#1e3a8a' }, tone === 'amber' && { borderColor: '#fde68a', color: '#78350f' }]}
      value={value}
      onChangeText={(t) => onChange(t.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
      keyboardType="decimal-pad"
      selectTextOnFocus
      placeholder="0"
      placeholderTextColor="#9ca3af"
      accessibilityLabel={label}
    />
  );
}

function Pills<T extends string>({ options, value, onChange, label, tone }: { options: { key: T; label: string }[]; value: string; onChange: (v: T) => void; label: string; tone?: 'amber' }) {
  return (
    <View style={[st.pills, tone === 'amber' && { backgroundColor: '#fef3c7' }]} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} onPress={() => onChange(o.key)} style={[st.pill, on && st.pillOn]} accessibilityRole="radio" accessibilityState={{ checked: on }} hitSlop={4}>
            <Text style={[st.pillText, on && st.pillTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function YesNo({ value, onChange, label, noTone = 'gray' }: { value: boolean; onChange: (v: boolean) => void; label: string; noTone?: 'gray' | 'red' }) {
  const style = value ? st.yes : noTone === 'red' ? st.noRed : st.no;
  const text = value ? st.yesText : noTone === 'red' ? st.noRedText : st.noText;
  return (
    <Pressable onPress={() => onChange(!value)} style={[st.yn, style]} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} hitSlop={6}>
      <Text style={[st.ynText, text]}>{value ? 'Yes' : 'No'}</Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  blockTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: colors.textMuted, borderBottomWidth: 1, borderBottomColor: '#e5e7eb', paddingBottom: 4 },
  block: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 44 },
  label: { flexShrink: 1, fontSize: 14, color: '#4b5563' },
  control: { flexShrink: 0, alignItems: 'flex-end' },
  value: { fontSize: 14, fontWeight: '700', color: colors.text },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  unit: { fontSize: 12, fontWeight: '700', color: colors.textMuted },
  x: { fontSize: 14, color: '#9ca3af', marginHorizontal: 2 },
  small: { width: 60, height: 38, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, backgroundColor: '#fff', textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.text, paddingVertical: 0, paddingHorizontal: 6 },
  divider: { height: 1, backgroundColor: '#e5e7eb', marginVertical: 4 },
  innerText: { color: '#1e40af' },
  error: { color: '#b91c1c', fontSize: 13, paddingVertical: 6 },
  pills: { flexDirection: 'row', backgroundColor: '#e5e7eb', borderRadius: 8, padding: 3, gap: 2 },
  pill: { minHeight: 34, minWidth: 44, paddingHorizontal: 10, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  pillOn: { backgroundColor: '#fff', elevation: 1 },
  pillText: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  pillTextOn: { color: colors.text },
  yn: { minWidth: 60, minHeight: 34, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  ynText: { fontSize: 13, fontWeight: '700' },
  yes: { backgroundColor: '#d1fae5' },
  yesText: { color: '#047857' },
  no: { backgroundColor: '#e5e7eb' },
  noText: { color: '#374151' },
  noRed: { backgroundColor: '#fee2e2' },
  noRedText: { color: '#b91c1c' },
  select: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 38, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, backgroundColor: '#fff' },
  selectGreen: { borderColor: '#a7f3d0' },
  selectText: { fontSize: 14, fontWeight: '700' },
  green: { color: '#047857' },
  greenStrong: { color: '#064e3b' },
  blue: { color: '#1d4ed8' },
  blueStrong: { color: '#1e3a8a' },
  amber: { color: '#b45309' },
  amberStrong: { color: '#78350f' },
  totalLine: { borderTopWidth: 1, marginTop: 4, paddingTop: 4 },
  totalValue: { fontSize: 15, fontWeight: '900' },
  woodRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  woodRowOn: { backgroundColor: '#ecfdf5' },
  woodName: { flex: 1, fontSize: 16, fontWeight: '500', color: colors.text },
  woodPrice: { fontSize: 13, color: colors.textMuted },
});
