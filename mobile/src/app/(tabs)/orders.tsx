import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useOrdersList } from '@/features/orders/api';
import { OrderCard } from '@/features/orders/OrderCard';
import { ORDER_FILTERS, type Order, type OrderView } from '@/features/orders/types';
import { ApiError } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export default function OrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [view, setView] = useState<OrderView>('active');
  const [filter, setFilter] = useState('All');
  const [searchText, setSearchText] = useState('');
  const search = useDebounced(searchText, 400);
  const searchRef = useRef<ComponentRef<typeof TextInput>>(null);

  const query = useOrdersList(view, filter, search);
  const orders = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data]);
  const meta = query.data?.pages[0]?.meta;

  const changeView = (v: OrderView) => {
    setView(v);
    setFilter('All');
  };


  const openOrder = useCallback((o: Order) => router.push({ pathname: '/orders/[id]', params: { id: String(o.id) } }), [router]);
  const renderItem = useCallback(
    ({ item }: { item: Order }) => <OrderCard order={item} onPress={() => openOrder(item)} />,
    [openOrder],
  );

  const errorMessage = query.error instanceof ApiError ? query.error.message : 'Could not load orders.';

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title} accessibilityRole="header">
            Orders
          </Text>
        </View>
        {/* Always visible: customer name, phone or order number [O-9] */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            ref={searchRef}
            style={styles.search}
            value={searchText}
            onChangeText={setSearchText}
            placeholder="Search name, phone or order no."
            placeholderTextColor={colors.textMuted}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Search orders by customer name, phone or order number"
          />
          {searchText.length > 0 && (
            <Pressable
              onPress={() => {
                setSearchText('');
                searchRef.current?.blur();
              }}
              style={styles.clearBtn}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={8}
            >
              <Ionicons name="close-circle" size={20} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <View style={styles.tabs} accessibilityRole="tablist">
          {(['active', 'history'] as const).map((v) => (
            <Pressable
              key={v}
              onPress={() => changeView(v)}
              style={[styles.tab, view === v && styles.tabActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: view === v }}
            >
              <Text style={[styles.tabText, view === v && styles.tabTextActive]}>
                {v === 'active' ? 'Active' : 'History'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScreenContainer>
        <View style={styles.chipsBar}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {ORDER_FILTERS[view].map((f) => {
              const selected = filter === f;
              const count = meta?.counts?.[f];
              return (
                <Pressable
                  key={f}
                  onPress={() => setFilter(f)}
                  style={[styles.chip, selected && styles.chipSelected]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${f}${count !== undefined ? `, ${count} orders` : ''}`}
                >
                  <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                    {f}
                    {count !== undefined && <Text style={selected ? styles.countSelected : styles.count}> {count}</Text>}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <FlatList
          data={orders}
          keyExtractor={(o) => String(o.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.list}
          ItemSeparatorComponent={Separator}
          ListHeaderComponent={
            view === 'active' && filter !== 'Enquired' && meta?.outstanding !== undefined ? (
              // Tap for who owes it, customer by customer [O-1]
              <Pressable
                onPress={() => router.push('/orders/dues')}
                style={({ pressed }) => [styles.outstanding, pressed && { opacity: 0.6 }]}
                accessibilityRole="button"
                accessibilityLabel={`Outstanding ${formatINR(meta.outstanding)}. See who owes`}
              >
                <Text style={styles.outstandingLabel}>Outstanding{filter !== 'All' ? ` · ${filter}` : ' on active orders'}</Text>
                <View style={styles.outstandingRight}>
                  <Text style={styles.outstandingValue}>{formatINR(meta.outstanding)}</Text>
                  <Text style={styles.outstandingLink}>Who owes ›</Text>
                </View>
              </Pressable>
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
                <Text style={styles.emptyText}>{search ? `No orders for "${search}".` : 'No orders here.'}</Text>
              </View>
            )
          }
          ListFooterComponent={
            query.isFetchingNextPage ? <ActivityIndicator style={{ marginVertical: 16 }} color={colors.primary} /> : undefined
          }
          onEndReached={() => {
            if (query.hasNextPage && !query.isFetchingNextPage) query.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          refreshControl={
            <RefreshControl
              refreshing={query.isRefetching && !query.isFetchingNextPage}
              onRefresh={() => void query.refetch()}
              colors={[colors.primary]}
            />
          }
        />

        <View style={styles.fabs} pointerEvents="box-none">
          <Pressable
            onPress={() => router.push('/quick-sale')}
            style={({ pressed }) => [styles.fab, styles.fabQuick, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel="Quick Sale"
          >
            <Ionicons name="flash-outline" size={20} color="#6b21a8" />
            <Text style={[styles.fabText, { color: '#6b21a8' }]}>Quick</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/orders/new')}
            style={({ pressed }) => [styles.fab, styles.fabNew, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityLabel="New order"
          >
            <Ionicons name="add" size={22} color="#ffffff" />
            <Text style={[styles.fabText, { color: '#ffffff' }]}>New</Text>
          </Pressable>
        </View>
      </ScreenContainer>
    </View>
  );
}

const Separator = () => <View style={{ height: 10 }} />;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: { backgroundColor: colors.surface, paddingHorizontal: 16, paddingTop: 10, gap: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 8 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#f3f4f6',
  },
  search: { flex: 1, height: 44, fontSize: 16, color: colors.text, paddingVertical: 0 },
  clearBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  tabs: { flexDirection: 'row', gap: 24 },
  tab: { paddingBottom: 10, borderBottomWidth: 3, borderBottomColor: 'transparent', minHeight: 36, justifyContent: 'flex-end' },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { fontSize: 15, fontWeight: '500', color: colors.textMuted },
  tabTextActive: { color: colors.primary },
  chipsBar: { backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.border },
  chips: { gap: 8, paddingHorizontal: 16, paddingVertical: 10 },
  chip: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  chipSelected: { borderColor: '#bfdbfe', backgroundColor: '#eff6ff' },
  chipText: { fontSize: 13, fontWeight: '500', color: '#374151' },
  chipTextSelected: { color: '#1d4ed8' },
  count: { color: colors.textMuted },
  countSelected: { color: '#3b82f6' },
  list: { padding: 12, paddingBottom: 170, flexGrow: 1 },
  outstanding: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, paddingBottom: 10 },
  outstandingLabel: { fontSize: 13, color: colors.textMuted },
  outstandingValue: { fontSize: 17, fontWeight: '700', color: colors.danger },
  outstandingRight: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  outstandingLink: { fontSize: 13, fontWeight: '600', color: colors.primary },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 12 },
  emptyText: { fontSize: 15, color: colors.textMuted, textAlign: 'center' },
  retry: { paddingHorizontal: 16, height: 44, borderRadius: 10, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  retryText: { color: colors.primary, fontWeight: '600' },
  fabs: { position: 'absolute', right: 16, bottom: 16, gap: 12, alignItems: 'stretch' },
  fab: {
    height: 56,
    paddingHorizontal: 20,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    elevation: 4,
  },
  fabQuick: { backgroundColor: '#f3e8ff' },
  fabNew: { backgroundColor: colors.primary },
  fabText: { fontSize: 15, fontWeight: '500' },
});
