import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { useDaily, usePunchDay } from '@/features/labour/api';
import { buildLayout, GROUP_ORDER, GROUP_TITLES, mergeLayout, type DayLayout } from '@/features/labour/groups';
import { legacy } from '@/features/labour/legacyTheme';
import { isSettled, type DailyRow, type PunchRow } from '@/features/labour/types';
import { useAutoSaveDay, type RowStatus } from '@/features/labour/useAutoSaveDay';
import { ApiError } from '@/lib/api';
import { fromYmd, ymd } from '@/lib/dates';

const punchTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
const showDate = (day: string) => {
  const [y, m, d] = day.split('-');
  return `${d}/${m}/${y}`;
};

/**
 * Labour Entry (L-1): the web's screen, same layout and colours (Name · Att. · Cash, date on top),
 * with two changes the owner asked for: everything saves by itself (no SAVE UPDATES button), and
 * people are grouped (Sawmill; Factory floor split into Present and Absent).
 */
export default function LabourScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const today = ymd(new Date());
  const [day, setDay] = useState(today);

  const changeDay = (days: number) => {
    const d = fromYmd(day);
    d.setDate(d.getDate() + days);
    const next = ymd(d);
    if (next > today) return; // no future dates, like the web
    setDay(next);
  };
  const pickDay = () =>
    DateTimePickerAndroid.open({
      value: fromYmd(day),
      mode: 'date',
      maximumDate: new Date(),
      onChange: (e, d) => {
        if (e.type === 'set' && d) setDay(ymd(d));
      },
    });

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.headerBar}>
        <Text style={styles.title} accessibilityRole="header">
          Labour Entry
        </Text>
        <Pressable onPress={() => router.push('/labour/manage')} style={styles.manageBtn} accessibilityRole="button">
          <Text style={styles.manageText}>⚙️ Manage</Text>
        </Pressable>
      </View>
      <ConnectionBanner />

      <View style={styles.dateBar}>
        <Pressable onPress={() => changeDay(-1)} style={styles.stepBtn} accessibilityRole="button" accessibilityLabel="Previous day">
          <Text style={styles.stepText}>&lt;</Text>
        </Pressable>
        <Pressable onPress={pickDay} style={styles.dateBox} accessibilityRole="button" accessibilityLabel={`Date ${showDate(day)}. Change`}>
          <Text style={styles.dateText}>{showDate(day)}</Text>
        </Pressable>
        <Pressable
          onPress={() => changeDay(1)}
          disabled={day >= today}
          style={[styles.stepBtn, day >= today && styles.stepDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Next day"
          accessibilityState={{ disabled: day >= today }}
        >
          <Text style={[styles.stepText, day >= today && { color: legacy.gray500 }]}>&gt;</Text>
        </Pressable>
      </View>

      {/* One table per day: a new day starts clean, and anything still typing is saved first */}
      <DayTable key={day} day={day} />
    </View>
  );
}

function DayTable({ day }: { day: string }) {
  const router = useRouter();
  const keyboard = useKeyboardHeight();
  const daily = useDaily(day);
  const punches = usePunchDay(day);
  const rows = daily.data && !daily.isPlaceholderData ? daily.data : undefined;
  const auto = useAutoSaveDay(day, rows);
  const [layout, setLayout] = useState<DayLayout | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const punchById = useMemo(() => {
    const m = new Map<number, PunchRow>();
    for (const r of punches.data?.rows ?? []) if (r.labourer) m.set(r.labourer.id, r);
    return m;
  }, [punches.data]);

  // Groups are worked out once (when the day and its punches have loaded) and then kept, so a row
  // never jumps from Absent to Present under someone's finger. Pull down to regroup.
  const punchesSettled = !punches.isPending;
  useEffect(() => {
    if (!rows || !punchesSettled) return;
    const punched = new Set(punchById.keys());
    setLayout((prev) => (prev ? mergeLayout(prev, rows, punched) : buildLayout(rows, punched)));
  }, [rows, punchesSettled, punchById]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const [d, p] = await Promise.all([daily.refetch(), punches.refetch()]);
    if (d.data) setLayout(buildLayout(d.data, new Set((p.data?.rows ?? []).flatMap((r) => (r.labourer ? [r.labourer.id] : [])))));
    setRefreshing(false);
  }, [daily, punches]);

  if (!rows || !layout) {
    return (
      <View style={styles.center}>
        {daily.isError ? (
          <>
            <Text style={styles.centerText}>{daily.error instanceof ApiError ? daily.error.message : 'Could not load the day.'}</Text>
            <Pressable onPress={() => void daily.refetch()} style={styles.retryBtn} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color="#fff" />
        )}
      </View>
    );
  }

  const byId = new Map(rows.map((r) => [r.id, r]));
  const openReport = (r: DailyRow) => router.push({ pathname: '/labour/report/[id]', params: { id: String(r.id) } });

  return (
    <>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 72 + keyboard }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <View style={styles.tableHeader}>
          <Text style={[styles.th, styles.colName]}>Name</Text>
          <Text style={[styles.th, styles.colAtt]}>Att.</Text>
          <Text style={[styles.th, styles.colCash]}>Cash</Text>
        </View>
        {GROUP_ORDER.map((g) => {
          const ids = layout[g].filter((id) => byId.has(id));
          if (ids.length === 0) return null;
          return (
            <View key={g}>
              <View style={styles.groupRow} accessibilityRole="header">
                <Text style={styles.groupText}>
                  {GROUP_TITLES[g]} · {ids.length}
                </Text>
              </View>
              {ids.map((id) => {
                const r = byId.get(id)!;
                return (
                  <EntryRow
                    key={id}
                    row={r}
                    day={day}
                    punch={punchById.get(id)}
                    values={auto.valueOf(r)}
                    status={auto.status[id]}
                    onOpen={() => openReport(r)}
                    onAttendance={(a) => auto.setAttendance(r, a)}
                    onCash={(t) => auto.setCash(r, t)}
                    onCashDone={() => auto.flushCash(r)}
                    onRetry={() => auto.retry(r)}
                  />
                );
              })}
            </View>
          );
        })}
      </ScrollView>

      {/* Where SAVE UPDATES used to be: says whether everything is saved */}
      <SaveStrip pending={auto.pending} failed={auto.failed.length} onRetry={() => auto.failed.forEach((id) => byId.has(id) && auto.retry(byId.get(id)!))} />
    </>
  );
}

function EntryRow({
  row,
  day,
  punch,
  values,
  status,
  onOpen,
  onAttendance,
  onCash,
  onCashDone,
  onRetry,
}: {
  row: DailyRow;
  day: string;
  punch: PunchRow | undefined;
  values: { attendance: number; amountText: string };
  status: RowStatus | undefined;
  onOpen: () => void;
  onAttendance: (a: number) => void;
  onCash: (t: string) => void;
  onCashDone: () => void;
  onRetry: () => void;
}) {
  const settled = isSettled(row, day) || status === 'settled';
  const toggle = (a: number) => onAttendance(values.attendance === a ? 0 : a);
  return (
    <View style={[styles.row, settled && styles.rowSettled]}>
      <View style={[styles.td, styles.colName]}>
        <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={`${row.name}. Open report`} hitSlop={6}>
          <Text style={styles.name}>{row.name}</Text>
        </Pressable>
        {punch?.firstIn && (
          <Text style={styles.punch} accessibilityLabel="Fingerprint punches">
            👆 {punchTime(punch.firstIn)}
            {punch.lastOut ? ` – ${punchTime(punch.lastOut)}` : ' (no out)'}
            {punch.hours != null ? ` · ${punch.hours.toFixed(1)}h` : ''}
          </Text>
        )}
      </View>

      <View style={[styles.td, styles.colAtt]}>
        <View style={styles.checks}>
          <CheckBox label="½" checked={values.attendance === 0.5} disabled={settled} onPress={() => toggle(0.5)} name={row.name} />
          <CheckBox label="1" checked={values.attendance === 1} disabled={settled} onPress={() => toggle(1)} name={row.name} />
        </View>
        {settled && <Text style={styles.settled}>Settled</Text>}
        {!settled && row.attendanceSource === 'device' && values.attendance > 0 && status === undefined && (
          <Text style={styles.punch}>👆 from fingerprint</Text>
        )}
      </View>

      <View style={[styles.td, styles.colCash]}>
        <TextInput
          style={styles.cash}
          value={values.amountText}
          onChangeText={(t) => onCash(t.replace(/[^0-9.-]/g, ''))}
          onEndEditing={onCashDone}
          editable={!settled}
          keyboardType="numeric"
          placeholder="0"
          placeholderTextColor="#6b7280"
          accessibilityLabel={`Cash for ${row.name}`}
        />
        <SaveMark status={status} onRetry={onRetry} />
      </View>
    </View>
  );
}

function CheckBox({ label, checked, disabled, onPress, name }: { label: string; checked: boolean; disabled: boolean; onPress: () => void; name: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={styles.checkLabel}
      hitSlop={8}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={`${name}, ${label === '½' ? 'half day' : 'full day'}`}
    >
      <View style={[styles.box, checked && styles.boxChecked]}>{checked && <Ionicons name="checkmark" size={16} color="#fff" />}</View>
      <Text style={styles.checkText}>{label}</Text>
    </Pressable>
  );
}

function SaveMark({ status, onRetry }: { status: RowStatus | undefined; onRetry: () => void }) {
  if (status === 'saving') return <Text style={styles.mark}>saving…</Text>;
  if (status === 'saved') return <Text style={[styles.mark, { color: '#86efac' }]}>✓ saved</Text>;
  if (status === 'error')
    return (
      <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel="Not saved. Tap to try again" hitSlop={8}>
        <Text style={[styles.mark, { color: '#fca5a5' }]}>⚠ not saved · retry</Text>
      </Pressable>
    );
  if (status === 'settled') return <Text style={[styles.mark, { color: '#fca5a5' }]}>not saved: settled</Text>;
  return null;
}

function SaveStrip({ pending, failed, onRetry }: { pending: number; failed: number; onRetry: () => void }) {
  if (failed > 0)
    return (
      <Pressable onPress={onRetry} style={[styles.strip, { backgroundColor: '#b91c1c' }]} accessibilityRole="button">
        <Text style={styles.stripText}>⚠ {failed === 1 ? '1 entry' : `${failed} entries`} not saved · tap to try again</Text>
      </Pressable>
    );
  return (
    <View style={styles.strip} accessibilityLiveRegion="polite">
      <Text style={styles.stripText}>{pending > 0 ? 'Saving…' : '✓ All changes saved'}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: legacy.bg },
  headerBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: legacy.headerBar,
    borderBottomWidth: 1,
    borderBottomColor: legacy.headerBorder,
  },
  title: { color: '#fff', fontSize: 24, fontWeight: '700' },
  manageBtn: { backgroundColor: legacy.manageBtn, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6 },
  manageText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  dateBar: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16, padding: 8, marginBottom: 16, backgroundColor: legacy.dateBar },
  stepBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: legacy.stepBtn, alignItems: 'center', justifyContent: 'center' },
  stepDisabled: { backgroundColor: 'transparent' },
  stepText: { color: '#fff', fontSize: 20, fontWeight: '700' },
  dateBox: { backgroundColor: legacy.inputBg, borderRadius: 4, paddingHorizontal: 14, paddingVertical: 8 },
  dateText: { color: '#000', fontSize: 18, fontWeight: '700' },
  tableHeader: { flexDirection: 'row', backgroundColor: legacy.tableHeaderBg },
  th: { color: '#fff', fontWeight: '700', fontSize: 16, textAlign: 'center', padding: 10 },
  colName: { flex: 1 },
  colAtt: { width: 112 },
  colCash: { width: 108 },
  groupRow: { backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 12, paddingVertical: 8 },
  groupText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  row: { flexDirection: 'row', backgroundColor: legacy.cellBg },
  rowSettled: { opacity: 0.5, backgroundColor: legacy.settledBg },
  td: { borderWidth: StyleSheet.hairlineWidth * 2, borderColor: legacy.cellBorder, padding: 10, justifyContent: 'center', alignItems: 'center' },
  name: { color: legacy.nameLink, fontWeight: '700', fontSize: 16, textDecorationLine: 'underline', textAlign: 'center' },
  punch: { color: '#fff', opacity: 0.85, fontSize: 12, marginTop: 4, textAlign: 'center' },
  checks: { flexDirection: 'row', gap: 10, justifyContent: 'center' },
  checkLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  box: { width: 24, height: 24, borderRadius: 4, borderWidth: 2, borderColor: '#d1d5db', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  boxChecked: { backgroundColor: legacy.check, borderColor: legacy.check },
  checkText: { color: '#fff', fontSize: 15 },
  settled: { color: legacy.settledText, fontSize: 12, fontWeight: '700', marginTop: 4 },
  cash: { width: 84, backgroundColor: legacy.inputBg, color: '#000', fontWeight: '700', fontSize: 16, paddingHorizontal: 8, paddingVertical: 8, textAlign: 'left' },
  mark: { color: '#e5e7eb', fontSize: 11, marginTop: 4 },
  strip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 48,
    backgroundColor: legacy.tableHeaderBg,
    alignItems: 'center',
    justifyContent: 'center',
    borderTopWidth: 1,
    borderTopColor: '#4ade80',
  },
  stripText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  centerText: { color: '#fff', textAlign: 'center' },
  retryBtn: { backgroundColor: legacy.stepBtn, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  retryText: { color: '#fff', fontWeight: '600' },
});
