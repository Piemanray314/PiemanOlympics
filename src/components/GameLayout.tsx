import { OnlineRunStatus } from './OnlineRunStatus.tsx'
import type { ReactNode } from 'react'
import { RunIntegrityLabel } from './RunIntegrityLabel'

export function GameLayout({ title, children, personalRecords, onlineLeaderboard }: {
  title: string
  children: ReactNode
  personalRecords: ReactNode
  onlineLeaderboard: ReactNode
}) {
  return (
    <section className="game-page" aria-labelledby="game-page-title">
      <header className="game-page-header">
        <a className="game-button" href="#library">← Return to Library</a>
        <h1 id="game-page-title">{title}</h1>
        <p className="game-profile-placeholder"><a href="#profile">Player profile</a><RunIntegrityLabel /></p>
        <OnlineRunStatus />
      </header>
      <div className="game-page-grid">
        <div className="game-play-region">{children}</div>
        <aside className="game-record-region">{personalRecords}</aside>
        <aside className="game-online-region">{onlineLeaderboard}</aside>
      </div>
    </section>
  )
}
