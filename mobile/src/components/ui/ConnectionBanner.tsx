import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useConnection } from '@/hooks/useConnection';

/** Thin banner shown only when the app can't talk to the server. */
export function ConnectionBanner() {
  const state = useConnection();
  if (state === 'online') return null;

  const offline = state === 'offline';
  return (
    <View
      style={[styles.banner, offline ? styles.offline : styles.serverDown]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <Ionicons name={offline ? 'cloud-offline-outline' : 'warning-outline'} size={16} color="#ffffff" />
      <Text style={styles.text}>
        {offline ? "You're offline. Showing saved data." : "Can't reach the Zenkar server. Showing saved data."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  offline: { backgroundColor: '#4b5563' }, // gray-600
  serverDown: { backgroundColor: '#b45309' }, // amber-700
  text: { color: '#ffffff', fontSize: 13, fontWeight: '500', flex: 1 },
});
