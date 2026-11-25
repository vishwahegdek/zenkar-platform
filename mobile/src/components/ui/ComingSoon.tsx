import { StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { colors } from '@/theme/colors';
import { ScreenContainer } from './ScreenContainer';

/** Placeholder for a module that hasn't been built yet. */
export function ComingSoon({
  icon,
  title,
  description,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  description: string;
}) {
  return (
    <ScreenContainer style={styles.container}>
      <Ionicons name={icon} size={48} color={colors.primary} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 8 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text, marginTop: 8 },
  description: { fontSize: 15, color: colors.textMuted, textAlign: 'center' },
});
