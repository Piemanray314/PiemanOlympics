import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { observeClick, observePosition } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.clicks ??= []
  c.evidence.positions ??= []
  if (action.type !== 'input' || previous.phase !== 'active' || next.correct + next.wrong === previous.correct + previous.wrong) return
  observeClick(c, action.now)
  if (action.point) observePosition(c, action.point)
}
