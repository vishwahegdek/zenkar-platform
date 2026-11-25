import { Link } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/theme/colors';

export default function MoreScreen() {
  return (
    <View style={styles.container}>
      <Link href="/estimator" asChild>
        <Pressable style={styles.row} accessibilityRole="button">
          <Ionicons name="calculator-outline" size={22} color={colors.primary} />
          <Text style={styles.rowText}>Wood Estimator</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  rowText: { flex: 1, fontSize: 16, color: colors.text, fontWeight: '500' },
});
