import { Redirect } from 'expo-router';
import { useAuth } from '@/lib/auth/AuthContext';

export default function Index() {
  const auth = useAuth();
  return <Redirect href={auth.status === 'signedIn' ? '/orders' : '/login'} />;
}
