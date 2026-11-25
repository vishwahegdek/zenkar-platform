import { Link } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { useAuth } from '@/lib/auth/AuthContext';
import { API_URL } from '@/lib/config';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { colors } from '@/theme/colors';

export default function MoreScreen() {
  const auth = useAuth();
  const username = auth.status === 'signedIn' ? auth.user.username : '';

  const confirmSignOut = () =>
    Alert.alert('Sign out?', 'Saved data on this phone will be cleared.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: () => void auth.signOut() },
    ]);

  return (
    <ScreenContainer style={styles.container}>
      <View style={styles.user}>
        <Ionicons name="person-circle-outline" size={40} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <Text style={styles.username}>{username}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {API_URL.replace(/^https?:\/\//, '').replace(/\/api$/, '')}
          </Text>
        </View>
      </View>

      <Link href="/estimator" asChild>
        <Pressable style={styles.row} accessibilityRole="button">
          <Ionicons name="calculator-outline" size={22} color={colors.primary} />
          <Text style={styles.rowText}>Wood Estimator</Text>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
      </Link>

      <Pressable style={styles.row} onPress={confirmSignOut} accessibilityRole="button">
        <Ionicons name="log-out-outline" size={22} color={colors.danger} />
        <Text style={[styles.rowText, { color: colors.danger }]}>Sign out</Text>
      </Pressable>

      <Text style={styles.version}>
        Zenkar {Constants.expoConfig?.version ?? ''}
        {/* Which over-the-air update is running (none = the version installed from the APK) */}
        {Updates.updateId && !Updates.isEmbeddedLaunch ? ` · update ${Updates.updateId.slice(0, 8)}` : ''}
        {Updates.channel ? ` · ${Updates.channel}` : ''}
      </Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  user: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
  },
  username: { fontSize: 17, fontWeight: '600', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted },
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
  version: { textAlign: 'center', color: colors.textMuted, fontSize: 12, marginTop: 'auto' },
});
