import { createContext, useContext, useSyncExternalStore } from 'react'
import type { AccountStore } from '../data/account.ts'

export const AccountContext = createContext<AccountStore | null>(null)
export function useAccount() {
  const store = useContext(AccountContext)
  if (!store) throw new Error('Account provider is missing')
  return { store, account: useSyncExternalStore(store.subscribe, store.snapshot) }
}
