import { observe } from './telemetry.ts'
import { useCallback } from 'react'
import { ColorBoard, ColorHud, ColorMenu, ColorResults, ColorShell, ColorSurface } from '../shared/ColorUI'
import { useRecordRun } from '../../../components/useGameRecordRun'
import { useClock } from '../shared/useClock'
import { colorInk, rgbCss } from '../shared/colors.ts'
import { metadata } from './metadata.ts'
import { descriptions, durationMs, initialState, score, sizes, softcaps, transition } from './logic.ts'
import { recordRules, result } from './records.ts'

export default function Game() {
  const { state, dispatch, stored, saveOutcome } = useRecordRun(initialState(), transition, recordRules, result, observe)
  const tick = useCallback((now: number) => dispatch({ type: 'tick', now }), [dispatch])
  useClock(state.phase === 'active', tick)
  const play = () => dispatch({ type: 'start', now: performance.now() })
  return <ColorShell version={metadata.scoringVersion} title={metadata.name} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} onMenu={state.phase === 'active' ? () => dispatch({ type: 'menu' }) : undefined}>
    <ColorSurface phase={state.phase}>
      {state.phase === 'title' && <ColorMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={null} onDifficulty={difficulty => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        instructions={<><p>Find {state.difficulty === 'pieman' ? 'all different squares' : 'the different square'}. Wrong guesses reveal the answer for one second.</p>{state.difficulty === 'pieman' && <p>One point per correct difference and three per completed board.</p>}<p>30 seconds. Softcap: {softcaps[state.difficulty]} points; further points are earned 10× slower.</p></>} />}
      {state.phase === 'active' && state.board && <>
        <ColorBoard columns={sizes[state.difficulty]} onInput={(cell, point) => dispatch({ type: 'input', cell, point, board: state.board!.number, now: performance.now() })}
          tiles={Array.from({ length: sizes[state.difficulty] ** 2 }, (_, cell) => {
            const target = state.board!.targets.find(t => t.cell === cell)
            const rgb = target?.rgb ?? state.board!.base
            return { id: cell, key: `${state.board!.number}:${cell}`, color: 'white', label: `Square ${cell + 1}`, style: { fill: rgbCss(rgb) }, symbolColor: colorInk(rgb),
              disabled: state.frozenUntil !== null || state.selected.includes(cell), symbol: cell === state.wrongCell ? '×' : target && (state.frozenUntil !== null || state.selected.includes(cell)) ? '✓' : undefined }
          })} />
        <ColorHud difficulty={state.difficulty} top={<><strong>Score: {score(state.cleared, state.difficulty, state.identified).toFixed(1)}</strong><span>Time left: {((durationMs - state.elapsedMs) / 1000).toFixed(1)}s</span>
          {score(state.cleared, state.difficulty, state.identified) >= softcaps[state.difficulty] && <span>Softcapped</span>}</>} counter={`Boards: ${state.cleared}`} />
      </>}
      {state.phase === 'final' && <ColorResults score={score(state.cleared, state.difficulty, state.identified)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="color-result-details"><dt>Boards cleared</dt><dd>{state.cleared}</dd>{state.difficulty === 'pieman' && <><dt>Differences identified</dt><dd>{state.identified}</dd></>}<dt>Incorrect guesses</dt><dd>{state.wrong}</dd></dl>
      </ColorResults>}
    </ColorSurface>
  </ColorShell>
}
