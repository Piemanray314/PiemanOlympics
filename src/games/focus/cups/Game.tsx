import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { FocusShell, FocusSurface, FocusMenu, FocusResults, FocusHud } from '../shared/FocusUI'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { useClock } from '../shared/useClock'
import { colorHex } from '../../shared/colors.ts'
import { metadata } from './metadata.ts'
import { CUP_DIAMETER, cupPosition, descriptions, initialState, maxPoints, score, settings, softcapWins, transition } from './logic.ts'
import { recordRules, result } from './records.ts'
import './game.css'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const c = settings(state.wins + 1, state.difficulty)
  const now = state.startedAt + state.elapsedMs
  const opacity = state.stage === 'show-dot' || state.stage === 'reveal' ? 0 : state.stage === 'fade-in' ? Math.max(0, Math.min(1, 1 - (state.deadline - now) / 1000)) : state.stage === 'fade-out' ? Math.max(0, Math.min(1, (state.deadline - now) / 250)) : 1
  const ball = (id: number, color: 'light-gray' | 'light-red') => {
    const p = cupPosition(id, state)
    return <circle cx={p.x + 0.5} cy={p.y + 1.3} r={CUP_DIAMETER / 4} fill={colorHex(color)} />
  }
  return <FocusShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <FocusSurface phase={state.phase}>
      {state.phase === 'title' && <FocusMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play} instructions={<><p>Track the hidden marble and select its cup after the shuffle.</p>{state.difficulty === 'pieman' && <p>Select the requested gray or red marble.</p>}<p>Softcap: {score(softcapWins(state.difficulty), state.difficulty)} points. Further wins earn one tenth of the usual points.</p><p>One incorrect cup ends the run.</p></>} />}
      {state.phase === 'active' && <>
        <div className="focus-cups-region"><svg className="focus-cups" viewBox={`0 0 ${c.cups} 2.6`} preserveAspectRatio="xMidYMid meet" aria-label="Shuffling cups">
          {ball(state.gray, 'light-gray')}{state.red !== null && ball(state.red, 'light-red')}
          {state.positions.map((_, id) => {
            const p = cupPosition(id, state)
            const input = () => dispatch({ type: 'input', id, round: state.wins, now: performance.now() })
            return <circle key={id} cx={p.x + 0.5} cy={p.y + 1.3} r={CUP_DIAMETER / 2} fill={colorHex('sky-blue')} opacity={opacity}
              data-focus-input data-cup={id} role="button" aria-label={`Cup ${id + 1}`} aria-disabled={state.stage !== 'choose'} tabIndex={state.stage === 'choose' ? 0 : -1}
              onPointerDown={event => { if (state.stage !== 'choose' || !event.isPrimary || event.button !== 0) return; event.preventDefault(); input() }}
              onKeyDown={event => { if (event.key !== 'Enter' && event.key !== ' ') return; event.preventDefault(); if (state.stage === 'choose' && !event.repeat) input() }}
              onClick={event => { if (state.stage === 'choose' && event.detail === 0) input() }} />
          })}
        </svg></div>
        <FocusHud difficulty={state.difficulty} top={<><strong>Score: {score(state.wins, state.difficulty).toFixed(1)}{state.wins >= softcapWins(state.difficulty) && ' · Softcapped'}</strong><span>{state.stage === 'choose' ? `Select ${state.asked === 'gray' ? 'Gray' : 'Red'}` : state.stage === 'fade-out' || state.stage === 'reveal' ? state.won ? 'Correct!' : 'Incorrect cup' : 'Keep track'}</span></>}
          counter={`Round: ${state.wins + 1} · Cups: ${c.cups}`} />
      </>}
      {state.phase === 'final' && <FocusResults score={score(state.wins, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="focus-result-details"><dt>Rounds passed</dt><dd>{state.wins}</dd></dl>{state.wins >= softcapWins(state.difficulty) && <p>Softcapped</p>}
      </FocusResults>}
    </FocusSurface>
  </FocusShell>
}
