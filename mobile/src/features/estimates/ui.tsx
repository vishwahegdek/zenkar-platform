import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { colors } from '@/theme/colors';
import type { Unit } from './types';

/** White card with an uppercase section title. */
export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={s.card}>
      <View style={s.cardHead}>
        <Text style={s.cardTitle}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

/** Equal-width segmented choice (e.g. 5×3 | 6×4 | Custom). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { key: T; label: string }[];
  value: T | undefined;
  onChange: (v: T) => void;
  label?: string;
}) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable
              key={o.key}
              onPress={() => onChange(o.key)}
              style={[s.segBtn, on && s.segOn]}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <Text style={[s.segText, on && s.segTextOn]}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Number box with an optional ft/in toggle under it. */
export function NumField({
  label,
  value,
  onChange,
  unit,
  onUnit,
  placeholder = '0',
  flex = 1,
  integer = false,
}: {
  label: string;
  value: string | number | undefined;
  onChange: (v: string) => void;
  unit?: Unit;
  onUnit?: (u: Unit) => void;
  placeholder?: string;
  flex?: number;
  integer?: boolean;
}) {
  return (
    <View style={{ flex, gap: 4, minWidth: 0 }}>
      <Text style={s.small} numberOfLines={1}>
        {label}
      </Text>
      <TextInput
        style={s.input}
        value={value === undefined || value === null ? '' : String(value)}
        onChangeText={(t) => onChange(integer ? t.replace(/\D/g, '') : t.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
        keyboardType={integer ? 'number-pad' : 'decimal-pad'}
        selectTextOnFocus
        placeholder={placeholder}
        placeholderTextColor="#9ca3af"
        accessibilityLabel={unit ? `${label} in ${unit === 'ft' ? 'feet' : 'inches'}` : label}
      />
      {unit && onUnit ? <UnitToggle value={unit} onChange={onUnit} label={label} /> : null}
    </View>
  );
}

export function UnitToggle({ value, onChange, label }: { value: Unit; onChange: (u: Unit) => void; label: string }) {
  return (
    <View style={s.unit} accessibilityRole="radiogroup" accessibilityLabel={`${label} unit`}>
      {(['ft', 'in'] as const).map((u) => {
        const on = u === value;
        return (
          <Pressable
            key={u}
            onPress={() => onChange(u)}
            style={[s.unitBtn, on && s.unitOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={u === 'ft' ? 'feet' : 'inches'}
            hitSlop={4}
          >
            <Text style={[s.unitText, on && s.unitTextOn]}>{u}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SwitchRow({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable onPress={() => onChange(!value)} style={s.switchRow} accessibilityRole="switch" accessibilityState={{ checked: value }}>
      <View style={{ flex: 1 }}>
        <Text style={s.switchLabel}>{label}</Text>
        {hint ? <Text style={s.small}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: '#93c5fd', false: '#d1d5db' }} thumbColor={value ? colors.primary : '#f9fafb'} />
    </Pressable>
  );
}

/** One line of the cost breakdown. */
export function CostRow({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <View style={s.costRow}>
      <Text style={[s.costLabel, strong && s.costStrong, muted && s.costMuted]}>{label}</Text>
      <Text style={[s.costValue, strong && s.costStrong, muted && s.costMuted]}>{value}</Text>
    </View>
  );
}

export const s = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textMuted },
  label: { fontSize: 13, fontWeight: '500', color: '#374151' },
  small: { fontSize: 12, color: colors.textMuted },
  seg: { flexDirection: 'row', backgroundColor: '#f3f4f6', borderRadius: 12, padding: 4, gap: 4 },
  segBtn: { flex: 1, minHeight: 40, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segOn: { backgroundColor: colors.surface, elevation: 1 },
  segText: { fontSize: 14, fontWeight: '500', color: '#4b5563', textAlign: 'center' },
  segTextOn: { color: '#1d4ed8', fontWeight: '700' },
  input: { height: 44, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 10, fontSize: 16, color: colors.text, backgroundColor: colors.surface },
  unit: { flexDirection: 'row', alignSelf: 'flex-start', borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, overflow: 'hidden' },
  unitBtn: { minWidth: 34, height: 28, alignItems: 'center', justifyContent: 'center' },
  unitOn: { backgroundColor: '#eff6ff' },
  unitText: { fontSize: 12, color: colors.textMuted },
  unitTextOn: { color: '#1d4ed8', fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  switchLabel: { fontSize: 15, fontWeight: '500', color: colors.text },
  costRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  costLabel: { fontSize: 14, color: '#4b5563', flexShrink: 1 },
  costValue: { fontSize: 14, color: colors.text, fontWeight: '500' },
  costStrong: { fontSize: 17, fontWeight: '700', color: colors.text },
  costMuted: { color: colors.textMuted, fontSize: 13 },
});
