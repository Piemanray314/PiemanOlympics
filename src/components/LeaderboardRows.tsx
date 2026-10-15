import type { ReactNode } from 'react'
import { publicProfileHref } from '../types/profile.ts'

export function LeaderboardRow({ rank, accountNumber, name, avatar, highlighted, skillRank, children }: {
  rank: number; accountNumber: string | null; name: string; avatar: string | null; highlighted: boolean; skillRank?: number | null; children: ReactNode
}) {
  const href = publicProfileHref(accountNumber)
  const label = <><span>{name}</span>
    {skillRank !== undefined && skillRank !== null && <span className="overall-skill-rank" aria-label={`Global Skill Level rank ${skillRank}`} title="Global Skill Level rank">#{skillRank}</span>}
  </>
  return <li className={`board-row${highlighted ? ' board-row-highlight' : ''}`} value={rank}>
    <span className="board-position" aria-label={`Position ${rank}`}>{rank}</span>
    {avatar ? <img className="board-avatar" src={avatar} alt="" width="44" height="44" referrerPolicy="no-referrer" loading="lazy" />
      : <span className="board-avatar board-avatar-placeholder" aria-hidden="true">{name.slice(0, 1)}</span>}
    <div className="board-row-content">
      {href ? <a className="leaderboard-player" href={href}>{label}</a> : <span className="leaderboard-player">{label}</span>}{children}
    </div>
  </li>
}

export function LeaderboardControls({ label, previous, next, onPrevious, onNext, onScope }: {
  label: string; previous?: string | null; next?: string | null; onPrevious: () => void; onNext: () => void; onScope?: () => void
}) {
  return <div className="board-controls">
    <button className="game-button board-square" aria-label="Previous 10" disabled={!previous} onClick={onPrevious}>‹</button>
    {onScope ? <button className="game-button board-scope" onClick={onScope} aria-label={`Leaderboard scope: ${label}`}>{label}</button> : <span className="board-scope">{label}</span>}
    <button className="game-button board-square" aria-label="Next 10" disabled={!next} onClick={onNext}>›</button>
  </div>
}
