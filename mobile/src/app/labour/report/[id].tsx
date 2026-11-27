import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { AccountPicker, useDefaultAccountId } from '@/features/accounts/AccountPicker';
import { useRecordLabourPayment, useReport, useSettle } from '@/features/labour/api';
import { DarkDialog } from '@/features/labour/DarkDialog';
import { legacy } from '@/features/labour/legacyTheme';
import { ApiError } from '@/lib/api';
import { fromYmd, ymd } from '@/lib/dates';

const r0 = (n: number) => Math.abs(n).toFixed(0);
const ddmmyyyy = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

/**
 * Labour report for one person (L-1): the web's LabourReport, same layout and colours. The current
 * period (since the last settlement), or a past settlement when opened from Settlement History.
 */
export default function LabourReportScreen() {
  const { id, settlementId } = useLocalSearchParams<{ id: string; settlementId?: string }>();
  const labourerId = Number(id);
  const sid = settlementId ? Number(settlementId) : null;
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const report = useReport(labourerId, sid);
  const settle = useSettle(labourerId);
  const pay = useRecordLabourPayment(labourerId);
  const defaultAccountId = useDefaultAccountId();
  const [date, setDate] = useState(ymd(new Date()));
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [payment, setPayment] = useState<{ amount: string; note: string; accountId: number | null }>({ amount: '', note: '', accountId: null });
  const sending = useRef(false);

  const pickDate = () =>
    DateTimePickerAndroid.open({
      value: fromYmd(date),
      mode: 'date',
      onChange: (e, d) => {
        if (e.type === 'set' && d) setDate(ymd(d));
      },
    });

  const e = report.data;

  const executeSettle = () => {
    if (sending.current) return;
    sending.current = true;
    settle.mutate(date, {
      onSuccess: () => setConfirmOpen(false),
      onError: (er) => Alert.alert('Failed to settle', er instanceof ApiError ? er.message : 'Please try again.'),
      onSettled: () => {
        sending.current = false;
      },
    });
  };

  const savePayment = () => {
    if (sending.current) return;
    const amount = Number(payment.amount);
    if (!payment.amount || !Number.isFinite(amount) || amount === 0) {
      Alert.alert('Valid amount required');
      return;
    }
    sending.current = true;
    pay.mutate(
      { amount, date, note: payment.note.trim() || undefined, accountId: payment.accountId ?? defaultAccountId },
      {
        onSuccess: () => {
          setPayOpen(false);
          setPayment({ amount: '', note: '', accountId: null });
        },
        onError: (er) => Alert.alert('Failed to record payment', er instanceof ApiError ? er.message : 'Please try again.'),
        onSettled: () => {
          sending.current = false;
        },
      },
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ConnectionBanner />
      {!e ? (
        <View style={styles.center}>
          {report.isError ? (
            <Text style={styles.muted}>{report.error instanceof ApiError ? report.error.message : 'Could not load the report.'}</Text>
          ) : report.isPending ? (
            <Text style={styles.muted}>Loading Report...</Text>
          ) : (
            <Text style={styles.muted}>Not found.</Text>
          )}
          <Pressable onPress={() => router.back()} hitSlop={8}>
            <Text style={styles.back}>← Back</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <ScrollView
            contentContainerStyle={{ paddingBottom: 96 + insets.bottom }}
            refreshControl={<RefreshControl refreshing={report.isRefetching} onRefresh={() => void report.refetch()} />}
          >
            {/* Employee info & settle bar */}
            <View style={styles.infoBar}>
              <View style={styles.between}>
                <Text style={styles.name}>{e.name}</Text>
                <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button">
                  <Text style={styles.back}>← Back</Text>
                </Pressable>
              </View>
              <Text style={styles.small}>
                Current Wage: <Text style={styles.mono}>₹{e.salary}</Text> | Last Settled:{' '}
                <Text style={[styles.mono, { color: legacy.yellow400 }]}>{e.lastSettlementDate ? ddmmyyyy(e.lastSettlementDate) : 'Never'}</Text>
              </Text>
              <View style={{ flexDirection: 'row' }}>
                <Pressable
                  onPress={() => router.push({ pathname: '/labour/settlements/[id]', params: { id: String(e.id), name: e.name } })}
                  style={styles.historyBtn}
                  accessibilityRole="button"
                >
                  <Text style={styles.historyText}>📋 View Settlements</Text>
                </Pressable>
              </View>

              {/* Settle actions: only in the current period */}
              {!sid && (
                <View style={styles.settleBar}>
                  <Pressable onPress={pickDate} style={styles.dateField} accessibilityRole="button" accessibilityLabel={`Date ${ddmmyyyy(date)}. Change`}>
                    <Text style={styles.dateText}>{ddmmyyyy(date)}</Text>
                  </Pressable>
                  <View style={{ flexDirection: 'row' }}>
                    <Pressable onPress={() => setConfirmOpen(true)} style={[styles.actionBtn, styles.closeBtn]} accessibilityRole="button">
                      <Text style={styles.actionText}>CLOSE REPORT</Text>
                    </Pressable>
                    <Pressable onPress={() => setPayOpen(true)} style={[styles.actionBtn, styles.payBtn]} accessibilityRole="button">
                      <Text style={styles.actionText}>RECORD PAYMENT</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>

            {/* Data table, edge to edge */}
            <View style={styles.thead}>
              <Text style={[styles.th, styles.cDate]}>DATE</Text>
              <Text style={[styles.th, styles.cAtt, { textAlign: 'center' }]}>ATT</Text>
              <Text style={[styles.th, styles.cPaid, { textAlign: 'right' }]}>PAID</Text>
            </View>
            {e.openingBalance !== 0 && (
              <View style={[styles.tr, { backgroundColor: 'rgba(31,41,55,0.8)' }]}>
                <View style={[styles.td, styles.cDate, styles.divider]}>
                  <Text style={[styles.obText, { color: e.openingBalance < 0 ? legacy.red400 : legacy.green400, fontStyle: 'italic' }]}>OPENING BAL</Text>
                  {e.lastSettlementDate && <Text style={styles.obDate}>{e.lastSettlementDate.slice(0, 10)}</Text>}
                </View>
                <View style={[styles.td, styles.cAtt, styles.divider]} />
                <View style={[styles.td, styles.cPaid]}>
                  <Text style={[styles.obText, { color: e.openingBalance < 0 ? legacy.red400 : legacy.green400, textAlign: 'right' }]}>
                    {e.openingBalance < 0 ? '-' : '+'}₹{r0(e.openingBalance)}
                  </Text>
                </View>
              </View>
            )}
            {e.records.length === 0 ? (
              <Text style={styles.empty}>No records found since last settlement.</Text>
            ) : (
              e.records.map((rec) => (
                <View key={rec.date} style={styles.tr}>
                  <View style={[styles.td, styles.cDate, styles.divider]}>
                    <Text style={styles.monoCell}>{rec.date}</Text>
                  </View>
                  <View style={[styles.td, styles.cAtt, styles.divider, { alignItems: 'center' }]}>
                    {rec.attendance > 0 ? (
                      <View style={styles.attPill}>
                        <Text style={styles.attText}>{rec.attendance}</Text>
                      </View>
                    ) : (
                      <Text style={styles.cellText}>-</Text>
                    )}
                  </View>
                  <View style={[styles.td, styles.cPaid, { alignItems: 'flex-end', gap: 8 }]}>
                    {rec.payments.length > 0 ? (
                      rec.payments.map((p, i) => (
                        <View key={i} style={{ alignItems: 'flex-end' }}>
                          <Text style={[styles.monoCell, { color: p.amount < 0 ? legacy.blue300 : legacy.yellow300 }]}>
                            {p.amount < 0 ? `-₹${Math.abs(p.amount)}` : `₹${p.amount}`}
                          </Text>
                          {p.accountName ? (
                            <Text style={styles.account} numberOfLines={1}>
                              {p.accountName}
                            </Text>
                          ) : null}
                        </View>
                      ))
                    ) : (
                      <Text style={styles.cellText}>-</Text>
                    )}
                  </View>
                </View>
              ))
            )}
          </ScrollView>

          {/* Totals & balance, fixed at the bottom */}
          <View style={[styles.footer, { paddingBottom: insets.bottom }]}>
            <View style={styles.footCell}>
              <Text style={styles.footLabel}>WORK</Text>
              <Text style={[styles.footValue, { color: legacy.green400 }]}>₹{e.totalSalary.toFixed(0)}</Text>
              <Text style={styles.footSub}>{e.totalDays} days</Text>
            </View>
            <View style={[styles.footCell, styles.footDivider, { backgroundColor: 'rgba(31,41,55,0.5)' }]}>
              <Text style={styles.footLabel}>PAID</Text>
              {e.openingBalance !== 0 ? (
                <>
                  <Text style={[styles.footValue, { color: legacy.yellow400 }]}>
                    {e.totalPaid - e.openingBalance < 0 ? '-' : ''}₹{r0(e.totalPaid - e.openingBalance)}
                  </Text>
                  <Text style={styles.footTiny} numberOfLines={1}>
                    (₹{e.totalPaid.toFixed(0)} {e.openingBalance < 0 ? '+' : '-'} ₹{r0(e.openingBalance)} OB)
                  </Text>
                </>
              ) : (
                <Text style={[styles.footValue, { color: legacy.yellow400 }]}>₹{e.totalPaid.toFixed(0)}</Text>
              )}
            </View>
            <View style={[styles.footCell, styles.footDivider, { backgroundColor: e.balance < 0 ? 'rgba(127,29,29,0.2)' : 'rgba(20,83,45,0.2)' }]}>
              <View style={[styles.balanceEdge, { backgroundColor: e.balance < 0 ? legacy.red500 : '#22c55e' }]} />
              <Text style={styles.footLabel}>BALANCE</Text>
              <Text style={[styles.footValue, { fontSize: 20, color: e.balance < 0 ? legacy.red400 : legacy.green400 }]}>
                {e.balance < 0 ? '-' : '+'}₹{r0(e.balance)}
              </Text>
            </View>
          </View>

          {/* Confirm settlement */}
          <DarkDialog visible={confirmOpen} onClose={() => setConfirmOpen(false)} title="Confirm Settlement">
            <View style={styles.confirmBox}>
              <Text style={styles.confirmText}>
                Settle up to <Text style={[styles.mono, { color: '#fff' }]}>{date}</Text>?
              </Text>
              <View style={styles.cfNote}>
                <Text style={{ color: legacy.blue300, fontSize: 18 }}>➥</Text>
                <Text style={[styles.confirmText, { color: legacy.blue300, flex: 1 }]}>
                  Balance will be <Text style={{ fontWeight: '700' }}>Carried Forward</Text> as Opening Balance for the next period.
                </Text>
              </View>
            </View>
            <View style={styles.dialogButtons}>
              <Pressable onPress={() => setConfirmOpen(false)} style={styles.cancelBtn} accessibilityRole="button">
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={executeSettle} disabled={settle.isPending} style={[styles.confirmBtn, { backgroundColor: legacy.blue600 }]} accessibilityRole="button">
                {settle.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmBtnText}>Confirm Close Report</Text>}
              </Pressable>
            </View>
          </DarkDialog>

          {/* Record payment */}
          <DarkDialog visible={payOpen} onClose={() => setPayOpen(false)} title="Record Payment">
            <View style={{ gap: 4 }}>
              <Text style={styles.fieldLabel}>AMOUNT (₹)</Text>
              <TextInput
                style={styles.input}
                value={payment.amount}
                onChangeText={(t) => /^-?\d*\.?\d*$/.test(t) && setPayment({ ...payment, amount: t })}
                keyboardType="numeric"
                autoFocus
                accessibilityLabel="Amount"
              />
            </View>
            <View style={{ gap: 4 }}>
              <Text style={styles.fieldLabel}>DATE</Text>
              <Pressable onPress={pickDate} style={styles.input} accessibilityRole="button" accessibilityLabel={`Date ${ddmmyyyy(date)}. Change`}>
                <Text style={{ color: '#fff', fontSize: 16 }}>{ddmmyyyy(date)}</Text>
              </Pressable>
            </View>
            <View style={{ gap: 6 }}>
              <Text style={styles.fieldLabel}>PAYMENT METHOD</Text>
              <View style={styles.pickerWrap}>
                <AccountPicker value={payment.accountId ?? defaultAccountId} onChange={(accountId) => setPayment({ ...payment, accountId })} compact />
              </View>
            </View>
            <View style={{ gap: 4 }}>
              <Text style={styles.fieldLabel}>NOTE (OPTIONAL)</Text>
              <TextInput style={styles.input} value={payment.note} onChangeText={(note) => setPayment({ ...payment, note })} accessibilityLabel="Note" />
            </View>
            <View style={styles.dialogButtons}>
              <Pressable onPress={() => setPayOpen(false)} style={styles.cancelBtn} accessibilityRole="button">
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={savePayment} disabled={pay.isPending} style={[styles.confirmBtn, { backgroundColor: legacy.green600 }]} accessibilityRole="button">
                {pay.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.confirmBtnText}>Save Payment</Text>}
              </Pressable>
            </View>
          </DarkDialog>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: legacy.gray900 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  muted: { color: legacy.gray400 },
  infoBar: { padding: 12, gap: 12, backgroundColor: legacy.gray900, borderBottomWidth: 1, borderBottomColor: legacy.gray700 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { color: '#fff', fontSize: 20, fontWeight: '700', flex: 1 },
  back: { color: legacy.gray400, fontSize: 14 },
  small: { color: legacy.gray400, fontSize: 12 },
  mono: { color: '#fff', fontFamily: 'monospace' },
  historyBtn: { backgroundColor: legacy.gray700, borderColor: legacy.gray600, borderWidth: 1, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 8 },
  historyText: { color: '#fff', fontSize: 13, fontWeight: '600' },
  settleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: legacy.gray800,
    borderColor: legacy.gray600,
    borderWidth: 1,
    borderRadius: 4,
    padding: 4,
    flexWrap: 'wrap',
  },
  dateField: { backgroundColor: legacy.gray700, borderColor: legacy.gray600, borderWidth: 1, borderRadius: 4, paddingHorizontal: 8, paddingVertical: 8 },
  dateText: { color: '#fff', fontSize: 13 },
  actionBtn: { paddingHorizontal: 10, paddingVertical: 10, justifyContent: 'center' },
  closeBtn: { backgroundColor: legacy.blue600, borderTopLeftRadius: 4, borderBottomLeftRadius: 4, borderRightWidth: 1, borderRightColor: legacy.blue900 },
  payBtn: { backgroundColor: legacy.green600, borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  actionText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  thead: { flexDirection: 'row', backgroundColor: legacy.gray700 },
  th: { color: '#e5e7eb', fontSize: 12, fontWeight: '700', padding: 8, borderBottomWidth: 1, borderBottomColor: legacy.gray600 },
  cDate: { flex: 1 },
  cAtt: { width: 72 },
  cPaid: { width: 150 },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: legacy.gray700, backgroundColor: legacy.gray800 },
  td: { padding: 8 },
  divider: { borderRightWidth: 1, borderRightColor: 'rgba(55,65,81,0.5)' },
  obText: { fontWeight: '700', fontSize: 14 },
  obDate: { color: legacy.gray300, opacity: 0.7, fontFamily: 'monospace', fontSize: 12, marginTop: 4 },
  monoCell: { color: legacy.gray300, fontFamily: 'monospace', fontSize: 14, marginTop: 4 },
  cellText: { color: legacy.gray300, fontSize: 14, marginTop: 4 },
  attPill: { backgroundColor: 'rgba(30,58,138,0.4)', borderRadius: 4, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  attText: { color: legacy.blue300, fontSize: 12, fontWeight: '700' },
  account: { color: legacy.gray400, fontSize: 10, fontWeight: '500', maxWidth: 150 },
  empty: { color: legacy.gray500, fontStyle: 'italic', textAlign: 'center', padding: 24, backgroundColor: legacy.gray800 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', backgroundColor: legacy.gray900, borderTopWidth: 1, borderTopColor: legacy.gray700 },
  footCell: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 8, overflow: 'hidden' },
  footDivider: { borderLeftWidth: 1, borderLeftColor: legacy.gray700 },
  footLabel: { color: legacy.gray500, fontSize: 10, letterSpacing: 0.5 },
  footValue: { fontSize: 18, fontWeight: '700' },
  footSub: { color: legacy.gray400, fontSize: 10 },
  footTiny: { color: legacy.gray400, fontSize: 9 },
  balanceEdge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  confirmBox: { backgroundColor: 'rgba(17,24,39,0.5)', padding: 12, borderRadius: 4, gap: 8 },
  confirmText: { color: legacy.gray300, fontSize: 14 },
  cfNote: { flexDirection: 'row', gap: 8, alignItems: 'flex-start', backgroundColor: 'rgba(30,58,138,0.2)', padding: 8, borderRadius: 4 },
  dialogButtons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 12 },
  cancelBtn: { paddingHorizontal: 16, paddingVertical: 10, justifyContent: 'center' },
  cancelText: { color: legacy.gray400, fontWeight: '700' },
  confirmBtn: { paddingHorizontal: 16, paddingVertical: 10, borderRadius: 4, minWidth: 120, alignItems: 'center', justifyContent: 'center' },
  confirmBtnText: { color: '#fff', fontWeight: '700' },
  fieldLabel: { color: legacy.gray400, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  input: { backgroundColor: legacy.gray900, color: '#fff', borderColor: legacy.gray700, borderWidth: 1, borderRadius: 4, padding: 10, fontSize: 16 },
  pickerWrap: { backgroundColor: '#fff', borderRadius: 6, padding: 8 },
});
