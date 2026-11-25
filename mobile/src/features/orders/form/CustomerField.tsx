import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/theme/colors';
import { CustomerPickerSheet } from './CustomerPickerSheet';
import type { PickedCustomer } from './types';

/** Customer card for forms: pick / change, with optional "Walk-In" reset (Quick Sale). */
export function CustomerField({
  value,
  onChange,
  walkInAllowed = false,
  invalid = false,
}: {
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  walkInAllowed?: boolean;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const name = value?.name ?? (walkInAllowed ? 'Walk-In' : null);
  return (
    <View style={[styles.card, invalid && styles.invalid]}>
      <Text style={styles.section}>Customer</Text>
      {name ? (
        <View style={styles.selected}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.name}>{name}</Text>
            {!!(value?.phone || value?.address) && (
              <Text style={styles.meta} numberOfLines={1}>
                {[value?.phone, value?.address].filter(Boolean).join(' · ')}
              </Text>
            )}
          </View>
          {walkInAllowed && value && (
            <Pressable onPress={() => onChange(null)} style={styles.small} accessibilityRole="button">
              <Text style={styles.smallText}>Walk-In</Text>
            </Pressable>
          )}
          <Pressable onPress={() => setOpen(true)} style={styles.small} accessibilityRole="button">
            <Text style={styles.smallText}>{value ? 'Change' : 'Add name'}</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={() => setOpen(true)} style={styles.pick} accessibilityRole="button">
          <Ionicons name="person-add-outline" size={20} color={colors.primary} />
          <Text style={styles.pickText}>Choose customer</Text>
        </Pressable>
      )}
      {invalid && <Text style={styles.error}>Choose a customer.</Text>}
      <CustomerPickerSheet visible={open} onClose={() => setOpen(false)} onPick={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  invalid: { borderColor: '#fca5a5' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textMuted },
  selected: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#eff6ff', borderColor: '#dbeafe', borderWidth: 1, borderRadius: 12, padding: 10 },
  name: { fontSize: 16, fontWeight: '500', color: colors.text },
  meta: { fontSize: 13, color: '#4b5563' },
  small: { height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: '#bfdbfe', backgroundColor: '#fff', justifyContent: 'center' },
  smallText: { color: '#1d4ed8', fontSize: 13, fontWeight: '500' },
  pick: { height: 52, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  pickText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  error: { color: '#b91c1c', fontSize: 13 },
});
