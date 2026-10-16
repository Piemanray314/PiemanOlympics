import { observe } from './telemetry.ts'
import { gameFieldSizeChanged, gamePointer } from '../../../components/gamePresentation.ts'
import { useEffect, useRef } from 'react'
import { SpeedShell, RunHud } from '../shared/SpeedShell'
import { SpeedMenu, SpeedResults } from '../shared/SpeedUI'
import { useRecordRun } from '../shared/useRecordRun'
import { metadata } from './metadata.ts'
import { clockwise, descriptions, DURATION, initialState, maxPoints, MAX_FRAME_GAP, rotationsPerSecond, score, transition, SCORING_VERSION, penaltyPoints } from './logic.ts'
import { recordRules, result } from './records.ts'
import './game.css'

export default function Game() {
  const { state, current, dispatch, stored, saveOutcome } = useRecordRun(initialState, transition, recordRules, result, observe)
  const canvas = useRef<HTMLCanvasElement>(null)
  const pointer = useRef<number | null>(null)
  const lastFrame = useRef(0)
  const trail = useRef<{ x: number; y: number; at: number }[]>([])
  const playing = state.phase === 'ready' || state.phase === 'active'
  useEffect(() => {
    if (!playing) return
    const element = canvas.current!
    let frame = 0
    let width = element.clientWidth
    let height = element.clientHeight
    let display = element.getBoundingClientRect()
    const resize = () => {
      const nextWidth = element.clientWidth
      const nextHeight = element.clientHeight
      const nextDisplay = element.getBoundingClientRect()
      if (current.current.phase === 'active' && gameFieldSizeChanged(
        { width, height, displayWidth: display.width, displayHeight: display.height },
        { width: nextWidth, height: nextHeight, displayWidth: nextDisplay.width, displayHeight: nextDisplay.height },
      )) dispatch({ type: 'invalidate', now: performance.now(), reason: 'The playfield changed size.' })
      width = nextWidth
      height = nextHeight
      display = nextDisplay
      const viewScale = Number(getComputedStyle(element).getPropertyValue('--game-view-scale')) || 1
      const scale = Math.min(2, (window.devicePixelRatio || 1) * viewScale)
      element.width = Math.round(width * scale)
      element.height = Math.round(height * scale)
      element.getContext('2d')?.setTransform(scale, 0, 0, scale, 0, 0)
    }
    resize()
    const observer = new ResizeObserver(resize)
    observer.observe(element)
    window.addEventListener('resize', resize)
    window.visualViewport?.addEventListener('resize', resize)
    const invalidate = () => { if (current.current.phase === 'active') dispatch({ type: 'invalidate', now: performance.now(), reason: 'The window lost focus or the tab was hidden.' }) }
    const visibility = () => { if (document.hidden) invalidate() }
    window.addEventListener('blur', invalidate)
    document.addEventListener('visibilitychange', visibility)
    const paint = (now: number) => {
      if (current.current.phase === 'active') {
        if (lastFrame.current && now - lastFrame.current > MAX_FRAME_GAP) dispatch({ type: 'invalidate', now, reason: 'A frame gap exceeded 100ms.', force: true })
        else dispatch({ type: 'tick', now })
      }
      lastFrame.current = now
      const context = element.getContext('2d')
      if (context) {
        context.clearRect(0, 0, width, height)
        const size = Math.min(width, height)
        if (current.current.difficulty !== 'normal') {
          context.fillStyle = '#e63242'
          const border = size * 0.05
          context.fillRect(0, 0, width, border)
          context.fillRect(0, height - border, width, border)
          context.fillRect(0, border, border, height - border * 2)
          context.fillRect(width - border, border, border, height - border * 2)
          context.beginPath()
          context.arc(width / 2, height / 2, size * 0.1, 0, Math.PI * 2)
          context.fill()
        }
        context.fillStyle = '#173b59'
        context.beginPath()
        context.arc(width / 2, height / 2, 4, 0, Math.PI * 2)
        context.fill()
        trail.current = trail.current.filter((p) => p.at > now - 400)
        context.lineWidth = 3
        context.lineCap = 'round'
        for (let i = 1; i < trail.current.length; i++) {
          const p = trail.current[i]
          context.strokeStyle = `rgba(23,59,89,${Math.max(0, 1 - (now - p.at) / 400)})`
          context.beginPath()
          context.moveTo(trail.current[i - 1].x, trail.current[i - 1].y)
          context.lineTo(p.x, p.y)
          context.stroke()
        }
      }
      if (current.current.phase === 'ready' || current.current.phase === 'active') frame = requestAnimationFrame(paint)
    }
    frame = requestAnimationFrame(paint)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', resize)
      window.visualViewport?.removeEventListener('resize', resize)
      window.removeEventListener('blur', invalidate)
      document.removeEventListener('visibilitychange', visibility)
      if (pointer.current !== null && element.hasPointerCapture(pointer.current)) element.releasePointerCapture(pointer.current)
      pointer.current = null
      trail.current = []
    }
  }, [playing, current, dispatch])
  const play = () => { trail.current = []; pointer.current = null; lastFrame.current = 0; dispatch({ type: 'start' }) }
  return <SpeedShell title={metadata.name} onMenu={() => dispatch({ type: 'menu' })} precision={metadata.scorePrecision} difficulty={state.difficulty} rules={recordRules} stored={stored} scoringVersion={SCORING_VERSION}>
    <div className="speed-surface speed-rotation speed-colored-field" data-phase={state.phase}>
      {state.phase === 'title' && <SpeedMenu title={metadata.name} difficulty={state.difficulty} descriptions={descriptions} maxPoints={maxPoints[state.difficulty]}
        onDifficulty={(difficulty) => dispatch({ type: 'difficulty', difficulty })} onPlay={play}
        timing="10 seconds, starting when you press and hold."
        instructions={<><p>Hold one click or touch and circle the center dot until time runs out.</p>{state.difficulty !== 'normal' && <p>Touching red costs {state.difficulty === 'hard' ? 10 : 5} points per second.</p>}</>} />}
      {playing && <>
        <canvas ref={canvas} className="rotation-canvas" aria-label="Hold and circle the center dot"
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0 || current.current.phase !== 'ready') return
            event.preventDefault()
            const box = event.currentTarget.getBoundingClientRect()
            const point = gamePointer(event.clientX, event.clientY, box, event.currentTarget.clientWidth, event.currentTarget.clientHeight)
            const now = performance.now()
            pointer.current = event.pointerId
            lastFrame.current = now
            trail.current = [{ ...point, at: now }]
            event.currentTarget.setPointerCapture(event.pointerId)
            dispatch({ type: 'hold', now, point, width: event.currentTarget.clientWidth, height: event.currentTarget.clientHeight })
          }} onPointerMove={(event) => {
            if (event.pointerId !== pointer.current || current.current.phase !== 'active') return
            event.preventDefault()
            const box = event.currentTarget.getBoundingClientRect()
            const coalesced = event.nativeEvent.getCoalescedEvents?.() ?? []
            for (const sample of coalesced.length ? coalesced : [event.nativeEvent]) {
              const point = gamePointer(sample.clientX, sample.clientY, box, event.currentTarget.clientWidth, event.currentTarget.clientHeight)
              const now = Math.min(performance.now(), Math.max(current.current.lastAt, sample.timeStamp))
              trail.current.push({ ...point, at: now })
              dispatch({ type: 'move', point, now })
            }
          }} onPointerUp={(event) => { if (event.pointerId === pointer.current) dispatch({ type: 'invalidate', now: performance.now(), reason: 'You released before the run finished.' }) }}
          onPointerCancel={() => dispatch({ type: 'invalidate', now: performance.now(), reason: 'The pointer gesture was cancelled.' })}
          onLostPointerCapture={() => dispatch({ type: 'invalidate', now: performance.now(), reason: 'The pointer gesture ended.' })} />
        {state.phase === 'ready' && <p className="speed-ready">Press and hold, then circle the dot.</p>}
        {state.difficulty === 'pieman' && <div className="rotation-direction">{clockwise(state.elapsedMs) ? 'Clockwise ↻' : 'Counterclockwise ↺'}</div>}
        <div className="rotation-hud"><RunHud difficulty={state.difficulty} top={<><strong>{rotationsPerSecond(state).toFixed(1)} rotations/s</strong><span>Time left: {(Math.max(0, DURATION - state.elapsedMs) / 1000).toFixed(1)}s</span></>} bottom={`${state.rotations.toFixed(1)} rotations`} /></div>
      </>}
      {state.phase === 'invalid' && <div className="speed-invalid"><h2>Run invalidated</h2><p>{state.reason}</p><p>This run was not saved.</p><button className="game-button" onClick={() => dispatch({ type: 'menu' })}>Return</button> <button className="game-button" onClick={play}>Retry</button></div>}
      {state.phase === 'final' && <SpeedResults score={score(state.rotations, state.penaltyMs, state.difficulty)} precision={metadata.scorePrecision} saveOutcome={saveOutcome} onReturn={() => dispatch({ type: 'menu' })} onPlay={play}>
        <dl className="speed-result-details"><dt>Rotations</dt><dd>{state.rotations.toFixed(1)}</dd><dt>Time touching red</dt><dd>{(state.penaltyMs / 1000).toFixed(1)}s</dd><dt>Penalty</dt><dd>{penaltyPoints(state.penaltyMs, state.difficulty).toFixed(1)} points</dd></dl>
      </SpeedResults>}
    </div>
  </SpeedShell>
}
