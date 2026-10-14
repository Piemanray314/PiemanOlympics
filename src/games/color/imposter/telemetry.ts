import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { appendEvidence, observeClick } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'
import { difference } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.clicks ??= []
  c.evidence.boards ??= []
  if (action.type !== 'input' || next.identified === previous.identified && next.wrong === previous.wrong) return
  observeClick(c, action.now)
  if (next.cleared > previous.cleared) appendEvidence(c, 'boards', [next.elapsedMs, difference(previous.difficulty, previous.cleared)])
}
