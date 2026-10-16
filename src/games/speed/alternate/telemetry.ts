import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { observeClick, observePosition, observePress, releasePress, resetPresses } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.clicks ??= []
  c.evidence.positions ??= []
  c.evidence.pairsSame ??= true
  c.evidence.presses ??= []
  if (action.type === 'press-reset') { resetPresses(c); return }
  if (action.type === 'press-end') {
    releasePress(c, action.token, action.now, action.cancelled || previous.phase !== 'active' || action.now >= previous.startedAt + 10000)
    return
  }
  if (action.type !== 'input' || !['ready', 'active'].includes(previous.phase) || next.correct + next.wrong === previous.correct + previous.wrong) return
  observeClick(c, action.now)
  observePress(c, action.pressToken, action.now)
  if (action.point) observePosition(c, action.point)
}
