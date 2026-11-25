import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '@/components/ui/Sheet';
import { useDebounced } from '@/features/orders/form/useDebouncedSearch';
import { api } from '@/lib/api';
import { colors } from '@/theme/colors';
import type { PickedPayee } from './types';

type Row = { id: number; name: string; phone?: string | null; contactId?: number | null };
type Paged<T> = { data: T[] } | T[];
const rows = <T,>(r: Paged<T>) => (Array.isArray(r) ? r : r.data ?? []);

/**
 * Like the web's Smart Selector for "Recipient / Payee": saved payees first; if none
 * match, phone contacts; or keep the typed name (the server creates the payee on save).
 */
export function PayeePickerSheet({
  visible,
  onClose,
  onPick,
  onRemove,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (p: PickedPayee) => void;
  /** Shown when the expense already has a payee. */
  onRemove?: () => void;
}) {
  const [text, setText] = useState('');
  const query = useDebounced(text.trim());

  useEffect(() => {
    if (visible) setText('');
  }, [visible]);

  const search = useQuery({
    queryKey: ['picker', 'payees', query],
    enabled: visible,
    queryFn: async ({ signal }) => {
      const payees = rows(await api.get<Paged<Row>>('/recipients', { params: { query }, signal }));
      if (payees.length > 0 || !query) return { payees, contacts: [] as Row[] };
      const contacts = rows(await api.get<Paged<Row>>('/contacts', { params: { query, limit: 20 }, signal })).filter((c) =>
        c.name.toLowerCase().includes(query.toLowerCase()),
      );
      return { payees: [] as Row[], contacts };
    },
    gcTime: 0,
  });

  const pick = (p: PickedPayee) => {
    onPick(p);
    onClose();
  };

  const results = [
    ...(search.data?.payees ?? []).map((r) => ({ ...r, source: 'payee' as const })),
    ...(search.data?.contacts ?? []).map((r) => ({ ...r, source: 'contact' as const })),
  ];
  const typed = text.trim();
  const exact = results.some((r) => r.name.trim().toLowerCase() === typed.toLowerCase());

  return (
    <Sheet visible={visible} onClose={onClose} title="Payee">
      <TextInput
        style={styles.search}
        value={text}
        onChangeText={setText}
        placeholder="Search or type a name"
        placeholderTextColor="#9ca3af"
        autoFocus
        autoCorrect={false}
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={() => typed && pick({ id: null, name: typed, contactId: null })}
        accessibilityLabel="Search payees"
      />
      <FlatList
        style={styles.list}
        keyboardShouldPersistTaps="handled"
        data={results}
        keyExtractor={(r) => `${r.source}-${r.id}`}
        ListEmptyComponent={
          search.isFetching ? (
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
          ) : (
            <Text style={styles.hint}>{query ? `No payee or contact named "${query}".` : 'No payees yet.'}</Text>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() =>
              pick(
                item.source === 'payee'
                  ? { id: item.id, name: item.name, contactId: item.contactId ?? null }
                  : { id: null, name: item.name, contactId: item.id },
              )
            }
            style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            accessibilityRole="button"
          >
            <Ionicons name={item.source === 'payee' ? 'person-outline' : 'call-outline'} size={20} color={colors.textMuted} />
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.meta} numberOfLines={1}>
                {item.source === 'payee' ? 'Payee' : `Contact${item.phone ? ` · ${item.phone}` : ''}`}
              </Text>
            </View>
          </Pressable>
        )}
      />
      {typed && !exact ? (
        <Pressable onPress={() => pick({ id: null, name: typed, contactId: null })} style={styles.action} accessibilityRole="button">
          <Ionicons name="add" size={20} color={colors.primary} />
          <Text style={styles.actionText} numberOfLines={1}>
            Use "{typed}" as a new payee
          </Text>
        </Pressable>
      ) : null}
      {onRemove && !typed ? (
        <Pressable
          onPress={() => {
            onRemove();
            onClose();
          }}
          style={styles.remove}
          accessibilityRole="button"
        >
          <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
          <Text style={styles.removeText}>Remove payee</Text>
        </Pressable>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { height: 48, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  list: { flexGrow: 0, flexShrink: 1, maxHeight: 360 },
  hint: { color: colors.textMuted, fontSize: 14, paddingVertical: 16, textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  pressed: { backgroundColor: '#f3f4f6' },
  name: { fontSize: 16, fontWeight: '500', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff' },
  actionText: { color: colors.primary, fontSize: 15, fontWeight: '500', flexShrink: 1 },
  remove: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#fecaca' },
  removeText: { color: colors.danger, fontSize: 15, fontWeight: '500' },
});
