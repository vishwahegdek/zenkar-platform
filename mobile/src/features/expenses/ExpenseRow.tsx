import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';
import { amountOf, categoryName, type Expense } from './types';

const time = (iso: string) => {
  const d = new Date(iso);
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

/**
 * One expense. Title = payee, else the description, else the category (the web shows
 * "Unknown Payee" for the 59% of expenses without one).
 */
export const ExpenseRow = memo(function ExpenseRow({
  expense: e,
  accountLabel,
  compact,
  first,
  onPress,
}: {
  expense: Expense;
  accountLabel: string | null;
  compact?: boolean;
  first?: boolean;
  onPress: () => void;
}) {
  const payee = e.recipient?.name?.trim();
  const description = e.description?.trim();
  const category = categoryName(e.category);
  const title = payee || description || category;
  const detail = payee && description ? description : null;
  // Account and who recorded it are visible to everyone [A-4]
  const meta = [accountLabel, e.recordedBy ? `by ${e.recordedBy}` : null, compact ? null : time(e.updatedAt)].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, !first && styles.divider, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${formatINR(amountOf(e))}, ${category}${accountLabel ? `, paid from ${accountLabel}` : ''}${e.recordedBy ? `, recorded by ${e.recordedBy}` : ''}. ${e.canEdit === false ? 'View' : 'Edit'}`}
    >
      <View style={styles.main}>
        <Text style={styles.title} numberOfLines={compact ? 1 : 2}>
          {title}
        </Text>
        {detail && !compact && (
          <Text style={styles.detail} numberOfLines={2}>
            {detail}
          </Text>
        )}
        <View style={styles.metaRow}>
          {(compact || title !== category) && (
            <Text style={compact ? styles.metaText : styles.pill} numberOfLines={1}>
              {category}
            </Text>
          )}
          {meta ? (
            <Text style={styles.metaText} numberOfLines={1}>
              {compact ? `· ${meta}` : meta}
            </Text>
          ) : null}
        </View>
      </View>
      <Text style={styles.amount}>{formatINR(amountOf(e))}</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingHorizontal: 14, paddingVertical: 12, minHeight: 56 },
  divider: { borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  pressed: { backgroundColor: '#f9fafb' },
  main: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontSize: 15, fontWeight: '500', color: colors.text },
  detail: { fontSize: 13, color: '#4b5563' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pill: { fontSize: 12, color: '#374151', backgroundColor: '#f3f4f6', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' },
  metaText: { fontSize: 12, color: colors.textMuted, flexShrink: 1 },
  amount: { fontSize: 16, fontWeight: '700', color: colors.text },
});
