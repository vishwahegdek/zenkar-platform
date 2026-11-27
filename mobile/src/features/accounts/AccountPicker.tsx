import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '@/theme/colors';
import { usePaymentAccounts } from './usePaymentAccounts';

/** Account chips (Cash / bank / "More…"), same accounts and nicknames as the web's selector. */
export function AccountPicker({
  value,
  onChange,
  compact = false,
  foreign = null,
}: {
  value: number | null;
  onChange: (id: number) => void;
  compact?: boolean;
  /**
   * The record's current account when it belongs to someone else (shown selected, so editing
   * keeps it). Picking another chip moves the money to one of my accounts. [A-4]
   */
  foreign?: { id: number; label: string } | null;
}) {
  const accounts = usePaymentAccounts();
  const [showMore, setShowMore] = useState(false);
  const visible = useMemo(() => {
    const list = showMore ? [...accounts.quick, ...accounts.more] : accounts.quick;
    // keep a selected "More" account visible
    const selectedHidden = value !== null && !list.some((a) => a.id === value);
    return selectedHidden ? [...list, ...accounts.more.filter((a) => a.id === value)] : list;
  }, [showMore, accounts.quick, accounts.more, value]);

  if (accounts.isLoading) return <ActivityIndicator color={colors.primary} />;
  if (accounts.error) return <Text style={styles.error}>Couldn't load accounts.</Text>;

  const showForeign = foreign !== null && foreign.id === value && !visible.some((a) => a.id === value);

  return (
    <View style={styles.wrap} accessibilityRole="radiogroup">
      {showForeign && (
        <View
          style={[styles.chip, compact && styles.compact, styles.selected, styles.foreign]}
          accessible
          accessibilityRole="radio"
          accessibilityState={{ checked: true }}
          accessibilityLabel={`${foreign.label}, someone else's account. Pick one of yours to change it.`}
        >
          <Text style={[styles.text, styles.textSelected]} numberOfLines={1}>
            {foreign.label}
          </Text>
        </View>
      )}
      {visible.map((a) => {
        const selected = a.id === value;
        return (
          <Pressable
            key={a.id}
            onPress={() => onChange(a.id)}
            style={[styles.chip, compact && styles.compact, selected && styles.selected]}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
          >
            <Text style={[styles.text, selected && styles.textSelected]} numberOfLines={1}>
              {a.label}
            </Text>
          </Pressable>
        );
      })}
      {!showMore && accounts.more.length > 0 && (
        <Pressable onPress={() => setShowMore(true)} style={[styles.chip, compact && styles.compact]} accessibilityRole="button">
          <Text style={styles.text}>More…</Text>
        </Pressable>
      )}
    </View>
  );
}

/** The account to preselect: Cash if there is one. */
export function useDefaultAccountId() {
  const { quick } = usePaymentAccounts();
  return quick.find((a) => a.subType === 'CASH')?.id ?? quick[0]?.id ?? null;
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 48, minWidth: 96, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#d1d5db', alignItems: 'center', justifyContent: 'center' },
  compact: { minHeight: 40, minWidth: 0, borderRadius: 20 },
  selected: { borderWidth: 2, borderColor: colors.primary, backgroundColor: '#eff6ff' },
  text: { fontSize: 14, fontWeight: '500', color: '#374151' },
  textSelected: { color: '#1d4ed8' },
  foreign: { borderStyle: 'dashed' },
  error: { color: '#b91c1c', fontSize: 13 },
});
