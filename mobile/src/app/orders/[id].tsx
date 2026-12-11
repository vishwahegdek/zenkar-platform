import { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Badge } from '@/components/ui/Badge';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { usePaymentAccounts } from '@/features/accounts/usePaymentAccounts';
import { useOrder, useUpdateItemStatus, useUpdateOrderStatus } from '@/features/orders/api';
import { useItemEstimate } from '@/features/estimates/api';
import { canEstimate, estimateBadge, hasEstimate, isDoorFrame, estimateQuote } from '@/features/estimates/engine';
import { openEstimate } from '@/features/estimates/session';
import type { EstimateData } from '@/features/estimates/types';
import { DiscountSheet } from '@/features/orders/DiscountSheet';
import { OptionSheet } from '@/features/orders/OptionSheet';
import { RecordPaymentSheet } from '@/features/orders/RecordPaymentSheet';
import { shareEstimate } from '@/features/orders/share';
import { DELIVERY_STATUS, derivePaymentStatus, ITEM_STATUS, ORDER_STATUS, PAYMENT_STATUS } from '@/features/orders/status';
import type { ItemStatus, Order, OrderItem, OrderStatus } from '@/features/orders/types';
import { ApiError } from '@/lib/api';
import { formatINR, formatShortDate } from '@/lib/format';
import { colors } from '@/theme/colors';

// Item statuses are hidden for now (owner, 2026-11-25); flip to bring the per-item status chip back.
const SHOW_ITEM_STATUS = false;

type SheetName = 'status' | 'payment' | 'discount' | { item: OrderItem } | null;

/** Confirm the status changes that do more than relabel the order (same effects as the web). */
function confirmStatusChange(order: Order, next: OrderStatus, apply: () => void) {
  const balance = Math.max(0, Number(order.remainingBalance || 0));
  const messages: Partial<Record<OrderStatus, [string, string]>> = {
    CLOSED: [
      'Close this order?',
      balance > 0
        ? `The remaining balance of ${formatINR(balance)} will be written off as a discount.`
        : 'The order moves to History.',
    ],
    CANCELLED: ['Cancel this order?', 'It moves to History.'],
    DELIVERED: ['Mark as delivered?', 'All items will be marked delivered and stock will be deducted.'],
  };
  const m = messages[next];
  if (!m) return apply();
  Alert.alert(m[0], m[1], [
    { text: 'Not now', style: 'cancel' },
    { text: ORDER_STATUS[next].label, style: next === 'DELIVERED' ? 'default' : 'destructive', onPress: apply },
  ]);
}


export default function OrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const query = useOrder(id);
  const updateStatus = useUpdateOrderStatus(id);
  const itemEstimate = useItemEstimate(id);
  const accounts = usePaymentAccounts();

  // Saved straight to the server: the item's price becomes the quote and the order total follows
  const openItemEstimate = (item: OrderItem) =>
    openEstimate(router, {
      title: item.productName,
      initial: hasEstimate(item.estimateData) ? (item.estimateData as EstimateData) : null,
      savedEstimateId: item.savedEstimateId ?? null,
      template: isDoorFrame(item) ? 'door_frame' : 'custom',
      currentPrice: Number(item.unitPrice) || 0,
      onApply: async ({ estimateData, savedEstimateId }) => {
        await itemEstimate.mutateAsync({ itemId: item.id, estimateData, savedEstimateId });
      },
      onRemove: async () => {
        await itemEstimate.mutateAsync({ itemId: item.id, estimateData: null, savedEstimateId: null });
      },
    });
  const updateItem = useUpdateItemStatus(id);
  const [sheet, setSheet] = useState<SheetName>(null);
  const order = query.data;
  const title = order ? `Order #${order.orderNo || order.id}` : `Order #${id}`;

  const fail = (e: unknown) => Alert.alert("Couldn't save", e instanceof ApiError ? e.message : 'Please try again.');

  if (!order) {
    return (
      <>
        <Stack.Screen options={{ title }} />
        <ScreenContainer style={styles.center}>
          {query.isError ? (
            <>
              <Text style={styles.muted}>{query.error instanceof ApiError ? query.error.message : 'Could not load the order.'}</Text>
              <Pressable onPress={() => void query.refetch()} style={styles.retry} accessibilityRole="button">
                <Text style={styles.retryText}>Try again</Text>
              </Pressable>
            </>
          ) : (
            <ActivityIndicator color={colors.primary} />
          )}
        </ScreenContainer>
      </>
    );
  }

  const items = order.items ?? [];
  const payments = order.payments ?? [];
  const discount = Number(order.discount || 0);
  const balance = Number(order.remainingBalance || 0);
  const phone = order.customer?.phone;

  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <Pressable
              onPress={() => router.push({ pathname: '/orders/edit/[id]', params: { id: String(order.id) } })}
              style={styles.headerBtn}
              accessibilityRole="button"
              accessibilityLabel="Edit order"
              hitSlop={6}
            >
              <Ionicons name="create-outline" size={22} color={colors.text} />
            </Pressable>
          ),
        }}
      />
      <ScreenContainer>
        <ScrollView
          contentContainerStyle={[styles.content, { paddingBottom: 100 + insets.bottom }]}
          refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={[colors.primary]} />}
        >
          {/* Summary: statuses, customer, dates, notes */}
          <View style={styles.card}>
            <View style={styles.badges}>
              <Pressable
                onPress={() => setSheet('status')}
                style={[styles.statusBtn, { backgroundColor: ORDER_STATUS[order.status].bg, borderColor: ORDER_STATUS[order.status].border }]}
                accessibilityRole="button"
                accessibilityLabel={`Order status ${ORDER_STATUS[order.status].label}. Change`}
              >
                <Text style={[styles.statusText, { color: ORDER_STATUS[order.status].fg }]}>{ORDER_STATUS[order.status].label}</Text>
                <Ionicons name="chevron-down" size={14} color={ORDER_STATUS[order.status].fg} />
              </Pressable>
              {order.deliveryStatus && !order.isQuickSale && <Badge style={DELIVERY_STATUS[order.deliveryStatus]} />}
              <Badge style={PAYMENT_STATUS[derivePaymentStatus(order)]} />
              {order.isQuickSale && (
                <View style={styles.qs}>
                  <Text style={styles.qsText}>QS</Text>
                </View>
              )}
            </View>

            <View style={styles.customerRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.customer}>{order.customer?.name || 'Walk-In'}</Text>
                {!!order.customer?.address && <Text style={styles.muted}>{order.customer.address}</Text>}
                {!!phone && <Text style={styles.muted}>{phone}</Text>}
              </View>
              {!!phone && (
                <View style={styles.contactBtns}>
                  <Pressable
                    onPress={() => void Linking.openURL(`tel:${phone}`)}
                    style={styles.roundBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Call ${order.customer?.name}`}
                  >
                    <Ionicons name="call-outline" size={20} color={colors.primary} />
                  </Pressable>
                  <Pressable
                    onPress={() => void shareEstimate(order)}
                    style={[styles.roundBtn, styles.waBtn]}
                    accessibilityRole="button"
                    accessibilityLabel="Share estimate on WhatsApp"
                  >
                    <Ionicons name="logo-whatsapp" size={20} color="#15803d" />
                  </Pressable>
                </View>
              )}
            </View>

            <View style={styles.dates}>
              <Text style={styles.dateText}>
                <Text style={styles.muted}>Ordered </Text>
                {formatShortDate(order.orderDate)}
              </Text>
              <Text style={styles.dateText}>
                <Text style={styles.muted}>Due </Text>
                {order.dueDate ? formatShortDate(order.dueDate) : '—'}
              </Text>
            </View>

            {!!order.notes && (
              <View style={styles.notes}>
                <Text style={styles.notesLabel}>Internal Notes</Text>
                <Text style={styles.notesText}>{order.notes}</Text>
              </View>
            )}
          </View>

          {/* Items (per-item status hidden: SHOW_ITEM_STATUS) */}
          <View style={[styles.card, styles.noPad]}>
            <Text style={styles.section}>Items · {items.length}</Text>
            {items.map((item) => {
              const st = ITEM_STATUS[item.status] ?? ITEM_STATUS.CONFIRMED;
              return (
                <View key={item.id} style={styles.item}>
                  <View style={styles.itemTop}>
                    <Text style={styles.itemName}>{item.productName}</Text>
                    <Text style={styles.itemTotal}>{formatINR(item.lineTotal)}</Text>
                  </View>
                  {!!item.description && <Text style={styles.muted}>{item.description}</Text>}
                  <View style={styles.itemBottom}>
                    <Text style={styles.muted}>
                      {Number(item.quantity)} × {formatINR(item.unitPrice)}
                    </Text>
                    {SHOW_ITEM_STATUS && (
                    <Pressable
                      onPress={() => setSheet({ item })}
                      style={[styles.itemStatus, { backgroundColor: st.bg, borderColor: st.border }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Item status ${st.label}. Change`}
                    >
                      <Text style={[styles.itemStatusText, { color: st.fg }]}>{st.label}</Text>
                      <Ionicons name="chevron-down" size={12} color={st.fg} />
                    </Pressable>
                    )}
                  </View>
                  {(hasEstimate(item.estimateData) || canEstimate(item)) && (
                    <Pressable
                      onPress={() => openItemEstimate(item)}
                      style={({ pressed }) => [hasEstimate(item.estimateData) ? styles.estimate : styles.estimateAdd, pressed && { opacity: 0.8 }]}
                      accessibilityRole="button"
                      accessibilityLabel={hasEstimate(item.estimateData) ? `Estimate: ${estimateBadge(item.estimateData)}. Edit` : `Attach estimate to ${item.productName}`}
                    >
                      <Ionicons name={hasEstimate(item.estimateData) ? 'construct-outline' : 'add'} size={15} color={hasEstimate(item.estimateData) ? '#92400e' : colors.primary} />
                      <Text style={hasEstimate(item.estimateData) ? styles.estimateText : styles.estimateAddText} numberOfLines={2}>
                        {hasEstimate(item.estimateData) ? estimateBadge(item.estimateData) : isDoorFrame(item) ? 'Configure Door Frame' : 'Attach estimate'}
                      </Text>
                      {hasEstimate(item.estimateData) && <Text style={styles.estimateEdit}>Edit</Text>}
                    </Pressable>
                  )}
                  {hasEstimate(item.estimateData) && !!item.estimateData.notes && <Text style={styles.muted}>{String(item.estimateData.notes)}</Text>}
                  {estimateQuote(item.estimateData) > 0 && Math.abs(estimateQuote(item.estimateData) - Number(item.unitPrice)) >= 1 && (
                    <Text style={styles.priceDiffers}>
                      Estimate quoted {formatINR(estimateQuote(item.estimateData))} · line price {formatINR(item.unitPrice)}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>

          {/* Totals */}
          <View style={styles.card}>
            <Row label="Total" value={formatINR(order.totalAmount)} />
            <Row
              label={`Paid${payments.length ? ` · ${payments.length} payment${payments.length > 1 ? 's' : ''}` : ''}`}
              value={`−${formatINR(order.paidAmount)}`}
              color="#15803d"
            />
            <Pressable onPress={() => setSheet('discount')} style={styles.discountRow} accessibilityRole="button">
              <Text style={styles.discountLabel}>{discount > 0 ? 'Discount' : '+ Add Discount'}</Text>
              <Text style={discount > 0 ? styles.discountValue : styles.muted}>{discount > 0 ? `−${formatINR(discount)}` : '—'}</Text>
            </Pressable>
            <View style={styles.balanceRow}>
              <Text style={[styles.balance, balance <= 0 && { color: '#15803d' }]}>{balance > 0 ? 'Balance Due' : 'Paid in full'}</Text>
              <Text style={[styles.balance, balance <= 0 && { color: '#15803d' }]}>{formatINR(Math.max(0, balance))}</Text>
            </View>
          </View>

          {/* Payments */}
          {payments.length > 0 && (
            <View style={[styles.card, styles.noPad]}>
              <View style={styles.sectionRow}>
                <Text style={[styles.section, { flex: 1 }]}>Payments</Text>
                <Pressable
                  onPress={() => router.push({ pathname: '/orders/payments/[id]', params: { id: String(order.id) } })}
                  style={styles.sectionAction}
                  accessibilityRole="button"
                  accessibilityLabel="Edit payments"
                  hitSlop={6}
                >
                  <Ionicons name="create-outline" size={16} color={colors.primary} />
                  <Text style={styles.sectionActionText}>Edit</Text>
                </Pressable>
              </View>
              {payments.map((p) => {
                // Every user sees where the money went and who recorded it [A-4]
                const account = accounts.accountLabel(p.account, p.accountId) ?? 'Cash';
                const extra = [p.note?.trim(), p.recordedBy ? `by ${p.recordedBy}` : null].filter(Boolean).join(' · ');
                return (
                  <View key={p.id} style={styles.payment} accessible accessibilityLabel={`${formatShortDate(p.date)}, ${formatINR(p.amount)} into ${account}${extra ? `, ${extra}` : ''}`}>
                    <View style={styles.paymentText}>
                      <Text style={styles.paymentAccount} numberOfLines={1}>
                        {formatShortDate(p.date)} · {account}
                      </Text>
                      {extra ? (
                        <Text style={styles.muted} numberOfLines={2}>
                          {extra}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.paymentAmount}>{formatINR(p.amount)}</Text>
                  </View>
                );
              })}
            </View>
          )}
        </ScrollView>

        <View style={[styles.bottomBar, { paddingBottom: 12 + insets.bottom }]}>
          <Pressable
            onPress={() => setSheet('payment')}
            style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
          >
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={styles.primaryText}>Record payment</Text>
          </Pressable>
          <Pressable
            onPress={() => void shareEstimate(order)}
            style={({ pressed }) => [styles.secondary, pressed && { backgroundColor: '#f3f4f6' }]}
            accessibilityRole="button"
            accessibilityLabel="Share estimate"
          >
            <Ionicons name="share-outline" size={18} color="#374151" />
            <Text style={styles.secondaryText}>Share</Text>
          </Pressable>
        </View>
      </ScreenContainer>

      <OptionSheet
        visible={sheet === 'status'}
        onClose={() => setSheet(null)}
        title="Order status"
        options={ORDER_STATUS}
        current={order.status}
        busy={updateStatus.isPending}
        onPick={(next) =>
          confirmStatusChange(order, next, () => updateStatus.mutate(next, { onSuccess: () => setSheet(null), onError: fail }))
        }
      />
      <OptionSheet
        visible={typeof sheet === 'object' && sheet !== null}
        onClose={() => setSheet(null)}
        title="Item status"
        subtitle={typeof sheet === 'object' && sheet ? sheet.item.productName : undefined}
        options={ITEM_STATUS}
        current={typeof sheet === 'object' && sheet ? sheet.item.status : null}
        busy={updateItem.isPending}
        onPick={(status: ItemStatus) => {
          if (typeof sheet !== 'object' || !sheet) return;
          updateItem.mutate({ itemId: sheet.item.id, status }, { onSuccess: () => setSheet(null), onError: fail });
        }}
      />
      <RecordPaymentSheet order={order} visible={sheet === 'payment'} onClose={() => setSheet(null)} />
      <DiscountSheet order={order} visible={sheet === 'discount'} onClose={() => setSheet(null)} />
    </>
  );
}

function Row({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={styles.totalRow}>
      <Text style={[styles.totalLabel, color ? { color } : null]}>{label}</Text>
      <Text style={[styles.totalValue, color ? { color } : null]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  headerBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  sectionAction: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, paddingHorizontal: 8 },
  sectionActionText: { color: colors.primary, fontSize: 14, fontWeight: '500' },
  content: { padding: 12, gap: 12 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  noPad: { padding: 0, gap: 0, overflow: 'hidden' },
  muted: { fontSize: 13, color: colors.textMuted },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  statusBtn: { minHeight: 32, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  statusText: { fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase' },
  qs: { backgroundColor: '#f3e8ff', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  qsText: { fontSize: 10, fontWeight: '700', color: '#7e22ce' },
  customerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  customer: { fontSize: 17, fontWeight: '500', color: colors.text },
  contactBtns: { flexDirection: 'row', gap: 8 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  waBtn: { borderColor: '#bbf7d0', backgroundColor: '#f0fdf4' },
  dates: { flexDirection: 'row', gap: 16, borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingTop: 10 },
  dateText: { fontSize: 13, color: '#374151' },
  notes: { backgroundColor: '#fefce8', borderColor: '#fef08a', borderWidth: 1, borderRadius: 10, padding: 10, gap: 4 },
  notesLabel: { fontSize: 11, fontWeight: '700', color: '#854d0e', letterSpacing: 0.5, textTransform: 'uppercase' },
  notesText: { fontSize: 14, color: '#422006' },
  section: { fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: colors.textMuted, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6 },
  item: { borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingHorizontal: 14, paddingVertical: 10, gap: 6 },
  itemTop: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  itemName: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.text },
  itemTotal: { fontSize: 15, fontWeight: '500', color: colors.text },
  itemBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  itemStatus: { minHeight: 32, paddingHorizontal: 10, borderRadius: 16, borderWidth: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  itemStatusText: { fontSize: 12, fontWeight: '500' },
  estimate: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, backgroundColor: '#fffbeb', borderColor: '#fcd34d', borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  priceDiffers: { marginTop: 4, fontSize: 12, fontWeight: '600', color: '#b45309' },
  estimateEdit: { fontSize: 12, fontWeight: '700', color: '#1d4ed8' },
  estimateAdd: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#eff6ff' },
  estimateAddText: { fontSize: 13, fontWeight: '700', color: '#1d4ed8' },
  estimateText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#92400e' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  totalLabel: { fontSize: 14, color: colors.textMuted },
  totalValue: { fontSize: 14, fontWeight: '500', color: colors.text },
  discountRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 32 },
  discountLabel: { fontSize: 14, fontWeight: '500', color: '#c2410c' },
  discountValue: { fontSize: 14, color: '#c2410c' },
  balanceRow: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingTop: 8 },
  balance: { fontSize: 17, fontWeight: '700', color: colors.danger },
  payment: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingHorizontal: 14, paddingVertical: 10 },
  paymentAmount: { fontSize: 15, fontWeight: '500', color: colors.text },
  paymentText: { flex: 1, gap: 2, paddingRight: 12 },
  paymentAccount: { fontSize: 14, color: '#374151' },
  bottomBar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  primary: { flex: 1, height: 52, borderRadius: 12, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  primaryText: { color: '#ffffff', fontSize: 16, fontWeight: '500' },
  secondary: { height: 52, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: '#d1d5db', flexDirection: 'row', alignItems: 'center', gap: 6 },
  secondaryText: { color: '#374151', fontSize: 15, fontWeight: '500' },
  retry: { paddingHorizontal: 16, height: 44, borderRadius: 10, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  retryText: { color: colors.primary, fontWeight: '600' },
});
