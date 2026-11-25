import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

type LedgerAccount = { id: number; name: string; type: string; subType: string };
type UserSettings = {
  paymentMethods?: { quickAccessIds?: number[]; dropdownIds?: number[]; nicknames?: Record<string, string> };
};

export type PaymentAccount = { id: number; label: string; subType: string };

/**
 * Accounts a payment can go to (Cash / bank), split the same way as the web's
 * PaymentMethodSelector: the user's saved quick-access accounts and nicknames, otherwise
 * Cash + Bank first and the rest under "More".
 */
export function usePaymentAccounts() {
  const accounts = useQuery({
    queryKey: ['ledger', 'treasury-accounts'],
    queryFn: () => api.get<LedgerAccount[]>('/ledger/treasury-accounts'),
    staleTime: 10 * 60 * 1000,
  });
  const settings = useQuery({
    queryKey: ['users', 'me', 'settings'],
    queryFn: () => api.get<UserSettings>('/users/me/settings'),
    staleTime: 10 * 60 * 1000,
  });

  const prefs = settings.data?.paymentMethods;
  const all = accounts.data ?? [];
  const label = (a: LedgerAccount) => prefs?.nicknames?.[String(a.id)] || a.name;
  const toOption = (a: LedgerAccount): PaymentAccount => ({ id: a.id, label: label(a), subType: a.subType });

  let quick: LedgerAccount[];
  let more: LedgerAccount[];
  if (prefs?.quickAccessIds || prefs?.dropdownIds) {
    quick = all.filter((a) => prefs.quickAccessIds?.includes(a.id));
    more = all.filter((a) => prefs.dropdownIds?.includes(a.id));
  } else {
    quick = all.filter((a) => a.subType === 'CASH' || a.subType === 'BANK');
    more = all.filter((a) => a.subType !== 'CASH' && a.subType !== 'BANK');
  }
  // Cash first, like the web
  quick.sort((a, b) => Number(b.subType === 'CASH') - Number(a.subType === 'CASH'));

  return {
    /** The Cash account: where the server books a payment that has no account. */
    cashId: all.find((a) => a.subType === 'CASH')?.id ?? null,
    /** Name to show for any account (e.g. the one an expense was paid from), nickname first. */
    labelFor: (id: number | null | undefined) => {
      const a = id == null ? undefined : all.find((x) => x.id === id);
      return a ? label(a) : null;
    },
    quick: quick.map(toOption),
    more: more.map(toOption),
    isLoading: accounts.isPending || settings.isPending,
    error: accounts.error,
  };
}
