import type { AccountStore } from './account.ts'

export interface PhysicsReplayAuthorization { playerId: string; csrfToken: string; epoch: number }
// An opt-out/logout cannot become eligible again merely by toggling back before a clear.
export class PhysicsReplayAccess {
  private epoch = 0
  private key = ''
  private readonly account: Pick<AccountStore, 'snapshot' | 'subscribe'>
  constructor(account: Pick<AccountStore, 'snapshot' | 'subscribe'>) { this.account = account }
  connect(changed: () => void) {
    const update = () => {
      const state = this.account.snapshot()
      const next = JSON.stringify([state.player?.id, state.csrfToken, state.player?.status, state.player?.moderator, state.player?.automaticSubmissionEnabled, state.submissionsEnabled])
      if (next === this.key) return
      this.key = next
      this.epoch++
      changed()
    }
    update()
    return this.account.subscribe(update)
  }
  capture(): PhysicsReplayAuthorization | null {
    const current = this.account.snapshot()
    return current.status === 'ready' && current.player?.status === 'active' && current.player.automaticSubmissionEnabled && current.submissionsEnabled && current.csrfToken
      ? { playerId: current.player.id, csrfToken: current.csrfToken, epoch: this.epoch } : null
  }
  matches(authorization: PhysicsReplayAuthorization | null) {
    const current = this.capture()
    return !!current && !!authorization && current.playerId === authorization.playerId && current.csrfToken === authorization.csrfToken && current.epoch === authorization.epoch
  }
}
