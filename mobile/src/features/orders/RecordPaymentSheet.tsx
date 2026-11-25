import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Sheet } from '@/components/ui/Sheet';
import { usePaymentAccounts } from '@/features/accounts/usePaymentAccounts';
import { ApiError } from '@/lib/api';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';
import { useAddPayment } from './api';
import type { Order } from './types';

const toYMD = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const sameDay = (a: Date, b: Date) => toYMD(a) === toYMD(b);

/** Record a payment against an order: amount, account (Cash / bank), date, note. */
export function RecordPaymentSheet({ order, visible, onClose }: { order: Order; visible: boolean; onClose: () => void }) {
  const balance = Math.max(0, Number(order.remainingBalance || 0));
  const accounts = usePaymentAccounts();
  const addPayment = useAddPayment(String(order.id));
  const [amountText, setAmountText] = useState('');
  const [accountId, setAccountId] = useState<number | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [date, setDate] = useState(new Date());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Fresh form each time the sheet opens; Cash preselected like a counter payment
  useEffect(() => {
    if (!visible) return;
    setAmountText('');
    setDate(new Date());
    setNote('');
    setError(null);
    setShowMore(false);
    setAccountId(accounts.quick.find((a) => a.subType === 'CASH')?.id ?? accounts.quick[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, accounts.quick.length]);

  const amount = Number(amountText.replace(/[^\d.]/g, '')) || 0;
  const after = balance - amount;
  const canSave = amount > 0 && accountId !== null && !addPayment.isPending;
  const visibleAccounts = useMemo(
    () => (showMore ? [...accounts.quick, ...accounts.more] : accounts.quick),
    [showMore, accounts.quick, accounts.more],
  );

  const pickDate = () =>
    DateTimePickerAndroid.open({
      value: date,
      mode: 'date',
      maximumDate: new Date(),
      onChange: (event, picked) => {
        if (event.type === 'set' && picked) setDate(picked);
      },
    });

  const save = () => {
    if (!canSave || accountId === null) return;
    setError(null);
    addPayment.mutate(
      { amount, accountId, date: toYMD(date), note: note.trim() || undefined },
      {
        onSuccess: onClose,
        onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not save the payment.'),
      },
    );
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Record payment"
      subtitle={
        <Text style={styles.subtitle}>
          Order #{order.orderNo || order.id} · {order.customer?.name || 'Walk-In'} · Balance{' '}
          <Text style={{ color: colors.danger, fontWeight: '700' }}>{formatINR(balance)}</Text>
        </Text>
      }
    >
      <View style={styles.field}>
        <Text style={styles.label} nativeID="amountLabel">
          Amount (₹)
        </Text>
        <TextInput
          style={styles.amount}
          value={amountText}
          onChangeText={setAmountText}
          keyboardType="number-pad"
          placeholder="0"
          placeholderTextColor="#9ca3af"
          autoFocus
          accessibilityLabelledBy="amountLabel"
        />
        {balance > 0 && (
          <View style={styles.row}>
            <Chip label={`Full balance ${formatINR(balance)}`} onPress={() => setAmountText(String(balance))} />
            <Chip label={`Half ${formatINR(balance / 2)}`} onPress={() => setAmountText(String(Math.round(balance / 2)))} />
          </View>
        )}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Account</Text>
        {accounts.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <View style={styles.accounts} accessibilityRole="radiogroup">
            {visibleAccounts.map((a) => {
              const selected = a.id === accountId;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => setAccountId(a.id)}
                  style={[styles.account, selected && styles.accountSelected]}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                >
                  <Text style={[styles.accountText, selected && styles.accountTextSelected]} numberOfLines={1}>
                    {a.label}
                  </Text>
                </Pressable>
              );
            })}
            {!showMore && accounts.more.length > 0 && (
              <Pressable onPress={() => setShowMore(true)} style={styles.account} accessibilityRole="button">
                <Text style={styles.accountText}>More…</Text>
              </Pressable>
            )}
          </View>
        )}
      </View>

      <View style={styles.twoCols}>
        <View style={[styles.field, { flex: 1 }]}>
          <Text style={styles.label}>Date</Text>
          <Pressable onPress={pickDate} style={styles.input} accessibilityRole="button" accessibilityLabel="Payment date, change">
            <Text style={styles.inputText}>{sameDay(date, new Date()) ? 'Today' : formatShortDate(date.toISOString())}</Text>
          </Pressable>
        </View>
        <View style={[styles.field, { flex: 1 }]}>
          <Text style={styles.label} nativeID="noteLabel">
            Note (optional)
          </Text>
          <TextInput
            style={[styles.input, styles.inputText]}
            value={note}
            onChangeText={setNote}
            placeholder="e.g. UPI ref"
            placeholderTextColor="#9ca3af"
            accessibilityLabelledBy="noteLabel"
          />
        </View>
      </View>

      {amount > 0 && (
        <Text style={styles.preview}>
          After this payment: balance <Text style={{ fontWeight: '700' }}>{after >= 0 ? formatINR(after) : `${formatINR(-after)} overpaid`}</Text>
        </Text>
      )}

      {error && (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      )}

      <Pressable
        onPress={save}
        disabled={!canSave}
        style={({ pressed }) => [styles.save, !canSave && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave, busy: addPayment.isPending }}
      >
        {addPayment.isPending ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.saveText}>{amount > 0 ? `Save payment · ${formatINR(amount)}` : 'Save payment'}</Text>
        )}
      </Pressable>
    </Sheet>
  );
}

function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.chip} accessibilityRole="button">
      <Text style={styles.chipText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  subtitle: { fontSize: 14, color: colors.textMuted },
  field: { gap: 6 },
  label: { fontSize: 14, fontWeight: '500', color: '#374151' },
  amount: {
    height: 60,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: 12,
    paddingHorizontal: 16,
    fontSize: 28,
    fontWeight: '700',
    color: colors.text,
  },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: { height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '500', color: '#374151' },
  accounts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  account: { minHeight: 48, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#d1d5db', alignItems: 'center', justifyContent: 'center' },
  accountSelected: { borderWidth: 2, borderColor: colors.primary, backgroundColor: '#eff6ff' },
  accountText: { fontSize: 14, fontWeight: '500', color: '#374151' },
  accountTextSelected: { color: '#1d4ed8' },
  twoCols: { flexDirection: 'row', gap: 10 },
  input: { height: 48, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, paddingHorizontal: 14, justifyContent: 'center' },
  inputText: { fontSize: 15, color: colors.text },
  preview: { fontSize: 13, color: '#374151', backgroundColor: colors.background, borderRadius: 10, padding: 10 },
  error: { color: '#991b1b', backgroundColor: '#fef2f2', borderRadius: 10, padding: 10, fontSize: 14 },
  save: { height: 54, borderRadius: 12, backgroundColor: '#16a34a', alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#ffffff', fontSize: 17, fontWeight: '500' },
});
