import { useQuery } from '@tanstack/react-query'
import type { Bootstrap, SessionUser } from '@shared/types'
import { api } from './api'

export const keys = {
  auth: ['auth'] as const,
  bootstrap: ['bootstrap'] as const,
  active: ['jobs', 'active'] as const,
  jobs: (day: string, worker?: string | null) => ['jobs', 'day', day, worker ?? null] as const,
  job: (id: string) => ['jobs', 'one', id] as const,
  dashboard: (day: string) => ['dashboard', day] as const,
  me: (user?: string) => ['me', user ?? 'self'] as const,
  myPayments: (user?: string) => ['me', 'payments', user ?? 'self'] as const,
  balances: ['balances'] as const,
  payouts: ['payouts'] as const,
  advances: ['advances'] as const,
  expenses: (from: string, to: string) => ['expenses', from, to] as const,
  report: (from: string, to: string) => ['report', from, to] as const,
  workers: ['workers'] as const,
  services: ['services'] as const,
  customers: (q: string, due: boolean) => ['customers', q, due] as const,
  customer: (id: string) => ['customer', id] as const,
  supplies: ['supplies'] as const,
  movements: (supply?: string) => ['movements', supply ?? 'all'] as const,
  activity: ['activity'] as const,
  storage: ['storage'] as const,
}

export const useAuth = () => useQuery({ queryKey: keys.auth, queryFn: () => api<{ user: SessionUser | null; setupNeeded: boolean }>('auth/status'), staleTime: Infinity })

export const useBootstrap = () => useQuery({ queryKey: keys.bootstrap, queryFn: () => api<Bootstrap>('app/bootstrap'), staleTime: 5 * 60_000 })

/** The signed-in user (only call under the signed-in shell). */
export function useMe() {
  const auth = useAuth()
  return auth.data!.user!
}
