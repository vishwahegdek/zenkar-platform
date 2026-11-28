import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Badge } from '@/components/ui/Badge';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useDues, type DueBucket, type DueCustomer, type DueOrder } from '@/features/orders/dues';
import { DELIVERY_STATUS, ORDER_STATUS } from '@/features/orders/status';
import { ApiError } from '@/lib/api';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';

const TABS: { key: DueBucket; label: string; hint: string }[] = [
  { key: 'due', label: 'Due now', hint: 'Delivered, not fully paid' },
  { key: 'onDelivery', label: 'On delivery', hint: 'Confirmed, to collect when delivered' },
];

/**
 * Who owes me money (O-1): customers with an unpaid balance, biggest first. "Due now" = delivered
 * and not fully paid; "On delivery" = confirmed orders not delivered yet. Tap a customer to see
 * their orders; tap an order to open it (record a payment there).
 */
export default function DuesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const q = useDues();
  const [tab, setTab] = useState<DueBucket>('due');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<string | null>(null);

  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data?.customers ?? [])
      .filter((c) => c[tab] > 0)
      .filter((c) => !s || c.name.toLowerCase().includes(s) || (c.phone ?? '').includes(s.replace(/\s+/g, '')))
      .sort((a, b) => b[tab] - a[tab]);
  }, [q.data, tab, search]);

  const keyOf = (c: DueCustomer) => (c.customerId ? `c${c.customerId}` : `o${c.orders[0]?.id}`);
  const openOrder = (o: DueOrder) => router.push({ pathname: '/orders/[id]', params: { id: String(o.id) } });

  return (
    <>
      <Stack.Screen options={{ title: 'Who owes me' }} />
      <ScreenContainer>
        <View style={styles.header}>
          <View style={styles.tabs} accessibilityRole="tablist">
            {TABS.map((t) => {
              const selected = tab === t.key;
              const total = q.data?.totals[t.key];
              return (
                <Pressable
                  key={t.key}
                  onPress={() => {
                    setTab(t.key);
                    setOpen(null);
                  }}
                  style={[styles.tab, selected && styles.tabOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                >
                  <Text style={[styles.tabLabel, selected && styles.tabLabelOn]}>{t.label}</Text>
                  <Text style={[styles.tabTotal, selected && { color: t.key === 'due' ? colors.danger : colors.primary }]}>
                    {total !== undefined ? formatINR(total) : '–'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={styles.hint}>
            {TABS.find((t) => t.key === tab)!.hint} · {list.length} {list.length === 1 ? 'customer' : 'customers'}
          </Text>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.search}
              value={search}
              onChangeText={setSearch}
              placeholder="Search name or phone"
              placeholderTextColor={colors.textMuted}
              autoCorrect={false}
              accessibilityLabel="Search customers"
            />
          </View>
        </View>

        <FlatList
          data={list}
          keyExtractor={keyOf}
          contentContainerStyle={[styles.list, { paddingBottom: 24 + insets.bottom }]}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
          ListEmptyComponent={
            <View style={styles.center}>
              {q.isPending ? (
                <ActivityIndicator color={colors.primary} />
              ) : q.isError ? (
                <>
                  <Text style={styles.empty}>{q.error instanceof ApiError ? q.error.message : 'Could not load dues.'}</Text>
                  <Pressable onPress={() => void q.refetch()} style={styles.retry} accessibilityRole="button">
                    <Text style={styles.retryText}>Try again</Text>
                  </Pressable>
                </>
              ) : (
                <Text style={styles.empty}>{search.trim() ? `Nobody matches "${search.trim()}".` : 'Nothing to collect here.'}</Text>
              )}
            </View>
          }
          renderItem={({ item: c }) => {
            const k = keyOf(c);
            const expanded = open === k;
            const orders = c.orders.filter((o) => o.bucket === tab);
            const other = tab === 'due' ? c.onDelivery : c.due;
            return (
              <View style={styles.card}>
                <Pressable
                  onPress={() => setOpen(expanded ? null : k)}
                  style={styles.cardTop}
                  accessibilityRole="button"
                  accessibilityState={{ expanded }}
                  accessibilityLabel={`${c.name}, ${formatINR(c[tab])}, ${orders.length} ${orders.length === 1 ? 'order' : 'orders'}`}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.name} numberOfLines={1}>
                      {c.name}
                    </Text>
                    <Text style={styles.muted} numberOfLines={1}>
                      {[orders.length === 1 ? '1 order' : `${orders.length} orders`, c.address?.trim(), other > 0 ? `+ ${formatINR(other)} ${tab === 'due' ? 'on delivery' : 'due now'}` : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  <Text style={[styles.amount, { color: tab === 'due' ? colors.danger : colors.text }]}>{formatINR(c[tab])}</Text>
                  <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
                </Pressable>

                {expanded && (
                  <View style={styles.orders}>
                    {c.phone ? (
                      <Pressable onPress={() => void Linking.openURL(`tel:${c.phone}`)} style={styles.call} accessibilityRole="button" accessibilityLabel={`Call ${c.name}`}>
                        <Ionicons name="call-outline" size={16} color={colors.primary} />
                        <Text style={styles.callText}>{c.phone}</Text>
                      </Pressable>
                    ) : null}
                    {orders.map((o) => (
                      <Pressable
                        key={o.id}
                        onPress={() => openOrder(o)}
                        style={({ pressed }) => [styles.order, pressed && { backgroundColor: '#f3f4f6' }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Order ${o.orderNo || o.id}, balance ${formatINR(o.balance)}. Open`}
                      >
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={styles.orderNo}>
                            #{o.orderNo || o.id} · {formatShortDate(o.orderDate)}
                          </Text>
                          <View style={styles.badges}>
                            <Badge style={ORDER_STATUS[o.status]} />
                            {o.deliveryStatus && <Badge style={DELIVERY_STATUS[o.deliveryStatus]} />}
                          </View>
                          <Text style={styles.muted}>
                            Total {formatINR(o.total)} · Paid {formatINR(o.paid)}
                          </Text>
                        </View>
                        <Text style={styles.orderBalance}>{formatINR(o.balance)}</Text>
                        <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            );
          }}
        />
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: colors.surface, padding: 12, gap: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  tabOn: { borderColor: colors.primary, borderWidth: 2, backgroundColor: '#eff6ff' },
  tabLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '600' },
  tabLabelOn: { color: '#1d4ed8' },
  tabTotal: { fontSize: 18, fontWeight: '700', color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#f3f4f6' },
  search: { flex: 1, height: 44, fontSize: 16, color: colors.text, paddingVertical: 0 },
  list: { padding: 12, gap: 8, flexGrow: 1 },
  card: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, minHeight: 64 },
  name: { fontSize: 16, fontWeight: '600', color: colors.text },
  muted: { fontSize: 12, color: colors.textMuted },
  amount: { fontSize: 17, fontWeight: '700' },
  orders: { borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  call: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 10 },
  callText: { color: colors.primary, fontWeight: '600', fontSize: 14 },
  order: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  orderNo: { fontSize: 14, fontWeight: '500', color: colors.text },
  badges: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  orderBalance: { fontSize: 15, fontWeight: '700', color: colors.text },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 12 },
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center' },
  retry: { paddingHorizontal: 16, height: 44, borderRadius: 10, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  retryText: { color: colors.primary, fontWeight: '600' },
});
