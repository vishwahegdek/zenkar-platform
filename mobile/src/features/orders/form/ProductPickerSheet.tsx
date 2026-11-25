import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Sheet } from '@/components/ui/Sheet';
import { api } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';
import { useDebounced } from './useDebouncedSearch';

export type ProductRow = {
  id: number;
  name: string;
  defaultUnitPrice: number | string;
  category?: { name: string } | null;
  estimateData?: { quotedAmount?: number | string } & Record<string, unknown> | null;
  savedEstimateId?: number | null;
};

/** Price the web uses when a product is picked: its saved estimate's quote, else its default price. */
export const productPrice = (p: ProductRow) =>
  p.estimateData?.quotedAmount ? Number(p.estimateData.quotedAmount) : Number(p.defaultUnitPrice || 0);

/** Search existing products (orders must reference real products: BE-11). */
export function ProductPickerSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (p: ProductRow) => void;
}) {
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());
  useEffect(() => {
    if (visible) setText('');
  }, [visible]);

  const list = useQuery({
    queryKey: ['picker', 'products', query],
    enabled: visible,
    queryFn: ({ signal }) => api.get<{ data: ProductRow[] }>('/products', { params: { query: query || null, limit: 30 }, signal }),
    staleTime: 60_000,
  });

  return (
    <Sheet visible={visible} onClose={onClose} title="Add item">
      <TextInput
        style={styles.search}
        value={text}
        onChangeText={setText}
        placeholder="Search products"
        placeholderTextColor="#9ca3af"
        autoFocus
        autoCorrect={false}
        accessibilityLabel="Search products"
      />
      <FlatList
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        data={list.data?.data ?? []}
        keyExtractor={(p) => String(p.id)}
        ListEmptyComponent={
          list.isFetching ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
          ) : (
            <Text style={styles.hint}>
              {query ? `No product named "${query}". New products are added on the web for now.` : 'No products.'}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              onPick(item);
              onClose();
            }}
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.name}</Text>
              {!!item.category?.name && <Text style={styles.meta}>{item.category.name}</Text>}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.price}>{formatINR(productPrice(item))}</Text>
              {item.estimateData?.quotedAmount ? <Text style={styles.estimate}>Estimate</Text> : null}
            </View>
          </Pressable>
        )}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { height: 48, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  // shrink (and scroll) when the keyboard leaves less room
  list: { flexGrow: 0, flexShrink: 1, maxHeight: 420 },
  hint: { color: colors.textMuted, fontSize: 14, paddingVertical: 16, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  pressed: { backgroundColor: '#f3f4f6' },
  name: { fontSize: 16, fontWeight: '500', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted },
  price: { fontSize: 15, fontWeight: '500', color: colors.text },
  estimate: { fontSize: 11, fontWeight: '700', color: '#92400e' },
});
