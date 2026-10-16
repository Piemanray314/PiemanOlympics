import { OnlineRunStatus } from './OnlineRunStatus.tsx'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { QuickRetry } from '../data/quickRetry.ts'
import { QuickRetryContext } from './quickRetryContext.ts'
import { useGamePresentation } from './useGamePresentation.ts'
import type { ReactNode } from 'react'
import { RunIntegrityLabel } from './RunIntegrityLabel'
import { useGameLeaderboardLayout } from './useGameLeaderboardLayout.ts'
import { useGameFullscreen } from './fullscreenContext.ts'
import { useOnlineRun, useOnlineRunState } from './onlineRunContext.ts'

export function GameLayout({ title, children, personalRecords, onlineLeaderboard, onMenu, onlineStatus }: {
  title: string
  children: ReactNode
  personalRecords: ReactNode
  onlineLeaderboard: ReactNode
  onMenu?: () => void
  onlineStatus?: { eligible: boolean; description: ReactNode; submission: string }
}) {
  const { screen, state: fullscreen, error } = useGameFullscreen()
  const presentation = useGamePresentation(fullscreen.active)
  const grid = useGameLeaderboardLayout()
  const run = useOnlineRun()
  const online = useOnlineRunState()
  const [retry] = useState(() => new QuickRetry(flushSync))
  const retrying = useSyncExternalStore(retry.subscribe, retry.getSnapshot)
  useEffect(() => {
    const cancel = () => retry.cancel()
    const visibility = () => { if (document.hidden) cancel() }
    window.addEventListener('blur', cancel)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      retry.cancel(false)
      window.removeEventListener('blur', cancel)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [retry])
  const titleScreen = !retrying && online?.phase === 'title'
  const eligible = onlineStatus?.eligible ?? online?.eligible
  const submission = onlineStatus?.submission ?? online?.submission
  return (
    <section className="game-page" aria-labelledby="game-page-title" ref={presentation}>
      <header className="game-page-header">
        <a className="game-button" href="#library">← Return to Library</a>
        <h1 id="game-page-title">{title}</h1>
        <p className="game-profile-placeholder"><a href="#profile">Player profile</a><RunIntegrityLabel /></p>
        {onlineStatus === undefined ? <OnlineRunStatus /> : onlineStatus.description}
      </header>
      {fullscreen.active && <div className="game-fullscreen-bar">
        {titleScreen && <a className="game-fullscreen-return" href="#library">← Return to Library</a>}
        <span className={`game-fullscreen-eligibility${eligible ? ' eligible' : ''}`} role="status">Leaderboard {eligible ? 'eligible' : 'ineligible'}</span>
      </div>}
      <div className="game-page-grid" ref={grid}>
        <div className="game-play-region" data-retrying={retrying || undefined} inert={fullscreen.pending || undefined}>
          <QuickRetryContext value={retry}>{children}</QuickRetryContext>
          {!retrying && onMenu && <>
            <button type="button" className="game-button game-menu-back" aria-label="Return to difficulty select" title="Cancel this run and return to difficulty select" onClick={onMenu}>←</button>
            <button type="button" className="game-button game-menu-back game-quick-retry" aria-label="Retry this game" title="Restart this game on the same difficulty" onClick={() => retry.request(() => flushSync(onMenu))}>↻</button>
          </>}
          {retrying && <div className="game-retrying" role="status"><small>retrying</small></div>}
          {titleScreen && run && <div className="game-fullscreen-control">
            <button type="button" className="game-button" aria-pressed={fullscreen.active} onClick={() => screen.toggle(run.gameId)}>Fullscreen: {fullscreen.active ? 'On' : 'Off'}</button>
            {error && <p role="status">{error}</p>}
          </div>}
        </div>
        <aside className="game-record-region">{personalRecords}</aside>
        <aside className="game-online-region">{onlineLeaderboard}</aside>
      </div>
      {fullscreen.active && submission && <p className="game-fullscreen-submission" role="status">{submission}</p>}
    </section>
  )
}
