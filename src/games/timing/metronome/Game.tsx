import { observe } from './telemetry.ts'
import { useCallback, useEffect, useRef, useState } from 'react'
import { TimingShell, TimingMenu, TimingHud, TimingResults, TimingInterrupted, TimingSurface } from '../shared/TimingUI'
import { useTimingClock, useTimingInterruption } from '../shared/useTimingClock'
import { useTimingRun } from '../shared/useTimingRun'
import { signedMs } from '../shared/common.ts'
import { metadata } from './metadata.ts'
import { averageError, chooseBpm, cue, descriptions, initialState, maxPoints, score, testStart, transition } from './logic.ts'
import { recordRules, result } from './records.ts'
import { MetronomeAudio } from './audio.ts'
import { clips } from './clips.ts'

export default function Game() {
  const { state, current, dispatch, stored, saveOutcome } = useTimingRun(initialState, transition, recordRules, result, observe)
  const audio = useRef<MetronomeAudio | null>(null)
  const operation = useRef(0)
  const [error, setError] = useState<string | null>(null)
  const interrupt = useCallback(() => {
    operation.current++
    audio.current?.stop()
    dispatch({ type: 'interrupt' })
  }, [dispatch])
  useTimingInterruption(interrupt)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useTimingClock(state.phase === 'warmup' || state.phase === 'active', tick)
  useEffect(() => {
    if (state.phase === 'final') { operation.current++; audio.current?.stop() }
  }, [state.phase])
  useEffect(() => () => { operation.current++; audio.current?.dispose(); audio.current = null }, [])

  async function play(retry = false) {
    const previous = current.current
    if (document.hidden || (retry ? previous.phase !== 'interrupted' : !['title', 'final'].includes(previous.phase))) return
    const token = ++operation.current
    setError(null)
    dispatch({ type: retry ? 'retry' : 'prepare' })
    if (!audio.current) audio.current = new MetronomeAudio(clips, () => {
      setError('Audio was interrupted. Please retry with sound enabled.')
      interrupt()
    })
    const player = audio.current
    try {
      await player.ensureReady()
      if (operation.current !== token || document.hidden || current.current.phase !== 'preparing') return
      const bpm = chooseBpm(current.current.difficulty)
      const now = player.start(bpm, current.current.difficulty)
      dispatch({ type: 'begin', now, bpm })
    } catch (failure) {
      if (operation.current !== token) return
      setError(failure instanceof Error ? failure.message : 'Audio could not start. Please retry.')
      interrupt()
    }
  }
  const points = score(state.clicks, state.bpm, state.difficulty)
  const menu = () => {
    operation.current++
    audio.current?.stop()
    setError(null)
    dispatch({ type: 'menu' })
  }
  const feedback = state.lastError === null ? cue(state.elapsedMs, state.bpm, state.difficulty) : signedMs(state.lastError)
  return <TimingShell title={metadata.name} onMenu={menu} difficulty={state.difficulty} rules={recordRules} stored={stored} version={metadata.scoringVersion}>
    <TimingSurface phase={state.phase} label="Metronome timing play area" onInput={() => dispatch({ type: 'input', now: performance.now() })}
      pulse={state.elapsedMs - state.pulseAt < 120 && ['warmup', 'active'].includes(state.phase)}>
      {state.phase === 'title' && <TimingMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={() => void play()} prepareRetry={() => audio.current?.ensureReady()}
        instructions={<><p>Listen to the beat, then tap 20 times after the countdown.</p>{state.difficulty === 'pieman' && <p>The metronome fades away. Keep the rhythm.</p>}</>} />}
      {state.phase === 'preparing' && <p role="status">Preparing audio…</p>}
      {(state.phase === 'warmup' || state.phase === 'active') && <>
        <p className="timing-metronome-cue">{feedback}</p>
        <TimingHud difficulty={state.difficulty} top={<><strong>Score: {points.toFixed(1)}</strong>{state.phase === 'warmup' && <span>Warm-up left: {(Math.max(0, testStart(state.bpm, state.difficulty) - state.elapsedMs) / 1000).toFixed(1)}s</span>}</>} counter={`Taps: ${state.clicks.length}/20`} />
      </>}
      {state.phase === 'interrupted' && <TimingInterrupted onRetry={() => void play(true)} error={error} />}
      {state.phase === 'final' && <TimingResults score={points} saveOutcome={saveOutcome} onReturn={menu} onPlay={() => void play()}>
        <p>Average interval error: {averageError(state.clicks, state.bpm)!.toFixed(1)}ms</p><p>{state.bpm} BPM - 20 taps</p>
      </TimingResults>}
    </TimingSurface>
  </TimingShell>
}
