import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { AuthProvider, useAuth } from '@/lib/auth/AuthContext';
import { PERSIST_MAX_AGE, queryClient, queryPersister } from '@/lib/queryClient';
import { colors } from '@/theme/colors';

function RootNavigator() {
  const auth = useAuth();

  // Reading the saved session from secure storage takes a moment on cold start
  if (auth.status === 'loading') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const signedIn = auth.status === 'signedIn';
  return (
    <Stack
      screenOptions={{
        headerTintColor: colors.text,
        headerStyle: { backgroundColor: colors.surface },
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      {/* Everything except login needs a signed-in user; the router redirects when this flips */}
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        {/* The estimator draws its own (dark) header */}
        <Stack.Screen name="estimator" options={{ headerShown: false }} />
        <Stack.Screen name="orders/[id]" options={{ title: 'Order' }} />
        <Stack.Screen name="orders/new" options={{ title: 'New order' }} />
        <Stack.Screen name="orders/dues" options={{ title: 'Who owes me' }} />
        <Stack.Screen name="orders/edit/[id]" options={{ title: 'Edit order' }} />
        <Stack.Screen name="orders/payments/[id]" options={{ title: 'Payments' }} />
        <Stack.Screen name="quick-sale" options={{ title: 'Quick Sale' }} />
        <Stack.Screen name="estimate" options={{ title: 'Estimate' }} />
        <Stack.Screen name="expenses/new" options={{ title: 'New expense' }} />
        <Stack.Screen name="expenses/[id]" options={{ title: 'Edit expense' }} />
        <Stack.Screen name="expenses/categories" options={{ title: 'Categories' }} />
        <Stack.Screen name="labour/report/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="labour/settlements/[id]" options={{ headerShown: false }} />
        <Stack.Screen name="labour/manage" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{ persister: queryPersister, maxAge: PERSIST_MAX_AGE }}
    >
      <AuthProvider>
        <StatusBar style="dark" />
        <RootNavigator />
      </AuthProvider>
    </PersistQueryClientProvider>
  );
}
