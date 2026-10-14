import { createEvidence } from '../../../data/runEvidence.ts'
import type { EvidenceObserver } from '../../../data/runEvidence.ts'
import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { useCallback, useMemo, useRef, useState } from 'react'
import { createRunId, loadGameRecords, saveGameRecord } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import type { RunState } from './run.ts'

export function useRecordRun<S extends RunState, A, R extends RunRecord>(initial: S,
  transition: (state: S, action: A) => S, rules: RecordRules<R>, result: (state: S) => Omit<R, 'runId' | 'completedAt'>, observe?: EvidenceObserver<S, A>) {
  const integrity = useRunIntegrity()
  const online = useOnlineRun()
  const [state, setState] = useState(initial)
  const current = useRef(state)
  const [recordSnapshot, setRecordSnapshot] = useState(() => ({ rules, value: loadGameRecords(rules) }))
  // Revalidate when live reload replaces rules, as well as after a save.
  const stored = useMemo(() => recordSnapshot.rules === rules ? recordSnapshot.value : loadGameRecords(rules), [rules, recordSnapshot])
  const [saveOutcome, setSaveOutcome] = useState<SaveOutcome | null>(null)
  const runId = useRef('')
  const submitted = useRef(false)
  const evidence = useRef(createEvidence(0))
  const dispatch = useCallback((action: A) => {
    const previous = current.current
    const next = transition(previous, action)
    if (['title', 'final', 'invalid'].includes(previous.phase) && ['active', 'ready', 'preparing'].includes(next.phase)) evidence.current = createEvidence(typeof action === 'object' && action !== null && 'now' in action && typeof action.now === 'number' ? action.now : performance.now())
    observe?.(previous, next, action, evidence.current)
    if (next === previous) return next
    if ((next.phase === 'active' || next.phase === 'ready') && ['title', 'final', 'invalid'].includes(previous.phase)) {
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
      const overdue = Math.max(0, performance.now() - next.startedAt - next.elapsedMs)
      const record = { ...result(next), antiCheatVersion: 1, ...(observe ? { telemetry: structuredClone(evidence.current.evidence) } : {}), impure: integrity.impure, runId: runId.current, completedAt: new Date(Date.now() - overdue).toISOString() } as R
      setSaveOutcome(saveGameRecord(record, rules))
      online?.complete(record, rules)
      setRecordSnapshot({ rules, value: loadGameRecords(rules) })
    }
    return next
  }, [transition, rules, result, integrity, online, observe])
  return { state, current, dispatch, stored, saveOutcome }
}
