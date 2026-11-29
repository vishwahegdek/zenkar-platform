import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useToday } from '@/hooks/useToday';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { usePaymentAccounts } from '@/features/accounts/usePaymentAccounts';
import { useExpenses } from '@/features/expenses/api';
import { ExpenseRow } from '@/features/expenses/ExpenseRow';
import { dayName, initialPeriod, rangeOf, stepPeriod, type Period, type PeriodMode } from '@/features/expenses/period';
import { amountOf, categoryName, type Expense } from '@/features/expenses/types';
import { ApiError } from '@/lib/api';
import { apiToYmd, fromYmd, ymd } from '@/lib/dates';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';

const MODES: { key: PeriodMode; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
  { key: 'custom', label: 'Custom' },
];

type Group = { day: string; total: number; items: Expense[] };

export default function ExpensesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const accounts = usePaymentAccounts();
  const [period, setPeriod] = useState<Period>(() => initialPeriod());
  // Left open overnight: a day/week/month that was on today moves on to the new today
  useToday((previous, now) => setPeriod((p) => (p.mode !== 'custom' && p.anchor === previous ? { ...p, anchor: now } : p)));
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);

  const range = rangeOf(period);
  const query = useExpenses(range.from, range.to);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  // Search filters what's loaded for the period (description, payee, category), like the web's search box
  const searched = useMemo(() => {
    const all = query.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter((e) =>
      [e.description, e.recipient?.name, e.category?.name].some((s) => s?.toLowerCase().includes(q)),
    );
  }, [query.data, search]);

  // Chips: categories used in this period, most expenses first, with counts
  const chips = useMemo(() => {
    const byId = new Map<number, { id: number; name: string; count: number }>();
    for (const e of searched) {
      const c = byId.get(e.categoryId) ?? { id: e.categoryId, name: categoryName(e.category), count: 0 };
      c.count += 1;
      byId.set(e.categoryId, c);
    }
    return [...byId.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [searched]);

  // A chip picked in another period may not exist here: show everything then
  const activeCategory = chips.some((c) => c.id === categoryId) ? categoryId : null;
  const visible = useMemo(
    () => (activeCategory === null ? searched : searched.filter((e) => e.categoryId === activeCategory)),
    [searched, activeCategory],
  );
  const total = visible.reduce((s, e) => s + amountOf(e), 0);

  // Newest day first; inside a day, last edited first (the web's order)
  const groups = useMemo<Group[]>(() => {
    const byDay = new Map<string, Expense[]>();
    for (const e of visible) {
      const day = apiToYmd(e.date);
      byDay.set(day, [...(byDay.get(day) ?? []), e]);
    }
    return [...byDay.entries()]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([day, items]) => ({
        day,
        items: items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
        total: items.reduce((s, e) => s + amountOf(e), 0),
      }));
  }, [visible]);

  const setMode = (mode: PeriodMode) => setPeriod((p) => ({ ...p, mode, anchor: mode === p.mode ? p.anchor : ymd(new Date()) }));
  const pickCustom = (field: 'customFrom' | 'customTo') =>
    DateTimePickerAndroid.open({
      value: fromYmd(period[field]),
      mode: 'date',
      maximumDate: new Date(),
      onChange: (ev, d) => {
        if (ev.type === 'set' && d) setPeriod((p) => ({ ...p, [field]: ymd(d) }));
      },
    });
  const toggleSearch = () => {
    if (searchOpen) setSearch('');
    setSearchOpen((o) => !o);
  };

  const openExpense = useCallback((e: Expense) => router.push({ pathname: '/expenses/[id]', params: { id: String(e.id) } }), [router]);
  // Adding while looking at a past day pre-fills that day
  const addExpense = () =>
    router.push(period.mode === 'day' && !range.containsToday ? { pathname: '/expenses/new', params: { date: period.anchor } } : '/expenses/new');

  const grouped = period.mode !== 'day';
  const renderGroup = useCallback(
    ({ item }: { item: Group }) => (
      <View style={styles.card}>
        {grouped && (
          <View style={styles.groupHeader}>
            <Text style={styles.groupTitle}>{dayName(item.day)}</Text>
            <Text style={styles.groupTotal}>{formatINR(item.total)}</Text>
          </View>
        )}
        {item.items.map((e, i) => (
          <ExpenseRow
            key={e.id}
            expense={e}
            first={i === 0}
            compact={grouped}
            accountLabel={accounts.accountLabel(e.paymentAccount, e.paymentAccountId)}
            onPress={() => openExpense(e)}
          />
        ))}
      </View>
    ),
    [grouped, accounts, openExpense],
  );

  const errorMessage = query.error instanceof ApiError ? query.error.message : 'Could not load expenses.';
  const emptyText = search.trim()
    ? `No expenses match "${search.trim()}".`
    : period.mode === 'day'
      ? 'No expenses on this day.'
      : 'No expenses in this period.';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          {searchOpen ? (
            <TextInput
              ref={searchRef}
              style={styles.search}
              value={search}
              onChangeText={setSearch}
              placeholder="Search description or payee"
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              autoCorrect={false}
              accessibilityLabel="Search expenses"
            />
          ) : (
            <Text style={styles.title} accessibilityRole="header">
              Expenses
            </Text>
          )}
          <Pressable onPress={toggleSearch} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel={searchOpen ? 'Close search' : 'Search expenses'}>
            <Ionicons name={searchOpen ? 'close' : 'search'} size={22} color="#374151" />
          </Pressable>
          <Pressable onPress={() => router.push('/expenses/categories')} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Categories">
            <Ionicons name="pricetags-outline" size={21} color="#374151" />
          </Pressable>
        </View>

        <View style={styles.segment} accessibilityRole="radiogroup">
          {MODES.map((m) => {
            const on = period.mode === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => setMode(m.key)}
                style={[styles.segBtn, on && styles.segOn]}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <Text style={[styles.segText, on && styles.segTextOn]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {period.mode === 'custom' ? (
          <View style={styles.customRow}>
            <DateButton label="From" value={period.customFrom} onPress={() => pickCustom('customFrom')} />
            <DateButton label="To" value={period.customTo} onPress={() => pickCustom('customTo')} />
          </View>
        ) : (
          <View style={styles.navRow}>
            <Pressable onPress={() => setPeriod((p) => stepPeriod(p, -1))} style={styles.arrow} accessibilityRole="button" accessibilityLabel={`Previous ${period.mode}`}>
              <Ionicons name="chevron-back" size={20} color="#374151" />
            </Pressable>
            <Pressable
              onPress={() => setPeriod((p) => ({ ...p, anchor: ymd(new Date()) }))}
              disabled={range.containsToday}
              style={styles.navLabel}
              accessibilityRole="button"
              accessibilityLabel={`${range.title}, ${range.subtitle}${range.containsToday ? '' : '. Go to today'}`}
            >
              <Text style={styles.navTitle}>{range.title}</Text>
              <Text style={styles.navSub}>{range.subtitle}</Text>
            </Pressable>
            <Pressable
              onPress={() => setPeriod((p) => stepPeriod(p, 1))}
              disabled={range.containsToday}
              style={[styles.arrow, range.containsToday && { opacity: 0.35 }]}
              accessibilityRole="button"
              accessibilityLabel={`Next ${period.mode}`}
              accessibilityState={{ disabled: range.containsToday }}
            >
              <Ionicons name="chevron-forward" size={20} color="#374151" />
            </Pressable>
          </View>
        )}
      </View>

      <ScreenContainer>
        {chips.length > 0 && (
          <View style={styles.chipsBar}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              <Chip label="All" count={searched.length} selected={activeCategory === null} onPress={() => setCategoryId(null)} />
              {chips.map((c) => (
                <Chip key={c.id} label={c.name} count={c.count} selected={activeCategory === c.id} onPress={() => setCategoryId(activeCategory === c.id ? null : c.id)} />
              ))}
            </ScrollView>
          </View>
        )}

        <FlatList
          data={groups}
          keyExtractor={(g) => g.day}
          renderItem={renderGroup}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          ListHeaderComponent={
            query.data ? (
              <View style={styles.summary}>
                <Text style={styles.summaryText}>
                  {visible.length} {visible.length === 1 ? 'expense' : 'expenses'}
                </Text>
                <Text style={styles.summaryText}>
                  Total <Text style={styles.total}>{formatINR(total)}</Text>
                </Text>
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            query.isPending ? (
              <View style={styles.center}>
                <ActivityIndicator color={colors.primary} />
              </View>
            ) : query.isError ? (
              <View style={styles.center}>
                <Text style={styles.emptyText}>{errorMessage}</Text>
                <Pressable onPress={() => void query.refetch()} style={styles.retry} accessibilityRole="button">
                  <Text style={styles.retryText}>Try again</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.center}>
                <Ionicons name="receipt-outline" size={32} color="#d1d5db" />
                <Text style={styles.emptyText}>{emptyText}</Text>
              </View>
            )
          }
          refreshControl={
            <RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[colors.primary]} />
          }
        />

        <Pressable
          onPress={addExpense}
          style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel="New expense"
        >
          <Ionicons name="add" size={22} color="#ffffff" />
          <Text style={styles.fabText}>New</Text>
        </Pressable>
      </ScreenContainer>
    </View>
  );
}

function Chip({ label, count, selected, onPress }: { label: string; count: number; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${count} expenses`}
    >
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
        {label}
        <Text style={selected ? styles.countSelected : styles.count}> {count}</Text>
      </Text>
    </Pressable>
  );
}

function DateButton({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  const text = formatShortDate(fromYmd(value).toISOString());
  return (
    <Pressable onPress={onPress} style={styles.dateBtn} accessibilityRole="button" accessibilityLabel={`${label}: ${text}. Change`}>
      <Text style={styles.dateLabel}>{label}</Text>
      <Text style={styles.dateValue}>{text}</Text>
    </Pressable>
  );
}

const Separator = () => <View style={{ height: 10 }} />;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 10, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 4 },
  title: { flex: 1, fontSize: 22, fontWeight: '700', color: colors.text, paddingLeft: 4 },
  search: { flex: 1, height: 44, borderRadius: 10, borderWidth: 1, borderColor: '#d1d5db', paddingHorizontal: 12, fontSize: 16, color: colors.text },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', backgroundColor: '#f3f4f6', borderRadius: 12, padding: 4, gap: 4 },
  segBtn: { flex: 1, height: 36, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.surface, elevation: 1 },
  segText: { fontSize: 14, fontWeight: '500', color: '#4b5563' },
  segTextOn: { color: '#1d4ed8', fontWeight: '700' },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  arrow: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  navLabel: { flex: 1, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  navTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  navSub: { fontSize: 12, color: colors.textMuted },
  customRow: { flexDirection: 'row', gap: 10 },
  dateBtn: { flex: 1, minHeight: 48, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, paddingHorizontal: 12, justifyContent: 'center' },
  dateLabel: { fontSize: 11, color: colors.textMuted },
  dateValue: { fontSize: 15, fontWeight: '500', color: colors.text },
  chipsBar: { backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  chips: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  chip: { height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center' },
  chipSelected: { borderColor: '#bfdbfe', backgroundColor: '#eff6ff' },
  chipText: { fontSize: 13, fontWeight: '500', color: '#374151' },
  chipTextSelected: { color: '#1d4ed8' },
  count: { color: colors.textMuted },
  countSelected: { color: '#3b82f6' },
  list: { padding: 12, paddingBottom: 100, flexGrow: 1 },
  summary: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, paddingBottom: 10 },
  summaryText: { fontSize: 13, color: colors.textMuted },
  total: { fontSize: 20, fontWeight: '700', color: colors.text },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 14, overflow: 'hidden' },
  groupHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8, backgroundColor: '#f9fafb', borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  groupTitle: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase', color: colors.textMuted },
  groupTotal: { fontSize: 13, fontWeight: '700', color: colors.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 12 },
  emptyText: { fontSize: 15, color: colors.textMuted, textAlign: 'center' },
  retry: { paddingHorizontal: 16, height: 44, borderRadius: 10, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  retryText: { color: colors.primary, fontWeight: '600' },
  fab: { position: 'absolute', right: 16, bottom: 16, height: 56, paddingHorizontal: 20, borderRadius: 16, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', gap: 8, elevation: 4 },
  fabText: { color: '#ffffff', fontSize: 15, fontWeight: '500' },
});
