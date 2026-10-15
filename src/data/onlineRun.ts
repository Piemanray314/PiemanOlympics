import type { AccountStore } from './account.ts'
import { ApiError } from './account.ts'
import type { RecordRules, RunRecord } from '../types/records.ts'
import type { SubmissionReceipt } from '../types/online.ts'
import { recordFlags } from './runFlags.ts'
import type { RunFlag } from './runFlags.ts'
import { AUTHORIZATION_READY_MS, AUTHORIZATION_VERSION } from './rankedAuthorization.ts'
import type { RankedAuthorization } from './rankedAuthorization.ts'

interface Ticket extends RankedAuthorization { readyUntil: number }
interface OnlineState { difficulty: string; phase: string; eligibility: string; eligible: boolean; receipt: SubmissionReceipt | null; submission: string; flags: RunFlag[] }
const preRun = new Set(['title', 'final', 'invalid'])
export class OnlineRun {
  private state: OnlineState = { difficulty: 'normal', phase: 'title', eligible: false, eligibility: 'Local only · Checking online availability.', receipt: null, submission: '', flags: [] }
  private ticket: Ticket | null = null
  private active: { ticket: Ticket; playerId: string; csrf: string; claimed: Promise<boolean> } | null = null
  private listeners = new Set<() => void>()
  private controllers = new Set<AbortController>()
  private unsubscribe: (() => void) | null = null
  private accountKey = ''
  private generation = 0
  private ticketController: AbortController | null = null
  private expiryTimer: ReturnType<typeof setTimeout> | null = null
  private refreshTimer: ReturnType<typeof setTimeout> | null = null
  private submitted = false
  private submissionGeneration = 0
  readonly gameId: string
  readonly version: number
  readonly account: AccountStore
  private readonly localOnly: boolean
  constructor(gameId: string, version: number, account: AccountStore, localOnly = false) {
    this.gameId = gameId
    this.version = version
    this.account = account
    this.localOnly = localOnly
  }
  snapshot = () => this.state
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  private publish(change: Partial<OnlineState>) {
    this.state = { ...this.state, ...change }
    this.listeners.forEach(listener => listener())
  }
  connect() {
    this.unsubscribe = this.account.subscribe(() => this.changedAccount())
    this.changedAccount(true)
    return () => this.dispose()
  }
  private changedAccount(force = false) {
    const account = this.account.snapshot()
    const key = `${account.status}:${account.player?.id}:${account.csrfToken}:${account.player?.automaticSubmissionEnabled}:${account.player?.status}:${account.submissionsEnabled}`
    if (!force && key === this.accountKey) return
    this.accountKey = key
    this.cancel()
    this.active = null
    if (!preRun.has(this.state.phase)) this.publish({ eligible: false, eligibility: 'Local only · Account or submission settings changed.' })
    void this.prepare()
  }
  private cancel() {
    this.generation++
    for (const controller of this.controllers) controller.abort()
    this.controllers.clear()
    this.ticketController = null
    this.ticket = null
    if (this.expiryTimer) clearTimeout(this.expiryTimer)
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.expiryTimer = null
    this.refreshTimer = null
  }
  dispose() {
    this.unsubscribe?.()
    this.unsubscribe = null
    this.cancel()
    this.active = null
  }
  private async prepare() {
    if (this.localOnly) {
      this.publish({ eligible: false, eligibility: 'Local prototype - Inputs stay in this browser.' })
      return
    }
    if (this.ticketController || this.ticket && this.ticket.readyUntil > performance.now()) return
    if (this.expiryTimer) clearTimeout(this.expiryTimer)
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.expiryTimer = null
    this.refreshTimer = null
    this.ticket = null
    // A ready slot acquired during play belongs only to the next attempt.
    const menu = (change: Partial<OnlineState>) => { if (preRun.has(this.state.phase)) this.publish(change) }
    const account = this.account.snapshot()
    if (account.status !== 'ready') {
      menu({ eligible: false, eligibility: 'Local only · Online services are unavailable.' })
      return
    }
    if (!account.player) {
      menu({ eligible: false, eligibility: 'Local only · Sign in to submit future runs.' })
      return
    }
    if (!account.player.automaticSubmissionEnabled) {
      menu({ eligible: false, eligibility: 'Local only · Automatic submission is off.' })
      return
    }
    if (account.player.status !== 'active' || !account.submissionsEnabled) {
      menu({ eligible: false, eligibility: 'Local only · Online submission is unavailable.' })
      return
    }
    menu({ eligible: false, eligibility: 'Local only · Preparing ranked authorization. Play is available now.' })
    const controller = new AbortController()
    this.controllers.add(controller)
    this.ticketController = controller
    const generation = this.generation
    const difficulty = this.state.difficulty
    const requestedAt = performance.now()
    const timeout = setTimeout(() => controller.abort(), 8000)
    const clearTimeoutOnAbort = () => clearTimeout(timeout)
    controller.signal.addEventListener('abort', clearTimeoutOnAbort, { once: true })
    try {
      const ticket = await this.account.write<RankedAuthorization>('/api/v1/runs', 'POST', { gameId: this.gameId, difficultyId: difficulty, scoringVersion: this.version, authorizationVersion: AUTHORIZATION_VERSION, antiCheatVersion: 1 }, controller.signal)
      if (controller.signal.aborted || generation !== this.generation || difficulty !== this.state.difficulty) return
      if (ticket.antiCheatVersion !== 1 || ticket.authorizationVersion !== AUTHORIZATION_VERSION || typeof ticket.ticketId !== 'string' || !Number.isFinite(ticket.readyForMs) || !Number.isFinite(ticket.expiresAt)) throw new Error('Unsupported authorization')
      // Subtract the entire round trip conservatively. UTC/client clock skew
      // cannot extend the authorization. Renew before the claim window closes.
      const readyUntil = requestedAt + Math.min(ticket.readyForMs, AUTHORIZATION_READY_MS) - 1000
      if (readyUntil <= performance.now()) throw new Error('Expired authorization')
      this.ticket = { ...ticket, readyUntil }
      menu({ eligible: true, eligibility: this.state.phase === 'final' ? 'Online eligible · Your next run will submit automatically.' : 'Online eligible · This run will submit automatically.' })
      this.expiryTimer = setTimeout(() => {
        this.ticket = null
        void this.prepare()
      }, Math.max(0, readyUntil - performance.now()))
    } catch {
      if (generation === this.generation && this.ticketController === controller) {
        menu({ eligible: false, eligibility: 'Local only · No ranked authorization. Play is available now.' })
        this.refreshTimer = setTimeout(() => { void this.prepare() }, 60000)
      }
    } finally {
      clearTimeout(timeout)
      controller.signal.removeEventListener('abort', clearTimeoutOnAbort)
      this.controllers.delete(controller)
      if (this.ticketController === controller) this.ticketController = null
    }
  }
  private async claim(ticket: Ticket, epoch: number) {
    const controller = new AbortController()
    this.controllers.add(controller)
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const result = await this.account.write<{ ticketId: string; claimedAt: number }>('/api/v1/runs/claim', 'POST', { ticketId: ticket.ticketId }, AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]))
          if (controller.signal.aborted) return false
          if (result.ticketId !== ticket.ticketId || !Number.isFinite(result.claimedAt)) throw new ApiError(409, 'Invalid claim receipt')
          return true
        } catch (error) {
          if (controller.signal.aborted) return false
          if (attempt === 2 || error instanceof ApiError && error.status < 500) break
          await this.retryDelay(controller, attempt)
        }
      }
      if (epoch === this.submissionGeneration && !preRun.has(this.state.phase)) this.publish({ eligible: false, eligibility: 'Local-only run · Ranked authorization could not be confirmed.' })
      return false
    } finally { this.controllers.delete(controller) }
  }
  private retryDelay(controller: AbortController, attempt: number) {
    return new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer)
        controller.signal.removeEventListener('abort', finish)
        resolve()
      }
      const timer = setTimeout(finish, 1000 * (attempt + 1))
      controller.signal.addEventListener('abort', finish, { once: true })
      if (controller.signal.aborted) finish()
    })
  }
  advance(previous: string, next: string, difficulty: string) {
    const changedDifficulty = difficulty !== this.state.difficulty
    if (previous === next && !changedDifficulty) return
    if (changedDifficulty) {
      this.ticketController?.abort()
      this.ticketController = null
      this.ticket = null
      if (this.expiryTimer) clearTimeout(this.expiryTimer)
      if (this.refreshTimer) clearTimeout(this.refreshTimer)
    }
    if (preRun.has(previous) && !preRun.has(next)) {
      this.submissionGeneration++
      const account = this.account.snapshot()
      const ticket = !changedDifficulty && this.ticket && this.ticket.readyUntil > performance.now() ? this.ticket : null
      this.active = ticket && account.status === 'ready' && account.submissionsEnabled && account.player?.status === 'active' && account.player.automaticSubmissionEnabled && account.csrfToken
        ? { ticket, playerId: account.player.id, csrf: account.csrfToken, claimed: this.claim(ticket, this.submissionGeneration) } : null
      this.submitted = false
      this.ticket = null
      if (this.expiryTimer) clearTimeout(this.expiryTimer)
      if (this.refreshTimer) clearTimeout(this.refreshTimer)
      this.publish({ eligible: !!this.active, eligibility: this.active ? 'Online eligible · This run will submit automatically.' : 'Local-only run · No online submission.', receipt: null, submission: '', flags: [] })
    }
    this.publish({ phase: next, difficulty })
    if (next === 'title') this.publish({ flags: [] })
    if (preRun.has(next) && (next !== previous || changedDifficulty)) {
      if (next !== 'final') {
        this.active = null
        this.submissionGeneration++
      }
      if (this.ticket && this.ticket.readyUntil > performance.now()) this.publish({ eligible: true, eligibility: next === 'final' ? 'Online eligible · Your next run will submit automatically.' : 'Online eligible · This run will submit automatically.' })
      else this.publish({ eligible: false, eligibility: 'Local only · Preparing ranked authorization. Play is available now.' })
    }
    if (next === 'title' && previous !== 'title') {
      // Returning to a menu cancels unfinished claims/submissions, but keeps a
      // prepared next ticket. It must not revive the discarded active attempt.
      for (const controller of this.controllers) if (controller !== this.ticketController) controller.abort()
    }
    void this.prepare()
  }
  complete<R extends RunRecord>(record: R, rules: RecordRules<R>) {
    if (this.submitted) return
    record = { ...record, antiCheatVersion: 1 }
    this.publish({ flags: recordFlags(record) })
    this.submitted = true
    const active = this.active
    this.active = null
    if (!active || record.telemetry?.overflow || !rules.validate(record) || record.gameId !== this.gameId) {
      this.publish({ submission: 'Online: Local-only run.' })
      return
    }
    const controller = new AbortController()
    this.controllers.add(controller)
    const generation = this.generation
    const submissionGeneration = this.submissionGeneration
    this.publish({ submission: 'Online: Submitting…' })
    const submit = async () => {
      if (!await active.claimed) {
        if (!controller.signal.aborted && generation === this.generation && submissionGeneration === this.submissionGeneration) this.publish({ submission: 'Online: Local-only run. Ranked authorization could not be confirmed.' })
        return
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const account = this.account.snapshot()
        if (controller.signal.aborted || generation !== this.generation || account.player?.id !== active.playerId || account.csrfToken !== active.csrf || !account.player.automaticSubmissionEnabled) return
        try {
          const receipt = await this.account.write<SubmissionReceipt>('/api/v1/submissions', 'POST', { ticketId: active.ticket.ticketId, record }, AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
          if (!controller.signal.aborted && generation === this.generation && submissionGeneration === this.submissionGeneration) {
            this.publish({ receipt, submission: receipt.status === 'pending-review' ? 'Online: Pending moderation review.' : receipt.status === 'accepted' ? 'Online: Submitted.' : 'Online: Excluded from leaderboards.' })
          }
          void this.account.refresh(AbortSignal.timeout(10000))
          return
        } catch (error) {
          if (controller.signal.aborted || generation !== this.generation) return
          if (attempt === 2 || (error instanceof ApiError && error.status < 500)) {
            if (submissionGeneration === this.submissionGeneration) this.publish({ submission: 'Online: Submission failed. Your local save status is separate.' })
            return
          }
          await this.retryDelay(controller, attempt)
        }
      }
    }
    void submit().finally(() => this.controllers.delete(controller))
  }
}
