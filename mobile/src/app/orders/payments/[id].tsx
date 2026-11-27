import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Crypto from 'expo-crypto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { AccountPicker, useDefaultAccountId } from '@/features/accounts/AccountPicker';
import { usePaymentAccounts } from '@/features/accounts/usePaymentAccounts';
import { useOrder, useSyncPayments } from '@/features/orders/api';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { ApiError } from '@/lib/api';
import { apiToYmd, fromYmd, ymd } from '@/lib/dates';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';

type Row = {
  key: string;
  id?: number;
  amount: string;
  date: string;
  accountId: number | null;
  note: string;
  legacy?: boolean;
  /** Someone else's payment: shown read-only and sent back exactly as it was [A-5] */
  locked?: boolean;
  recordedBy?: string | null;
  /** The account's label when it belongs to someone else [A-4] */
  foreign?: { id: number; label: string } | null;
};

const num = (s: string) => Number(s.replace(/,/g, '')) || 0;

/**
 * The web's "Manage Payments": edit, remove or add an order's payments, saved together.
 * The server replaces the payments and their ledger entries in one transaction.
 */
export default function EditPaymentsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const order = useOrder(id);
  const sync = useSyncPayments(id);
  const defaultAccountId = useDefaultAccountId();
  const accounts = usePaymentAccounts();
  const { cashId } = accounts;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const saving = useRef(false);

  // Older payments have no account; the server has always booked them to Cash, so preselect Cash
  // (saving then leaves the accounts exactly as they are). Wait for the accounts to load.
  useEffect(() => {
    if (order.data && !rows && cashId !== null) {
      setRows(
        (order.data.payments ?? []).map((p) => ({
          key: String(p.id),
          id: p.id,
          amount: String(Number(p.amount)),
          date: apiToYmd(p.date),
          accountId: p.accountId ?? cashId,
          legacy: p.accountId == null,
          note: p.note ?? '',
          locked: p.canEdit === false,
          recordedBy: p.recordedBy,
          foreign: p.account && !accounts.isMine(p.account.id) ? { id: p.account.id, label: p.account.label } : null,
        })),
      );
    }
  }, [order.data, rows, cashId, accounts]);

  if (!rows || !order.data) {
    return (
      <>
        <Stack.Screen options={{ title: 'Payments' }} />
        <View style={styles.center}>
          {order.isError ? <Text style={styles.muted}>Could not load the order.</Text> : <ActivityIndicator color={colors.primary} />}
        </View>
      </>
    );
  }

  const o = order.data;
  const original = o.payments ?? [];
  const setRow = (key: string, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const removeRow = (key: string) => setRows(rows.filter((r) => r.key !== key));
  const addRow = () => setRows([...rows, { key: Crypto.randomUUID(), amount: '', date: ymd(new Date()), accountId: defaultAccountId, note: '' }]);

  const kept = rows.filter((r) => num(r.amount) > 0);
  const total = kept.reduce((s, r) => s + num(r.amount), 0);
  const balance = (Number(o.totalAmount) || 0) - (Number(o.discount) || 0) - total;
  const missingAccount = kept.some((r) => r.accountId === null);
  const removed = original.filter((p) => !kept.some((r) => r.id === p.id));

  const pickDate = (r: Row) =>
    DateTimePickerAndroid.open({
      value: fromYmd(r.date),
      mode: 'date',
      maximumDate: new Date(),
      onChange: (e, d) => {
        if (e.type === 'set' && d) setRow(r.key, { date: ymd(d) });
      },
    });

  const send = () => {
    saving.current = true;
    sync.mutate(
      kept.map((r) => ({ id: r.id, amount: num(r.amount), date: r.date, note: r.note.trim() || undefined, accountId: r.accountId! })),
      {
        onSuccess: () => router.back(),
        onError: (e) => {
          saving.current = false;
          Alert.alert("Couldn't save the payments", e instanceof ApiError ? e.message : 'Please try again.');
        },
      },
    );
  };

  const save = () => {
    if (saving.current) return;
    if (missingAccount) {
      setShowErrors(true);
      return;
    }
    if (removed.length > 0) {
      const sum = removed.reduce((s, p) => s + Number(p.amount), 0);
      Alert.alert(
        `Remove ${removed.length === 1 ? 'a payment' : `${removed.length} payments`}?`,
        `${formatINR(sum)} will be taken off this order and out of the accounts.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Remove and save', style: 'destructive', onPress: send },
        ],
      );
      return;
    }
    send();
  };

  return (
    <>
      <Stack.Screen options={{ title: `Payments · #${o.orderNo || o.id}` }} />
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 120 + insets.bottom + keyboard }]} keyboardShouldPersistTaps="handled">
          <Text style={styles.summary}>
            {o.customer?.name || 'Walk-In'} · Total {formatINR(o.totalAmount)}
            {Number(o.discount) > 0 ? ` · Discount ${formatINR(o.discount)}` : ''}
          </Text>

          {rows.length === 0 && <Text style={styles.empty}>No payments. Add one below, or go back.</Text>}

          {rows.map((r, i) => {
            const invalid = showErrors && num(r.amount) > 0 && r.accountId === null;
            if (r.locked) {
              const account = r.foreign?.label ?? accounts.labelFor(r.accountId) ?? 'Cash';
              return (
                <View key={r.key} style={[styles.card, styles.lockedCard]} accessible accessibilityLabel={`Payment ${i + 1}, ${formatINR(num(r.amount))}, recorded by ${r.recordedBy ?? 'someone else'}. Can't be changed here.`}>
                  <View style={styles.cardTop}>
                    <Text style={styles.cardTitle}>Payment {i + 1}</Text>
                    <Ionicons name="lock-closed-outline" size={17} color={colors.textMuted} />
                  </View>
                  <Text style={styles.lockedAmount}>{formatINR(num(r.amount))}</Text>
                  <Text style={styles.muted}>
                    {formatShortDate(fromYmd(r.date).toISOString())} · {account}
                    {r.note ? ` · ${r.note}` : ''}
                  </Text>
                  <Text style={styles.legacy}>
                    Recorded by {r.recordedBy ?? 'someone else'}. Only {r.recordedBy ?? 'they'} or the owner can change it.
                  </Text>
                </View>
              );
            }
            return (
              <View key={r.key} style={[styles.card, invalid && styles.invalid]}>
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle}>{r.id ? `Payment ${i + 1}` : 'New payment'}</Text>
                  <Pressable onPress={() => removeRow(r.key)} style={styles.remove} accessibilityRole="button" accessibilityLabel={`Remove payment ${i + 1}`} hitSlop={6}>
                    <Ionicons name="trash-outline" size={19} color={colors.danger} />
                  </Pressable>
                </View>
                <View style={styles.twoCols}>
                  <View style={styles.amountBox}>
                    <Text style={styles.rupee}>₹</Text>
                    <TextInput
                      style={styles.amount}
                      value={r.amount}
                      onChangeText={(t) => setRow(r.key, { amount: t.replace(/[^\d.]/g, '') })}
                      keyboardType="decimal-pad"
                      placeholder="0"
                      placeholderTextColor="#9ca3af"
                      accessibilityLabel={`Amount, payment ${i + 1}`}
                    />
                  </View>
                  <Pressable onPress={() => pickDate(r)} style={styles.dateBtn} accessibilityRole="button" accessibilityLabel={`Date ${formatShortDate(fromYmd(r.date).toISOString())}. Change`}>
                    <Ionicons name="calendar-outline" size={16} color="#374151" />
                    <Text style={styles.dateText}>{formatShortDate(fromYmd(r.date).toISOString())}</Text>
                  </Pressable>
                </View>
                <AccountPicker value={r.accountId} onChange={(accountId) => setRow(r.key, { accountId })} compact foreign={r.foreign} />
                {invalid && <Text style={styles.error}>Choose the account this was paid to.</Text>}
                {r.legacy && r.accountId === cashId && <Text style={styles.legacy}>Recorded without an account; counted as Cash.</Text>}
                <TextInput
                  style={styles.note}
                  value={r.note}
                  onChangeText={(note) => setRow(r.key, { note })}
                  placeholder="Note (e.g. UPI ref)"
                  placeholderTextColor="#9ca3af"
                  accessibilityLabel={`Note, payment ${i + 1}`}
                />
              </View>
            );
          })}

          <Pressable onPress={addRow} style={styles.add} accessibilityRole="button">
            <Ionicons name="add" size={20} color={colors.primary} />
            <Text style={styles.addText}>Add payment</Text>
          </Pressable>
        </ScrollView>

        <View style={[styles.bottomBar, { bottom: keyboard, paddingBottom: keyboard > 0 ? 12 : 12 + insets.bottom }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.muted}>Paid {formatINR(total)}</Text>
            <Text style={[styles.balance, balance <= 0 && { color: '#15803d' }]}>
              {balance > 0 ? `Balance ${formatINR(balance)}` : balance < 0 ? `Overpaid ${formatINR(-balance)}` : 'Paid in full'}
            </Text>
          </View>
          <Pressable
            onPress={save}
            disabled={sync.isPending}
            style={({ pressed }) => [styles.save, sync.isPending && { opacity: 0.6 }, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityState={{ busy: sync.isPending }}
          >
            {sync.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save changes</Text>}
          </Pressable>
        </View>
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { padding: 12, gap: 12 },
  summary: { fontSize: 13, color: colors.textMuted, paddingHorizontal: 4 },
  empty: { fontSize: 14, color: colors.textMuted, textAlign: 'center', paddingVertical: 16 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  invalid: { borderColor: '#fca5a5' },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.textMuted },
  remove: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  twoCols: { flexDirection: 'row', gap: 10 },
  amountBox: { flex: 1, flexDirection: 'row', alignItems: 'center', height: 50, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, gap: 4 },
  rupee: { fontSize: 18, color: colors.textMuted },
  amount: { flex: 1, fontSize: 20, fontWeight: '700', color: colors.text, padding: 0 },
  dateBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 50, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12 },
  dateText: { fontSize: 15, color: colors.text },
  note: { height: 44, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, fontSize: 15, color: colors.text },
  error: { color: '#b91c1c', fontSize: 13 },
  legacy: { color: colors.textMuted, fontSize: 12 },
  lockedCard: { backgroundColor: '#f9fafb', gap: 6 },
  lockedAmount: { fontSize: 18, fontWeight: '600', color: colors.text },
  add: { height: 48, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  addText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  muted: { fontSize: 13, color: colors.textMuted },
  balance: { fontSize: 17, fontWeight: '700', color: colors.danger },
  bottomBar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  save: { height: 52, paddingHorizontal: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', minWidth: 140 },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '500' },
});
