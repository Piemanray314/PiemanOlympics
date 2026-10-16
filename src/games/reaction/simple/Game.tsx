import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { saveMessages } from '../../../components/gameMessages'
import { GameHud } from '../../../components/GameHud'
import { GameLayout } from '../../../components/GameLayout'
import { QuickRetryStart } from '../../../components/QuickRetryStart.tsx'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { createRunId, loadGameRecords, personalTopTen, saveGameRecord } from '../../../data/gameRecords.ts'
import type { SaveOutcome } from '../../../types/records.ts'
import { reactionColorHex, reactionColorInk } from '../shared/colors.ts'
import { metadata } from './metadata.ts'
import { averageReaction, difficulties, finalScore, initialState, reactionAwardTenths, ROUND_COUNT, runningTenths, SCORING_VERSION, transition, type Action, type Difficulty, type Phase, type ReactionRecord } from './logic.ts'
import { recordRules } from './records.ts'
import { executeSchedule, generateSchedule, type SurfaceColor } from './schedule.ts'
import './game.css'
import '../shared/presentation.css'

export default function Game() {
  const integrity = useRunIntegrity()
  const online = useOnlineRun()
  const [state, setState] = useState(initialState)
  const stateRef = useRef(state)
  const [stored, setStored] = useState(() => loadGameRecords(recordRules))
  const [saveOutcome, setSaveOutcome] = useState<SaveOutcome | null>(null)
  const surface = useRef<HTMLDivElement>(null)
  const cancelSchedule = useRef<(() => void) | null>(null)
  const gesturePhase = useRef<Phase | null>(null)
  const activePointer = useRef<number | null>(null)
  const keyHeld = useRef(false)
  const runId = useRef('')
  const submitted = useRef(false)

  const paint = useCallback((color: SurfaceColor) => {
    if (surface.current) {
      surface.current.dataset.color = color
      surface.current.style.backgroundColor = reactionColorHex(color)
      surface.current.style.color = reactionColorInk(color)
    }
  }, [])
  const stop = useCallback(() => {
    cancelSchedule.current?.()
    cancelSchedule.current = null
  }, [])
  const dispatch = useCallback((action: Action) => {
    const previous = stateRef.current
    const next = transition(previous, action)
    if (next === previous) return
    integrity.advance(previous.phase, next.phase)
    online?.advance(previous.phase, next.phase, next.difficulty)
    stateRef.current = next
    setState(next)
    if (next.phase === 'round-result' || next.phase === 'interrupted' || next.phase === 'final' || next.phase === 'title') {
      stop()
      paint('blue')
    }
    if (next.phase === 'final' && !submitted.current) {
      submitted.current = true
      const record: ReactionRecord = { antiCheatVersion: 1,
        runId: runId.current, impure: integrity.impure, gameId: metadata.id, difficultyId: next.difficulty,
        completedAt: new Date().toISOString(), scoringVersion: SCORING_VERSION,
        score: finalScore(next.rounds), details: { averageMs: averageReaction(next.rounds), rounds: next.rounds },
      }
      const outcome = saveGameRecord(record, recordRules)
      online?.complete(record, recordRules)
      setSaveOutcome(outcome)
      setStored(loadGameRecords(recordRules))
    }
  }, [paint, stop, integrity, online])

  const beginRound = useCallback((action: 'start' | 'continue' | 'retry') => {
    if (document.hidden) return
    const previous = stateRef.current
    const next = transition(previous, { type: action })
    if (next === previous) return
    stop()
    if (action === 'start') {
      runId.current = createRunId()
      submitted.current = false
      setSaveOutcome(null)
    }
    dispatch({ type: action })
    surface.current?.focus({ preventScroll: true })
    const schedule = generateSchedule(next.difficulty)
    cancelSchedule.current = executeSchedule(schedule, {
      now: () => performance.now(), request: (callback) => requestAnimationFrame(callback), cancel: (id) => cancelAnimationFrame(id),
    }, paint, (now) => {
      if (document.hidden) dispatch({ type: 'interrupt' })
      else dispatch({ type: 'red', now })
    })
  }, [dispatch, paint, stop])

  useEffect(() => {
    const interrupt = () => {
      gesturePhase.current = null
      activePointer.current = null
      keyHeld.current = false
      dispatch({ type: 'interrupt' })
    }
    const visibility = () => { if (document.hidden) interrupt() }
    window.addEventListener('blur', interrupt)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      stop()
      window.removeEventListener('blur', interrupt)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [dispatch, stop])

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || activePointer.current !== null) return
    const phase = stateRef.current.phase
    if (!['waiting', 'red', 'round-result'].includes(phase)) return
    event.preventDefault()
    activePointer.current = event.pointerId
    gesturePhase.current = phase
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus({ preventScroll: true })
    if (phase === 'waiting' || phase === 'red') dispatch({ type: 'input', now: performance.now() })
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return
    activePointer.current = null
    // The gesture that reacts never continues. The next distinct gesture may
    // continue immediately, even when the browser labels it a double click.
    if (gesturePhase.current === 'round-result') beginRound('continue')
    gesturePhase.current = null
  }
  function keyboardDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Enter') { event.preventDefault(); return }
    if (event.target !== event.currentTarget || event.key !== ' ') return
    event.preventDefault()
    if (event.repeat || keyHeld.current) return
    keyHeld.current = true
    const phase = stateRef.current.phase
    if (phase === 'round-result') beginRound('continue')
    else if (phase === 'waiting' || phase === 'red') dispatch({ type: 'input', now: performance.now() })
  }
  const mode = difficulties[state.difficulty]
  const lastRound = state.rounds.at(-1)
  const active = state.phase === 'waiting' || state.phase === 'red' || state.phase === 'round-result'
  const records = personalTopTen(stored.records, state.difficulty, SCORING_VERSION, recordRules)

  return (
    <GameLayout title={metadata.name} onMenu={() => dispatch({ type: 'menu' })}
      personalRecords={<PersonalLeaderboard records={records} precision={metadata.scorePrecision} mode={mode.name} unavailable={!stored.available} />}
      onlineLeaderboard={<OnlineLeaderboard />}>
      <QuickRetryStart onPlay={() => beginRound('start')} />
      <div ref={surface} className="reaction-game reaction-surface" data-phase={state.phase} data-color="blue"
        role={active ? 'button' : undefined} tabIndex={active ? 0 : -1}
        aria-label={active ? 'Reaction play area. React only to red. Space also works.' : undefined}
        onPointerDown={pointerDown} onPointerUp={pointerUp}
        onPointerCancel={() => { activePointer.current = null; gesturePhase.current = null }}
        onLostPointerCapture={() => { activePointer.current = null }}
        onKeyDown={keyboardDown} onKeyUp={() => { keyHeld.current = false }}>
        {state.phase === 'title' && <div className="reaction-menu">
          <h2>{metadata.name}</h2>
          <div className="reaction-difficulties" aria-label="Difficulty">{(Object.keys(difficulties) as Difficulty[]).map((difficulty) => (
            <button type="button" className="game-button" key={difficulty} aria-pressed={state.difficulty === difficulty}
              onClick={() => dispatch({ type: 'difficulty', difficulty })}>{difficulties[difficulty].name}</button>
          ))}</div>
          <div className="reaction-description">
            <p className="reaction-description-reserve" aria-hidden="true">{difficulties.normal.description}</p>
            <p>{mode.description}</p>
          </div>
          <div className="reaction-instructions">
            <p>Premature clicks cost {mode.penalty} {mode.penalty === 1 ? 'point' : 'points'}.</p>
            <p>Click, tap, or use Space. React only to red.</p>
            <p>Max total points: {reactionAwardTenths(100, state.difficulty) * ROUND_COUNT / 10}.</p>
          </div>
          <button type="button" className="game-button reaction-play" onClick={() => beginRound('start')}>Play</button>
        </div>}
        {state.phase === 'waiting' && <>
          {state.difficulty !== 'pieman' && <span className="reaction-cue">Wait for red…</span>}
        </>}

        {state.phase === 'round-result' && lastRound && <>
          <span className="reaction-continue">Click to Continue</span>
          <div className="reaction-round-result"><strong>{Math.round(lastRound.reactionMs)}ms</strong>
            <p>{lastRound.awardTenths >= 0 ? '+' : ''}{(lastRound.awardTenths / 10).toFixed(1)} points</p>
            {lastRound.penaltyPoints > 0 && <p>Premature-click penalty: −{lastRound.penaltyPoints}</p>}</div>
        </>}
        {state.phase === 'interrupted' && <div className="reaction-interrupted">
          <h2>Round interrupted</h2><p>This round and its penalties were discarded. Your completed rounds are preserved.</p>
          <button className="game-button" type="button" onClick={() => beginRound('retry')}>Retry Round</button>
        </div>}
        {state.phase === 'final' && <div className="reaction-final">
          <h2>Your Results</h2>
          <table aria-label="Five round results"><thead className="visually-hidden"><tr><th>Reaction time</th><th>Reaction award and premature-click penalty</th></tr></thead>
            <tbody>{state.rounds.map((r, i) => <tr key={i}><td>{Math.round(r.reactionMs)}ms</td><td><span className="reaction-award">{r.awardTenths >= 0 ? '+' : ''}{(r.awardTenths / 10).toFixed(1)}{r.penaltyPoints > 0 && <span className="reaction-penalty" aria-label={`Premature-click penalty: minus ${r.penaltyPoints}`}>−{r.penaltyPoints}</span>}</span></td></tr>)}</tbody>
          </table>
          <p>Average: {Math.round(averageReaction(state.rounds))} ms</p>
          <strong className="reaction-final-score">Final Score: {finalScore(state.rounds).toFixed(1)}</strong>
          {saveOutcome && <p className="reaction-save-message" role="status">{saveMessages[saveOutcome]}</p>}
          <div className="reaction-result-buttons"><button className="game-button" type="button" onClick={() => dispatch({ type: 'menu' })}>Return</button><button type="button" className="game-button" onClick={() => beginRound('start')}>Play Again</button></div>
        </div>}
        {state.phase !== 'title' && state.phase !== 'final' && <GameHud
          top={<>Score: {(runningTenths(state.rounds, state.penaltyPoints) / 10).toFixed(1)}{state.penaltyPoints > 0 && ` - Penalty: −${state.penaltyPoints}`}</>}
          left={`Difficulty: ${mode.name}`} right={`Round: ${state.rounds.length + (state.phase === 'round-result' ? 0 : 1)}/5`} />}
      </div>
    </GameLayout>
  )
}
