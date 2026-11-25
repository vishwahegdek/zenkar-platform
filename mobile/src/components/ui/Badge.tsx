import { StyleSheet, Text, View } from 'react-native';
import type { BadgeStyle } from '@/features/orders/status';

/** Small uppercase status pill, styled like the web's StatusBadge. */
export function Badge({ style, pill = false }: { style: BadgeStyle; pill?: boolean }) {
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: style.bg, borderColor: style.border, borderRadius: pill ? 10 : 6 },
      ]}
    >
      <Text style={[styles.text, { color: style.fg, fontWeight: pill ? '700' : '500' }]}>{style.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 3 },
  text: { fontSize: 11, letterSpacing: 0.4, textTransform: 'uppercase' },
});
