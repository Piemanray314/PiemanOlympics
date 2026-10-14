import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { observeClick } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.clicks ??= []
  c.evidence.center ??= [0, 0]
  c.evidence.earlyHits ??= 0
  if (action.type !== 'input' || next.attempts === previous.attempts) return
  observeClick(c, action.now)
  c.evidence.center = [next.centerHits, next.attempts]
  c.evidence.earlyHits = next.earlyHits
}
