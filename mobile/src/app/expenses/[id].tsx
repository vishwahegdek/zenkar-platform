import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { Sheet } from '@/components/ui/Sheet';
import { usePaymentAccounts } from '@/features/accounts/usePaymentAccounts';
import { useDeleteExpense, useExpense, useUpdateExpense } from '@/features/expenses/api';
import { ExpenseForm } from '@/features/expenses/ExpenseForm';
import { expenseErrors, toExpenseBody, type ExpenseFormValues } from '@/features/expenses/form';
import { amountOf, categoryName, type Expense } from '@/features/expenses/types';
import { ApiError } from '@/lib/api';
import { apiToYmd } from '@/lib/dates';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';

const toValues = (e: Expense): ExpenseFormValues => ({
  amount: String(amountOf(e)),
  categoryId: e.categoryId,
  accountId: e.paymentAccountId ?? null, // the account it was paid from (EXP-01)
  payee: e.recipient ? { id: e.recipient.id, name: e.recipient.name, contactId: e.recipient.contactId ?? null } : null,
  description: e.description ?? '',
  date: apiToYmd(e.date),
});

export default function EditExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const expense = useExpense(id);
  const update = useUpdateExpense(id);
  const remove = useDeleteExpense(id);
  const accounts = usePaymentAccounts();
  const [values, setValues] = useState<ExpenseFormValues | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const saving = useRef(false);

  // Fill the form once; later refetches don't overwrite what the user is typing
  useEffect(() => {
    if (expense.data && !values) setValues(toValues(expense.data));
  }, [expense.data, values]);

  if (!values || !expense.data) {
    return (
      <>
        <Stack.Screen options={{ title: 'Edit expense' }} />
        <View style={styles.center}>
          {expense.isError ? (
            <>
              <Text style={styles.muted}>{expense.error instanceof ApiError ? expense.error.message : 'Could not load the expense.'}</Text>
              <Pressable onPress={() => void expense.refetch()} style={styles.retry} accessibilityRole="button">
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

  const e = expense.data;
  const accountLabel = accounts.labelFor(e.paymentAccountId) ?? 'the account it was paid from';

  const save = () => {
    if (saving.current) return;
    const err = expenseErrors(values);
    if (err.amount || err.category || err.account) {
      setShowErrors(true);
      return;
    }
    saving.current = true;
    update.mutate(toExpenseBody(values), {
      onSuccess: () => router.back(),
      onError: (er) => {
        saving.current = false;
        Alert.alert("Couldn't save the changes", er instanceof ApiError ? er.message : 'Please try again.');
      },
    });
  };

  const doDelete = () =>
    remove.mutate(undefined, {
      onSuccess: () => {
        setConfirmDelete(false);
        router.back();
      },
      onError: (er) => {
        setConfirmDelete(false);
        // e.g. the books are closed for that period
        Alert.alert("Couldn't delete the expense", er instanceof ApiError ? er.message : 'Please try again.');
      },
    });

  const title = e.recipient?.name?.trim() || e.description?.trim() || categoryName(e.category);

  return (
    <>
      <Stack.Screen
        options={{
          title: 'Edit expense',
          headerRight: () => (
            <Pressable onPress={() => setConfirmDelete(true)} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="Delete expense" hitSlop={6}>
              <Ionicons name="trash-outline" size={22} color={colors.danger} />
            </Pressable>
          ),
        }}
      />
      <ScreenContainer>
        <ExpenseForm
          values={values}
          onChange={(patch) => setValues({ ...values, ...patch })}
          showErrors={showErrors}
          saving={update.isPending}
          saveLabel="Save changes"
          onSave={save}
        />
      </ScreenContainer>

      <Sheet visible={confirmDelete} onClose={() => setConfirmDelete(false)} title="Delete this expense?">
        <View style={styles.summary}>
          <View style={{ flex: 1 }}>
            <Text style={styles.summaryTitle} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.muted}>
              {[categoryName(e.category), accounts.labelFor(e.paymentAccountId), formatShortDate(e.date)].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Text style={styles.summaryAmount}>{formatINR(amountOf(e))}</Text>
        </View>
        <Text style={styles.body}>
          {formatINR(amountOf(e))} goes back to {accountLabel} in the accounts. This can't be undone.
        </Text>
        <View style={styles.buttons}>
          <Pressable onPress={() => setConfirmDelete(false)} style={styles.keep} accessibilityRole="button">
            <Text style={styles.keepText}>Keep</Text>
          </Pressable>
          <Pressable
            onPress={doDelete}
            disabled={remove.isPending}
            style={[styles.delete, remove.isPending && { opacity: 0.6 }]}
            accessibilityRole="button"
            accessibilityState={{ busy: remove.isPending }}
          >
            {remove.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.deleteText}>Delete</Text>}
          </Pressable>
        </View>
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.background },
  muted: { fontSize: 13, color: colors.textMuted },
  retry: { paddingHorizontal: 16, height: 44, borderRadius: 10, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  retryText: { color: colors.primary, fontWeight: '600' },
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  summary: { flexDirection: 'row', gap: 12, backgroundColor: '#f9fafb', borderRadius: 12, padding: 12 },
  summaryTitle: { fontSize: 15, fontWeight: '500', color: colors.text },
  summaryAmount: { fontSize: 16, fontWeight: '700', color: colors.text },
  body: { fontSize: 14, color: '#4b5563' },
  buttons: { flexDirection: 'row', gap: 10 },
  keep: { flex: 1, height: 52, borderRadius: 12, borderWidth: 1, borderColor: '#d1d5db', alignItems: 'center', justifyContent: 'center' },
  keepText: { fontSize: 16, fontWeight: '500', color: '#374151' },
  delete: { flex: 1, height: 52, borderRadius: 12, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 16, fontWeight: '500', color: '#fff' },
});
