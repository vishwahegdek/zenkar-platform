import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { Sheet } from '@/components/ui/Sheet';
import { api, ApiError } from '@/lib/api';
import { colors } from '@/theme/colors';
import type { PickedCustomer } from './types';
import { useDebounced } from './useDebouncedSearch';

type Row = { id: number; name: string; phone?: string | null; address?: string | null; contactId?: number | null };
type Paged<T> = { data: T[] } | T[];
const rows = <T,>(r: Paged<T>) => (Array.isArray(r) ? r : r.data ?? []);

/**
 * Like the web's Smart Selector: search customers; if none match, search contacts;
 * or create a new customer (name ≥ 4 letters, optional 10-digit phone, address).
 */
export function CustomerPickerSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (c: PickedCustomer) => void;
}) {
  const [text, setText] = useState('');
  const [creating, setCreating] = useState(false);
  const query = useDebounced(text.trim());

  useEffect(() => {
    if (visible) {
      setText('');
      setCreating(false);
    }
  }, [visible]);

  const search = useQuery({
    queryKey: ['picker', 'customers', query],
    enabled: visible && query.length >= 2,
    queryFn: async ({ signal }) => {
      const customers = rows(await api.get<Paged<Row>>('/customers', { params: { query, limit: 20 }, signal }));
      if (customers.length > 0) return { customers, contacts: [] as Row[] };
      const contacts = rows(await api.get<Paged<Row>>('/contacts', { params: { query, limit: 20 }, signal })).filter((c) =>
        c.name.toLowerCase().includes(query.toLowerCase()),
      );
      return { customers: [] as Row[], contacts };
    },
    gcTime: 0,
  });

  const pick = (c: PickedCustomer) => {
    onPick(c);
    onClose();
  };

  const results = [
    ...(search.data?.customers ?? []).map((c) => ({ ...c, source: 'customer' as const })),
    ...(search.data?.contacts ?? []).map((c) => ({ ...c, source: 'contact' as const })),
  ];

  return (
    <Sheet visible={visible} onClose={onClose} title={creating ? 'New customer' : 'Customer'}>
      {creating ? (
        <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
          <NewCustomerForm initialName={text} onCreated={pick} onBack={() => setCreating(false)} />
        </ScrollView>
      ) : (
        <>
          <TextInput
            style={styles.search}
            value={text}
            onChangeText={setText}
            placeholder="Search name"
            placeholderTextColor="#9ca3af"
            autoFocus
            autoCorrect={false}
            accessibilityLabel="Search customers"
          />
          <FlatList
            style={styles.list}
            keyboardShouldPersistTaps="handled"
            data={results}
            keyExtractor={(r) => `${r.source}-${r.id}`}
            ListEmptyComponent={
              query.length < 2 ? (
                <Text style={styles.hint}>Type at least 2 letters.</Text>
              ) : search.isFetching ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
              ) : (
                <Text style={styles.hint}>No customer or contact named "{query}".</Text>
              )
            }
            renderItem={({ item }) => (
              <Pressable
                onPress={() =>
                  pick(
                    item.source === 'customer'
                      ? { id: item.id, contactId: item.contactId ?? null, name: item.name, phone: item.phone, address: item.address }
                      : { id: null, contactId: item.id, name: item.name, phone: item.phone, address: null },
                  )
                }
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                <Ionicons name={item.source === 'customer' ? 'person-outline' : 'call-outline'} size={20} color={colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{item.name}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {[item.phone, item.address].filter(Boolean).join(' · ') || (item.source === 'contact' ? 'From contacts' : '')}
                  </Text>
                </View>
              </Pressable>
            )}
          />
          <Pressable onPress={() => setCreating(true)} style={styles.create} accessibilityRole="button">
            <Ionicons name="add" size={20} color={colors.primary} />
            <Text style={styles.createText}>{text.trim() ? `Create "${text.trim()}"` : 'New customer'}</Text>
          </Pressable>
        </>
      )}
    </Sheet>
  );
}

function NewCustomerForm({
  initialName,
  onCreated,
  onBack,
}: {
  initialName: string;
  onCreated: (c: PickedCustomer) => void;
  onBack: () => void;
}) {
  const [name, setName] = useState(initialName.trim());
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const create = useMutation({
    mutationFn: () =>
      api.post<Row>('/customers', { name: name.trim(), phone: phone.trim() || undefined, address: address.trim() || undefined }),
    onSuccess: (c) => onCreated({ id: c.id, contactId: c.contactId ?? null, name: c.name, phone: c.phone, address: c.address }),
  });
  const phoneDigits = phone.replace(/\D/g, '');
  const nameOk = name.trim().length >= 4;
  const phoneOk = phoneDigits.length === 0 || phoneDigits.length === 10 || (phoneDigits.length === 12 && phoneDigits.startsWith('91'));
  const canSave = nameOk && phoneOk && !create.isPending;

  return (
    <View style={{ gap: 12 }}>
      <Field label="Name" value={name} onChange={setName} hint={!nameOk && name ? 'At least 4 letters' : undefined} autoFocus />
      <Field label="Phone (optional)" value={phone} onChange={setPhone} keyboardType="phone-pad" hint={!phoneOk ? '10-digit mobile number' : undefined} />
      <Field label="Address (optional)" value={address} onChange={setAddress} />
      {create.error && <Text style={styles.error}>{create.error instanceof ApiError ? create.error.message : 'Could not create the customer.'}</Text>}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Pressable onPress={onBack} style={styles.secondary} accessibilityRole="button">
          <Text style={styles.secondaryText}>Back</Text>
        </Pressable>
        <Pressable onPress={() => create.mutate()} disabled={!canSave} style={[styles.primary, !canSave && { opacity: 0.5 }]} accessibilityRole="button">
          {create.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>Save customer</Text>}
        </Pressable>
      </View>
    </View>
  );
}

function Field({
  label,
  value,
  onChange,
  hint,
  keyboardType,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: string;
  keyboardType?: 'phone-pad';
  autoFocus?: boolean;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} value={value} onChangeText={onChange} keyboardType={keyboardType} autoFocus={autoFocus} accessibilityLabel={label} />
      {hint && <Text style={styles.hintRed}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  search: { height: 48, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  // shrink (and scroll) when the keyboard leaves less room
  list: { flexGrow: 0, flexShrink: 1, maxHeight: 360 },
  hint: { color: colors.textMuted, fontSize: 14, paddingVertical: 16, textAlign: 'center' },
  hintRed: { color: '#b91c1c', fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  pressed: { backgroundColor: '#f3f4f6' },
  name: { fontSize: 16, fontWeight: '500', color: colors.text },
  meta: { fontSize: 13, color: colors.textMuted },
  create: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#93c5fd', backgroundColor: '#f8fbff' },
  createText: { color: colors.primary, fontSize: 15, fontWeight: '500' },
  label: { fontSize: 14, fontWeight: '500', color: '#374151' },
  input: { height: 48, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  error: { color: '#991b1b', backgroundColor: '#fef2f2', borderRadius: 10, padding: 10 },
  primary: { flex: 1, height: 50, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '500' },
  secondary: { height: 50, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: '#d1d5db', alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: '#374151', fontSize: 15, fontWeight: '500' },
});
