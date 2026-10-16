import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { saveMessages } from '../../../components/gameMessages'
import { GameHud } from '../../../components/GameHud'
import { GameLayout } from '../../../components/GameLayout'
import { QuickRetryStart } from '../../../components/QuickRetryStart.tsx'
import { gamePointer } from '../../../components/gamePresentation.ts'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { createRunId, loadGameRecords, personalTopTen, saveGameRecord } from '../../../data/gameRecords.ts'
import type { SaveOutcome } from '../../../types/records.ts'
import { reactionColorHex } from '../shared/colors.ts'
import { metadata } from './metadata.ts'
import { averageReaction, difficulties, finalScore, initialState, reactionAwardTenths, ROUND_COUNT, runningTenths, SCORING_VERSION, transition, type Action, type Difficulty, type Phase, type CirclesRecord } from './logic.ts'
import { recordRules } from './records.ts'
import { circleAtPoint, executeSchedule, generateSchedule, type Circle } from './schedule.ts'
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
  const board = useRef<SVGSVGElement>(null)
  const visibleCircles = useRef<readonly Circle[]>([])
  const playfieldSize = useRef({ width: 0, height: 0 })
  const runId = useRef('')
  const submitted = useRef(false)

  const paint = useCallback((circles: readonly Circle[]) => {
    visibleCircles.current = circles
    const svg = board.current
    if (svg) {
      svg.replaceChildren(...circles.map((circle, i) => {
        const node = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
        node.setAttribute('cx', String(circle.x))
        node.setAttribute('cy', String(circle.y))
        node.setAttribute('r', String(circle.radius))
        node.dataset.color = circle.color
        node.style.fill = reactionColorHex(circle.color)
        node.setAttribute('aria-label', circle.color === 'red' ? 'Red circle' : 'Distractor circle')
        node.dataset.index = String(i)
        return node
      }))
    }
    if (surface.current) {
      surface.current.dataset.revealed = String(circles.length > 0)
      surface.current.dataset.red = String(circles.some((circle) => circle.color === 'red'))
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
      paint([])
    }
    if (next.phase === 'final' && !submitted.current) {
      submitted.current = true
      const record: CirclesRecord = { antiCheatVersion: 1,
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
    const viewScale = Number(getComputedStyle(surface.current!).getPropertyValue('--game-view-scale')) || 1
    if (surface.current) surface.current.style.minHeight = `${surface.current.getBoundingClientRect().height / viewScale}px`
    if (action === 'start') {
      runId.current = createRunId()
      submitted.current = false
      setSaveOutcome(null)
    }
    dispatch({ type: action })
    surface.current?.focus({ preventScroll: true })
    const element = surface.current!
    const bounds = element.getBoundingClientRect()
    // clientWidth/Height round fractional CSS pixels and can put a tangent circle
    // just outside the SVG. Measure the actual inner dimensions instead.
    const schedule = generateSchedule(next.difficulty, bounds.width / viewScale - 2 * element.clientLeft, bounds.height / viewScale - 2 * element.clientTop)
    playfieldSize.current = { width: bounds.width, height: bounds.height }
    cancelSchedule.current = executeSchedule(schedule, {
      now: () => performance.now(), request: (callback) => requestAnimationFrame(callback), cancel: (id) => cancelAnimationFrame(id),
    }, paint, (now, circle) => {
      if (document.hidden) dispatch({ type: 'interrupt' })
      else dispatch({ type: 'red', now, circle })
    })
  }, [dispatch, paint, stop])

  useEffect(() => {
    const interrupt = () => {
      gesturePhase.current = null
      activePointer.current = null
      dispatch({ type: 'interrupt' })
    }
    const visibility = () => { if (document.hidden) interrupt() }
    const resize = () => {
      const bounds = surface.current?.getBoundingClientRect()
      if (bounds && (Math.abs(bounds.width - playfieldSize.current.width) > 0.01
        || Math.abs(bounds.height - playfieldSize.current.height) > 0.01)) interrupt()
    }
    window.addEventListener('blur', interrupt)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      stop()
      window.removeEventListener('blur', interrupt)
      window.removeEventListener('resize', resize)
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
    if (phase === 'waiting' || phase === 'red') {
      const bounds = board.current?.getBoundingClientRect()
      if (!bounds) return
      const viewScale = Number(getComputedStyle(board.current!).getPropertyValue('--game-view-scale')) || 1
      const point = gamePointer(event.clientX, event.clientY, bounds, bounds.width / viewScale, bounds.height / viewScale)
      const circle = circleAtPoint(point.x, point.y, visibleCircles.current)
      dispatch({ type: 'input', now: performance.now(), circle })
    }
  }
  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    if (activePointer.current !== event.pointerId) return
    activePointer.current = null
    // The gesture that reacts never continues. The next distinct gesture may
    // continue immediately, even when the browser labels it a double click.
    if (gesturePhase.current === 'round-result') beginRound('continue')
    gesturePhase.current = null
  }
  const mode = difficulties[state.difficulty]
  const lastRound = state.rounds.at(-1)
  const playing = state.phase === 'waiting' || state.phase === 'red'
  const records = personalTopTen(stored.records, state.difficulty, SCORING_VERSION, recordRules)

  return (
    <GameLayout title={metadata.name} onMenu={() => dispatch({ type: 'menu' })}
      personalRecords={<PersonalLeaderboard records={records} precision={metadata.scorePrecision} mode={mode.name} unavailable={!stored.available} />}
      onlineLeaderboard={<OnlineLeaderboard />}>
      <QuickRetryStart onPlay={() => beginRound('start')} />
      <div ref={surface} className="reaction-game reaction-circles-surface" data-phase={state.phase} tabIndex={-1}
        aria-label="Reaction Circles play area"
        onPointerDown={pointerDown} onPointerUp={pointerUp}
        onPointerCancel={() => { activePointer.current = null; gesturePhase.current = null }}
        onLostPointerCapture={() => { activePointer.current = null }}>
        {playing && <svg ref={board} className="reaction-circles-board" aria-label="Circle playfield" />}
        {state.phase === 'title' && <div className="reaction-circles-menu">
          <h2>{metadata.name}</h2>
          <div className="reaction-circles-difficulties" aria-label="Difficulty">{(Object.keys(difficulties) as Difficulty[]).map((difficulty) => (
            <button type="button" className="game-button" key={difficulty} aria-pressed={state.difficulty === difficulty}
              onClick={() => dispatch({ type: 'difficulty', difficulty })}>{difficulties[difficulty].name}</button>
          ))}</div>
          <div className="reaction-circles-description">
            {Object.values(difficulties).map((difficulty) => <p className="reaction-circles-description-reserve" aria-hidden="true" key={difficulty.name}>{difficulty.description}</p>)}
            <p>{mode.description}</p>
          </div>
          <div className="reaction-circles-instructions">
            <p>Wrong-circle clicks cost {mode.penalty} {mode.penalty === 1 ? 'point' : 'points'}.</p>
            <p>Click or tap red. Misses are free. No keyboard controls.</p>
            <p>Max total points: {reactionAwardTenths(100, state.difficulty) * ROUND_COUNT / 10}.</p>
          </div>
          <button type="button" className="game-button reaction-circles-play" onClick={() => beginRound('start')}>Play</button>
        </div>}
        {state.phase === 'waiting' && <>
          <span className="reaction-circles-cue">Click on red</span>
        </>}

        {state.phase === 'round-result' && lastRound && <>
          <span className="reaction-continue">Click to Continue</span>
          <div className="reaction-circles-round-result"><strong>{Math.round(lastRound.reactionMs)}ms</strong>
            <p>{lastRound.awardTenths >= 0 ? '+' : ''}{(lastRound.awardTenths / 10).toFixed(1)} points</p>
            {lastRound.penaltyPoints > 0 && <p>Wrong-circle penalty: −{lastRound.penaltyPoints}</p>}</div>
        </>}
        {state.phase === 'interrupted' && <div className="reaction-circles-interrupted">
          <h2>Round interrupted</h2><p>This round and its penalties were discarded. Your completed rounds are preserved.</p>
          <button className="game-button" type="button" onClick={() => beginRound('retry')}>Retry Round</button>
        </div>}
        {state.phase === 'final' && <div className="reaction-circles-final">
          <h2>Your Results</h2>
          <table aria-label="Five round results"><thead className="visually-hidden"><tr><th>Reaction time</th><th>Reaction award and early/wrong-click penalty</th></tr></thead>
            <tbody>{state.rounds.map((r, i) => <tr key={i}><td>{Math.round(r.reactionMs)}ms</td><td><span className="reaction-circles-award">{r.awardTenths >= 0 ? '+' : ''}{(r.awardTenths / 10).toFixed(1)}{r.penaltyPoints > 0 && <span className="reaction-circles-penalty" aria-label={`Wrong-circle penalty: minus ${r.penaltyPoints}`}>−{r.penaltyPoints}</span>}</span></td></tr>)}</tbody>
          </table>
          <p>Average: {Math.round(averageReaction(state.rounds))} ms</p>
          <strong className="reaction-circles-final-score">Final Score: {finalScore(state.rounds).toFixed(1)}</strong>
          {saveOutcome && <p className="reaction-circles-save-message" role="status">{saveMessages[saveOutcome]}</p>}
          <div className="reaction-circles-result-buttons"><button className="game-button" type="button" onClick={() => dispatch({ type: 'menu' })}>Return</button><button type="button" className="game-button" onClick={() => beginRound('start')}>Play Again</button></div>
        </div>}
        {state.phase !== 'title' && state.phase !== 'final' && <GameHud
          top={<>Score: {(runningTenths(state.rounds, state.penaltyPoints) / 10).toFixed(1)}{state.penaltyPoints > 0 && ` - Penalty: −${state.penaltyPoints}`}</>}
          left={`Difficulty: ${mode.name}`} right={`Round: ${state.rounds.length + (state.phase === 'round-result' ? 0 : 1)}/5`} />}
      </div>
    </GameLayout>
  )
}
