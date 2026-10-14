import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { useCallback, useRef, useState } from 'react'
import { GameLayout } from '../../../components/GameLayout'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { createRunId, loadGameRecords, personalTopTen, saveGameRecord } from '../../../data/gameRecords.ts'
import type { SaveOutcome } from '../../../types/records.ts'
import { difficultyNames, RUN_DURATION_MS } from '../shared/grid.ts'
import { SpeedBoard } from '../shared/SpeedBoard'
import { SpeedHud, SpeedMenu, SpeedResults } from '../shared/SpeedUI'
import { useSpeedTimer } from '../shared/useSpeedTimer'
import { metadata } from './metadata.ts'
import { descriptions, initialState, SCORING_VERSION, transition, unityScore, type Action } from './logic.ts'
import { recordRules, type UnityRecord } from './records.ts'

export default function Game() {
  const integrity = useRunIntegrity()
  const online = useOnlineRun()
  const [state, setState] = useState(initialState)
  const stateRef = useRef(state)
  const [stored, setStored] = useState(() => loadGameRecords(recordRules))
  const [saveOutcome, setSaveOutcome] = useState<SaveOutcome | null>(null)
  const runId = useRef('')
  const completedAt = useRef('')
  const submitted = useRef(false)
  const surface = useRef<HTMLDivElement>(null)
  const dispatch = useCallback((action: Action) => {
    const previous = stateRef.current
    const next = transition(previous, action)
    if (next === previous) return
    if (action.type === 'start') {
      runId.current = createRunId()
      completedAt.current = new Date(Date.now() + Math.max(0, next.deadline! - performance.now())).toISOString()
      submitted.current = false
      setSaveOutcome(null)
    }
    integrity.advance(previous.phase, next.phase)
    online?.advance(previous.phase, next.phase, next.difficulty)
    stateRef.current = next
    setState(next)
    if (next.phase === 'final' && !submitted.current) {
      submitted.current = true
      const record: UnityRecord = { antiCheatVersion: 1,
        runId: runId.current, impure: integrity.impure, gameId: metadata.id, difficultyId: next.difficulty,
        completedAt: completedAt.current, scoringVersion: SCORING_VERSION,
        score: unityScore(next.completedBoards, next.difficulty),
        details: { boardsCompleted: next.completedBoards, squaresToggled: next.toggles, durationMs: RUN_DURATION_MS },
      }
      setSaveOutcome(saveGameRecord(record, recordRules))
      online?.complete(record, recordRules)
      setStored(loadGameRecords(recordRules))
    }
  }, [integrity, online])
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useSpeedTimer(state.phase === 'active' ? state.deadline : null, tick)
  const play = () => { dispatch({ type: 'start', now: performance.now() }); surface.current?.focus({ preventScroll: true }) }
  const score = unityScore(state.completedBoards, state.difficulty)
  const records = personalTopTen(stored.records, state.difficulty, SCORING_VERSION, recordRules)
  return <GameLayout title={metadata.name} onMenu={() => dispatch({ type: 'menu' })}
    personalRecords={<PersonalLeaderboard records={records} precision={metadata.scorePrecision} mode={difficultyNames[state.difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>
    <div className="speed-surface speed-unity-surface" data-phase={state.phase} ref={surface} tabIndex={-1} aria-label="Speed Unity play area">
      {state.phase === 'title' && <SpeedMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={null}
        onDifficulty={(difficulty) => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Click or tap squares to toggle their colors. No penalties.</p></>} />}
      {state.phase === 'active' && state.board && <>
        <SpeedBoard size={state.board.size} boardNumber={state.board.number}
          squares={state.board.squares.map((square) => ({ cell: square.cell, color: state.board!.colors[square.state] }))}
          onInput={(cell, boardNumber) => dispatch({ type: 'input', cell, boardNumber, now: performance.now() })} />
        <SpeedHud difficulty={state.difficulty} score={score} remainingMs={state.remainingMs} boardNumber={state.board.number} precision={metadata.scorePrecision} />
      </>}
      {state.phase === 'final' && <SpeedResults score={score} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="speed-result-details"><dt>Boards completed</dt><dd>{state.completedBoards}</dd><dt>Squares toggled</dt><dd>{state.toggles}</dd></dl>
      </SpeedResults>}
    </div>
  </GameLayout>
}
