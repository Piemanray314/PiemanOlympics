import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { saveMessages } from '../../../components/gameMessages'
import { GameHud } from '../../../components/GameHud'
import { GameLayout } from '../../../components/GameLayout'
import { QuickRetryStart } from '../../../components/QuickRetryStart.tsx'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { createRunId, loadGameRecords, personalTopTen, saveGameRecord } from '../../../data/gameRecords.ts'
import type { SaveOutcome } from '../../../types/records.ts'
import { metadata } from './metadata.ts'
import { averageReaction, difficulties, finalScore, initialState, reactionAwardTenths, ROUND_COUNT, runningTenths, SCORING_VERSION, transition, type Action, type Difficulty, type Phase, type SoundRecord } from './logic.ts'
import { recordRules } from './records.ts'
import { generateSchedule } from './schedule.ts'
import { SoundAudio } from './audio.ts'
import { clips } from './clips.ts'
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
  const audio = useRef<SoundAudio | null>(null)
  const operation = useRef(0)
  const [audioError, setAudioError] = useState<string | null>(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const gesturePhase = useRef<Phase | null>(null)
  const activePointer = useRef<number | null>(null)
  const runId = useRef('')
  const submitted = useRef(false)

  const stop = useCallback(() => {
    operation.current++
    audio.current?.stop()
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
    }
    if (next.phase === 'final' && !submitted.current) {
      submitted.current = true
      const record: SoundRecord = { antiCheatVersion: 1,
        runId: runId.current, impure: integrity.impure, gameId: metadata.id, difficultyId: next.difficulty,
        completedAt: new Date().toISOString(), scoringVersion: SCORING_VERSION,
        score: finalScore(next.rounds), details: { averageMs: averageReaction(next.rounds), rounds: next.rounds },
      }
      const outcome = saveGameRecord(record, recordRules)
      online?.complete(record, recordRules)
      setSaveOutcome(outcome)
      setStored(loadGameRecords(recordRules))
    }
  }, [stop, integrity, online])

  function engine() {
    if (!audio.current) audio.current = new SoundAudio(clips, () => {
      setAudioError('Audio playback was interrupted. Retry this round when sound is available.')
      dispatch({ type: 'interrupt' })
    })
    return audio.current
  }

  async function beginRound(action: 'start' | 'continue' | 'retry') {
    if (document.hidden || previewBusy) return
    const previous = stateRef.current
    const next = transition(previous, { type: action })
    if (next === previous) return
    stop()
    const token = operation.current
    setAudioError(null)
    if (action === 'start') {
      runId.current = createRunId()
      submitted.current = false
      setSaveOutcome(null)
    }
    dispatch({ type: action })
    try {
      const player = engine()
      await player.ensureReady()
      if (token !== operation.current || document.hidden || stateRef.current.phase !== 'preparing') return
      player.start(generateSchedule(next.difficulty))
      dispatch({ type: 'ready' })
      surface.current?.focus({ preventScroll: true })
    } catch (error) {
      if (token !== operation.current) return
      setAudioError(error instanceof Error ? error.message : 'Audio could not start. Please try again.')
      dispatch({ type: 'interrupt' })
    }
  }

  async function preview() {
    if (previewBusy || stateRef.current.phase !== 'title') return
    stop()
    const token = operation.current
    setAudioError(null)
    setPreviewBusy(true)
    try {
      const player = engine()
      await player.ensureReady()
      if (token === operation.current && !document.hidden && stateRef.current.phase === 'title') player.preview()
    } catch (error) {
      if (token === operation.current) setAudioError(error instanceof Error ? error.message : 'The preview could not play. Please try again.')
    } finally { if (token === operation.current) setPreviewBusy(false) }
  }

  useEffect(() => {
    const interrupt = () => {
      gesturePhase.current = null
      activePointer.current = null
      setPreviewBusy(false)
      stop()
      dispatch({ type: 'interrupt' })
    }
    const visibility = () => { if (document.hidden) interrupt() }
    window.addEventListener('blur', interrupt)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      stop()
      audio.current?.dispose()
      audio.current = null
      window.removeEventListener('blur', interrupt)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [dispatch, stop])

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0 || activePointer.current !== null) return
    const phase = stateRef.current.phase
    if (!['waiting', 'round-result'].includes(phase)) return
    event.preventDefault()
    activePointer.current = event.pointerId
    gesturePhase.current = phase
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus({ preventScroll: true })
    if (phase === 'waiting') {
      try { dispatch({ type: 'input', ...audio.current!.reaction() }) }
      catch { setAudioError('Audio playback was interrupted. Retry this round.'); dispatch({ type: 'interrupt' }) }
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
  const records = personalTopTen(stored.records, state.difficulty, SCORING_VERSION, recordRules)

  return (
    <GameLayout title={metadata.name} onMenu={() => { stop(); setPreviewBusy(false); setAudioError(null); dispatch({ type: 'menu' }) }}
      personalRecords={<PersonalLeaderboard records={records} precision={metadata.scorePrecision} mode={mode.name} unavailable={!stored.available} />}
      onlineLeaderboard={<OnlineLeaderboard />}>
      <QuickRetryStart onPlay={() => { void beginRound('start') }} prepare={() => engine().ensureReady()} />
      <div ref={surface} className="reaction-game reaction-sound-surface" data-phase={state.phase}
        tabIndex={-1} aria-label="Reaction Sound play area"
        onPointerDown={pointerDown} onPointerUp={pointerUp}
        onPointerCancel={() => { activePointer.current = null; gesturePhase.current = null }}
        onLostPointerCapture={() => { activePointer.current = null }}>
        {state.phase === 'title' && <div className="reaction-sound-menu">
          <h2>{metadata.name}</h2>
          <div className="reaction-sound-difficulties" aria-label="Difficulty">{(Object.keys(difficulties) as Difficulty[]).map((difficulty) => (
            <button type="button" className="game-button" key={difficulty} aria-pressed={state.difficulty === difficulty}
              disabled={previewBusy} onClick={() => { stop(); setAudioError(null); dispatch({ type: 'difficulty', difficulty }) }}>{difficulties[difficulty].name}</button>
          ))}</div>
          <div className="reaction-sound-description">
            {Object.values(difficulties).map((difficulty) => <p className="reaction-sound-description-reserve" aria-hidden="true" key={difficulty.name}>{difficulty.description}</p>)}
            <p>{mode.description}</p>
          </div>
          <div className="reaction-sound-instructions">
            <p>Premature clicks cost {mode.penalty} {mode.penalty === 1 ? 'point' : 'points'}.</p>
            <p>Click or tap anywhere in the playfield. No keyboard controls.</p>
            <p>Max total points: {reactionAwardTenths(100, state.difficulty) * ROUND_COUNT / 10}.</p>
          </div>
          <div className="reaction-sound-preview-slot">{state.difficulty !== 'pieman' && <button type="button" className="game-button" disabled={previewBusy} onClick={() => void preview()}>{previewBusy ? 'Preparing audio…' : 'Preview Pop'}</button>}</div>
          <button type="button" disabled={previewBusy} className="game-button reaction-sound-play" onClick={() => beginRound('start')}>Play</button>
        </div>}
        {state.phase === 'preparing' && <p role="status">Preparing audio…</p>}
        {state.phase === 'waiting' && <>
          <span className="reaction-sound-cue">{state.difficulty === 'pieman' ? 'Listen for the second Pop' : 'Listen for Pop'}</span>
        </>}
        {state.phase === 'round-result' && lastRound && <>
          <span className="reaction-continue">Click to Continue</span>
          <div className="reaction-sound-round-result"><strong>{Math.round(lastRound.reactionMs)}ms</strong>
            <p>{lastRound.awardTenths >= 0 ? '+' : ''}{(lastRound.awardTenths / 10).toFixed(1)} points</p>
            {lastRound.penaltyPoints > 0 && <p>Premature-click penalty: −{lastRound.penaltyPoints}</p>}</div>
        </>}
        {state.phase === 'interrupted' && <div className="reaction-sound-interrupted">
          <h2>Round interrupted</h2><p>This round and its penalties were discarded. Your completed rounds are preserved.</p>
          <button className="game-button" type="button" onClick={() => beginRound('retry')}>Retry Round</button>
        </div>}
        {state.phase === 'final' && <div className="reaction-sound-final">
          <h2>Your Results</h2>
          <table aria-label="Five round results"><thead className="visually-hidden"><tr><th>Reaction time</th><th>Reaction award and premature-click penalty</th></tr></thead>
            <tbody>{state.rounds.map((r, i) => <tr key={i}><td>{Math.round(r.reactionMs)}ms</td><td><span className="reaction-sound-award">{r.awardTenths >= 0 ? '+' : ''}{(r.awardTenths / 10).toFixed(1)}{r.penaltyPoints > 0 && <span className="reaction-sound-penalty" aria-label={`Premature-click penalty: minus ${r.penaltyPoints}`}>−{r.penaltyPoints}</span>}</span></td></tr>)}</tbody>
          </table>
          <p>Average: {Math.round(averageReaction(state.rounds))} ms</p>
          <strong className="reaction-sound-final-score">Final Score: {finalScore(state.rounds).toFixed(1)}</strong>
          {saveOutcome && <p className="reaction-sound-save-message" role="status">{saveMessages[saveOutcome]}</p>}
          <div className="reaction-sound-result-buttons"><button className="game-button" type="button" onClick={() => dispatch({ type: 'menu' })}>Return</button><button type="button" className="game-button" onClick={() => beginRound('start')}>Play Again</button></div>
        </div>}
        {audioError && <p className="reaction-sound-audio-error" role="alert">{audioError}</p>}
        {state.phase !== 'title' && state.phase !== 'final' && <GameHud
          top={<>Score: {(runningTenths(state.rounds, state.penaltyPoints) / 10).toFixed(1)}{state.penaltyPoints > 0 && ` - Penalty: −${state.penaltyPoints}`}</>}
          left={`Difficulty: ${mode.name}`} right={`Round: ${state.rounds.length + (state.phase === 'round-result' ? 0 : 1)}/5`} />}
      </div>
    </GameLayout>
  )
}
