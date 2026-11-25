import { useEffect, useRef, useState } from 'react';
import { ymd, ymdToApi } from '@/lib/dates';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import * as Crypto from 'expo-crypto';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { AccountPicker, useDefaultAccountId } from '@/features/accounts/AccountPicker';
import { useCreateOrder } from '@/features/orders/api';
import { CustomerField } from '@/features/orders/form/CustomerField';
import { LineItemsEditor } from '@/features/orders/form/LineItemsEditor';
import { linesTotal, toOrderItems, type LineItem, type PickedCustomer } from '@/features/orders/form/types';
import { ApiError } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { colors } from '@/theme/colors';

type Mode = 'paid' | 'due' | 'split';
type SplitRow = { key: string; accountId: number | null; amount: string };

const MODES: { key: Mode; label: string }[] = [
  { key: 'paid', label: 'Paid' },
  { key: 'due', label: 'Due' },
  { key: 'split', label: 'Split' },
];

export default function QuickSaleScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Edge-to-edge: Android doesn't resize for the keyboard, so make room ourselves
  const keyboard = useKeyboardHeight();
  const barBottom = keyboard > 0 ? keyboard : 0;
  const create = useCreateOrder();
  const defaultAccountId = useDefaultAccountId();
  const idempotencyKey = useRef(Crypto.randomUUID()).current; // one per sale (ORD-03)
  const saving = useRef(false);

  const [customer, setCustomer] = useState<PickedCustomer | null>(null); // null = Walk-In
  const [lines, setLines] = useState<LineItem[]>([]);
  const [mode, setMode] = useState<Mode>('paid');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [split, setSplit] = useState<SplitRow[]>([{ key: 'r1', accountId: null, amount: '' }]);
  const [notes, setNotes] = useState('');
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    if (accountId === null && defaultAccountId !== null) setAccountId(defaultAccountId);
  }, [defaultAccountId, accountId]);

  const total = linesTotal(lines);
  const splitAmount = (r: SplitRow) => Number(r.amount.replace(/[^\d.]/g, '')) || 0;
  const splitTotal = split.reduce((s, r) => s + splitAmount(r), 0);
  const errors = {
    lines: lines.length === 0,
    account: mode === 'paid' && accountId === null,
    split: mode === 'split' && split.some((r) => !r.accountId || splitAmount(r) <= 0),
  };
  const hasErrors = errors.lines || errors.account || errors.split;

  const save = () => {
    if (saving.current) return;
    if (hasErrors) {
      setShowErrors(true);
      return;
    }
    saving.current = true;
    const payments =
      mode === 'due'
        ? []
        : mode === 'split'
          ? split.map((r) => ({ accountId: r.accountId, amount: splitAmount(r) }))
          : [{ amount: total, accountId }];
    create.mutate(
      {
        idempotencyKey,
        body: {
          // Same payload as the web's Quick Sale
          customerId: customer?.id ?? 0,
          customerName: customer?.name ?? 'Walk-In',
          customerPhone: customer?.phone ?? undefined,
          contactId: customer?.contactId ?? undefined,
          isQuickSale: true,
          status: mode === 'due' ? 'delivered' : 'closed',
          orderDate: ymdToApi(ymd(new Date())),
          totalAmount: total,
          advanceAmount: 0,
          paymentMethod: mode === 'split' ? 'Split' : 'Paid',
          payments,
          notes: notes.trim() || undefined,
          items: toOrderItems(lines),
        },
      },
      {
        onSuccess: (order) => router.replace({ pathname: '/orders/[id]', params: { id: String(order.id) } }),
        onError: (e) => {
          saving.current = false;
          Alert.alert("Couldn't complete the sale", e instanceof ApiError ? e.message : 'Please try again.');
        },
      },
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Quick Sale' }} />
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom + keyboard }]} keyboardShouldPersistTaps="handled">
          <CustomerField value={customer} onChange={setCustomer} walkInAllowed />
          <LineItemsEditor lines={lines} onChange={setLines} estimates={false} invalid={showErrors && errors.lines} />

          <View style={styles.card}>
            <Text style={styles.section}>Payment</Text>
            <View style={styles.segment} accessibilityRole="radiogroup">
              {MODES.map((m) => {
                const selected = mode === m.key;
                return (
                  <Pressable
                    key={m.key}
                    onPress={() => setMode(m.key)}
                    style={[styles.segmentBtn, selected && styles.segmentOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                  >
                    <Text style={[styles.segmentText, selected && (m.key === 'due' ? styles.dueOn : styles.paidOn)]}>{m.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {mode === 'paid' && <AccountPicker value={accountId} onChange={setAccountId} compact />}
            {mode === 'due' && <Text style={styles.hint}>Nothing paid now. The sale is saved as Delivered with the full amount outstanding.</Text>}
            {mode === 'split' && (
              <View style={{ gap: 12 }}>
                {split.map((r, i) => (
                  <View key={r.key} style={styles.splitRow}>
                    <View style={styles.splitTop}>
                      <TextInput
                        style={styles.splitAmount}
                        value={r.amount}
                        onChangeText={(amount) => setSplit(split.map((x) => (x.key === r.key ? { ...x, amount } : x)))}
                        keyboardType="number-pad"
                        placeholder="₹ amount"
                        placeholderTextColor="#9ca3af"
                        accessibilityLabel={`Split payment ${i + 1} amount`}
                      />
                      {split.length > 1 && (
                        <Pressable
                          onPress={() => setSplit(split.filter((x) => x.key !== r.key))}
                          style={styles.removeRow}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove split payment ${i + 1}`}
                        >
                          <Ionicons name="close" size={20} color="#9ca3af" />
                        </Pressable>
                      )}
                    </View>
                    <AccountPicker value={r.accountId} onChange={(id) => setSplit(split.map((x) => (x.key === r.key ? { ...x, accountId: id } : x)))} compact />
                  </View>
                ))}
                <Pressable onPress={() => setSplit([...split, { key: Crypto.randomUUID(), accountId: null, amount: '' }])} style={styles.addSplit} accessibilityRole="button">
                  <Text style={styles.addSplitText}>+ Add another payment</Text>
                </Pressable>
                <Text style={[styles.hint, splitTotal !== total && total > 0 && { color: '#b45309' }]}>
                  Split total {formatINR(splitTotal)} of {formatINR(total)}
                  {total - splitTotal > 0 ? ` · ${formatINR(total - splitTotal)} stays due` : ''}
                </Text>
              </View>
            )}
            {showErrors && (errors.account || errors.split) && (
              <Text style={styles.error}>{errors.account ? 'Choose the account it was paid to.' : 'Every split payment needs an amount and an account.'}</Text>
            )}
            {mode !== 'due' && <Text style={styles.hint}>Paid sales are saved as Closed.</Text>}
          </View>

          <View style={styles.card}>
            <Text style={styles.label} nativeID="qsNotes">
              Internal Notes
            </Text>
            <TextInput
              style={styles.notes}
              value={notes}
              onChangeText={setNotes}
              placeholder="Optional"
              placeholderTextColor="#9ca3af"
              multiline
              accessibilityLabelledBy="qsNotes"
            />
          </View>
        </ScrollView>

        <View style={[styles.bottomBar, { bottom: barBottom, paddingBottom: keyboard > 0 ? 12 : 12 + insets.bottom }]}>
          <Pressable
            onPress={save}
            disabled={create.isPending}
            style={({ pressed }) => [styles.complete, create.isPending && { opacity: 0.6 }, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityState={{ busy: create.isPending }}
          >
            {create.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.completeText}>Complete Sale · {formatINR(total)}</Text>}
          </Pressable>
        </View>
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  content: { padding: 12, gap: 12 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textMuted },
  segment: { flexDirection: 'row', backgroundColor: '#f3f4f6', borderRadius: 12, padding: 4, gap: 4 },
  segmentBtn: { flex: 1, height: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segmentOn: { backgroundColor: '#ffffff', elevation: 1 },
  segmentText: { fontSize: 14, fontWeight: '500', color: '#4b5563' },
  paidOn: { color: '#15803d', fontWeight: '700' },
  dueOn: { color: '#b91c1c', fontWeight: '700' },
  hint: { fontSize: 13, color: colors.textMuted },
  error: { color: '#b91c1c', fontSize: 13 },
  splitRow: { gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10 },
  splitTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  splitAmount: { flex: 1, height: 46, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, fontSize: 16, color: colors.text },
  removeRow: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  addSplit: { height: 44, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', alignItems: 'center', justifyContent: 'center' },
  addSplitText: { color: colors.primary, fontWeight: '500' },
  label: { fontSize: 13, fontWeight: '500', color: '#374151' },
  notes: { minHeight: 64, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, padding: 12, fontSize: 15, color: colors.text, textAlignVertical: 'top' },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  complete: { height: 56, borderRadius: 14, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  completeText: { color: '#fff', fontSize: 17, fontWeight: '500' },
});
