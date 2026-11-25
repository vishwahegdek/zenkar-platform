import { useEffect, useRef, useState } from 'react';
import { SERVER_KEY } from '@/lib/config';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useDefaultAccountId } from '@/features/accounts/AccountPicker';
import { useCreateExpense } from '@/features/expenses/api';
import { ExpenseForm } from '@/features/expenses/ExpenseForm';
import { expenseErrors, toExpenseBody, type ExpenseFormValues } from '@/features/expenses/form';
import { ApiError } from '@/lib/api';
import { ymd } from '@/lib/dates';
import { colors } from '@/theme/colors';

const DRAFT_KEY = `zenkar.draft.newExpense.${SERVER_KEY}`; // a draft holds this server's category/payee ids

type Draft = ExpenseFormValues & { idempotencyKey: string };

const emptyDraft = (date?: string): Draft => ({
  idempotencyKey: Crypto.randomUUID(),
  amount: '',
  categoryId: null,
  accountId: null,
  payee: null,
  description: '',
  date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : ymd(new Date()),
});
const isEmpty = (d: Draft) => !d.amount && d.categoryId === null && !d.payee && !d.description;

export default function NewExpenseScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const create = useCreateExpense();
  const defaultAccountId = useDefaultAccountId();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [restored, setRestored] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const saving = useRef(false);

  // Restore an unsaved draft from today; one from an earlier day is dropped (same rule as New order)
  useEffect(() => {
    AsyncStorage.getItem(DRAFT_KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Draft & { savedOn?: string }) : null;
        if (saved && saved.savedOn === ymd(new Date()) && !isEmpty(saved)) {
          const { savedOn: _savedOn, ...rest } = saved;
          setDraft(rest);
          setRestored(true);
        } else {
          if (saved) void AsyncStorage.removeItem(DRAFT_KEY);
          setDraft(emptyDraft(params.date));
        }
      })
      .catch(() => setDraft(emptyDraft(params.date)));
  }, [params.date]);

  useEffect(() => {
    if (!draft) return;
    const t = setTimeout(() => {
      if (isEmpty(draft)) void AsyncStorage.removeItem(DRAFT_KEY);
      else void AsyncStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedOn: ymd(new Date()) }));
    }, 400);
    return () => clearTimeout(t);
  }, [draft]);

  // Cash by default, like the web
  useEffect(() => {
    if (draft && draft.accountId === null && defaultAccountId !== null) setDraft({ ...draft, accountId: defaultAccountId });
  }, [defaultAccountId, draft]);

  if (!draft) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const discard = () =>
    Alert.alert('Discard this draft?', 'The unsaved expense will be cleared.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Discard',
        style: 'destructive',
        onPress: () => {
          void AsyncStorage.removeItem(DRAFT_KEY);
          setDraft({ ...emptyDraft(), accountId: defaultAccountId });
          setRestored(false);
          setShowErrors(false);
        },
      },
    ]);

  const save = () => {
    if (saving.current) return;
    const e = expenseErrors(draft);
    if (e.amount || e.category || e.account) {
      setShowErrors(true);
      return;
    }
    saving.current = true;
    create.mutate(
      { body: toExpenseBody(draft), idempotencyKey: draft.idempotencyKey },
      {
        onSuccess: () => {
          void AsyncStorage.removeItem(DRAFT_KEY);
          router.back();
        },
        onError: (err) => {
          saving.current = false;
          Alert.alert("Couldn't save the expense", err instanceof ApiError ? err.message : 'Please try again. Your draft is kept.');
        },
      },
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: 'New expense' }} />
      <ScreenContainer>
        <ExpenseForm
          values={draft}
          onChange={(patch) => setDraft({ ...draft, ...patch })}
          showErrors={showErrors}
          saving={create.isPending}
          saveLabel="Save expense"
          onSave={save}
          banner={
            restored ? (
              <View style={styles.restored}>
                <Text style={styles.restoredText}>Unsaved draft restored.</Text>
                <Pressable onPress={discard} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.discard}>Discard</Text>
                </Pressable>
              </View>
            ) : undefined
          }
        />
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  restored: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#eff6ff', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  restoredText: { color: '#1e3a8a', fontSize: 14 },
  discard: { color: '#b91c1c', fontWeight: '600', fontSize: 14 },
});
