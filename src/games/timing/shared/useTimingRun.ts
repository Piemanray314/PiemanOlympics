import { createEvidence } from '../../../data/runEvidence.ts'
import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { useCallback, useMemo, useRef, useState } from 'react'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { createRunId, loadGameRecords, saveGameRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import type { TimingState } from './common.ts'

export function useTimingRun<S extends TimingState, A, R extends RunRecord>(initial: S,
  transition: (state: S, action: A) => S, rules: RecordRules<R>, result: (state: S) => Omit<R, 'runId' | 'completedAt'>, observe?: EvidenceObserver<S, A>) {
  const integrity = useRunIntegrity()
  const online = useOnlineRun()
  const [state, setState] = useState(initial)
  const current = useRef(state)
  const [snapshot, setSnapshot] = useState(() => ({ rules, value: loadGameRecords(rules) }))
  const stored = useMemo(() => snapshot.rules === rules ? snapshot.value : loadGameRecords(rules), [rules, snapshot])
  const [saveOutcome, setSaveOutcome] = useState<SaveOutcome | null>(null)
  const runId = useRef('')
  const submitted = useRef(false)
  const evidence = useRef(createEvidence(0))
  const dispatch = useCallback((action: A) => {
    const previous = current.current
    const next = transition(previous, action)
    if (['title', 'final', 'invalid'].includes(previous.phase) && ['active', 'ready', 'preparing'].includes(next.phase)) evidence.current = createEvidence(typeof action === 'object' && action !== null && 'now' in action && typeof action.now === 'number' ? action.now : performance.now())
    observe?.(previous, next, action, evidence.current)
    if (next === previous) return
    if (['title', 'final'].includes(previous.phase) && ['active', 'preparing'].includes(next.phase)) {
      runId.current = createRunId()
      submitted.current = false
      setSaveOutcome(null)
    }
    integrity.advance(previous.phase, next.phase)
    online?.advance(previous.phase, next.phase, next.difficulty)
    current.current = next
    setState(next)
    if (next.phase === 'final' && !submitted.current) {
      submitted.current = true
      const record = { ...result(next), antiCheatVersion: 1, ...(observe ? { telemetry: structuredClone(evidence.current.evidence) } : {}), runId: runId.current, completedAt: new Date().toISOString(), impure: integrity.impure } as R
      setSaveOutcome(saveGameRecord(record, rules))
      online?.complete(record, rules)
      setSnapshot({ rules, value: loadGameRecords(rules) })
    }
  }, [transition, rules, result, integrity, online, observe])
  return { state, current, dispatch, stored, saveOutcome }
}
