import { ColorHud, ColorMenu, ColorResults, ColorShell, ColorSurface } from '../shared/ColorUI'
import { ColorSlider, ColorSliders, grayscaleGradient } from '../shared/ColorSlider'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { grayCss, grayFor, rgbCss } from '../shared/colors.ts'
import { metadata } from './metadata.ts'
import { descriptions, initialState, points, roundScore, score, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState(), transition, recordRules, result)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const round = state.attempts.length
  const reviewed = state.attempts.at(-1)
  const pieman = state.difficulty === 'pieman'
  return <ColorShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <ColorSurface phase={state.phase}>
      {state.phase === 'title' && <ColorMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={points[state.difficulty] * 5} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Five rounds. {pieman ? 'Match the gray reference using RGB. One channel is locked.' : 'Match the color\'s lightness using the grayscale slider.'}</p><p>OKLab lightness is converted to sRGB gray for comparison.</p></>} />}
      {state.phase === 'active' && state.stage === 'review' && reviewed && <>
        <div className="color-review color-lightness-review"><div className="color-comparison">
          <div><strong>Reference</strong><div aria-label="Reference" style={{ background: pieman ? grayCss(grayFor(reviewed.reference)) : rgbCss(reviewed.reference) }} /></div>
          <div><strong>{pieman ? 'Attempt gray' : 'Target gray'}</strong><div aria-label={pieman ? 'Attempt gray' : 'Target gray'} style={{ background: grayCss(pieman && typeof reviewed.guess !== 'number' ? grayFor(reviewed.guess) : grayFor(reviewed.reference)) }} /></div>
          <div><strong>Attempt</strong><div aria-label="Attempt" style={{ background: typeof reviewed.guess === 'number' ? grayCss(reviewed.guess) : rgbCss(reviewed.guess) }} /></div>
        </div><strong>Points gained: {roundScore(reviewed, state.difficulty).toFixed(1)}</strong>
          <div className="color-actions color-actions-single"><button type="button" className="game-button" onClick={() => dispatch({ type: 'continue', round: round - 1, now: performance.now() })}>Click to Continue</button></div>
        </div>
        <ColorHud difficulty={state.difficulty} top={<strong>Round complete</strong>} counter={`Round: ${round}/5`} />
      </>}
      {state.phase === 'active' && state.stage === 'guess' && <>
        <div className="color-reference-panes"><div style={{ background: pieman ? grayCss(grayFor(state.reference)) : rgbCss(state.reference) }} />
          <div style={{ background: pieman ? rgbCss(state.controls.rgb) : grayCss(state.gray) }} /></div>
        <div className={`color-control-panel${pieman ? '' : ' color-gray-panel'}`}>
          {pieman ? <ColorSliders controls={state.controls} locks={[0, 1, 2].map(index => index === state.lockedChannel)}
            onChange={(index, value) => dispatch({ type: 'adjust', index, value, round, now: performance.now() })} />
            : <ColorSlider label="Gray" value={state.gray} maximum={255} gradient={grayscaleGradient} onChange={value => dispatch({ type: 'gray', value, round, now: performance.now() })} />}
        </div>
        <div className="color-actions color-actions-single"><button type="button" className="game-button" onClick={() => dispatch({ type: 'submit', round, now: performance.now() })}>Submit</button></div>
        <ColorHud difficulty={state.difficulty} top={<strong>{pieman ? 'Match the gray lightness' : 'Guess the gray lightness'}</strong>} counter={`Round: ${round + 1}/5`} />
      </>}
      {state.phase === 'final' && <ColorResults score={score(state.attempts, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <table className="color-round-results"><thead><tr><th>Round</th><th>Target gray</th><th>Attempt</th><th>Points</th></tr></thead><tbody>{state.attempts.map((a, i) => <tr key={i}><td>{i + 1}</td>
          <td><span className="color-swatch" style={{ background: grayCss(grayFor(a.reference)) }} /></td><td>{typeof a.guess !== 'number' && <span className="color-swatch" aria-label="Attempt gray" style={{ background: grayCss(grayFor(a.guess)) }} />}<span className="color-swatch" aria-label={pieman ? 'Attempt color' : 'Attempt gray'} style={{ background: typeof a.guess === 'number' ? grayCss(a.guess) : rgbCss(a.guess) }} /></td><td>{roundScore(a, state.difficulty).toFixed(1)}</td></tr>)}</tbody></table>
      </ColorResults>}
    </ColorSurface>
  </ColorShell>
}
