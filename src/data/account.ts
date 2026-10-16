import type { AccountState } from '../types/online.ts'
import { tabAuthentication } from './tabAuthentication.ts'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
export async function api<T>(path: string, options: RequestInit = {}, timeoutMs = 10000): Promise<T> {
  const controller = new AbortController()
  const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const clearTimer = () => clearTimeout(timer)
  signal.addEventListener('abort', clearTimer, { once: true })
  try {
    signal.throwIfAborted()
    const headers = new Headers(options.headers)
    const proof = tabAuthentication.read()
    if (proof && path.startsWith('/') && !path.startsWith('//')) headers.set('X-Reauthentication-Token', proof)
    const response = await fetch(path, { credentials: 'same-origin', ...options, headers, signal })
    signal.throwIfAborted()
    let data: unknown
    try { data = await response.json() } catch {
      signal.throwIfAborted()
      throw new ApiError(503, 'Online services are unavailable.')
    }
    signal.throwIfAborted()
    if (!response.ok) throw new ApiError(response.status, (data as { error?: string }).error ?? 'Online request failed.')
    return data as T
  } catch (error) {
    if (controller.signal.aborted && !options.signal?.aborted) throw new ApiError(503, 'Online services are unavailable.')
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', clearTimer)
  }
}
const empty = (): AccountState => ({ status: 'loading', player: null, csrfToken: null, identities: [], submissionsEnabled: false, discordConfigured: false })
export class AccountStore {
  private state = empty()
  private listeners = new Set<() => void>()
  private operation = 0
  private refreshController: AbortController | null = null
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
    this.refreshController?.abort()
    const controller = new AbortController()
    this.refreshController = controller
    const requestSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
    try {
      const value = await api<Omit<AccountState, 'status'>>('/api/v1/me', { signal: requestSignal })
      if (!requestSignal.aborted && operation === this.operation) {
        if (!value.player) tabAuthentication.clear()
        this.publish({ ...value, status: 'ready' })
      }
    } catch {
      if (!requestSignal.aborted && operation === this.operation) this.publish({ ...empty(), status: 'unavailable' })
    } finally { if (this.refreshController === controller) this.refreshController = null }
  }
  async write<T>(path: string, method: string, value: unknown, signal?: AbortSignal) {
    return api<T>(path, { method, signal, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': this.state.csrfToken ?? '' }, body: JSON.stringify(value) })
  }
  async login(purpose = 'login', signal?: AbortSignal) {
    const result = await this.write<{ url: string }>('/auth/discord/start', 'POST', { purpose }, signal)
    if (signal?.aborted) return
    window.location.assign(result.url)
  }
  private cancelRefresh() {
    this.operation++
    this.refreshController?.abort()
  }
  async logout(signal?: AbortSignal) {
    tabAuthentication.clear()
    // Immediately clear local online eligibility and abort queued submissions.
    const promise = this.write('/api/v1/logout', 'POST', {}, signal)
    this.cancelRefresh()
    this.publish({ ...empty(), status: 'ready' })
    try { await promise }
    finally { await this.refresh(signal) }
  }
  async setAutomatic(enabled: boolean, signal?: AbortSignal) {
    const current = this.state
    this.cancelRefresh()
    if (!enabled && current.player) this.publish({ ...current, player: { ...current.player, automaticSubmissionEnabled: false } })
    try { await this.write('/api/v1/me/settings', 'PATCH', { automaticSubmissionEnabled: enabled }, signal) }
    finally { await this.refresh(signal) }
  }
}
