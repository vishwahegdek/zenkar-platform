import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import * as Crypto from 'expo-crypto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { AccountPicker, useDefaultAccountId } from '@/features/accounts/AccountPicker';
import { useCreateOrder } from '@/features/orders/api';
import { CustomerField } from '@/features/orders/form/CustomerField';
import { LineItemsEditor } from '@/features/orders/form/LineItemsEditor';
import { linesTotal, toOrderItems, type LineItem, type PickedCustomer } from '@/features/orders/form/types';
import { ApiError } from '@/lib/api';
import { formatINR, formatShortDate } from '@/lib/format';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { colors } from '@/theme/colors';

const DRAFT_KEY = 'zenkar.draft.newOrder';

type Draft = {
  idempotencyKey: string;
  customer: PickedCustomer | null;
  lines: LineItem[];
  orderDate: string; // YYYY-MM-DD
  dueDate: string | null;
  status: 'enquired' | 'confirmed';
  advance: string;
  accountId: number | null;
  notes: string;
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromYmd = (s: string) => new Date(`${s}T00:00:00`);
const emptyDraft = (): Draft => ({
  idempotencyKey: Crypto.randomUUID(),
  customer: null,
  lines: [],
  orderDate: ymd(new Date()),
  dueDate: null,
  status: 'confirmed', // the web's default
  advance: '',
  accountId: null,
  notes: '',
});
const isEmpty = (d: Draft) => !d.customer && d.lines.length === 0 && !d.notes && !d.advance;

export default function NewOrderScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // Edge-to-edge: Android doesn't resize for the keyboard, so make room ourselves
  const keyboard = useKeyboardHeight();
  const barBottom = keyboard > 0 ? keyboard : 0;
  const create = useCreateOrder();
  const defaultAccountId = useDefaultAccountId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [restored, setRestored] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const saving = useRef(false);

  // Restore an unsaved draft (ORD-08)
  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Draft & { savedOn?: string }) : null;
        // Drafts only live for the day they were written: one left over from yesterday is dropped
        if (saved && saved.savedOn !== ymd(new Date())) {
          void AsyncStorage.removeItem(DRAFT_KEY);
          setDraft(emptyDraft());
        } else if (saved && !isEmpty(saved)) {
          setDraft(saved);
          setRestored(true);
        } else setDraft(emptyDraft());
      })
      .catch(() => setDraft(emptyDraft()));
  }, []);

  // Auto-save as you go
  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => {
      if (isEmpty(draft)) void AsyncStorage.removeItem(DRAFT_KEY);
      else void AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedOn: ymd(new Date()) }));
    }, 400);
    return () => clearTimeout(t);
  }, [draft]);

  useEffect(() => {
    if (draft && draft.accountId === null && defaultAccountId !== null) setDraft({ ...draft, accountId: defaultAccountId });
  }, [defaultAccountId, draft]);

  if (!draft) {
    return (
      <ScreenContainer style={{ alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.primary} />
      </ScreenContainer>
    );
  }

  const set = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const total = linesTotal(draft.lines);
  const advance = Number(draft.advance.replace(/[^\d.]/g, '')) || 0;
  const balance = total - advance;
  const errors = {
    customer: !draft.customer,
    lines: draft.lines.length === 0,
    account: advance > 0 && draft.accountId === null,
  };
  const hasErrors = errors.customer || errors.lines || errors.account;

  const pickDate = (field: 'orderDate' | 'dueDate') =>
    DateTimePickerAndroid.open({
      value: draft[field] ? fromYmd(draft[field] as string) : new Date(),
      mode: 'date',
      onChange: (e, d) => {
        if (e.type === 'set' && d) set({ [field]: ymd(d) } as Partial<Draft>);
      },
    });

  const discard = () =>
    Alert.alert('Discard this draft?', 'The unsaved order will be cleared.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void AsyncStorage.removeItem(DRAFT_KEY);
          setDraft(emptyDraft());
          setRestored(false);
          setShowErrors(false);
        },
      },
    ]);

  const save = () => {
    if (saving.current) return;
    if (hasErrors) {
      setShowErrors(true);
      return;
    }
    saving.current = true;
    const c = draft.customer!;
    create.mutate(
      {
        idempotencyKey: draft.idempotencyKey,
        body: {
          customerId: c.id ?? 0, // 0 + contactId: the backend creates the customer from the contact
          contactId: c.contactId ?? undefined,
          orderDate: fromYmd(draft.orderDate).toISOString(),
          dueDate: draft.dueDate ? fromYmd(draft.dueDate).toISOString() : null,
          status: draft.status,
          totalAmount: total,
          advanceAmount: advance,
          paymentAccountId: advance > 0 ? draft.accountId : undefined,
          notes: draft.notes.trim() || undefined,
          items: toOrderItems(draft.lines),
        },
      },
      {
        onSuccess: (order) => {
          void AsyncStorage.removeItem(DRAFT_KEY);
          router.replace({ pathname: '/orders/[id]', params: { id: String(order.id) } }); // open the saved order (ORD-07)
        },
        onError: (e) => {
          saving.current = false;
          Alert.alert("Couldn't save the order", e instanceof ApiError ? e.message : 'Please try again. Your draft is kept.');
        },
      },
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: 'New order' }} />
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 110 + insets.bottom + keyboard }]} keyboardShouldPersistTaps="handled">
          {restored && (
            <View style={styles.restored}>
              <Text style={styles.restoredText}>Unsaved draft restored.</Text>
              <Pressable onPress={discard} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.discard}>Discard</Text>
              </Pressable>
            </View>
          )}

          <CustomerField value={draft.customer} onChange={(customer) => set({ customer })} invalid={showErrors && errors.customer} />
          <LineItemsEditor lines={draft.lines} onChange={(lines) => set({ lines })} invalid={showErrors && errors.lines} />

          <View style={styles.card}>
            <View style={styles.twoCols}>
              <DateField label="Order Date" value={formatShortDate(fromYmd(draft.orderDate).toISOString())} onPress={() => pickDate('orderDate')} />
              <DateField
                label="Due Date"
                value={draft.dueDate ? formatShortDate(fromYmd(draft.dueDate).toISOString()) : 'Pick a date'}
                muted={!draft.dueDate}
                onPress={() => pickDate('dueDate')}
              />
            </View>
            <Text style={styles.label}>Status</Text>
            <View style={styles.twoCols} accessibilityRole="radiogroup">
              {(['enquired', 'confirmed'] as const).map((s) => {
                const selected = draft.status === s;
                return (
                  <Pressable
                    key={s}
                    onPress={() => set({ status: s })}
                    style={[styles.toggle, selected && styles.toggleOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                  >
                    <Text style={[styles.toggleText, selected && styles.toggleTextOn]}>{s === 'enquired' ? 'Enquired' : 'Confirmed'}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.card}>
            <View style={styles.advanceRow}>
              <Text style={styles.label} nativeID="advLabel">
                Advance
              </Text>
              <TextInput
                style={styles.advance}
                value={draft.advance}
                onChangeText={(advanceText) => set({ advance: advanceText })}
                keyboardType="number-pad"
                placeholder="₹0"
                placeholderTextColor="#9ca3af"
                accessibilityLabelledBy="advLabel"
              />
            </View>
            {advance > 0 && <AccountPicker value={draft.accountId} onChange={(accountId) => set({ accountId })} compact />}
            {showErrors && errors.account && <Text style={styles.error}>Choose the account the advance was paid to.</Text>}
          </View>

          <View style={styles.card}>
            <Text style={styles.label} nativeID="notesLabel">
              Internal Notes
            </Text>
            <TextInput
              style={styles.notes}
              value={draft.notes}
              onChangeText={(notes) => set({ notes })}
              placeholder="Delivery instructions, special requests..."
              placeholderTextColor="#9ca3af"
              multiline
              accessibilityLabelledBy="notesLabel"
            />
          </View>
        </ScrollView>

        <View style={[styles.bottomBar, { bottom: barBottom, paddingBottom: keyboard > 0 ? 12 : 12 + insets.bottom }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.muted}>Total {formatINR(total)}</Text>
            <Text style={[styles.balance, balance <= 0 && total > 0 && { color: '#15803d' }]}>
              {balance > 0 ? `Balance ${formatINR(balance)}` : total > 0 ? 'Paid in full' : formatINR(0)}
            </Text>
          </View>
          <Pressable
            onPress={save}
            disabled={create.isPending}
            style={({ pressed }) => [styles.save, create.isPending && { opacity: 0.6 }, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityState={{ busy: create.isPending }}
          >
            {create.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save order</Text>}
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
  content: { padding: 12, gap: 12 },
  restored: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#eff6ff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  restoredText: { color: '#1e3a8a', fontSize: 14 },
  discard: { color: '#b91c1c', fontWeight: '600', fontSize: 14 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  twoCols: { flexDirection: 'row', gap: 10 },
  label: { fontSize: 13, fontWeight: '500', color: '#374151' },
  dateBtn: { height: 46, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' },
  dateText: { fontSize: 15, color: colors.text },
  toggle: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, borderColor: '#d1d5db', alignItems: 'center', justifyContent: 'center' },
  toggleOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: '#eff6ff' },
  toggleText: { fontSize: 14, fontWeight: '500', color: '#374151' },
  toggleTextOn: { color: '#1d4ed8' },
  advanceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  advance: { width: 150, height: 46, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, textAlign: 'right', fontSize: 16, fontWeight: '500', color: colors.text },
  notes: { minHeight: 80, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, padding: 12, fontSize: 15, color: colors.text, textAlignVertical: 'top' },
  error: { color: '#b91c1c', fontSize: 13 },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  muted: { fontSize: 13, color: colors.textMuted },
  balance: { fontSize: 17, fontWeight: '700', color: colors.danger },
  save: { height: 52, paddingHorizontal: 28, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', minWidth: 140 },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '500' },
});
