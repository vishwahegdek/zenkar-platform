import { Stack } from 'expo-router';
import { ComingSoon } from '@/components/ui/ComingSoon';

// Placeholder: built in step 3 (New order).
export default function NewOrderScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'New order' }} />
      <ComingSoon icon="add-circle-outline" title="New order" description="The order form is coming soon." />
    </>
  );
}
