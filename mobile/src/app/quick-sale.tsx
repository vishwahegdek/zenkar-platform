import { Stack } from 'expo-router';
import { ComingSoon } from '@/components/ui/ComingSoon';

// Placeholder: built in step 3 (Quick Sale).
export default function QuickSaleScreen() {
  return (
    <>
      <Stack.Screen options={{ title: 'Quick Sale' }} />
      <ComingSoon icon="flash-outline" title="Quick Sale" description="Quick Sale is coming soon." />
    </>
  );
}
