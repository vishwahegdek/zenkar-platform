import { Stack, useLocalSearchParams } from 'expo-router';
import { ComingSoon } from '@/components/ui/ComingSoon';

// Placeholder: built in the next step (Order details + record payment).
export default function OrderDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <>
      <Stack.Screen options={{ title: `Order #${id}` }} />
      <ComingSoon icon="document-text-outline" title={`Order #${id}`} description="Order details are coming next." />
    </>
  );
}
