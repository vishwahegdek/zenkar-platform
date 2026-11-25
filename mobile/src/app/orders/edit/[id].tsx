import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useOrder, useUpdateOrder } from '@/features/orders/api';
import { CustomerField } from '@/features/orders/form/CustomerField';
import { LineItemsEditor } from '@/features/orders/form/LineItemsEditor';
import { linesTotal, toOrderItems, type LineItem, type PickedCustomer } from '@/features/orders/form/types';
import type { Order } from '@/features/orders/types';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { ApiError } from '@/lib/api';
import { apiToYmd, fromYmd, ymd, ymdToApi } from '@/lib/dates';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';

type Form = {
  customer: PickedCustomer | null;
  lines: LineItem[];
  orderDate: string;
  dueDate: string | null;
  notes: string;
};

const toForm = (o: Order): Form => ({
  customer: o.customer
    ? { id: o.customer.id, contactId: o.customer.contactId ?? null, name: o.customer.name, phone: o.customer.phone, address: o.customer.address }
    : null,
  lines: (o.items ?? []).map((i) => ({
    key: String(i.id),
    productId: i.productId ?? 0, // a legacy line without a product is matched by name on save
    productName: i.productName,
    quantity: Number(i.quantity) || 0,
    unitPrice: Number(i.unitPrice) || 0,
    estimateData: i.estimateData ?? null,
    savedEstimateId: i.savedEstimateId ?? null,
    description: i.description ?? '',
    category: i.product?.category?.name ?? null,
  })),
  orderDate: apiToYmd(o.orderDate),
  dueDate: o.dueDate ? apiToYmd(o.dueDate) : null,
  notes: o.notes ?? '',
});

/** What the server stores for the items (estimates included); used to tell whether the user changed them. */
const itemsSignature = (lines: LineItem[]) => JSON.stringify(toOrderItems(lines));

/**
 * The web's Edit Order: customer, items (with notes), dates, internal notes.
 * Status, payments and discount stay on the details screen. Items are sent only when they
 * changed, because the server replaces every line on save (resetting item statuses).
 */
export default function EditOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const order = useOrder(id);
  const update = useUpdateOrder(id);
  const [form, setForm] = useState<Form | null>(null);
  const [initialItems, setInitialItems] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    if (order.data && !form) {
      const f = toForm(order.data);
      setForm(f);
      setInitialItems(itemsSignature(f.lines));
    }
  }, [order.data, form]);

  const itemsChanged = useMemo(() => (form ? itemsSignature(form.lines) !== initialItems : false), [form, initialItems]);

  if (!form || !order.data) {
    return (
      <>
        <Stack.Screen options={{ title: 'Edit order' }} />
        <View style={styles.center}>
          {order.isError ? (
            <>
              <Text style={styles.muted}>{order.error instanceof ApiError ? order.error.message : 'Could not load the order.'}</Text>
              <Pressable onPress={() => void order.refetch()} style={styles.retry} accessibilityRole="button">
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </>
          ) : (
            <ActivityIndicator color={colors.primary} />
          )}
        </View>
      </>
    );
  }

  const o = order.data;
  const set = (patch: Partial<Form>) => setForm({ ...form, ...patch });
  const total = itemsChanged ? linesTotal(form.lines) : Number(o.totalAmount) || 0;
  const balance = total - (o.paidAmount || 0) - (Number(o.discount) || 0);
  const errors = { customer: !form.customer, lines: form.lines.length === 0 };

  const pickDate = (field: 'orderDate' | 'dueDate') =>
    DateTimePickerAndroid.open({
      value: form[field] ? fromYmd(form[field] as string) : new Date(),
      mode: 'date',
      onChange: (e, d) => {
        if (e.type === 'set' && d) set({ [field]: ymd(d) } as Partial<Form>);
      },
    });

  const send = () => {
    const c = form.customer!;
    saving.current = true;
    update.mutate(
      {
        customerId: c.id ?? 0,
        contactId: c.contactId ?? undefined,
        orderDate: ymdToApi(form.orderDate),
        dueDate: form.dueDate ? ymdToApi(form.dueDate) : null,
        notes: form.notes.trim(),
        ...(itemsChanged ? { items: toOrderItems(form.lines), totalAmount: linesTotal(form.lines) } : {}),
      },
      {
        onSuccess: () => router.back(),
        onError: (e) => {
          saving.current = false;
          Alert.alert("Couldn't save the order", e instanceof ApiError ? e.message : 'Please try again.');
        },
      },
    );
  };

  const save = () => {
    if (saving.current) return;
    if (errors.customer || errors.lines) {
      setShowErrors(true);
      return;
    }
    const delivered = (o.items ?? []).some((i) => i.status === 'DELIVERED');
    if (itemsChanged && delivered) {
      Alert.alert(
        'Change items on a delivered order?',
        "Saving new items marks every item as not delivered again, and stock isn't changed. Check stock afterwards.",
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save anyway', onPress: send },
        ],
      );
      return;
    }
    send();
  };

  return (
    <>
      <Stack.Screen options={{ title: `Edit order #${o.orderNo || o.id}` }} />
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom + keyboard }]} keyboardShouldPersistTaps="handled">
          <CustomerField value={form.customer} onChange={(customer) => set({ customer })} invalid={showErrors && errors.customer} />
          <LineItemsEditor lines={form.lines} onChange={(lines) => set({ lines })} invalid={showErrors && errors.lines} />

          <View style={styles.card}>
            <View style={styles.twoCols}>
              <DateField label="Order Date" value={formatShortDate(fromYmd(form.orderDate).toISOString())} onPress={() => pickDate('orderDate')} />
              <DateField
                label="Due Date"
                value={form.dueDate ? formatShortDate(fromYmd(form.dueDate).toISOString()) : 'Pick a date'}
                muted={!form.dueDate}
                onPress={() => pickDate('dueDate')}
              />
            </View>
            {form.dueDate && (
              <Pressable onPress={() => set({ dueDate: null })} accessibilityRole="button" hitSlop={6} style={{ alignSelf: 'flex-end' }}>
                <Text style={styles.clear}>Clear due date</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.label} nativeID="notesLabel">
              Internal Notes
            </Text>
            <TextInput
              style={styles.notes}
              value={form.notes}
              onChangeText={(notes) => set({ notes })}
              placeholder="Delivery instructions, special requests..."
              placeholderTextColor="#9ca3af"
              multiline
              accessibilityLabelledBy="notesLabel"
            />
          </View>

          <Text style={styles.hint}>Status, payments and discount are changed on the order screen.</Text>
        </ScrollView>

        <View style={[styles.bottomBar, { bottom: keyboard, paddingBottom: keyboard > 0 ? 12 : 12 + insets.bottom }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.muted}>Total {formatINR(total)}</Text>
            <Text style={[styles.balance, balance <= 0 && { color: '#15803d' }]}>
              {balance > 0 ? `Balance ${formatINR(balance)}` : 'Paid in full'}
            </Text>
          </View>
          <Pressable
            onPress={save}
            disabled={update.isPending}
            style={({ pressed }) => [styles.save, update.isPending && { opacity: 0.6 }, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityState={{ busy: update.isPending }}
          >
            {update.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
        </View>
      </ScreenContainer>
    </>
  );
}

function DateField({ label, value, onPress, muted }: { label: string; value: string; onPress: () => void; muted?: boolean }) {
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <Pressable onPress={onPress} style={styles.dateBtn} accessibilityRole="button" accessibilityLabel={`${label}: ${value}. Change`}>
        <Text style={[styles.dateText, muted && { color: '#9ca3af' }]}>{value}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.background },
  retry: { paddingHorizontal: 16, height: 44, borderRadius: 10, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  retryText: { color: colors.primary, fontWeight: '600' },
  content: { padding: 12, gap: 12 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  twoCols: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 13, fontWeight: '500', color: '#374151' },
  dateBtn: { height: 46, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' },
  dateText: { fontSize: 15, color: colors.text },
  clear: { color: '#b91c1c', fontSize: 13, fontWeight: '500' },
  notes: { minHeight: 80, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, padding: 12, fontSize: 15, color: colors.text, textAlignVertical: 'top' },
  hint: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  muted: { fontSize: 13, color: colors.textMuted },
  balance: { fontSize: 17, fontWeight: '700', color: colors.danger },
  bottomBar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  save: { height: 52, paddingHorizontal: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', minWidth: 140 },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '500' },
});
