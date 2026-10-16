import { useEffect, useRef, useState, type ReactNode } from 'react'
import { GameLayout } from '../../../components/GameLayout'
import { gameFieldSizeChanged } from '../../../components/gamePresentation.ts'
import type { GameFieldSize } from '../../../components/gamePresentation.ts'
import { useQuickRetryStart } from '../../../components/quickRetryContext.ts'
import { GameHud } from '../../../components/GameHud'
import { OnlineLeaderboard, PersonalLeaderboard } from '../../../components/Leaderboard'
import { saveMessages } from '../../../components/gameMessages'
import { personalTopTen } from '../../../data/gameRecords.ts'
import type { RecordRules, RunRecord, SaveOutcome } from '../../../types/records.ts'
import { difficultyNames, type Difficulty } from './run.ts'
import { contains, fitArea, type Area, type Point } from './geometry.ts'
import './aim.css'

export function AimShell<R extends RunRecord>({ title, difficulty, rules, stored, scoringVersion, precision, children, onMenu }: {
  title: string; difficulty: Difficulty; rules: RecordRules<R>; stored: { records: R[]; available: boolean }; scoringVersion: number; precision: 0 | 1 | 2; children: ReactNode; onMenu: () => void
}) {
  return <GameLayout title={title} onMenu={onMenu} personalRecords={<PersonalLeaderboard records={personalTopTen(stored.records, difficulty, scoringVersion, rules)} precision={precision} mode={difficultyNames[difficulty]} unavailable={!stored.available} />}
    onlineLeaderboard={<OnlineLeaderboard />}>{children}</GameLayout>
}
export function AimMenu({ title, difficulty, descriptions, maxPoints, instructions, onDifficulty, onPlay }: {
  title: string; difficulty: Difficulty; descriptions: Record<Difficulty, string>; maxPoints: number; instructions: ReactNode
  onDifficulty: (difficulty: Difficulty) => void; onPlay: () => void
}) {
  useQuickRetryStart(onPlay)
  return <div className="aim-menu"><h2>{title}</h2>
    <div className="aim-difficulties" aria-label="Difficulty">{(Object.keys(difficultyNames) as Difficulty[]).map(mode =>
      <button type="button" className="game-button" key={mode} aria-pressed={mode === difficulty} onClick={() => onDifficulty(mode)}>{difficultyNames[mode]}</button>)}</div>
    <div className="aim-description">{Object.values(descriptions).map(text => <p className="aim-description-reserve" aria-hidden="true" key={text}>{text}</p>)}<p>{descriptions[difficulty]}</p></div>
    <div className="aim-instructions">{instructions}<p>Max total points: {maxPoints}.</p></div>
    <button type="button" className="game-button aim-play" onClick={onPlay}>Play</button>
  </div>
}
export function AimHud({ difficulty, points, duration, elapsedMs, counter }: {
  difficulty: Difficulty; points: number; duration: number; elapsedMs: number; counter: string
}) {
  return <GameHud top={<><strong>Points: {points.toFixed(1)}</strong><span>Time left: {(Math.max(0, duration - elapsedMs) / 1000).toFixed(1)}s</span></>}
    left={`Difficulty: ${difficultyNames[difficulty]}`} right={counter} />
}
export function AimResults({ score, precision, saveOutcome, children, onReturn, onPlay }: {
  score: number; precision: 0 | 1 | 2; saveOutcome: SaveOutcome | null; children: ReactNode; onReturn: () => void; onPlay: () => void
}) {
  return <div className="aim-final"><h2>Your Results</h2><dl className="aim-result-details">{children}</dl><strong className="aim-final-score">Final Score: {score.toFixed(precision)}</strong>
    {saveOutcome && <p className="aim-save-message" role="status">{saveMessages[saveOutcome]}</p>}
    <div className="aim-result-buttons"><button className="game-button" onClick={onReturn}>Return</button><button className="game-button" onClick={onPlay}>Play Again</button></div>
  </div>
}
export function AimInvalid({ reason, onReturn, onPlay }: { reason: string; onReturn: () => void; onPlay: () => void }) {
  return <div className="aim-invalid"><h2>Run interrupted</h2><p>{reason}</p><p>This run was not saved.</p><button className="game-button" onClick={onReturn}>Return</button> <button className="game-button" onClick={onPlay}>Retry</button></div>
}
export function AimField({ area, children, onInput, onMove, onLeave, onResize }: {
  area: Area; children: ReactNode; onInput: (point: Point, now: number) => 'hit' | 'miss' | 'ignored'
  onMove?: (point: Point, now: number) => void; onLeave?: (now: number) => void; onResize: () => void
}) {
  const region = useRef<HTMLDivElement>(null)
  const touch = useRef<number | null>(null)
  const nextMarker = useRef(0)
  const markerTimers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const [markers, setMarkers] = useState<(Point & { id: number; missed: boolean })[]>([])
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const timers = markerTimers.current
    return () => { timers.forEach(clearTimeout); timers.clear() }
  }, [])
  const locate = (element: SVGSVGElement, x: number, y: number): Point | null => {
    const matrix = element.getScreenCTM()
    if (!matrix) return null
    const point = element.createSVGPoint()
    point.x = x
    point.y = y
    // Account for SVG's uniform scaling and fractional-pixel letterboxing.
    const local = point.matrixTransform(matrix.inverse())
    return { x: local.x, y: local.y }
  }
  useEffect(() => {
    const element = region.current!
    let previous: GameFieldSize | null = null
    const measure = () => {
      const bounds = element.getBoundingClientRect()
      const next = { width: element.clientWidth, height: element.clientHeight, displayWidth: bounds.width, displayHeight: bounds.height }
      if (previous && gameFieldSizeChanged(previous, next)) onResize()
      previous = next
      setSize(fitArea(next.width, next.height, area))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener('resize', measure)
    window.visualViewport?.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.visualViewport?.removeEventListener('resize', measure)
    }
  }, [area, onResize])
  return <div className="aim-field-region" ref={region}>
    <svg className="aim-field" role="img" aria-label="Aim play area" viewBox={`0 0 ${area.width} ${area.height}`} style={size}
      onContextMenu={event => event.preventDefault()}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        event.preventDefault()
        const point = locate(event.currentTarget, event.clientX, event.clientY)
        if (!point) return
        if (event.pointerType !== 'mouse') touch.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        const outcome = onInput(point, performance.now())
        if (contains(point, area) && outcome !== 'ignored') {
          const id = nextMarker.current++
          setMarkers(previous => [...previous, { ...point, id, missed: outcome === 'miss' }])
          const timer = setTimeout(() => {
            markerTimers.current.delete(timer)
            setMarkers(previous => previous.filter(marker => marker.id !== id))
          }, 500)
          markerTimers.current.add(timer)
        }
      }}
      onPointerMove={event => {
        if (!event.isPrimary || (event.pointerType !== 'mouse' && touch.current !== event.pointerId)) return
        const point = locate(event.currentTarget, event.clientX, event.clientY)
        if (point) onMove?.(point, performance.now())
      }}
      onPointerUp={event => {
        if (event.pointerType !== 'mouse') { touch.current = null; onLeave?.(performance.now()) }
      }}
      onPointerCancel={() => { touch.current = null; onLeave?.(performance.now()) }}
      onLostPointerCapture={event => { if (event.pointerType !== 'mouse') { touch.current = null; onLeave?.(performance.now()) } }}
      onPointerLeave={() => onLeave?.(performance.now())}>
      <rect className="aim-field-background" width={area.width} height={area.height} />
      {children}
      <g className="aim-click-markers" aria-hidden="true">
        {markers.map(marker => <circle key={marker.id} className={marker.missed ? 'aim-click-miss' : undefined} cx={marker.x} cy={marker.y} r={Math.min(area.width, area.height) / 125} />)}
      </g>
    </svg>
  </div>
}
