import { useCallback } from 'react'
import { ColorHud, ColorMenu, ColorResults, ColorShell, ColorSurface } from '../shared/ColorUI'
import { ColorSliders } from '../shared/ColorSlider'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { useClock } from '../shared/useClock'
import { rgbCss } from '../shared/colors.ts'
import { metadata } from './metadata.ts'
import { descriptions, fadingColor, initialState, points, roundScore, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState(), transition, recordRules, result)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active' && (state.stage === 'show' || state.stage === 'fade'), tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const round = state.attempts.length
  const reviewed = state.attempts.at(-1)
  return <ColorShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <ColorSurface phase={state.phase}>
      {state.phase === 'title' && <ColorMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={points[state.difficulty] * 5} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Five rounds. Memorize {state.difficulty === 'normal' ? 'one color' : 'both colors'} for three seconds, then recreate {state.difficulty === 'normal' ? 'it' : 'the requested color'}.</p><p>Adjust HSV or RGB sliders. Scoring uses OKLab color distance.</p>{state.difficulty === 'pieman' && <p>Each slider locks after one adjustment. HSV and RGB share the same three locks.</p>}</>} />}
      {state.phase === 'active' && <>
        {state.stage === 'review' && reviewed ? <div className="color-review"><div className="color-comparison"><div><strong>Reference</strong><div style={{ background: rgbCss(reviewed.references[reviewed.asked]) }} /></div><div><strong>Attempt</strong><div style={{ background: rgbCss(reviewed.guess) }} /></div></div><strong>Points gained: {roundScore(reviewed.references[reviewed.asked], reviewed.guess, state.difficulty).toFixed(1)}</strong><div className="color-actions color-actions-single"><button type="button" className="game-button" onClick={() => dispatch({ type: 'continue', round: round - 1, now: performance.now() })}>Click to Continue</button></div></div> : <div className="color-reference-panes">{state.stage === 'guess' ? <div style={{ background: rgbCss(state.controls.rgb) }} /> : state.references.map((rgb, i) => <div key={i}
          style={{ background: rgbCss(state.stage === 'fade' ? fadingColor(rgb, (state.startedAt + state.elapsedMs - state.roundStartedAt - 3000) / 1000) : rgb) }} />)}</div>}
        {state.stage === 'guess' && <>
          <div className="color-control-panel">{state.difficulty !== 'normal' && <strong className="color-request">{state.asked === 0 ? 'Left color' : 'Right color'}</strong>}
            <ColorSliders controls={state.controls} locks={state.locks}
              onBegin={index => dispatch({ type: 'begin', index, round, now: performance.now() })}
              onChange={(index, value) => dispatch({ type: 'adjust', index, value, round, now: performance.now() })}
              onCommit={index => dispatch({ type: 'commit', index, round, now: performance.now() })} />
          </div>
          <div className="color-actions"><button type="button" className="game-button" disabled={state.edit !== null} onClick={() => dispatch({ type: 'toggle', round, now: performance.now() })}>Use {state.controls.mode === 'hsv' ? 'RGB' : 'HSV'}</button>
            <button type="button" className="game-button" disabled={state.edit !== null} onClick={() => dispatch({ type: 'submit', round, now: performance.now() })}>Submit</button></div>
        </>}
        <ColorHud difficulty={state.difficulty} top={<strong>{state.stage === 'review' ? 'Round complete' : state.stage === 'guess' ? 'Replicate' : state.stage === 'fade' ? 'Retain the colors' : 'Memorize'}</strong>} counter={`Round: ${state.stage === 'review' ? round : round + 1}/5`} />
      </>}
      {state.phase === 'final' && <ColorResults score={score(state.attempts, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <table className="color-round-results"><thead><tr><th>Round</th><th>Reference</th><th>Attempt</th><th>Points</th></tr></thead><tbody>{state.attempts.map((a, i) => <tr key={i}><td>{i + 1}</td>
          <td><span className="color-swatch" style={{ background: rgbCss(a.references[a.asked]) }} /></td><td><span className="color-swatch" style={{ background: rgbCss(a.guess) }} /></td><td>{roundScore(a.references[a.asked], a.guess, state.difficulty).toFixed(1)}</td></tr>)}</tbody></table>
      </ColorResults>}
    </ColorSurface>
  </ColorShell>
}
