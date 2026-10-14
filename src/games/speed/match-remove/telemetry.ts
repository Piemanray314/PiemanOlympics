import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { appendEvidence } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, _action, c) => {
  c.evidence.matches ??= []
  if (next.removed > previous.removed) appendEvidence(c, 'matches', next.elapsedMs)
}
