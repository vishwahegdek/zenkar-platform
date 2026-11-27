import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { useSettlements } from '@/features/labour/api';
import { legacy } from '@/features/labour/legacyTheme';
import { ApiError } from '@/lib/api';

const ddmmyy = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y.slice(2)}`;
};

/** Settlement History for one person: the web's LabourSettlements, same layout. Tap a row for that period's report. */
export default function SettlementsScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const q = useSettlements(Number(id));

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ConnectionBanner />
      <View style={styles.header}>
        <Text style={styles.title} accessibilityRole="header">
          Settlement History
        </Text>
        <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
          <Text style={styles.back}>← Back</Text>
        </Pressable>
      </View>

      {q.isPending ? (
        <Text style={styles.loading}>Loading settlements...</Text>
      ) : q.isError ? (
        <Text style={styles.loading}>{q.error instanceof ApiError ? q.error.message : 'Could not load settlements.'}</Text>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 24 + insets.bottom }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} />}
        >
          <View style={styles.card}>
            <View style={styles.labourer}>
              <Text style={styles.small}>
                Labourer: <Text style={styles.labourerName}>{name ?? ''}</Text>
              </Text>
            </View>
            <View style={styles.thead}>
              <Text style={[styles.th, styles.cPeriod]}>PERIOD</Text>
              <Text style={[styles.th, styles.cWork, { textAlign: 'center' }]}>WORK</Text>
              <Text style={[styles.th, styles.cNum, { textAlign: 'right' }]}>PAID</Text>
              <Text style={[styles.th, styles.cNum, { textAlign: 'right' }]}>BAL</Text>
            </View>
            {q.data.length === 0 ? (
              <Text style={styles.empty}>No settlements found for this labourer.</Text>
            ) : (
              q.data.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => router.push({ pathname: '/labour/report/[id]', params: { id: String(id), settlementId: String(s.id) } })}
                  style={({ pressed }) => [styles.tr, pressed && { backgroundColor: 'rgba(55,65,81,0.5)' }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Settlement ${ddmmyy(s.settlementDate)}. Open report`}
                >
                  <View style={[styles.td, styles.cPeriod, styles.divider]}>
                    <Text style={styles.date}>{ddmmyy(s.settlementDate)}</Text>
                    {s.isCarryForward && <Text style={styles.cf}>CF</Text>}
                  </View>
                  <View style={[styles.td, styles.cWork, styles.divider, { alignItems: 'center' }]}>
                    <Text style={styles.days}>{Number(s.totalAttendance)}d</Text>
                    <Text style={styles.wage}>@₹{Number(s.wageSnapshot)}</Text>
                    <Text style={styles.payable}>₹{Number(s.totalPayable)}</Text>
                  </View>
                  <View style={[styles.td, styles.cNum, styles.divider, { alignItems: 'flex-end' }]}>
                    <Text style={styles.paid}>₹{Number(s.totalPaid)}</Text>
                  </View>
                  <View style={[styles.td, styles.cNum, { alignItems: 'flex-end' }]}>
                    <Text style={[styles.bal, { color: Number(s.netBalance) > 0 ? legacy.red400 : legacy.gray400 }]}>₹{Number(s.netBalance)}</Text>
                  </View>
                </Pressable>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: legacy.gray900 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 12, borderBottomWidth: 1, borderBottomColor: legacy.gray700 },
  title: { color: '#fff', fontSize: 20, fontWeight: '700' },
  back: { color: legacy.gray400, fontSize: 14 },
  loading: { color: legacy.gray400, textAlign: 'center', marginTop: 16 },
  card: { backgroundColor: legacy.gray800, marginTop: 8 },
  labourer: { padding: 12, backgroundColor: legacy.gray900, borderBottomWidth: 1, borderBottomColor: legacy.gray700 },
  small: { color: legacy.gray400, fontSize: 12 },
  labourerName: { color: '#fff', fontWeight: '700', fontSize: 14 },
  thead: { flexDirection: 'row', backgroundColor: legacy.gray700 },
  th: { color: '#e5e7eb', fontSize: 10, fontWeight: '700', padding: 8 },
  cPeriod: { flex: 1 },
  cWork: { width: 96 },
  cNum: { width: 84 },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: legacy.gray700 },
  td: { padding: 8 },
  divider: { borderRightWidth: 1, borderRightColor: 'rgba(55,65,81,0.5)' },
  date: { color: legacy.gray300, fontFamily: 'monospace', fontSize: 11, marginTop: 4 },
  cf: { color: legacy.yellow500, fontSize: 10, fontWeight: '700', marginTop: 2 },
  days: { color: '#fff', fontSize: 11, fontWeight: '700', marginTop: 4 },
  wage: { color: legacy.gray500, fontSize: 9, marginTop: 2 },
  payable: { color: legacy.green400, fontFamily: 'monospace', fontSize: 11, marginTop: 4 },
  paid: { color: legacy.blue400, fontFamily: 'monospace', fontSize: 11, marginTop: 4 },
  bal: { fontFamily: 'monospace', fontSize: 11, fontWeight: '700', marginTop: 4 },
  empty: { color: legacy.gray500, fontStyle: 'italic', textAlign: 'center', padding: 24 },
});
