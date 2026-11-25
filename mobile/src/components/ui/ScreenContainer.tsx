import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import { colors } from '@/theme/colors';
import { ConnectionBanner } from './ConnectionBanner';

/** Standard screen body: background + offline/server-down banner under the header. */
export function ScreenContainer({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View style={styles.root}>
      <ConnectionBanner />
      <View style={[styles.body, style]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1 },
});
