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
  invalid = false,
}: {
  lines: LineItem[];
  onChange: (lines: LineItem[]) => void;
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
      {lines.length > 0 && (
        <View style={[styles.row, styles.headRow]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Text style={[styles.head, styles.colName]}>Product</Text>
          <Text style={[styles.head, styles.colQty, styles.center]}>Qty</Text>
          <Text style={[styles.head, styles.colPrice, styles.right]}>Price</Text>
          <Text style={[styles.head, styles.colTotal, styles.right]}>Total</Text>
          <View style={styles.colDel} />
        </View>
      )}
      {lines.map((l) => (
        <View key={l.key} style={styles.line}>
          <View style={styles.row}>
            <View style={styles.colName}>
              <Text style={styles.name}>{l.productName}</Text>
              {l.estimateData && (
                <View style={styles.estimate}>
                  <Ionicons name="construct-outline" size={11} color="#92400e" />
                  <Text style={styles.estimateText}>Estimate</Text>
                </View>
              )}
            </View>
            <TextInput
              style={[styles.input, styles.colQty, styles.center]}
              value={l.quantity ? String(l.quantity) : ''}
              onChangeText={(t) => update(l.key, { quantity: Number(t.replace(/\D/g, '')) || 0 })}
              onBlur={() => {
                if (!l.quantity) update(l.key, { quantity: 1 });
              }}
              keyboardType="number-pad"
              selectTextOnFocus
              placeholder="1"
              placeholderTextColor="#9ca3af"
              accessibilityLabel={`Quantity for ${l.productName}`}
            />
            <TextInput
              style={[styles.input, styles.colPrice, styles.right]}
              value={l.unitPrice ? String(l.unitPrice) : ''}
              onChangeText={(t) => update(l.key, { unitPrice: Number(t.replace(/[^\d.]/g, '')) || 0 })}
              keyboardType="decimal-pad"
              selectTextOnFocus
              placeholder="0"
              placeholderTextColor="#9ca3af"
              accessibilityLabel={`Price for ${l.productName}`}
            />
            <Text style={[styles.total, styles.colTotal]} numberOfLines={1} adjustsFontSizeToFit>
              {formatINR(lineTotal(l))}
            </Text>
            <Pressable onPress={() => remove(l.key)} style={styles.colDel} accessibilityRole="button" accessibilityLabel={`Remove ${l.productName}`} hitSlop={6}>
              <Ionicons name="trash-outline" size={18} color="#dc2626" />
            </Pressable>
          </View>
          <View style={styles.noteRow}>
            <Ionicons name="create-outline" size={14} color={l.description ? '#4b5563' : '#9ca3af'} />
            <TextInput
              style={styles.note}
              value={l.description ?? ''}
              onChangeText={(description) => update(l.key, { description })}
              placeholder="Add a note (size, finish, glass…)"
              placeholderTextColor="#9ca3af"
              multiline
              accessibilityLabel={`Note for ${l.productName}`}
            />
          </View>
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
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  headRow: { paddingHorizontal: 12, paddingVertical: 6, backgroundColor: '#f9fafb', borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  head: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', color: colors.textMuted },
  line: { borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingHorizontal: 12, paddingVertical: 8 },
  colName: { flex: 1, minWidth: 0, gap: 3 },
  colQty: { width: 44 },
  colPrice: { width: 76 },
  colTotal: { width: 74 },
  colDel: { width: 28, height: 40, alignItems: 'center', justifyContent: 'center' },
  center: { textAlign: 'center' },
  right: { textAlign: 'right' },
  name: { fontSize: 14, fontWeight: '500', color: colors.text },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingLeft: 2 },
  note: { flex: 1, minHeight: 32, fontSize: 13, color: '#374151', paddingVertical: 4, paddingHorizontal: 0 },
  input: { height: 40, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 0, fontSize: 15, color: colors.text },
  total: { fontSize: 14, fontWeight: '500', color: colors.text, textAlign: 'right' },
  estimate: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#fffbeb', borderColor: '#fcd34d', borderWidth: 1, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  estimateText: { fontSize: 11, fontWeight: '700', color: '#92400e' },
  addWrap: { padding: 12, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 6 },
  add: { height: 46, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  invalid: { color: '#b91c1c', fontSize: 13, textAlign: 'center' },
});
