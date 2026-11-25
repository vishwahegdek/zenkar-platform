import React from 'react';
import { StatusBar, View, Platform, StyleSheet } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import CeoTaskManager from './src/CeoTaskManager';

// Personal task manager, split out of the Zenkar mobile project on 2026-11-25 (MOB-09).
function Main() {
  const insets = useSafeAreaInsets();
  const topPadding =
    Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight || 28) : insets.top;

  return (
    <View style={[styles.root, { paddingTop: topPadding, paddingBottom: insets.bottom }]}>
      <StatusBar barStyle="light-content" backgroundColor="#0f172a" translucent={true} />
      <CeoTaskManager />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0f172a' },
});
