import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { appendEvidence, observeClick } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'
import { difference } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.clicks ??= []
  c.evidence.boards ??= []
  c.evidence.center ??= [0, 0]
  if (action.type !== 'input' || next.identified === previous.identified && next.wrong === previous.wrong) return
  observeClick(c, action.now)
  const centered = action.point && Math.hypot(action.point[0] - 0.5, action.point[1] - 0.5) <= 0.1
  c.evidence.center[0] += Number(!!centered)
  c.evidence.center[1]++
  if (next.cleared > previous.cleared) appendEvidence(c, 'boards', [next.elapsedMs, difference(previous.difficulty, previous.cleared)])
}
