import { api } from './account.ts'
import type { ActivityResponse } from '../types/online.ts'

// Public activity can change after Home mounts, including a late submission commit.
export function startActivityRefresh(onResult: (result: ActivityResponse) => void, onError: () => void) {
  let disposed = false
  let pending: AbortController | null = null
  const refresh = () => {
    if (disposed || pending || document.visibilityState === 'hidden') return
    const controller = new AbortController()
    pending = controller
    void api<ActivityResponse>('/api/v1/recent-runs', { signal: controller.signal, cache: 'no-store' })
      .then(data => { if (!disposed) onResult(data) })
      .catch(() => { if (!disposed) onError() })
      .finally(() => { if (pending === controller) pending = null })
  }
  refresh()
  const interval = window.setInterval(refresh, 15000)
  document.addEventListener('visibilitychange', refresh)
  window.addEventListener('focus', refresh)
  window.addEventListener('pageshow', refresh)
  return () => {
    disposed = true
    pending?.abort()
    window.clearInterval(interval)
    document.removeEventListener('visibilitychange', refresh)
    window.removeEventListener('focus', refresh)
    window.removeEventListener('pageshow', refresh)
  }
}
