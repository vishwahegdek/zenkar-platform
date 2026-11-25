import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { useCreateCategory, useExpenseCategories } from '@/features/expenses/api';
import { categoryName } from '@/features/expenses/types';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { ApiError } from '@/lib/api';
import { colors } from '@/theme/colors';

/** The web's "Manage Categories": list + add. (No rename/delete in the API.) */
export default function CategoriesScreen() {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const categories = useExpenseCategories();
  const create = useCreateCategory();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<string | null>(null);

  const sorted = useMemo(
    () => [...(categories.data ?? [])].sort((a, b) => categoryName(a).localeCompare(categoryName(b))),
    [categories.data],
  );

  const add = () => {
    const n = name.trim();
    if (!n || create.isPending) return;
    if (sorted.some((c) => categoryName(c).toLowerCase() === n.toLowerCase())) {
      setError(`"${n}" already exists.`);
      return;
    }
    setError(null);
    create.mutate(n, {
      onSuccess: () => {
        setName('');
        setAdded(n);
      },
      onError: (e) => setError(e instanceof ApiError ? e.message : 'Could not add the category.'),
    });
  };

  return (
    <>
      <Stack.Screen options={{ title: 'Categories' }} />
      <ScreenContainer>
        <FlatList
          data={sorted}
          keyExtractor={(c) => String(c.id)}
          contentContainerStyle={[styles.list, { paddingBottom: 110 + insets.bottom + keyboard }]}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={
            <Text style={styles.heading}>
              {sorted.length} categories{added ? ` · added "${added}"` : ''}
            </Text>
          }
          renderItem={({ item, index }) => (
            <View style={[styles.row, index === 0 && styles.first, index === sorted.length - 1 && styles.last]}>
              <Text style={styles.name}>{categoryName(item)}</Text>
              {item.expenseCount !== undefined && <Text style={styles.count}>{item.expenseCount}</Text>}
            </View>
          )}
          ListEmptyComponent={
            categories.isPending ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
            ) : categories.isError ? (
              <Pressable onPress={() => void categories.refetch()} accessibilityRole="button">
                <Text style={styles.error}>Couldn't load categories. Tap to retry.</Text>
              </Pressable>
            ) : (
              <Text style={styles.muted}>No categories yet.</Text>
            )
          }
        />
        <View style={[styles.bar, { bottom: keyboard, paddingBottom: keyboard > 0 ? 12 : 12 + insets.bottom }]}>
          {error && <Text style={styles.error}>{error}</Text>}
          <View style={styles.addRow}>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={(t) => {
                setName(t);
                setError(null);
              }}
              placeholder="New category (e.g. Fuel)"
              placeholderTextColor="#9ca3af"
              autoCapitalize="words"
              returnKeyType="done"
              onSubmitEditing={add}
              accessibilityLabel="New category name"
            />
            <Pressable
              onPress={add}
              disabled={!name.trim() || create.isPending}
              style={[styles.addBtn, (!name.trim() || create.isPending) && { opacity: 0.5 }]}
              accessibilityRole="button"
            >
              {create.isPending ? <ActivityIndicator color="#fff" /> : <Text style={styles.addText}>Add</Text>}
            </Pressable>
          </View>
        </View>
      </ScreenContainer>
    </>
  );
}

const styles = StyleSheet.create({
  list: { padding: 12 },
  heading: { fontSize: 13, color: colors.textMuted, paddingHorizontal: 4, paddingBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 14, backgroundColor: colors.surface, borderColor: colors.border, borderLeftWidth: 1, borderRightWidth: 1, borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  first: { borderTopLeftRadius: 14, borderTopRightRadius: 14, borderTopColor: colors.border },
  last: { borderBottomLeftRadius: 14, borderBottomRightRadius: 14, borderBottomWidth: 1 },
  name: { flex: 1, fontSize: 15, color: colors.text },
  count: { fontSize: 13, color: colors.textMuted },
  muted: { fontSize: 14, color: colors.textMuted, textAlign: 'center', marginTop: 32 },
  error: { color: '#b91c1c', fontSize: 13 },
  bar: { position: 'absolute', left: 0, right: 0, gap: 8, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  addRow: { flexDirection: 'row', gap: 10 },
  input: { flex: 1, height: 50, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: colors.text },
  addBtn: { height: 50, paddingHorizontal: 22, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  addText: { color: '#fff', fontSize: 16, fontWeight: '500' },
});
