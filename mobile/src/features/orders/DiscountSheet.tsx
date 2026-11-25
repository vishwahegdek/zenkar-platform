import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Sheet } from '@/components/ui/Sheet';
import { ApiError } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';
import { useUpdateDiscount } from './api';
import type { Order } from './types';

/** Set or change the order's discount (web: "Edit Discount"). 0 removes it. */
export function DiscountSheet({ order, visible, onClose }: { order: Order; visible: boolean; onClose: () => void }) {
  const update = useUpdateDiscount(String(order.id));
  const current = Number(order.discount || 0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setText(current > 0 ? String(current) : '');
      setError(null);
    }
  }, [visible, current]);

  const value = Number(text.replace(/[^\d.]/g, '')) || 0;
  const total = Number(order.totalAmount || 0);
  const invalid = value > total;

  const save = () =>
    update.mutate(value, {
      onSuccess: onClose,
      onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not save the discount.'),
    });

  return (
    <Sheet visible={visible} onClose={onClose} scrollable title={current > 0 ? 'Edit Discount' : 'Add Discount'} subtitle={`Order total ${formatINR(total)}`}>
      <View style={styles.field}>
        <Text style={styles.label} nativeID="discountLabel">
          Discount Amount (₹)
        </Text>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor="#9ca3af"
          autoFocus
          accessibilityLabelledBy="discountLabel"
        />
        {invalid && <Text style={styles.hint}>Discount can't be more than the order total.</Text>}
      </View>
      {error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}
      <Pressable
        onPress={save}
        disabled={invalid || update.isPending}
        style={({ pressed }) => [styles.save, (invalid || update.isPending) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
      >
        {update.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{value > 0 ? `Save discount · ${formatINR(value)}` : 'Remove discount'}</Text>}
      </Pressable>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '500', color: '#374151' },
  input: { height: 56, borderWidth: 2, borderColor: '#ea580c', borderRadius: 12, paddingHorizontal: 16, fontSize: 24, fontWeight: '700', color: colors.text },
  hint: { color: '#b91c1c', fontSize: 13 },
  error: { color: '#991b1b', backgroundColor: '#fef2f2', borderRadius: 10, padding: 10, fontSize: 14 },
  save: { height: 52, borderRadius: 12, backgroundColor: '#ea580c', alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#ffffff', fontSize: 16, fontWeight: '500' },
});
