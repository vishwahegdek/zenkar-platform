import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '@/components/ui/Sheet';
import { colors } from '@/theme/colors';
import type { BadgeStyle } from './status';

/** Pick one of a set of statuses; the current one is ticked. */
export function OptionSheet<K extends string>({
  visible,
  onClose,
  title,
  subtitle,
  options,
  current,
  onPick,
  busy,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  options: Record<K, BadgeStyle>;
  current: K | null | undefined;
  onPick: (key: K) => void;
  busy?: boolean;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title} subtitle={subtitle}>
      <View style={styles.list} accessibilityRole="radiogroup">
        {(Object.keys(options) as K[]).map((key) => {
          const o = options[key];
          const selected = key === current;
          return (
            <Pressable
              key={key}
              disabled={busy}
              onPress={() => (selected ? onClose() : onPick(key))}
              style={({ pressed }) => [styles.row, selected && styles.rowSelected, pressed && styles.pressed]}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: busy }}
            >
              <View style={[styles.dot, { backgroundColor: o.fg }]} />
              <Text style={[styles.label, selected && { fontWeight: '700' }]}>{o.label}</Text>
              {selected && <Ionicons name="checkmark" size={22} color={colors.primary} />}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: 6 },
  row: {
    minHeight: 52,
    borderRadius: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowSelected: { borderColor: '#bfdbfe', backgroundColor: '#eff6ff' },
  pressed: { backgroundColor: '#f3f4f6' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  label: { flex: 1, fontSize: 16, color: colors.text },
});
