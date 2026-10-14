import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { observeClick } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.clicks ??= []
  if (action.type === 'recall' && previous.stage === 'memorize' && next.stage !== 'memorize') c.evidence.recallMs = next.elapsedMs
  if (action.type === 'input' && next.attempts.length > previous.attempts.length) observeClick(c, action.now)
}
