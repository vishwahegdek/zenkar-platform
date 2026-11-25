import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Badge } from '@/components/ui/Badge';
import { formatINR, formatShortDate, isOverdue, isToday } from '@/lib/format';
import { colors } from '@/theme/colors';
import { DELIVERY_STATUS, ORDER_STATUS } from './status';
import type { Order } from './types';

const OPEN_STATUSES = new Set(['ENQUIRED', 'CONFIRMED', 'DELIVERED']);

function dueText(order: Order): { text: string; overdue: boolean } {
  if (order.isQuickSale && isToday(order.orderDate)) return { text: 'Today', overdue: false };
  if (!order.dueDate) return { text: 'No due date', overdue: false };
  const overdue = OPEN_STATUSES.has(order.status) && isOverdue(order.dueDate) && order.remainingBalance > 0;
  return { text: `${overdue ? 'Overdue' : 'Due'} ${formatShortDate(order.dueDate)}`, overdue };
}

/** One order in the list: same fields as the web's mobile card (No, QS, status, customer, amount, balance). */
export const OrderCard = memo(function OrderCard({ order, onPress }: { order: Order; onPress: () => void }) {
  const due = dueText(order);
  const area = order.customer?.address?.split(',').slice(-1)[0]?.trim();
  const balance = Number(order.remainingBalance || 0);
  const delivery = order.deliveryStatus && !order.isQuickSale ? DELIVERY_STATUS[order.deliveryStatus] : null;
  const customer = order.customer?.name || 'Walk-In';

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`Order ${order.orderNo || order.id}, ${customer}, ${ORDER_STATUS[order.status]?.label ?? order.status}, amount ${formatINR(order.totalAmount)}, balance ${formatINR(balance)}`}
    >
      <View style={styles.row}>
        <View style={styles.noRow}>
          <Text style={styles.no}>#{order.orderNo || order.id}</Text>
          {order.isQuickSale && (
            <View style={styles.qs}>
              <Text style={styles.qsText}>QS</Text>
            </View>
          )}
        </View>
        <View style={styles.badges}>
          {ORDER_STATUS[order.status] && <Badge style={ORDER_STATUS[order.status]} pill />}
          {delivery && <Badge style={delivery} />}
        </View>
      </View>

      <View style={[styles.row, styles.bottom]}>
        <View style={styles.left}>
          <Text style={styles.customer} numberOfLines={1}>
            {customer}
          </Text>
          <Text style={[styles.meta, due.overdue && styles.overdue]} numberOfLines={1}>
            {area ? `${area} · ` : ''}
            {due.text}
          </Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.amount}>{formatINR(order.totalAmount)}</Text>
          {balance > 0 ? (
            <Text style={styles.balance}>Bal {formatINR(balance)}</Text>
          ) : (
            <Text style={styles.paid}>Paid in full</Text>
          )}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
  },
  pressed: { backgroundColor: '#f3f4f6' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  bottom: { alignItems: 'flex-end', marginTop: 8 },
  noRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  no: { fontSize: 16, fontWeight: '700', color: colors.text },
  qs: { backgroundColor: '#f3e8ff', borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  qsText: { fontSize: 10, fontWeight: '700', color: '#7e22ce' },
  badges: { flexDirection: 'row', gap: 6, flexShrink: 1, flexWrap: 'wrap', justifyContent: 'flex-end' },
  left: { flex: 1, minWidth: 0 },
  right: { alignItems: 'flex-end' },
  customer: { fontSize: 15, fontWeight: '500', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  overdue: { color: '#b91c1c', fontWeight: '500' },
  amount: { fontSize: 15, fontWeight: '700', color: colors.text },
  balance: { fontSize: 13, fontWeight: '700', color: colors.danger, marginTop: 2 },
  paid: { fontSize: 13, fontWeight: '500', color: '#15803d', marginTop: 2 },
});
