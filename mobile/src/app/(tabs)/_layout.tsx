import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import { colors } from '@/theme/colors';

type IconName = ComponentProps<typeof Ionicons>['name'];

const tabIcon =
  (name: IconName) =>
  ({ color, size }: { color: ColorValue; size: number }) => (
    <Ionicons name={name} color={iconColor(color)} size={size} />
  );

// RN 0.88's ColorValue also allows null and processed (numeric) colours, which the icon
// font doesn't accept. Our tab tints are always strings (see screenOptions below).
function iconColor(color: ColorValue): string | undefined {
  return typeof color === 'string' ? color : undefined;
}

// Launch modules: Orders, Expenses, Labour (docs/ANDROID_ROADMAP.md). "More" holds everything else.
export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        headerTitleStyle: { color: colors.text },
      }}
    >
      <Tabs.Screen
        name="orders"
        // The orders screen draws its own header (search, Active/History tabs)
        options={{ title: 'Orders', headerShown: false, tabBarIcon: tabIcon('cube-outline') }}
      />
      <Tabs.Screen
        name="expenses"
        // Draws its own header (search, period switcher)
        options={{ title: 'Expenses', headerShown: false, tabBarIcon: tabIcon('receipt-outline') }}
      />
      <Tabs.Screen
        name="labour"
        // Draws the web's own Labour Entry header (L-1)
        options={{ title: 'Labour', headerShown: false, tabBarIcon: tabIcon('people-outline') }}
      />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: tabIcon('ellipsis-horizontal') }} />
    </Tabs>
  );
}
