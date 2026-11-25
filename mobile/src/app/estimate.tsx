import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ScreenContainer } from '@/components/ui/ScreenContainer';
import { Sheet } from '@/components/ui/Sheet';
import { useSavedEstimates, useWoodTypes } from '@/features/estimates/api';
import { ENGINE_VERSION, estimate, estimateBadge, newDoorFrame, newGeneric } from '@/features/estimates/engine';
import { DoorFrameEstimate } from '@/features/estimates/doorFrame';
import { CarvingSection, LabourSection, PiecesSection } from '@/features/estimates/sections';
import { endEstimateSession, getEstimateSession } from '@/features/estimates/session';
import type { EstimateData, SavedEstimate, Template } from '@/features/estimates/types';
import { CostRow, Section, Segmented, s as ui } from '@/features/estimates/ui';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { ApiError } from '@/lib/api';
import { formatINR } from '@/lib/format';
import { colors } from '@/theme/colors';

const templateOf = (d: EstimateData | null | undefined): Template => (d?.activeTemplate === 'door_frame' ? 'door_frame' : 'custom');
const fresh = (t: Template, woodId: string) => (t === 'door_frame' ? newDoorFrame(woodId) : newGeneric(woodId));

/**
 * Estimate for one order line: Door Frame (the web's Detailed Estimate layout) or the generic estimator (wood pieces, carving,
 * labour & consumables), priced by the shared engine with the server's wood prices. Opened via
 * openEstimate() from an order line; "Use for this item" hands the result back.
 */
export default function EstimateScreen() {
  const { session: sessionId } = useLocalSearchParams<{ session: string }>();
  const [session] = useState(() => getEstimateSession(sessionId));
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight();
  const woods = useWoodTypes();
  const [pickingSaved, setPickingSaved] = useState(false);
  const saved = useSavedEstimates(pickingSaved);

  // One draft per template, so switching Door Frame ↔ Generic and back keeps what was typed
  const [drafts, setDrafts] = useState<Record<Template, EstimateData> | null>(null);
  const [active, setActive] = useState<Template>(session?.initial ? templateOf(session.initial) : (session?.template ?? 'custom'));
  const [savedEstimateId, setSavedEstimateId] = useState<number | null>(session?.savedEstimateId ?? null);
  const [quote, setQuote] = useState(() => (session?.initial?.quotedAmount ? String(Math.round(Number(session.initial.quotedAmount))) : ''));
  const [notes, setNotes] = useState(() => session?.initial?.notes ?? '');
  const [applying, setApplying] = useState(false);

  useEffect(() => () => endEstimateSession(sessionId), [sessionId]);

  // Start once the wood prices are here: the line's estimate, or a new one on the first wood
  useEffect(() => {
    if (drafts || !woods.data || !session) return;
    const firstWood = woods.data[0]?.id ?? '';
    const initial = session.initial ? { ...session.initial } : null;
    const t = initial ? templateOf(initial) : session.template;
    setDrafts({
      door_frame: t === 'door_frame' && initial ? initial : newDoorFrame(firstWood),
      custom: t === 'custom' && initial ? initial : newGeneric(firstWood),
    });
  }, [woods.data, session, drafts]);

  const data = drafts?.[active] ?? null;
  const result = useMemo(() => (data && woods.data ? estimate(data, woods.data) : null), [data, woods.data]);

  if (!session) {
    return (
      <Centered title="Estimate">
        <Text style={styles.muted}>This estimate was closed. Go back and open it again from the order.</Text>
        <Pressable onPress={() => router.back()} style={styles.retry} accessibilityRole="button">
          <Text style={styles.retryText}>Go back</Text>
        </Pressable>
      </Centered>
    );
  }
  if (!data || !result || !woods.data) {
    return (
      <Centered title={session.title}>
        {woods.isError ? (
          <>
            <Text style={styles.muted}>{woods.error instanceof ApiError ? woods.error.message : "Couldn't load wood prices."}</Text>
            <Pressable onPress={() => void woods.refetch()} style={styles.retry} accessibilityRole="button">
              <Text style={styles.retryText}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </Centered>
    );
  }

  const woodList = woods.data;
  const set = (patch: Partial<EstimateData>) => setDrafts((d) => (d ? { ...d, [active]: { ...d[active], ...patch } } : d));
  const wood = woodList.find((w) => w.id === data.selectedWoodId);
  const estimated = Math.round(result.finalCost);
  const quoteNum = Math.round(Number(quote) || 0);
  const finalQuote = quoteNum > 0 ? quoteNum : estimated;
  const blocker = !wood ? 'Choose the wood.' : result.inventoryError ? result.inventoryError : estimated <= 0 ? 'Enter the sizes to get a price.' : null;

  const loadSaved = (e: SavedEstimate) => {
    const t = templateOf(e.data);
    const d: EstimateData = { ...e.data, selectedWoodId: woodList.some((w) => w.id === e.data.selectedWoodId) ? e.data.selectedWoodId : woodList[0]?.id };
    setDrafts((prev) => (prev ? { ...prev, [t]: d } : prev));
    setActive(t);
    setSavedEstimateId(e.id);
    setQuote(e.data.quotedAmount ? String(Math.round(Number(e.data.quotedAmount))) : '');
    if (e.data.notes) setNotes(e.data.notes);
    setPickingSaved(false);
  };

  const apply = async () => {
    if (blocker || applying) return;
    const estimateData: EstimateData = {
      ...data,
      activeTemplate: active,
      finalCost: estimated,
      quotedAmount: finalQuote,
      totalVolumeCft: result.totalVolumeCft,
      notes: notes.trim() || undefined,
      version: ENGINE_VERSION,
    };
    setApplying(true);
    try {
      await session.onApply({ estimateData, savedEstimateId, quote: finalQuote });
      router.back();
    } catch (e) {
      setApplying(false);
      Alert.alert("Couldn't save the estimate", e instanceof ApiError ? e.message : 'Please try again.');
    }
  };

  const remove = () =>
    Alert.alert('Remove the estimate?', 'The item keeps its current price.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            setApplying(true);
            await session.onRemove?.();
            router.back();
          } catch (e) {
            setApplying(false);
            Alert.alert("Couldn't remove the estimate", e instanceof ApiError ? e.message : 'Please try again.');
          }
        },
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: session.title }} />
      <ScreenContainer>
        <ScrollView contentContainerStyle={[styles.content, { paddingBottom: 120 + insets.bottom + keyboard }]} keyboardShouldPersistTaps="handled">
          <Segmented
            options={[
              { key: 'door_frame', label: 'Door Frame' },
              { key: 'custom', label: 'Generic' },
            ]}
            value={active}
            onChange={(t) => {
              // Keep the wood when switching to a template that hasn't been touched yet
              if (drafts && t !== active && !drafts[t].selectedWoodId) setDrafts({ ...drafts, [t]: fresh(t, data.selectedWoodId ?? '') });
              setActive(t);
            }}
          />
          <Pressable onPress={() => setPickingSaved(true)} style={styles.savedLink} accessibilityRole="button">
            <Ionicons name="albums-outline" size={18} color={colors.primary} />
            <Text style={styles.savedLinkText}>Start from a saved estimate</Text>
          </Pressable>

          {active === 'door_frame' ? (
            <DoorFrameEstimate data={data} set={set} result={result} woods={woodList} />
          ) : (
            <>
            <Section title="Wood" right={wood ? <Text style={ui.small}>{formatINR(wood.price)} / CFT</Text> : undefined}>
              <View style={styles.woods} accessibilityRole="radiogroup">
                {woodList.map((w) => {
                  const on = w.id === data.selectedWoodId;
                  return (
                    <Pressable key={w.id} onPress={() => set({ selectedWoodId: w.id })} style={[styles.wood, on && styles.woodOn]} accessibilityRole="radio" accessibilityState={{ checked: on }}>
                      <Text style={[styles.woodName, on && styles.woodNameOn]}>{w.name}</Text>
                      <Text style={[styles.woodPrice, on && styles.woodNameOn]}>{formatINR(w.price)}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {!wood && data.selectedWoodId ? <Text style={styles.error}>This estimate's wood isn't in the price list any more. Choose one.</Text> : null}
            </Section>

            <PiecesSection data={data} set={set} />
            <CarvingSection data={data} set={set} result={result} />
            <LabourSection data={data} set={set} />

            <Section title="Cost">
              <CostRow label={`Wood · ${result.totalVolumeCft.toFixed(2)} CFT${wood ? ` × ${formatINR(wood.price)}` : ''}`} value={formatINR(Math.round(result.totalWoodCost))} />
              {result.totalCarvingCost > 0 && <CostRow label={`Carving · ${Math.round(result.totalCarvingArea)} sq in`} value={formatINR(Math.round(result.totalCarvingCost))} />}
              <CostRow label="Fitting labour" value={formatINR(Math.round(result.fittingLabour))} />
              {result.finishingLabour > 0 && <CostRow label="Finishing labour (30% of carving)" value={formatINR(Math.round(result.finishingLabour))} />}
              {result.customLumpsumTotal > 0 && <CostRow label="Other labour & consumables" value={formatINR(Math.round(result.customLumpsumTotal))} />}
              <CostRow label="Margin" value={formatINR(Math.round(result.profitMargin))} />
              <View style={styles.divider} />
              <CostRow label="Estimated cost" value={formatINR(estimated)} strong />
              {result.inventoryError ? <Text style={styles.error}>{result.inventoryError}</Text> : null}
            </Section>
            </>
          )}

          <Section title="Quote to customer">
            <View style={styles.quoteBox}>
              <Text style={styles.rupee}>₹</Text>
              <TextInput
                style={styles.quote}
                value={quote}
                onChangeText={(t) => setQuote(t.replace(/\D/g, ''))}
                keyboardType="number-pad"
                placeholder={estimated > 0 ? estimated.toLocaleString('en-IN') : '0'}
                placeholderTextColor="#9ca3af"
                accessibilityLabel="Quote to customer"
              />
            </View>
            <Text style={ui.small}>
              {quoteNum > 0 && quoteNum !== estimated
                ? `${quoteNum > estimated ? 'Above' : 'Below'} the estimate by ${formatINR(Math.abs(quoteNum - estimated))}. The item's price becomes the quote.`
                : 'Leave empty to quote the estimated cost. The item’s price becomes the quote.'}
            </Text>
            <TextInput
              style={styles.notes}
              value={notes}
              onChangeText={setNotes}
              placeholder="Estimate notes (design, finish, instructions…)"
              placeholderTextColor="#9ca3af"
              multiline
              accessibilityLabel="Estimate notes"
            />
          </Section>

          {session.initial && session.onRemove ? (
            <Pressable onPress={remove} disabled={applying} style={styles.removeBtn} accessibilityRole="button">
              <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
              <Text style={styles.removeText}>Remove estimate from this item</Text>
            </Pressable>
          ) : null}
        </ScrollView>

        <View style={[styles.bottomBar, { bottom: keyboard, paddingBottom: keyboard > 0 ? 12 : 12 + insets.bottom }]}>
          <View style={{ flex: 1 }}>
            {blocker ? (
              <Text style={styles.blocker} numberOfLines={2}>
                {blocker}
              </Text>
            ) : (
              <>
                <Text style={styles.totalLabel}>Total estimate</Text>
                <Text style={styles.total}>{formatINR(estimated)}</Text>
                {finalQuote !== estimated && <Text style={styles.muted}>Quote {formatINR(finalQuote)}</Text>}
              </>
            )}
          </View>
          <Pressable
            onPress={() => void apply()}
            disabled={!!blocker || applying}
            style={({ pressed }) => [styles.apply, (blocker || applying) && { opacity: 0.5 }, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            accessibilityState={{ disabled: !!blocker || applying, busy: applying }}
          >
            {applying ? <ActivityIndicator color="#fff" /> : <Text style={styles.applyText}>Use for this item</Text>}
          </Pressable>
        </View>
      </ScreenContainer>

      <Sheet visible={pickingSaved} onClose={() => setPickingSaved(false)} title="Saved estimates" subtitle="Start from one, then adjust.">
        <FlatList
          style={{ flexGrow: 0, flexShrink: 1, maxHeight: 420 }}
          data={saved.data ?? []}
          keyExtractor={(e) => String(e.id)}
          ListEmptyComponent={
            saved.isPending ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} /> : <Text style={styles.empty}>No saved estimates yet. They're made on the web (Custom Products).</Text>
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => loadSaved(item)} style={({ pressed }) => [styles.savedRow, pressed && { backgroundColor: '#f3f4f6' }]} accessibilityRole="button">
              <View style={{ flex: 1 }}>
                <Text style={styles.savedName}>{item.name.trim()}</Text>
                <Text style={styles.muted} numberOfLines={1}>
                  {estimateBadge(item.data)}
                </Text>
              </View>
              <Text style={styles.savedTotal}>{formatINR(Math.round(Number(item.data.quotedAmount || item.totalCost)))}</Text>
            </Pressable>
          )}
        />
      </Sheet>
    </>
  );
}

function Centered({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Stack.Screen options={{ title }} />
      <View style={styles.center}>{children}</View>
    </>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, backgroundColor: colors.background },
  muted: { fontSize: 13, color: colors.textMuted },
  retry: { paddingHorizontal: 16, height: 44, borderRadius: 10, backgroundColor: colors.primarySoft, justifyContent: 'center' },
  retryText: { color: colors.primary, fontWeight: '600' },
  content: { padding: 12, gap: 12 },
  savedLink: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 4 },
  savedLinkText: { color: colors.primary, fontSize: 14, fontWeight: '500' },
  woods: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  wood: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 12, borderWidth: 1, borderColor: '#d1d5db', justifyContent: 'center' },
  woodOn: { borderWidth: 2, borderColor: colors.primary, backgroundColor: '#eff6ff' },
  woodName: { fontSize: 14, fontWeight: '500', color: '#374151' },
  woodNameOn: { color: '#1d4ed8' },
  woodPrice: { fontSize: 12, color: colors.textMuted },
  error: { color: '#b91c1c', fontSize: 13 },
  divider: { height: 1, backgroundColor: '#f3f4f6' },
  quoteBox: { flexDirection: 'row', alignItems: 'center', height: 56, borderWidth: 2, borderColor: colors.primary, borderRadius: 12, paddingHorizontal: 14, gap: 6 },
  rupee: { fontSize: 22, color: colors.textMuted },
  quote: { flex: 1, fontSize: 24, fontWeight: '700', color: colors.text, padding: 0 },
  notes: { minHeight: 64, borderWidth: 1, borderColor: '#d1d5db', borderRadius: 10, padding: 12, fontSize: 15, color: colors.text, textAlignVertical: 'top' },
  removeBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, height: 48, borderRadius: 12, borderWidth: 1, borderColor: '#fecaca' },
  removeText: { color: colors.danger, fontSize: 15, fontWeight: '500' },
  bottomBar: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  totalLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: colors.textMuted },
  total: { fontSize: 20, fontWeight: '900', color: colors.text },
  blocker: { fontSize: 13, color: '#b91c1c' },
  apply: { height: 52, paddingHorizontal: 20, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', minWidth: 160 },
  applyText: { color: '#fff', fontSize: 16, fontWeight: '500' },
  empty: { color: colors.textMuted, fontSize: 14, textAlign: 'center', paddingVertical: 16 },
  savedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  savedName: { fontSize: 16, fontWeight: '500', color: colors.text },
  savedTotal: { fontSize: 15, fontWeight: '700', color: colors.text },
});
