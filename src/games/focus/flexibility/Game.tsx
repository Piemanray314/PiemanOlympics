import { useCallback } from 'react'
import { FocusShell, FocusSurface, FocusMenu, FocusResults, FocusHud } from '../shared/FocusUI'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { useClock } from '../shared/useClock'
import { gameColors } from '../../shared/colors.ts'
import { metadata } from './metadata.ts'
import { colors, words, config, descriptions, DURATION, initialState, matches, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'
import './game.css'

const ink = (index: number) => gameColors[colors[index]][index >= 8 ? 'secondary' : 'primary']

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const points = score(state.attempts, state.difficulty)
  const correct = state.attempts.filter(a => a.answer === matches(a.card, state.difficulty)).length
  return <FocusShell title={metadata.name} version={metadata.scoringVersion} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={() => dispatch({ type: 'menu' })}>
    <FocusSurface phase={state.phase}>
      {state.phase === 'title' && <FocusMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={config[state.difficulty].cap} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Click ✓ if true, or × if false.</p><p>20 seconds. Errors pause the card for one second.</p><p>{config[state.difficulty].award} points per correct answer. No point penalty for errors.</p></>} />}
      {state.phase === 'active' && <>
        <FocusHud difficulty={state.difficulty} top={<><strong>Points: {points.toFixed(1)}</strong><span>Time left: {((DURATION - state.elapsedMs) / 1000).toFixed(1)}s</span></>} counter={`Round: ${state.attempts.length + 1}`} />
        <div className="flexibility-card" key={state.cardId}>
          <span style={{ color: ink(state.card.topColor) }}>{words[state.card.topWord]}</span>
          {state.difficulty !== 'normal' && <span style={{ color: ink(state.card.bottomColor) }}>{words[state.card.bottomWord]}</span>}
        </div>
        <div className="flexibility-answers">{[true, false].map(answer => <button key={String(answer)} type="button" data-focus-input className="game-button flexibility-answer" aria-label={answer ? 'True' : 'False'} data-error={state.wrongButton === answer} disabled={state.wrongButton !== null}
          onPointerDown={event => {
            if (!event.isPrimary || event.button !== 0) return
            event.preventDefault()
            dispatch({ type: 'input', answer, cardId: state.cardId, now: performance.now(), position: [event.clientX, event.clientY] })
          }}>{answer ? '✓' : '×'}</button>)}</div>
      </>}
      {state.phase === 'final' && <FocusResults score={points} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="focus-result-details"><dt>Correct answers</dt><dd>{correct}</dd><dt>Errors</dt><dd>{state.attempts.length - correct}</dd></dl>
      </FocusResults>}
    </FocusSurface>
  </FocusShell>
}
