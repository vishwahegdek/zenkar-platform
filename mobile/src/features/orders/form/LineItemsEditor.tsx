import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { canEstimate, estimateBadge, hasEstimate, isDoorFrame } from '@/features/estimates/engine';
import { openEstimate } from '@/features/estimates/session';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';
import { ProductPickerSheet, productPrice, type ProductRow } from './ProductPickerSheet';
import { lineTotal, type LineItem } from './types';

/**
 * Items table shared by New order, Edit order and Quick Sale: add from products, qty, price,
 * per-item note, and (for Doors & Frames / Furniture products) the line's estimate.
 */
export function LineItemsEditor({
  lines,
  onChange,
  invalid = false,
  estimates = true,
}: {
  lines: LineItem[];
  onChange: (lines: LineItem[]) => void;
  invalid?: boolean;
  /** Show the estimate row on lines that take one. Off for Quick Sale (the web has none there). */
  estimates?: boolean;
}) {
  const router = useRouter();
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
        category: p.category?.name ?? null,
        // A product's saved estimate is copied onto the line (the web does the same)
        estimateData: hasEstimate(p.estimateData) ? p.estimateData : null,
        savedEstimateId: p.savedEstimateId ?? null,
      },
    ]);
  const update = (key: string, patch: Partial<LineItem>) => onChange(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const remove = (key: string) => onChange(lines.filter((l) => l.key !== key));

  // The line's price becomes the estimate's quote, as on the web
  const openEstimateFor = (l: LineItem) =>
    openEstimate(router, {
      title: l.productName,
      initial: hasEstimate(l.estimateData) ? l.estimateData : null,
      savedEstimateId: l.savedEstimateId ?? null,
      template: isDoorFrame({ productName: l.productName }) ? 'door_frame' : 'custom',
      currentPrice: l.unitPrice,
      onApply: ({ estimateData, savedEstimateId, quote }) => update(l.key, { estimateData, savedEstimateId, unitPrice: quote }),
      onRemove: () => update(l.key, { estimateData: null, savedEstimateId: null }),
    });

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
          {estimates && (hasEstimate(l.estimateData) || canEstimate({ productName: l.productName, category: l.category })) && (
            <EstimateRow line={l} onPress={() => openEstimateFor(l)} />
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

function EstimateRow({ line, onPress }: { line: LineItem; onPress: () => void }) {
  const data = line.estimateData;
  const has = hasEstimate(data);
  const label = hasEstimate(data) ? estimateBadge(data) : isDoorFrame({ productName: line.productName }) ? 'Configure Door Frame' : 'Attach estimate';
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [has ? styles.estChip : styles.estAdd, pressed && { opacity: 0.8 }]}
      accessibilityRole="button"
      accessibilityLabel={has ? `Estimate: ${label}. Edit` : `${label} for ${line.productName}`}
    >
      <Ionicons name={has ? 'construct-outline' : 'add'} size={15} color={has ? '#92400e' : colors.primary} />
      <Text style={has ? styles.estChipText : styles.estAddText} numberOfLines={2}>
        {label}
      </Text>
      {has && <Text style={styles.estEdit}>Edit</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  estChip: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, minHeight: 36, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#fcd34d', backgroundColor: '#fffbeb' },
  estChipText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#92400e' },
  estEdit: { fontSize: 12, fontWeight: '700', color: '#1d4ed8' },
  estAdd: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6, minHeight: 36, alignSelf: 'flex-start', paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#eff6ff' },
  estAddText: { fontSize: 12, fontWeight: '700', color: '#1d4ed8' },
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
  addWrap: { padding: 12, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 6 },
  add: { height: 46, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  invalid: { color: '#b91c1c', fontSize: 13, textAlign: 'center' },
});
