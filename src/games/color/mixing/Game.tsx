import { useCallback } from 'react'
import { ColorHud, ColorMenu, ColorResults, ColorShell, ColorSurface } from '../shared/ColorUI'
import { ColorPicker } from '../shared/ColorPicker'
import { useClock } from '../shared/useClock'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { rgb888Css } from '../shared/colors.ts'
import type { RGB } from '../shared/colors.ts'
import { metadata } from './metadata.ts'
import { descriptions, durationMs, initialState, points, roundScore, score, transition } from './logic.ts'
import { mixtures } from './mixing.ts'
import { recordRules, result } from './records.ts'
import './game.css'

function Swatch({ color, label }: { color: RGB; label: string }) {
  return <div className="mixing-swatch" aria-label={label} style={{ background: rgb888Css(color) }} />
}
export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState(), transition, recordRules, result)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  const pieman = state.difficulty === 'pieman'
  useClock(state.phase === 'active' && state.stage === 'guess' && pieman, tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  const round = state.attempts.length
  const reviewed = state.attempts.at(-1)
  const puzzle = state.puzzle
  const predicted = pieman && state.controls.length === 2 ? mixtures(state.controls[0].rgb, state.controls[1].rgb) : []
  return <ColorShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <ColorSurface phase={state.phase}>
      {state.phase === 'title' && <ColorMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={points[state.difficulty] * 5}
        onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Five rounds. Reconstruct {pieman ? 'both colors from three mixtures' : 'the missing color from the mixture equation'} using hue and saturation/value controls.</p><p>{pieman ? 'Color A contributes 70% to RGB 70/30. Ten seconds per round; the current guesses submit automatically.' : 'Both sides use 50/50 linear-light RGB mixing. No time limit.'}</p><p>Scoring uses OKLab distance and accepts equivalent displayed mixtures.</p></>} />}
      {state.phase === 'active' && puzzle && <>
        {state.stage === 'review' && reviewed ? <div className="mixing-review">
          {reviewed.puzzle.originals.map((rgb, i) => <div key={i} className="mixing-review-pair"><strong>{pieman ? `Color ${i === 0 ? 'A' : 'B'}` : 'Missing color'}</strong><div className="color-comparison"><div><strong>Original</strong><Swatch color={rgb} label="Original color" /></div><div><strong>Attempt</strong><Swatch color={reviewed.guesses[i]} label="Attempt color" /></div></div></div>)}
          <strong>Points gained: {roundScore(reviewed, state.difficulty).toFixed(1)}</strong>
          <div className="color-actions color-actions-single"><button type="button" className="game-button" onClick={() => dispatch({ type: 'continue', round: round - 1, now: performance.now() })}>Click to Continue</button></div>
        </div> : <div className={`mixing-play${pieman ? ' mixing-pieman' : ''}`}>
          {pieman ? <div className="mixing-mixtures">{['RGB 50/50', 'Linear 50/50', 'RGB 70/30'].map((label, i) => <div key={label}><strong>{label}</strong><small>{i === 2 ? '70% A + 30% B' : '50% A + 50% B'}</small><Swatch color={puzzle.colors[i]} label={`${label} target`} /><Swatch color={predicted[i]} label={`${label} prediction`} /></div>)}</div>
            : <div className="mixing-equation"><div><strong>Guess</strong><Swatch color={state.controls[0].rgb} label="Guess preview" /></div><b>+</b><div><strong>Color 2</strong><Swatch color={puzzle.colors[0]} label="Color 2" /></div><b>=</b><div><strong>Color 3</strong><Swatch color={puzzle.colors[1]} label="Color 3" /></div>{state.difficulty === 'hard' && <><b>+</b><div><strong>Color 4</strong><Swatch color={puzzle.colors[2]} label="Color 4" /></div></>}</div>}
          {pieman && <div className="mixing-row-labels"><span>Target ↑</span><span>Prediction ↓</span></div>}
          <div className="mixing-pickers">{state.controls.map((controls, i) => <ColorPicker key={`${round}:${i}`} label={pieman ? `Color ${i === 0 ? 'A' : 'B'}` : 'Guess'} controls={controls}
            onChange={(index, value) => dispatch({ type: 'adjust', picker: i, index, value, round, now: performance.now() })} />)}</div>
          <div className="color-actions color-actions-single"><button type="button" className="game-button" onClick={() => dispatch({ type: 'submit', round, now: performance.now() })}>Submit</button></div>
        </div>}
        <ColorHud difficulty={state.difficulty} top={state.stage === 'review' ? <strong>Round complete</strong> : pieman ? <strong>Time left: {Math.max(0, (durationMs - (state.startedAt + state.elapsedMs - state.roundStartedAt)) / 1000).toFixed(1)}s</strong> : <strong>Reconstruct the missing color</strong>} counter={`Round: ${state.stage === 'review' ? round : round + 1}/5`} />
      </>}
      {state.phase === 'final' && <ColorResults score={score(state.attempts, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <table className="color-round-results"><thead><tr><th>Round</th><th>Original</th><th>Attempt</th><th>Points</th></tr></thead><tbody>{state.attempts.map((a, i) => <tr key={i}><td>{i + 1}</td><td>{a.puzzle.originals.map((c, j) => <span key={j} className="color-swatch" style={{ background: rgb888Css(c) }} />)}</td><td>{a.guesses.map((c, j) => <span key={j} className="color-swatch" style={{ background: rgb888Css(c) }} />)}</td><td>{roundScore(a, state.difficulty).toFixed(1)}</td></tr>)}</tbody></table>
      </ColorResults>}
    </ColorSurface>
  </ColorShell>
}
