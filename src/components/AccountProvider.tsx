import { useEffect, useState, type ReactNode } from 'react'
import { AccountStore } from '../data/account.ts'
import { AccountContext } from './accountContext.ts'

export function AccountProvider({ children }: { children: ReactNode }) {
  const [store] = useState(() => new AccountStore())
  useEffect(() => {
    const controller = new AbortController()
    void store.refresh(controller.signal)
    const refresh = () => { if (!document.hidden) void store.refresh(controller.signal) }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [store])
  return <AccountContext.Provider value={store}>{children}</AccountContext.Provider>
}
