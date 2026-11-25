import type { ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { colors } from '@/theme/colors';

/** Bottom sheet: slides up over the screen; tap outside, the X, or Android back to close. */
export function Sheet({
  visible,
  onClose,
  title,
  subtitle,
  children,
  scrollable = false,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  /** Wrap the content in a ScrollView (forms). Leave off for sheets that hold their own list. */
  scrollable?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  // Sit right above the keyboard and never taller than the space left above it,
  // so search fields and the lists under them stay visible while typing.
  const maxHeight = Math.max(200, windowHeight - keyboard - insets.top - 24);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.flex}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <View
          style={[styles.sheet, { maxHeight, marginBottom: keyboard, paddingBottom: keyboard > 0 ? 12 : 16 + insets.bottom }]}
          accessibilityViewIsModal
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Pressable onPress={onClose} style={styles.close} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
              <Ionicons name="close" size={22} color={colors.textMuted} />
            </Pressable>
          </View>
          {subtitle ? <View style={styles.subtitle}>{typeof subtitle === 'string' ? <Text style={styles.subtitleText}>{subtitle}</Text> : subtitle}</View> : null}
          {scrollable ? (
            <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
              {children}
            </ScrollView>
          ) : (
            children
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(17,24,39,0.45)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    gap: 14,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: '#d1d5db' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  subtitle: { marginTop: -10 },
  subtitleText: { fontSize: 14, color: colors.textMuted },
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollContent: { gap: 14, paddingBottom: 4 },
});
