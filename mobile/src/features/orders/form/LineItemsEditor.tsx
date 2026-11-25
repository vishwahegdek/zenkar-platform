import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';
import { ProductPickerSheet, productPrice, type ProductRow } from './ProductPickerSheet';
import { lineTotal, type LineItem } from './types';

/** Items card shared by New order and Quick Sale: add from products, qty stepper, editable price. */
export function LineItemsEditor({
  lines,
  onChange,
  compact = false,
  invalid = false,
}: {
  lines: LineItem[];
  onChange: (lines: LineItem[]) => void;
  compact?: boolean;
  invalid?: boolean;
}) {
  const [picking, setPicking] = useState(false);

  const add = (p: ProductRow) =>
    onChange([
      ...lines,
      {
        key: Crypto.randomUUID(),
        productId: p.id,
        productName: p.name,
        quantity: 1,
        unitPrice: productPrice(p),
        estimateData: p.estimateData ?? null,
        savedEstimateId: p.savedEstimateId ?? null,
      },
    ]);
  const update = (key: string, patch: Partial<LineItem>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => onChange(lines.filter((l) => l.key !== key));

  return (
    <View style={[styles.card, invalid && styles.cardInvalid]}>
      <Text style={styles.section}>Items</Text>
      {lines.map((l) => (
        <View key={l.key} style={styles.line}>
          <View style={styles.lineTop}>
            <Text style={styles.name}>{l.productName}</Text>
            {compact ? (
              <Text style={styles.total}>{formatINR(lineTotal(l))}</Text>
            ) : null}
            <Pressable onPress={() => remove(l.key)} style={styles.remove} accessibilityRole="button" accessibilityLabel={`Remove ${l.productName}`} hitSlop={6}>
              <Ionicons name="trash-outline" size={18} color="#9ca3af" />
            </Pressable>
          </View>
          <View style={styles.lineBottom}>
            <View style={styles.stepper} accessibilityLabel={`Quantity ${l.quantity}`}>
              <Pressable
                onPress={() => update(l.key, { quantity: Math.max(1, l.quantity - 1) })}
                style={styles.step}
                accessibilityRole="button"
                accessibilityLabel="Decrease quantity"
              >
                <Text style={styles.stepText}>−</Text>
              </Pressable>
              <Text style={styles.qty}>{l.quantity}</Text>
              <Pressable onPress={() => update(l.key, { quantity: l.quantity + 1 })} style={styles.step} accessibilityRole="button" accessibilityLabel="Increase quantity">
                <Text style={styles.stepText}>+</Text>
              </Pressable>
            </View>
            <Text style={styles.muted}>×</Text>
            <View style={styles.priceBox}>
              <Text style={styles.rupee}>₹</Text>
              <TextInput
                style={styles.price}
                value={l.unitPrice ? String(l.unitPrice) : ''}
                onChangeText={(t) => update(l.key, { unitPrice: Number(t.replace(/[^\d.]/g, '')) || 0 })}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor="#9ca3af"
                accessibilityLabel={`Price for ${l.productName}`}
              />
            </View>
            {!compact && <Text style={styles.total}>{formatINR(lineTotal(l))}</Text>}
          </View>
          {l.estimateData && (
            <View style={styles.estimate}>
              <Ionicons name="construct-outline" size={13} color="#92400e" />
              <Text style={styles.estimateText}>Estimate attached</Text>
            </View>
          )}
        </View>
      ))}
      <View style={styles.addWrap}>
        <Pressable onPress={() => setPicking(true)} style={styles.add} accessibilityRole="button">
          <Ionicons name="add" size={20} color={colors.primary} />
          <Text style={styles.addText}>Add item</Text>
        </Pressable>
        {invalid && <Text style={styles.invalid}>Add at least one item.</Text>}
      </View>
      <ProductPickerSheet visible={picking} onClose={() => setPicking(false)} onPick={add} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  cardInvalid: { borderColor: '#fca5a5' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textMuted, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  line: { borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  lineTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.text },
  remove: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  lineBottom: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, height: 42 },
  step: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  stepText: { fontSize: 20, color: '#374151' },
  qty: { minWidth: 28, textAlign: 'center', fontSize: 16, fontWeight: '500', color: colors.text },
  muted: { color: colors.textMuted },
  priceBox: { flex: 1, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, height: 42, paddingHorizontal: 10 },
  rupee: { color: colors.textMuted, fontSize: 15, marginRight: 2 },
  price: { flex: 1, fontSize: 16, color: colors.text, padding: 0 },
  total: { fontSize: 15, fontWeight: '500', color: colors.text, minWidth: 70, textAlign: 'right' },
  estimate: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#fffbeb', borderColor: '#fcd34d', borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  estimateText: { fontSize: 12, fontWeight: '700', color: '#92400e' },
  addWrap: { padding: 12, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 6 },
  add: { height: 46, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  invalid: { color: '#b91c1c', fontSize: 13, textAlign: 'center' },
});
