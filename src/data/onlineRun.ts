import type { AccountStore } from './account.ts'
import { ApiError } from './account.ts'
import type { RecordRules, RunRecord } from '../types/records.ts'
import type { SubmissionReceipt } from '../types/online.ts'
import { recordFlags } from './runFlags.ts'
import type { RunFlag } from './runFlags.ts'

interface Ticket { ticketId: string; expiresAt: number }
interface OnlineState { difficulty: string; phase: string; eligibility: string; eligible: boolean; receipt: SubmissionReceipt | null; submission: string; flags: RunFlag[] }
const preRun = new Set(['title', 'final', 'invalid'])
export class OnlineRun {
  private state: OnlineState = { difficulty: 'normal', phase: 'title', eligible: false, eligibility: 'Local only · Checking online availability.', receipt: null, submission: '', flags: [] }
  private ticket: Ticket | null = null
  private active: { ticket: Ticket; playerId: string; csrf: string } | null = null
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
  constructor(gameId: string, version: number, account: AccountStore) {
    this.gameId = gameId
    this.version = version
    this.account = account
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
    if (preRun.has(this.state.phase)) void this.prepare()
    else this.publish({ eligible: false, eligibility: 'Local only · Account or submission settings changed.' })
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
    this.ticketController?.abort()
    if (this.expiryTimer) clearTimeout(this.expiryTimer)
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.expiryTimer = null
    this.refreshTimer = null
    this.ticket = null
    const account = this.account.snapshot()
    if (account.status !== 'ready') {
      this.publish({ eligible: false, eligibility: 'Local only · Online services are unavailable.' })
      return
    }
    if (!account.player) {
      this.publish({ eligible: false, eligibility: 'Local only · Sign in to submit future runs.' })
      return
    }
    if (!account.player.automaticSubmissionEnabled) {
      this.publish({ eligible: false, eligibility: 'Local only · Automatic submission is off.' })
      return
    }
    if (account.player.status !== 'active' || !account.submissionsEnabled) {
      this.publish({ eligible: false, eligibility: 'Local only · Online submission is unavailable.' })
      return
    }
    this.publish({ eligible: false, eligibility: 'Local only · Preparing an online ticket. Play is available now.' })
    const controller = new AbortController()
    this.controllers.add(controller)
    this.ticketController = controller
    const generation = this.generation
    const difficulty = this.state.difficulty
    const timeout = setTimeout(() => controller.abort(), 8000)
    const clearTimeoutOnAbort = () => clearTimeout(timeout)
    controller.signal.addEventListener('abort', clearTimeoutOnAbort, { once: true })
    try {
      const ticket = await this.account.write<Ticket>('/api/v1/runs', 'POST', { gameId: this.gameId, difficultyId: difficulty, scoringVersion: this.version }, controller.signal)
      if (controller.signal.aborted || generation !== this.generation || difficulty !== this.state.difficulty || !preRun.has(this.state.phase)) return
      this.ticket = ticket
      this.publish({ eligible: true, eligibility: this.state.phase === 'final' ? 'Online eligible · Your next run will submit automatically.' : 'Online eligible · This run will submit automatically.' })
      this.expiryTimer = setTimeout(() => {
        this.ticket = null
        if (preRun.has(this.state.phase)) void this.prepare()
      }, Math.max(0, ticket.expiresAt - Date.now() - 1000))
    } catch {
      if (generation === this.generation && this.ticketController === controller && preRun.has(this.state.phase)) {
        this.publish({ eligible: false, eligibility: 'Local only · No online ticket. Play is available now.' })
        this.refreshTimer = setTimeout(() => { if (preRun.has(this.state.phase)) void this.prepare() }, 60000)
      }
    } finally {
      clearTimeout(timeout)
      controller.signal.removeEventListener('abort', clearTimeoutOnAbort)
      this.controllers.delete(controller)
    }
  }
  advance(previous: string, next: string, difficulty: string) {
    const changedDifficulty = difficulty !== this.state.difficulty
    if (previous === next && !changedDifficulty) return
    if (preRun.has(previous) && !preRun.has(next)) {
      this.submissionGeneration++
      const account = this.account.snapshot()
      const ticket = !changedDifficulty && this.ticket && this.ticket.expiresAt > Date.now() ? this.ticket : null
      this.active = ticket && account.player?.automaticSubmissionEnabled && account.csrfToken ? { ticket, playerId: account.player.id, csrf: account.csrfToken } : null
      this.submitted = false
      this.ticket = null
      this.ticketController?.abort()
      if (this.expiryTimer) clearTimeout(this.expiryTimer)
      if (this.refreshTimer) clearTimeout(this.refreshTimer)
      this.publish({ eligible: !!this.active, eligibility: this.active ? 'Online eligible · This run will submit automatically.' : 'Local-only run · No online submission.', receipt: null, submission: '', flags: [] })
    }
    this.publish({ phase: next, difficulty })
    if (next === 'title') this.publish({ flags: [] })
    if (preRun.has(next) && (next !== previous || changedDifficulty)) {
      if (next === 'title' && previous !== 'title') this.cancel()
      if (next !== 'final') {
        this.active = null
        this.submissionGeneration++
      }
      void this.prepare()
    }
  }
  complete<R extends RunRecord>(record: R, rules: RecordRules<R>) {
    if (this.submitted) return
    this.publish({ flags: recordFlags(record) })
    this.submitted = true
    const active = this.active
    this.active = null
    if (!active || !rules.validate(record) || record.gameId !== this.gameId) {
      this.publish({ submission: 'Online: Local-only run.' })
      return
    }
    const controller = new AbortController()
    this.controllers.add(controller)
    const generation = this.generation
    const submissionGeneration = this.submissionGeneration
    this.publish({ submission: 'Online: Submitting…' })
    const submit = async () => {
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
          await new Promise<void>(resolve => {
            const finish = () => {
              clearTimeout(timer)
              controller.signal.removeEventListener('abort', finish)
              resolve()
            }
            const timer = setTimeout(finish, 1000 * (attempt + 1))
            controller.signal.addEventListener('abort', finish, { once: true })
          })
        }
      }
    }
    void submit().finally(() => this.controllers.delete(controller))
  }
}
