import { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ConnectionBanner } from '@/components/ui/ConnectionBanner';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { useCreateLabourer, useDaily, useRemoveLabourer, useUpdateLabourer } from '@/features/labour/api';
import { legacy } from '@/features/labour/legacyTheme';
import type { DailyRow, WorkGroup } from '@/features/labour/types';
import { ApiError } from '@/lib/api';
import { ymd } from '@/lib/dates';

const GROUPS: { key: WorkGroup; label: string }[] = [
  { key: 'SAWMILL', label: 'Sawmill' },
  { key: 'FACTORY', label: 'Factory floor' },
];
const fail = (title: string) => (e: unknown) => Alert.alert(title, e instanceof ApiError ? e.message : 'Please try again.');

/**
 * Manage labourers: the web's LabourManage (search, + Add, one card per person with name, wage,
 * Save / remove), plus the person's group, Sawmill or Factory floor (L-1).
 */
export default function ManageLabourScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const list = useDaily(ymd(new Date()));
  const create = useCreateLabourer();
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<{ name: string; wage: string; group: WorkGroup | null }>({ name: '', wage: '', group: null });

  const people = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...(list.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)).filter((p) => p.name.toLowerCase().includes(q));
  }, [list.data, search]);

  const add = () => {
    const wage = Number(draft.wage);
    if (!draft.name.trim() || !draft.wage || !Number.isFinite(wage)) {
      Alert.alert('Name and wage are required');
      return;
    }
    create.mutate(
      { name: draft.name.trim(), defaultDailyWage: wage, workGroup: draft.group },
      {
        onSuccess: () => {
          setDraft({ name: '', wage: '', group: null });
          setAdding(false);
        },
        onError: fail('Failed to add employee'),
      },
    );
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <ConnectionBanner />
      <View style={styles.top}>
        <View style={styles.searchRow}>
          <Pressable onPress={() => router.back()} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back">
            <Ionicons name="arrow-back" size={22} color="#fff" />
          </Pressable>
          <TextInput
            style={styles.search}
            value={search}
            onChangeText={setSearch}
            placeholder="Search Employee..."
            placeholderTextColor={legacy.gray500}
            accessibilityLabel="Search employee"
          />
          <Pressable
            onPress={() => setAdding(!adding)}
            style={[styles.addBtn, adding && styles.addBtnCancel]}
            accessibilityRole="button"
          >
            <Text style={[styles.addText, adding && { color: legacy.red400 }]}>{adding ? '✕ Cancel' : '+ Add'}</Text>
          </Pressable>
        </View>

        {adding && (
          <View style={styles.addForm}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>NAME</Text>
                <TextInput style={styles.input} value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="Name" placeholderTextColor={legacy.gray500} autoFocus />
              </View>
              <View style={{ width: 112 }}>
                <Text style={styles.label}>WAGE (₹)</Text>
                <TextInput
                  style={styles.input}
                  value={draft.wage}
                  onChangeText={(t) => setDraft({ ...draft, wage: t.replace(/[^\d.]/g, '') })}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  placeholderTextColor={legacy.gray500}
                />
              </View>
            </View>
            <GroupPicker value={draft.group} onChange={(group) => setDraft({ ...draft, group })} />
            <Pressable onPress={add} disabled={create.isPending} style={styles.saveBtn} accessibilityRole="button">
              {create.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveText}>Save</Text>}
            </Pressable>
          </View>
        )}
      </View>

      {list.isPending ? (
        <Text style={styles.loading}>Loading Employees...</Text>
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 8, gap: 8, paddingBottom: 24 + insets.bottom + keyboard }}>
          {people.map((p) => (
            <EmployeeRow key={p.id} person={p} />
          ))}
          {people.length === 0 && <Text style={styles.loading}>No employees found matching "{search}"</Text>}
        </ScrollView>
      )}
    </View>
  );
}

function EmployeeRow({ person }: { person: DailyRow }) {
  const update = useUpdateLabourer();
  const remove = useRemoveLabourer();
  const [name, setName] = useState(person.name);
  const [wage, setWage] = useState(String(Number(person.defaultDailyWage) || 0));
  const dirty = name.trim() !== person.name || Number(wage) !== (Number(person.defaultDailyWage) || 0);

  const save = (group?: WorkGroup | null) =>
    update.mutate(
      { id: person.id, name: name.trim() || person.name, defaultDailyWage: Number(wage) || 0, workGroup: group === undefined ? person.workGroup : group },
      { onError: fail('Failed to update') },
    );

  const confirmRemove = () =>
    Alert.alert(`Remove ${person.name}?`, undefined, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(person.id, { onError: fail('Failed to remove') }) },
    ]);

  return (
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <TextInput style={styles.nameInput} value={name} onChangeText={setName} accessibilityLabel="Name" />
        <View style={styles.wageBox}>
          <Text style={styles.rupee}>₹</Text>
          <TextInput
            style={styles.wageInput}
            value={wage}
            onChangeText={(t) => setWage(t.replace(/[^\d.]/g, ''))}
            keyboardType="decimal-pad"
            accessibilityLabel={`Wage for ${person.name}`}
          />
        </View>
        {dirty ? (
          <Pressable onPress={() => save()} disabled={update.isPending} style={styles.rowSave} accessibilityRole="button">
            <Text style={styles.rowSaveText}>Save</Text>
          </Pressable>
        ) : (
          <Pressable onPress={confirmRemove} style={styles.trash} accessibilityRole="button" accessibilityLabel={`Remove ${person.name}`}>
            <Ionicons name="trash-outline" size={16} color={legacy.red500} />
          </Pressable>
        )}
      </View>
      {/* Group saves at once */}
      <GroupPicker value={person.workGroup} onChange={(g) => save(g)} compact />
    </View>
  );
}

function GroupPicker({ value, onChange, compact = false }: { value: WorkGroup | null; onChange: (g: WorkGroup | null) => void; compact?: boolean }) {
  return (
    <View style={styles.groups} accessibilityRole="radiogroup">
      {GROUPS.map((g) => {
        const selected = value === g.key;
        return (
          <Pressable
            key={g.key}
            onPress={() => onChange(selected ? null : g.key)}
            style={[styles.groupChip, compact && styles.groupChipCompact, selected && styles.groupChipOn]}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
          >
            <Text style={[styles.groupText, selected && styles.groupTextOn]}>{g.label}</Text>
          </Pressable>
        );
      })}
      {value === null && <Text style={styles.noGroup}>No group yet</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: legacy.gray900 },
  top: { backgroundColor: legacy.gray900, borderBottomWidth: 1, borderBottomColor: legacy.gray800, padding: 8 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  search: {
    flex: 1,
    backgroundColor: legacy.gray800,
    color: '#fff',
    padding: 12,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: legacy.gray700,
    fontWeight: '700',
    fontSize: 16,
  },
  addBtn: { backgroundColor: legacy.green600, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 4 },
  addBtnCancel: { backgroundColor: 'rgba(239,68,68,0.2)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.5)' },
  addText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  addForm: { marginTop: 8, backgroundColor: legacy.gray800, borderRadius: 4, padding: 12, borderWidth: 1, borderColor: legacy.gray600, gap: 12 },
  label: { color: legacy.gray500, fontSize: 10, fontWeight: '700', marginBottom: 4 },
  input: { backgroundColor: legacy.gray700, color: '#fff', borderRadius: 4, borderWidth: 1, borderColor: legacy.gray600, padding: 8, fontSize: 16 },
  saveBtn: { backgroundColor: legacy.green600, borderRadius: 4, paddingVertical: 10, alignItems: 'center' },
  saveText: { color: '#fff', fontWeight: '700' },
  loading: { color: legacy.gray400, textAlign: 'center', marginTop: 40 },
  card: { backgroundColor: legacy.gray800, borderRadius: 4, borderWidth: 1, borderColor: legacy.gray700, padding: 8, gap: 8 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameInput: { flex: 1, color: '#fff', fontWeight: '700', fontSize: 16, padding: 4 },
  wageBox: { width: 84, flexDirection: 'row', alignItems: 'center' },
  rupee: { color: legacy.gray500, fontSize: 12 },
  wageInput: { flex: 1, color: legacy.green400, fontFamily: 'monospace', fontSize: 16, textAlign: 'right', padding: 4 },
  rowSave: { backgroundColor: legacy.blue600, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 4, marginLeft: 8 },
  rowSaveText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  trash: { backgroundColor: 'rgba(239,68,68,0.1)', padding: 8, borderRadius: 4, marginLeft: 8 },
  groups: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  groupChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: legacy.gray600 },
  groupChipCompact: { paddingVertical: 5 },
  groupChipOn: { backgroundColor: legacy.green600, borderColor: legacy.green600 },
  groupText: { color: legacy.gray300, fontSize: 13 },
  groupTextOn: { color: '#fff', fontWeight: '700' },
  noGroup: { color: legacy.yellow400, fontSize: 12 },
});
