import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { AccountPicker } from '@/features/accounts/AccountPicker';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { fromYmd, ymd } from '@/lib/dates';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';
import { useExpenseCategories } from './api';
import { expenseErrors, parseAmount, type ExpenseFormValues } from './form';
import { PayeePickerSheet } from './PayeePickerSheet';
import { categoryName } from './types';

const TOP_CATEGORIES = 6;

/** Amount first, then category chips (most used first), paid-from account, payee, description, date. */
export function ExpenseForm({
  values,
  onChange,
  showErrors,
  saving,
  saveLabel,
  onSave,
  banner,
  footer,
  foreignAccount = null,
}: {
  values: ExpenseFormValues;
  onChange: (patch: Partial<ExpenseFormValues>) => void;
  showErrors: boolean;
  saving: boolean;
  saveLabel: string;
  onSave: () => void;
  banner?: ReactNode;
  footer?: ReactNode;
  /** The expense's account when it belongs to someone else (the owner editing their entry) [A-4] */
  foreignAccount?: { id: number; label: string } | null;
}) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const categories = useExpenseCategories();
  const [allCategories, setAllCategories] = useState(false);
  const [pickingPayee, setPickingPayee] = useState(false);
  const errors = expenseErrors(values);
  const amount = parseAmount(values.amount);

  const sorted = useMemo(
    () =>
      [...(categories.data ?? [])].sort(
        (a, b) => (b.expenseCount ?? 0) - (a.expenseCount ?? 0) || categoryName(a).localeCompare(categoryName(b)),
      ),
    [categories.data],
  );
  const shown = useMemo(() => {
    if (allCategories || sorted.length <= TOP_CATEGORIES + 1) return sorted;
    const top = sorted.slice(0, TOP_CATEGORIES);
    const selected = sorted.find((c) => c.id === values.categoryId);
    return selected && !top.includes(selected) ? [...top, selected] : top;
  }, [sorted, allCategories, values.categoryId]);

  const today = ymd(new Date());
  const yesterday = ymd(new Date(Date.now() - 86400000));
  const otherDay = values.date !== today && values.date !== yesterday;
  const pickDate = () =>
    DateTimePickerAndroid.open({
      value: fromYmd(values.date),
      mode: 'date',
      maximumDate: new Date(),
      onChange: (e, d) => {
        if (e.type === 'set' && d) onChange({ date: ymd(d) });
      },
    });

  return (
    <>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 100 + insets.bottom + keyboard }]} keyboardShouldPersistTaps="handled">
        {banner}

        <View style={[styles.card, showErrors && errors.amount && styles.invalid]}>
          <Text style={styles.label} nativeID="amountLabel">
            Amount
          </Text>
          <View style={styles.amountBox}>
            <Text style={styles.rupee}>₹</Text>
            <TextInput
              style={styles.amount}
              value={values.amount}
              onChangeText={(t) => {
                const clean = t.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
                onChange({ amount: clean });
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor="#9ca3af"
              accessibilityLabelledBy="amountLabel"
            />
          </View>
          {showErrors && errors.amount && <Text style={styles.error}>Enter the amount.</Text>}
        </View>

        <View style={[styles.card, showErrors && errors.category && styles.invalid]}>
          <Text style={styles.label}>Category</Text>
          {categories.isPending ? (
            <ActivityIndicator color={colors.primary} />
          ) : categories.isError ? (
            <Pressable onPress={() => void categories.refetch()} accessibilityRole="button">
              <Text style={styles.error}>Couldn't load categories. Tap to retry.</Text>
            </Pressable>
          ) : (
            <View style={styles.chips} accessibilityRole="radiogroup">
              {shown.map((c) => {
                const on = c.id === values.categoryId;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => onChange({ categoryId: c.id })}
                    style={[styles.chip, on && styles.chipOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{categoryName(c)}</Text>
                  </Pressable>
                );
              })}
              {shown.length < sorted.length && (
                <Pressable onPress={() => setAllCategories(true)} style={[styles.chip, styles.chipMore]} accessibilityRole="button">
                  <Text style={styles.chipMoreText}>All {sorted.length} ▾</Text>
                </Pressable>
              )}
            </View>
          )}
          {showErrors && errors.category && <Text style={styles.error}>Choose a category.</Text>}
        </View>

        <View style={[styles.card, showErrors && errors.account && styles.invalid]}>
          <Text style={styles.label}>Paid from</Text>
          <AccountPicker value={values.accountId} onChange={(accountId) => onChange({ accountId })} compact foreign={foreignAccount} />
          {showErrors && errors.account && <Text style={styles.error}>Choose the account it was paid from.</Text>}
        </View>

        <View style={[styles.card, styles.cardFlush]}>
          <Pressable
            onPress={() => setPickingPayee(true)}
            style={styles.payee}
            accessibilityRole="button"
            accessibilityLabel={values.payee ? `Payee: ${values.payee.name}. Change` : 'Payee (optional). Choose'}
          >
            <Ionicons name="person-outline" size={20} color={colors.textMuted} />
            <View style={{ flex: 1 }}>
              <Text style={styles.small}>Payee (optional)</Text>
              <Text style={[styles.payeeName, !values.payee && { color: '#9ca3af' }]} numberOfLines={1}>
                {values.payee?.name ?? 'Choose or type a name'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
          </Pressable>
          <View style={styles.section}>
            <Text style={styles.small} nativeID="descLabel">
              Description
            </Text>
            <TextInput
              style={styles.desc}
              value={values.description}
              onChangeText={(description) => onChange({ description })}
              placeholder="What was it for?"
              placeholderTextColor="#9ca3af"
              multiline
              accessibilityLabelledBy="descLabel"
            />
          </View>
          <View style={[styles.section, styles.dateRow]}>
            <Text style={[styles.small, { flex: 1 }]}>Date</Text>
            <DayChip label="Today" on={values.date === today} onPress={() => onChange({ date: today })} />
            <DayChip label="Yesterday" on={values.date === yesterday} onPress={() => onChange({ date: yesterday })} />
            <Pressable
              onPress={pickDate}
              style={[styles.dayChip, otherDay && styles.chipOn, !otherDay && styles.calendar]}
              accessibilityRole="button"
              accessibilityLabel={otherDay ? `Date: ${formatShortDate(fromYmd(values.date).toISOString())}. Change` : 'Pick a date'}
            >
              {otherDay ? (
                <Text style={[styles.chipText, styles.chipTextOn]}>{formatShortDate(fromYmd(values.date).toISOString())}</Text>
              ) : (
                <Ionicons name="calendar-outline" size={17} color="#374151" />
              )}
            </Pressable>
          </View>
        </View>

        {footer}
      </ScrollView>

      <View style={[styles.bottomBar, { bottom: keyboard, paddingBottom: keyboard > 0 ? 12 : 12 + insets.bottom }]}>
        <Pressable
          onPress={onSave}
          disabled={saving}
          style={({ pressed }) => [styles.save, saving && { opacity: 0.6 }, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityState={{ busy: saving }}
        >
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>{amount > 0 ? `${saveLabel} · ${formatINR(amount)}` : saveLabel}</Text>}
        </Pressable>
      </View>

      <PayeePickerSheet
        visible={pickingPayee}
        onClose={() => setPickingPayee(false)}
        onPick={(payee) => onChange({ payee })}
        onRemove={values.payee ? () => onChange({ payee: null }) : undefined}
      />
    </>
  );
}

function DayChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.dayChip, on && styles.chipOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: 12, gap: 12 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  cardFlush: { padding: 0, gap: 0, overflow: 'hidden' },
  invalid: { borderColor: '#fca5a5' },
  label: { fontSize: 13, fontWeight: '500', color: '#374151' },
  small: { fontSize: 12, color: colors.textMuted },
  amountBox: { flexDirection: 'row', alignItems: 'center', height: 64, borderWidth: 2, borderColor: colors.primary, borderRadius: 12, paddingHorizontal: 16, gap: 6 },
  rupee: { fontSize: 26, color: colors.textMuted },
  amount: { flex: 1, fontSize: 30, fontWeight: '700', color: colors.text, padding: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: '#d1d5db', backgroundColor: colors.surface, justifyContent: 'center' },
  chipOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: '#eff6ff' },
  chipText: { fontSize: 14, fontWeight: '500', color: '#374151' },
  chipTextOn: { color: '#1d4ed8' },
  chipMore: { borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff' },
  chipMoreText: { fontSize: 14, fontWeight: '500', color: '#1d4ed8' },
  payee: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, minHeight: 60 },
  payeeName: { fontSize: 15, color: colors.text },
  section: { borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  desc: { minHeight: 48, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.text, textAlignVertical: 'top' },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dayChip: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: '#d1d5db', justifyContent: 'center', alignItems: 'center' },
  calendar: { width: 44, paddingHorizontal: 0 },
  error: { color: '#b91c1c', fontSize: 13 },
  bottomBar: { position: 'absolute', left: 0, right: 0, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  save: { height: 54, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveText: { color: '#fff', fontSize: 17, fontWeight: '500' },
});
