import { OnlineRunStatus } from './OnlineRunStatus.tsx'
import type { ReactNode } from 'react'
import { RunIntegrityLabel } from './RunIntegrityLabel'
import { useGameLeaderboardLayout } from './useGameLeaderboardLayout.ts'

export function GameLayout({ title, children, personalRecords, onlineLeaderboard, onMenu }: {
  title: string
  children: ReactNode
  personalRecords: ReactNode
  onlineLeaderboard: ReactNode
  onMenu?: () => void
}) {
  const grid = useGameLeaderboardLayout()
  return (
    <section className="game-page" aria-labelledby="game-page-title">
      <header className="game-page-header">
        <a className="game-button" href="#library">← Return to Library</a>
        <h1 id="game-page-title">{title}</h1>
        <p className="game-profile-placeholder"><a href="#profile">Player profile</a><RunIntegrityLabel /></p>
        <OnlineRunStatus />
      </header>
      <div className="game-page-grid" ref={grid}>
        <div className="game-play-region">{children}
          {onMenu && <button type="button" className="game-button game-menu-back" aria-label="Return to difficulty select" title="Cancel this run and return to difficulty select" onClick={onMenu}>←</button>}
        </div>
        <aside className="game-record-region">{personalRecords}</aside>
        <aside className="game-online-region">{onlineLeaderboard}</aside>
      </div>
    </section>
  )
}
