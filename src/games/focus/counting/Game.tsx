import { useCallback, useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import { useGameplayFocus } from '../../../components/useGameplayFocus.ts'
import { FocusShell, FocusSurface, FocusMenu, FocusResults, FocusHud, FocusBoard } from '../shared/FocusUI'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { useClock } from '../shared/useClock'
import { metadata } from './metadata.ts'
import { descriptions, initialState, maxPoints, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, current, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result)
  const keyboard = useRef<HTMLInputElement>(null)
  useGameplayFocus(keyboard, state.phase === 'active' && state.stage === 'answer')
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
  const answer = state.phase === 'active' && state.stage === 'answer'
  const name = state.asked === 'lime' ? 'green' : state.asked === 'light-red' ? 'red' : 'blue'
  return <FocusShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <FocusSurface phase={state.phase}>
      {state.phase === 'title' && <FocusMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints(state.difficulty)}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play} instructions={<><p>Count the colored squares, then type the requested count and press Confirm.</p><p>5 seconds to answer. A correct answer also counts when time runs out. Any error ends the run.</p><p>Points become Softcapped after 20 cleared boards. Finish when the final board is fully colored.</p></>} />}
      {state.phase !== 'final' && <div className="focus-numbers" data-stage={state.stage} style={state.phase === 'title' ? { visibility: 'hidden' } : undefined}>
        {answer && <div className={`focus-number${state.answer ? '' : ' focus-number-hint'}`} aria-hidden="true">{state.answer || `How many ${name} squares?`}</div>}
        <input ref={keyboard} className="focus-number focus-number-input" aria-label={`Count ${name} squares`} inputMode="numeric" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          style={{ position: 'absolute', inset: 0, opacity: 0, pointerEvents: answer ? 'auto' : 'none', height: '100%' }} tabIndex={answer ? 0 : -1} value={state.answer}
          onChange={event => { dispatch({ type: 'answer', value: event.currentTarget.value, now: performance.now() }); event.currentTarget.value = current.current.answer }}
          onKeyDown={event => { if (event.key === 'Enter' && !event.repeat) { event.preventDefault(); confirm() } }} />
      </div>}
      {state.phase === 'active' && <>
        {!answer && <FocusBoard columns={state.size} onInput={() => {}} tiles={state.colors.map((color, id) => ({ id, color: state.stage === 'flash' ? color : 'white', disabled: true }))} />}
        <FocusHud difficulty={state.difficulty} top={<><strong>Score: {score(state.cleared, state.difficulty).toFixed(1)}{state.cleared >= 20 && ' : Softcapped'}</strong><span>{answer ? `Time left: ${(Math.max(0, state.deadline - state.startedAt - state.elapsedMs) / 1000).toFixed(1)}s` : state.stage === 'flash' ? 'Count' : 'Get ready'}</span></>}
          counter={`Round: ${state.cleared + 1}`} />
        {answer && <button type="button" className="game-button focus-action" onClick={confirm}>Confirm</button>}
      </>}
      {state.phase === 'final' && <FocusResults score={score(state.cleared, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <p>{state.reason === 'saturated' ? 'Final board cleared!' : state.reason === 'timeout' ? 'Time is up.' : 'Incorrect count.'}</p>
        <dl className="focus-result-details"><dt>Attempt</dt><dd>{state.answer || '—'}</dd><dt>Correct</dt><dd>{state.correct}</dd><dt>Boards cleared</dt><dd>{state.cleared}</dd></dl>{state.cleared >= 20 && <p>Softcapped</p>}
      </FocusResults>}
    </FocusSurface>
  </FocusShell>
}
