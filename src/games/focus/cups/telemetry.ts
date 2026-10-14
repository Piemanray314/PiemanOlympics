import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { appendEvidence } from '../../../data/runEvidence.ts'
import type { State, Action } from './logic.ts'

export const observe: EvidenceObserver<State, Action> = (previous, next, action, c) => {
  c.evidence.answers ??= []
  if (previous.stage !== 'choose' && next.stage === 'choose') c.marks.choose = 'now' in action ? action.now : 0
  if (action.type === 'input' && previous.selected === null && next.selected !== null) appendEvidence(c, 'answers', [previous.wins + 1, Math.max(0, action.now - (c.marks.choose ?? action.now))])
}
