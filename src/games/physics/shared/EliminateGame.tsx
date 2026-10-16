import { useCallback, useEffect, useRef, useState } from 'react'
import { GameLayout } from '../../../components/GameLayout'
import { QuickRetryStart } from '../../../components/QuickRetryStart.tsx'
import { LeaderboardCopyButton } from '../../../components/LeaderboardCopyButton.tsx'
import { usePhysicsReplays } from '../../../components/usePhysicsReplays.ts'
import type { PhysicsReplayAuthorization } from '../../../data/physicsReplayAccess.ts'
import type { PhysicsReplayDetail, PhysicsReplayEntry } from '../../../types/physicsReplay.ts'
import { GameHud } from '../../../components/GameHud'
import { useRunIntegrity } from '../../../components/runIntegrityContext'
import { useOnlineRun } from '../../../components/onlineRunContext.ts'
import { DEFAULT_MASS_INDEX, ENGINE_VERSION, initialState, massMultipliers, optionCosts, precise, settings, shotCost, transition, PHYSICS_REVISION } from './eliminateLogic.ts'
import type { Difficulty, Phase, Point, Shot } from './eliminateLogic.ts'
import { initializePhysics, Simulation } from './eliminatePhysics.ts'
import { canViewReplay, Playback, ReplayInputError, REPLAY_WARNING } from './eliminatePlayback.ts'
import { recordCost } from './eliminateRecords.ts'
import type { AttemptStatus, GameRecord } from './eliminateRecords.ts'
import type { GameMetadata } from '../../../types/game.ts'
import type { Setup, scoringDifficulties } from './eliminateLogic.ts'
import type { createEliminateRecords } from './eliminateRecords.ts'
import './physics.css'
import './eliminate.css'

const storage = { getItem: (key: string) => localStorage.getItem(key), setItem: (key: string, value: string) => localStorage.setItem(key, value) }
interface Gesture { pointerId: number; radius: number; massIndex: number; start: Point; release: Point }
interface Session { simulation: Simulation; record: GameRecord; checkpoint: number; authorization: PhysicsReplayAuthorization | null }

interface EliminateDefinition {
  metadata: GameMetadata & { scoringVersion: number }
  difficulties: ReturnType<typeof scoringDifficulties>
  createSetup: (difficulty?: Difficulty) => Setup
  points: (difficulty: Difficulty, cost: number) => number
  records: ReturnType<typeof createEliminateRecords>
}

export default function EliminateGame({ definition }: { definition: EliminateDefinition }) {
  const { metadata, difficulties, createSetup, points } = definition
  const { loadArchive, recordPoints, saveAttempt, validateRecord, currentRecord, currentVersion, replayMatches } = definition.records
  const integrity = useRunIntegrity()
  const online = useOnlineRun()
  const [phase, setPhase] = useState<Phase>(initialState.phase)
  const phaseRef = useRef<Phase>(initialState.phase)
  const [difficulty, setDifficulty] = useState<Difficulty>('normal')
  const difficultyRef = useRef<Difficulty>('normal')
  const { board: globalBoard, message: globalMessage, submit, captureUpload, loadReplay, validate: validateReplay, uploadPlayerId, moderatorId } = usePhysicsReplays(difficulty, currentVersion(), metadata.id)
  const [ready, setReady] = useState(false)
  const [engineError, setEngineError] = useState('')
  const [radius, setRadius] = useState(4)
  const radiusRef = useRef(radius)
  const [massIndex, setMassIndex] = useState(DEFAULT_MASS_INDEX)
  const massRef = useRef(massIndex)
  const [aiming, setAiming] = useState(false)
  const [hud, setHud] = useState({ cost: 0, remaining: createSetup().level.blocks.length, shots: 0 })
  const [saved, setSaved] = useState(() => loadArchive(storage))
  const [saveMessage, setSaveMessage] = useState('')
  const [replayMessage, setReplayMessage] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const session = useRef<Session | null>(null)
  const playback = useRef<{ player: Playback; record: GameRecord; global?: PhysicsReplayDetail; moderatorId: string | null; reported: boolean } | null>(null)
  const replayRequest = useRef(0)
  const replayLoading = useRef(false)
  const gesture = useRef<Gesture | null>(null)
  const suppressClick = useRef(false)
  const alive = useRef(true)
  const movePhase = useCallback((next: Phase) => {
    const accepted = transition({ phase: phaseRef.current, difficulty: difficultyRef.current }, { type: next === 'title' ? 'menu' : next === 'active' ? 'start' : next === 'replay' ? 'replay' : 'finish' }).phase
    integrity.advance(phaseRef.current, accepted)
    online?.advance(phaseRef.current, accepted, difficultyRef.current)
    phaseRef.current = accepted
    if (alive.current) setPhase(accepted)
  }, [integrity, online])
  const persist = useCallback((current: Session, status: AttemptStatus = 'running', update = true) => {
    const now = new Date().toISOString()
    current.record.details.tick = current.simulation.tick
    current.record.details.cleared = current.simulation.cleared
    current.record.details.status = status
    current.record.details.finishedAt = status === 'running' ? null : now
    current.record.details.cost = current.simulation.totalCost
    current.record.score = points(current.record.difficultyId as Difficulty, current.simulation.totalCost)
    current.record.impure = integrity.impure
    if (status !== 'running') current.record.completedAt = now
    const success = saveAttempt(current.record, storage)
    if (update && alive.current) {
      setSaved(loadArchive(storage))
      setSaveMessage(success ? status === 'running' ? 'Recovery draft saved locally.' : status === 'cleared' ? 'Clear recorded - The best ten replays per difficulty are kept locally.' : 'Attempt ended - Only cleared Top 10 replays are retained.' : 'Inputs could not be saved. Export this attempt before leaving.')
    }
    return success
  }, [integrity, loadArchive, points, saveAttempt])
  const cancelGesture = useCallback(() => {
    const current = gesture.current
    gesture.current = null
    if (current && canvas.current?.hasPointerCapture(current.pointerId)) canvas.current.releasePointerCapture(current.pointerId)
    if (alive.current) setAiming(false)
  }, [])
  const finish = useCallback((status: AttemptStatus, update = true) => {
    cancelGesture()
    const current = session.current
    if (!current || current.record.details.status !== 'running') return
    persist(current, status, update)
    if (status === 'cleared') void submit(structuredClone(current.record), current.authorization)
    if (update && alive.current) {
      setHud({ cost: current.simulation.totalCost, remaining: current.simulation.remaining, shots: current.record.details.shots.length })
      movePhase('final')
    }
  }, [cancelGesture, movePhase, persist, submit])
  useEffect(() => {
    alive.current = true
    let cancelled = false
    void initializePhysics().then(() => {
      if (cancelled) return
      if (phaseRef.current === 'active' && !session.current || phaseRef.current === 'replay' && !playback.current) movePhase('title')
      setReady(true)
    }).catch(() => { if (!cancelled) setEngineError('The physics engine could not load. Refresh to retry.') })
    const pageHide = () => {
      if (phaseRef.current === 'replay') {
        playback.current?.player.free()
        playback.current = null
        movePhase('title')
      } else finish('abandoned')
    }
    window.addEventListener('pagehide', pageHide)
    return () => {
      cancelled = true
      alive.current = false
      window.removeEventListener('pagehide', pageHide)
      finish('abandoned', false)
      session.current?.simulation.free()
      session.current = null
      playback.current?.player.free()
      playback.current = null
    }
  }, [finish, movePhase])
  const start = () => {
    if (!ready || phaseRef.current === 'active' || phaseRef.current === 'replay') return
    cancelGesture()
    replayRequest.current++
    replayLoading.current = false
    if (session.current?.record.details.status === 'running') finish('abandoned')
    session.current?.simulation.free()
    const definition = createSetup(difficultyRef.current)
    const simulation = new Simulation(definition)
    const now = new Date().toISOString()
    const record: GameRecord = { runId: crypto.randomUUID(), gameId: metadata.id, difficultyId: difficultyRef.current, scoringVersion: metadata.scoringVersion, completedAt: now, score: 0,
      details: { engineVersion: ENGINE_VERSION, physicsRevision: PHYSICS_REVISION, setup: definition, shots: [], tick: 0, cleared: 0, status: 'running', startedAt: now, finishedAt: null, verification: 'unverified' } }
    session.current = { simulation, record, checkpoint: 0, authorization: uploadPlayerId ? captureUpload() : null }
    movePhase('active')
    persist(session.current)
    setHud({ cost: 0, remaining: simulation.remaining, shots: 0 })
    setReplayMessage('')
  }
  const menu = useCallback(() => {
    replayRequest.current++
    replayLoading.current = false
    finish('abandoned')
    session.current?.simulation.free()
    playback.current?.player.free()
    playback.current = null
    setReplayMessage('')
    movePhase('title')
  }, [finish, movePhase])
  useEffect(() => {
    if (phase !== 'active' && phase !== 'replay') return
    const watching = phase === 'replay'
    const simulation = watching ? playback.current?.player.simulation : session.current?.simulation
    if (!simulation) return
    const config = simulation.definition.settings
    const element = canvas.current!
    const region = element.parentElement!
    const board = region.parentElement!
    const context = element.getContext('2d')!
    let frame = 0
    let last = 0
    let accumulated = 0
    let lastHud = 0
    const measure = () => {
      const uiScale = Math.max(0.8, Math.min(1.5, board.clientWidth / 620, board.clientHeight / 320))
      board.style.setProperty('--eliminate-ui-scale', String(uiScale))
      const scale = Math.min(region.clientWidth / config.width, region.clientHeight / config.height)
      const width = config.width * scale
      const height = config.height * scale
      element.style.width = `${width}px`
      element.style.height = `${height}px`
      const ratio = Math.min(devicePixelRatio || 1, 2)
      element.width = Math.max(1, Math.round(width * ratio))
      element.height = Math.max(1, Math.round(height * ratio))
    }
    const draw = () => {
      context.setTransform(element.width / config.width, 0, 0, element.height / config.height, 0, 0)
      context.fillStyle = '#f0f0f0'
      context.fillRect(0, 0, config.width, config.height)
      for (const object of simulation.views()) {
        context.save()
        context.translate(object.x, object.y)
        context.rotate(object.angle)
        context.fillStyle = object.kind === 'block' ? object.material === 'red' ? difficulties.pieman.color : object.material === 'yellow' ? difficulties.hard.color : difficulties.normal.color : object.kind === 'ball' ? '#73777a' : '#9a9a9a'
        if (object.radius) { context.beginPath(); context.arc(0, 0, object.radius, 0, Math.PI * 2); context.fill() }
        else context.fillRect(-object.width / 2, -object.height / 2, object.width, object.height)
        context.restore()
      }
      const preview = gesture.current
      if (preview) {
        const blocked = simulation.obstructed(preview.start, preview.radius)
        context.fillStyle = blocked ? '#e45252' : '#73777a'
        context.globalAlpha = 0.6
        context.beginPath(); context.arc(preview.start.x, preview.start.y, preview.radius, 0, Math.PI * 2); context.fill()
        context.globalAlpha = 1
        const dx = preview.start.x - preview.release.x
        const dy = preview.start.y - preview.release.y
        const length = Math.sqrt(dx * dx + dy * dy)
        const scale = Math.min(1, settings.maxDrag / (length || 1))
        context.strokeStyle = blocked ? '#ba3535' : '#505457'
        context.lineWidth = 0.45
        context.beginPath(); context.moveTo(preview.start.x, preview.start.y); context.lineTo(preview.start.x + dx * scale, preview.start.y + dy * scale); context.stroke()
      }
    }
    const animate = (now: number) => {
      if (phaseRef.current !== phase) return
      if (!document.hidden) {
        if (last) accumulated += (now - last) / 1000
        last = now
        let steps = 0
        try {
          while (accumulated >= config.dt && steps++ < 8) {
            if (watching) {
              if (playback.current!.player.finished) { accumulated = 0; break }
              try { playback.current!.player.step() }
              catch (error) {
                const current = playback.current!
                if (error instanceof ReplayInputError && current.global && !current.reported) { current.reported = true; void validateReplay(current.global, false, current.moderatorId) }
                throw error
              }
            } else simulation.step()
            accumulated -= config.dt
            if (!watching && simulation.remaining === 0) { finish('cleared'); return }
          }
          // Keep the backlog; render rate never changes or drops physics steps.
          draw()
          if (now - lastHud > 100) {
            setHud({ cost: simulation.totalCost, remaining: simulation.remaining, shots: watching ? playback.current!.player.shotsPlayed : session.current!.record.details.shots.length })
            lastHud = now
          }
          if (watching) {
            const current = playback.current!
            if (current.player.finished) {
              const matches = replayMatches(current.record, simulation.signature())
              if (current.global && !current.reported) { current.reported = true; void validateReplay(current.global, matches, current.moderatorId) }
              if (!matches) throw Error('Replay outcome or points differ from the saved attempt.')
            }
            if (current.player.exitDue(now)) { menu(); return }
          } else if (simulation.tick - session.current!.checkpoint >= 60) {
            session.current!.checkpoint = simulation.tick
            persist(session.current!)
          }
        } catch (error) {
          menu()
          setReplayMessage(error instanceof Error ? error.message : 'Replay failed.')
          return
        }
      } else last = 0
      frame = requestAnimationFrame(animate)
    }
    const blur = () => { cancelGesture(); last = 0; if (!watching && session.current) persist(session.current) }
    const visibility = () => { if (document.hidden) blur() }
    const observer = new ResizeObserver(measure)
    observer.observe(region)
    window.addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)
    measure()
    if (watching) element.scrollIntoView({ block: 'center' })
    frame = requestAnimationFrame(animate)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('blur', blur)
      document.removeEventListener('visibilitychange', visibility)
      cancelGesture()
    }
  }, [phase, cancelGesture, difficulties, finish, menu, persist, replayMatches, validateReplay])
  const locate = (x: number, y: number) => {
    const rect = canvas.current!.getBoundingClientRect()
    return precise({ x: Math.max(-150, Math.min(300, (x - rect.left) / rect.width * settings.width)), y: Math.max(-100, Math.min(200, (y - rect.top) / rect.height * settings.height)) })
  }
  const exportRuns = () => {
    const archive = loadArchive(storage)
    const current = session.current?.record
    const records = [...archive.records.filter(r => r.runId !== current?.runId), ...(current ? [structuredClone(current)] : archive.draft ? [archive.draft] : [])]
    const url = URL.createObjectURL(new Blob([JSON.stringify({ schemaVersion: 1, records }, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = metadata.id + '-inputs.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
  }
  const viewReplay = (record: GameRecord, global?: PhysicsReplayDetail) => {
    if (!canViewReplay(phaseRef.current) || playback.current) { setReplayMessage(REPLAY_WARNING); return }
    if (!ready) { setReplayMessage('Physics is still loading. Try again shortly.'); return }
    try {
      if (!validateRecord(record)) throw new ReplayInputError('Replay inputs are invalid.')
      if (record.details.engineVersion !== ENGINE_VERSION || (record.details.physicsRevision ?? 1) !== PHYSICS_REVISION) throw Error('Old version: this attempt needs its original physics engine to replay.')
      const player = new Playback(record.details.setup, record.details.shots, record.details.tick)
      session.current?.simulation.free()
      playback.current = { player, record, global, moderatorId, reported: false }
      setHud({ cost: player.simulation.totalCost, remaining: player.simulation.remaining, shots: player.shotsPlayed })
      setReplayMessage('')
      movePhase('replay')
    } catch (error) {
      if (error instanceof ReplayInputError && global) void validateReplay(global, false, moderatorId)
      setReplayMessage(error instanceof Error ? error.message : 'Replay failed.')
    }
  }
  const viewGlobalReplay = async (entry: PhysicsReplayEntry) => {
    if (!canViewReplay(phaseRef.current) || playback.current || replayLoading.current) { setReplayMessage(REPLAY_WARNING); return }
    const request = ++replayRequest.current
    replayLoading.current = true
    try {
      const detail = await loadReplay(entry.id)
      if (!alive.current || request !== replayRequest.current) return
      if (!canViewReplay(phaseRef.current)) { setReplayMessage(REPLAY_WARNING); return }
      if (!validateRecord(detail.record) || detail.record.score !== detail.entry.points || recordCost(detail.record) !== detail.entry.cost) { void validateReplay(detail, false, moderatorId); throw Error('Replay inputs or points are invalid.') }
      if (!detail.entry.oldVersion && !currentRecord(detail.record)) throw Error('Physics or level updated. Refresh to view this replay.')
      viewReplay(detail.record, detail)
    } catch (error) { if (alive.current && request === replayRequest.current) setReplayMessage(error instanceof Error ? error.message : 'Replay could not load.') }
    finally { if (request === replayRequest.current) replayLoading.current = false }
  }
  const globalRow = (entry: PhysicsReplayEntry) => <li key={entry.id}><div className="eliminate-record"><span><a href={`#profile/user/${entry.player.accountNumber}`}>{entry.player.name}</a><br /><strong>{entry.points} points</strong> <small>(Cost: {entry.cost})</small><br /><small className={`eliminate-validation ${entry.validation}`}>{entry.validation === 'validated' ? 'Validated' : entry.validation === 'invalidated' ? 'Invalidated' : 'Unverified'}</small>{entry.oldVersion && <small className="eliminate-old"> - Old version</small>}</span>{moderatorId && <LeaderboardCopyButton key={entry.id} id={entry.id} kind="replay" />}<button className="game-button" aria-label={`Play replay by ${entry.player.name}`} onClick={() => { void viewGlobalReplay(entry) }}>▶</button></div></li>
  return <GameLayout title={metadata.name} onMenu={phase === 'replay' ? undefined : menu}
    onlineStatus={{ eligible: !!uploadPlayerId, submission: globalMessage, description: <p className="eliminate-online-status">{uploadPlayerId ? 'Online eligible - Completed clears submit automatically to Global Top 10.' : 'Local play - Sign in and enable automatic submission for Global Top 10.'}</p> }}
    personalRecords={<section className="leaderboard-panel eliminate-archive"><h2>Local Top 10</h2><p>{difficulties[difficulty].name} - Highest points wins</p><p>{saved.available ? 'Ten best cleared replays per difficulty.' : 'Existing archive is unavailable and has been preserved.'}</p><button className="game-button" onClick={exportRuns}>Export saved inputs</button><p role="alert">{replayMessage}</p><ol>{saved.records.filter(r => r.difficultyId === difficulty).map((r, index) => <li key={r.runId}><div className="eliminate-record"><span><strong>{recordPoints(r)} points</strong> <small>(Cost: {recordCost(r)})</small>{!currentRecord(r) && <small className="eliminate-old"> - Old version</small>}</span><button className="game-button" aria-label={`Play replay ${index + 1}`} onClick={() => { if (replayLoading.current) setReplayMessage(REPLAY_WARNING); else viewReplay(r) }}>▶</button></div></li>)}</ol></section>}
    onlineLeaderboard={<section className="leaderboard-panel eliminate-archive"><h2>Global Top 10</h2><p>{difficulties[difficulty].name} - Best clear per player</p><p role="status">{globalMessage}</p><ol>{globalBoard?.entries.map(globalRow)}</ol>{globalBoard && globalBoard.entries.length === 0 && <p>No global replays yet.</p>}{!!globalBoard?.oldEntries.length && <><h3>Old version</h3><p>Retained for one week after an update.</p><ol>{globalBoard.oldEntries.map(globalRow)}</ol></>}</section>}>
    <QuickRetryStart onPlay={start} />
    <div className="physics-surface eliminate-surface" data-phase={phase} onPointerDownCapture={event => { if (event.target !== canvas.current) suppressClick.current = false }} onKeyDownCapture={() => { suppressClick.current = false }} onClickCapture={event => { if (suppressClick.current) { suppressClick.current = false; event.preventDefault(); event.stopPropagation() } }}>
      {phase === 'title' && <div className="physics-menu"><h2>{metadata.name}</h2><div className="physics-difficulties">{(Object.keys(difficulties) as Difficulty[]).map(mode => <button key={mode} className="game-button" aria-pressed={difficulty === mode} onClick={() => {
        replayRequest.current++
        replayLoading.current = false
        const selected = transition({ phase: phaseRef.current, difficulty: difficultyRef.current }, { type: 'difficulty', difficulty: mode }).difficulty as Difficulty
        difficultyRef.current = selected
        setDifficulty(selected)
        online?.advance('title', 'title', selected)
      }}>{difficulties[mode].name}</button>)}</div><p>{metadata.description}</p><div className="physics-instructions"><p>Choose a ball size and mass. Hold anywhere clear, pull back, then release.</p><p>Red previews cannot be launched. Size and mass costs multiply.</p><p>{difficulties[difficulty].material.replace(/^./, color => color.toUpperCase())} blocks - One level - Minimize total cost.</p><p>Max total points: {difficulties[difficulty].maxPoints}</p></div><button className="game-button physics-play" disabled={!ready} onClick={start}>{ready ? 'Play' : 'Loading physics…'}</button>{engineError && <p role="alert">{engineError}</p>}</div>}
      {(phase === 'active' || phase === 'replay') && <>
        <div className="eliminate-cost">Cost: {hud.cost}</div>
        <div className="eliminate-board">{phase === 'active' && <div className="eliminate-controls"><div className="eliminate-sliders">
          <div className="eliminate-slider"><label htmlFor="eliminate-size">Size</label><output htmlFor="eliminate-size">{radius}</output><input id="eliminate-size" aria-label="Ball radius" type="range" min={settings.minRadius} max={settings.maxRadius} step="1" value={radius} disabled={aiming} onChange={event => { if (gesture.current) return; const value = Number(event.target.value); radiusRef.current = value; setRadius(value) }} /></div>
          <div className="eliminate-slider"><label htmlFor="eliminate-mass">Mass</label><output htmlFor="eliminate-mass">{massMultipliers[massIndex]}x</output><input id="eliminate-mass" aria-label="Ball mass" aria-valuetext={`${massMultipliers[massIndex]}x`} type="range" min="0" max={optionCosts.length - 1} step="1" value={massIndex} disabled={aiming} onChange={event => { if (gesture.current) return; const value = Number(event.target.value); massRef.current = value; setMassIndex(value) }} /></div>
        </div><span className="eliminate-selection-cost">Cost: {shotCost({ radius, massIndex })}</span></div>}
          <div className="eliminate-stage"><canvas ref={canvas} className="eliminate-canvas" role="img" aria-label="Eliminate play area" onContextMenu={event => event.preventDefault()}
            onPointerDown={event => {
              if (phaseRef.current === 'replay') { event.preventDefault(); suppressClick.current = true; return }
              if (gesture.current || !event.isPrimary || event.button !== 0 || phaseRef.current !== 'active') return
              event.preventDefault()
              const start = locate(event.clientX, event.clientY)
              gesture.current = { pointerId: event.pointerId, radius: radiusRef.current, massIndex: massRef.current, start, release: start }
              suppressClick.current = true
              event.currentTarget.setPointerCapture(event.pointerId)
              setAiming(true)
            }}
            onPointerMove={event => { if (gesture.current?.pointerId === event.pointerId) { event.preventDefault(); gesture.current.release = locate(event.clientX, event.clientY) } }}
            onPointerUp={event => {
              const aim = gesture.current
              const current = session.current
              if (!aim || aim.pointerId !== event.pointerId || !current || phaseRef.current !== 'active') return
              event.preventDefault()
              const shot: Shot = { tick: current.simulation.tick, radius: aim.radius, massIndex: aim.massIndex, start: aim.start, release: locate(event.clientX, event.clientY) }
              cancelGesture()
              if (current.simulation.launch(shot)) {
                current.record.details.shots.push(shot)
                persist(current)
                setHud({ cost: current.simulation.totalCost, remaining: current.simulation.remaining, shots: current.record.details.shots.length })
              }
            }} onPointerCancel={cancelGesture} onLostPointerCapture={() => { if (gesture.current) cancelGesture() }} /></div>
        </div>
        <GameHud top={<span>Blocks left: {hud.remaining}</span>} left={`${phase === 'replay' ? 'Replay - ' : ''}${difficulties[difficulty].name}`} right={`Shots: ${hud.shots}`} />
        {phase === 'replay' && <button className="game-button eliminate-exit" onClick={menu}>Exit replay</button>}
      </>}
      {phase === 'final' && <div className="physics-final"><h2>{hud.remaining === 0 ? 'All blocks eliminated!' : 'Attempt ended'}</h2><dl className="physics-result-details"><dt>Points</dt><dd>{points(difficulty, hud.cost)}</dd><dt>Total cost</dt><dd>{hud.cost}</dd><dt>Blocks left</dt><dd>{hud.remaining}</dd><dt>Shots</dt><dd>{hud.shots}</dd></dl><p role="status">{saveMessage}</p><div className="physics-result-buttons"><button className="game-button" onClick={menu}>Return</button><button className="game-button" onClick={start}>Play Again</button></div></div>}
    </div>
    {phase === 'active' && <p className="eliminate-save-status" role="status">{saveMessage}</p>}
  </GameLayout>
}
