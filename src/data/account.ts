import type { AccountState } from '../types/online.ts'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, { credentials: 'same-origin', ...options })
  let data: unknown
  try { data = await response.json() } catch { throw new ApiError(503, 'Online services are unavailable.') }
  if (!response.ok) throw new ApiError(response.status, (data as { error?: string }).error ?? 'Online request failed.')
  return data as T
}
const empty = (): AccountState => ({ status: 'loading', player: null, csrfToken: null, identities: [], submissionsEnabled: false, discordConfigured: false })
export class AccountStore {
  private state = empty()
  private listeners = new Set<() => void>()
  private operation = 0
  snapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(value: AccountState) {
    this.state = value
    this.listeners.forEach(listener => listener())
  }
  async refresh(signal?: AbortSignal) {
    const operation = ++this.operation
    try {
      const value = await api<Omit<AccountState, 'status'>>('/api/v1/me', { signal })
      if (!signal?.aborted && operation === this.operation) this.publish({ ...value, status: 'ready' })
    } catch {
      if (!signal?.aborted && operation === this.operation) this.publish({ ...empty(), status: 'unavailable' })
    }
  }
  async write<T>(path: string, method: string, value: unknown, signal?: AbortSignal) {
    return api<T>(path, { method, signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': this.state.csrfToken ?? '' }, body: JSON.stringify(value) })
  }
  async login(purpose = 'login') {
    const result = await this.write<{ url: string }>('/auth/discord/start', 'POST', { purpose })
    window.location.assign(result.url)
  }
  async logout() {
    // Immediately clear local online eligibility and abort queued submissions.
    const promise = this.write('/api/v1/logout', 'POST', {})
    this.publish({ ...empty(), status: 'ready' })
    try { await promise }
    finally { await this.refresh() }
  }
  async setAutomatic(enabled: boolean) {
    const current = this.state
    if (!enabled && current.player) this.publish({ ...current, player: { ...current.player, automaticSubmissionEnabled: false } })
    try { await this.write('/api/v1/me/settings', 'PATCH', { automaticSubmissionEnabled: enabled }) }
    finally { await this.refresh() }
  }
}
