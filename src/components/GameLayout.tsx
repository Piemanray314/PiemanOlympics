import { OnlineRunStatus } from './OnlineRunStatus.tsx'
import type { ReactNode } from 'react'
import { RunIntegrityLabel } from './RunIntegrityLabel'
import { useGameLeaderboardLayout } from './useGameLeaderboardLayout.ts'
import { useGameFullscreen } from './fullscreenContext.ts'
import { useOnlineRun, useOnlineRunState } from './onlineRunContext.ts'

export function GameLayout({ title, children, personalRecords, onlineLeaderboard, onMenu }: {
  title: string
  children: ReactNode
  personalRecords: ReactNode
  onlineLeaderboard: ReactNode
  onMenu?: () => void
}) {
  const grid = useGameLeaderboardLayout()
  const { screen, state: fullscreen, error } = useGameFullscreen()
  const run = useOnlineRun()
  const online = useOnlineRunState()
  const titleScreen = online?.phase === 'title'
  return (
    <section className="game-page" aria-labelledby="game-page-title">
      <header className="game-page-header">
        <a className="game-button" href="#library">← Return to Library</a>
        <h1 id="game-page-title">{title}</h1>
        <p className="game-profile-placeholder"><a href="#profile">Player profile</a><RunIntegrityLabel /></p>
        <OnlineRunStatus />
      </header>
      {fullscreen.active && <div className="game-fullscreen-bar">
        {titleScreen && <a className="game-fullscreen-return" href="#library">← Return to Library</a>}
        <span className={`game-fullscreen-eligibility${online?.eligible ? ' eligible' : ''}`} role="status">Leaderboard {online?.eligible ? 'eligible' : 'ineligible'}</span>
      </div>}
      <div className="game-page-grid" ref={grid}>
        <div className="game-play-region" inert={fullscreen.pending || undefined}>{children}
          {onMenu && <button type="button" className="game-button game-menu-back" aria-label="Return to difficulty select" title="Cancel this run and return to difficulty select" onClick={onMenu}>←</button>}
          {titleScreen && run && <div className="game-fullscreen-control">
            <button type="button" className="game-button" aria-pressed={fullscreen.active} onClick={() => screen.toggle(run.gameId)}>Fullscreen: {fullscreen.active ? 'On' : 'Off'}</button>
            {error && <p role="status">{error}</p>}
          </div>}
        </div>
        <aside className="game-record-region">{personalRecords}</aside>
        <aside className="game-online-region">{onlineLeaderboard}</aside>
      </div>
      {fullscreen.active && online?.submission && <p className="game-fullscreen-submission" role="status">{online.submission}</p>}
    </section>
  )
}
