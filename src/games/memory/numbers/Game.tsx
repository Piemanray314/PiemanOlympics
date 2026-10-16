import { observe } from './telemetry.ts'
import { useCallback, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { useGameplayFocus } from '../../../components/useGameplayFocus.ts'
import { MemoryShell, MemorySurface, MemoryMenu, MemoryResults, MemoryHud } from '../shared/MemoryUI'
import { useRecordRun } from '../shared/useRecordRun'
import { useClock } from '../shared/useClock'
import { metadata } from './metadata.ts'
import { config, descriptions, initialState, maxPoints, softcaps, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, current, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const keyboard = useRef<HTMLInputElement>(null)
  useGameplayFocus(keyboard, state.phase === 'active' && state.stage === 'recall')
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  useEffect(() => { if (state.phase !== 'active') keyboard.current?.blur() }, [state.phase])
  const play = () => {
    flushSync(() => dispatch({ type: 'start', now: performance.now() }))
    keyboard.current?.focus({ preventScroll: true })
  }
  const confirm = () => {
    flushSync(() => dispatch({ type: 'confirm', now: performance.now() }))
    if (current.current.phase === 'active') keyboard.current?.focus({ preventScroll: true })
  }
  return <MemoryShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <MemorySurface phase={state.phase}>
      {state.phase === 'title' && <MemoryMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Memorize the number{state.difficulty === 'pieman' ? 's' : ''}, then type your answer and press Confirm.</p><p>10 seconds to answer. A correct answer also counts when time runs out. Any error ends the run.</p>{state.difficulty !== 'normal' && <p>Retain the numbers without typing before recall.</p>}</>} />}
      {state.phase !== 'final' && <div className="memory-numbers" data-count={state.numbers.length} data-stage={state.stage} style={state.phase === 'title' ? { visibility: 'hidden' } : undefined}>
        {state.phase === 'active' && state.stage === 'memorize' && state.numbers.map((number, i) => <div className="memory-number" key={i}>{number}</div>)}
        {state.phase === 'active' && state.stage === 'retain' && <strong className="memory-number">Retain!</strong>}
        {state.phase === 'active' && state.stage === 'recall' && <div className={`memory-number${state.answer ? '' : ' memory-number-hint'}`} aria-hidden="true">{state.answer || (state.difficulty === 'pieman' ? `Recall the ${state.selected === 0 ? 'first' : 'second'} number` : 'Recall the number')}</div>}
        <input ref={keyboard} className="memory-number memory-number-input" aria-label="Recall the number" inputMode="numeric" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          style={{ position: 'absolute', inset: 0, opacity: 0, pointerEvents: state.stage === 'recall' ? 'auto' : 'none', height: '100%' }}
          tabIndex={state.stage === 'recall' ? 0 : -1} value={state.answer} placeholder={state.difficulty === 'pieman' ? `Recall the ${state.selected === 0 ? 'first' : 'second'} number` : 'Recall the number'}
          onChange={event => {
            dispatch({ type: 'answer', value: event.currentTarget.value, now: performance.now() })
            event.currentTarget.value = current.current.answer
          }}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); confirm() }
          }} />
      </div>}
      {state.phase === 'active' && <>
        <MemoryHud difficulty={state.difficulty} top={<><strong>Score: {score(state.completedRounds, state.difficulty).toFixed(1)}{score(state.completedRounds, state.difficulty) >= softcaps[state.difficulty] && ' : Softcapped'}</strong><span>Time left: {(Math.max(0, state.deadline - state.startedAt - state.elapsedMs) / 1000).toFixed(1)}s</span></>} counter={`Digits: ${config[state.difficulty].start + state.completedRounds}`} />
        {state.stage === 'recall' && <button type="button" className="game-button memory-action" onClick={confirm}>Confirm</button>}
      </>}
      {state.phase === 'final' && <MemoryResults score={score(state.completedRounds, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <p>{state.reason === 'cap' ? 'Maximum score reached.' : state.reason === 'timeout' ? 'Time is up.' : 'Incorrect number.'}</p><dl className="memory-result-details"><dt>Attempt</dt><dd>{state.answer || '—'}</dd><dt>Correct</dt><dd>{state.numbers[state.selected]}</dd></dl>
      </MemoryResults>}
    </MemorySurface>
  </MemoryShell>
}
