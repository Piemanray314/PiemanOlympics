import { categoryAppearance, gameCategories } from '../games/categories'
import type { CSSProperties } from 'react'
import { FlashingWarning } from './FlashingWarning'
import { SkillSymbol } from './SkillSymbol'
import type { GameMetadata, GameStatus } from '../types/game'
import { bestGameRecord } from '../data/gameRecords'
import { formatScore } from '../types/records'
import type { GamePercentile } from '../types/percentiles.ts'
import { percentileLabel } from '../types/percentiles.ts'
import { useGameFullscreen } from './fullscreenContext.ts'

const statusLabels: Record<GameStatus, string> = {
  'coming-soon': 'Coming soon',
  available: 'Available',
  unavailable: 'Unavailable',
}

export function GameCard({ game, percentile }: { game: GameMetadata; percentile?: GamePercentile }) {
  const { screen } = useGameFullscreen()
  const available = game.status === 'available'
  const record = available && game.scoringVersion !== undefined ? bestGameRecord(game.id, game.scoringVersion) : null
  const best = record?.score ?? null
  const mode = record ? ['normal', 'hard', 'pieman'].indexOf(record.difficultyId) : -1
  const threshold = mode >= 0 ? game.scoreHighlight?.[mode] : undefined
  const highlight = best !== null && threshold !== undefined && best >= threshold
  const Container = available ? 'a' : 'article'
  const appearance = categoryAppearance[game.category]
  return (
    <Container className={`game-card${available ? ' game-card-link' : ''}`} data-category={game.category}
      style={{ '--skill-accent': appearance.color, '--skill-ink': appearance.ink } as CSSProperties}
      href={available ? `#game/${game.id}` : undefined} aria-label={available ? game.name : undefined}
      onClick={available ? event => {
        if (event.button === 0 && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) screen.openGame(game.id)
      } : undefined}>
      {game.thumbnail && <img className="game-thumbnail" src={game.thumbnail} alt="" />}
      <div className="game-card-heading">
        <span className="game-icon" aria-hidden="true"><SkillSymbol category={game.category} /></span>
        <div className="game-title-space"><h3>{game.name}{available && ' ↗'}</h3></div>
      </div>
      <p className="category-label">{gameCategories[game.category]}</p>
      <p className="game-description">{game.description}</p>
      {game.flashingWarning && <FlashingWarning>Flashing screen warning</FlashingWarning>}
      <span className="status-label">{available ? <><span>Best: <span className={highlight ? 'game-best-highlight' : undefined}>{best === null ? '—' : formatScore(best, game.scorePrecision ?? 0)}</span></span><span className="game-percentile">{best === null ? 'N/A' : percentileLabel(percentile)}</span></> : statusLabels[game.status]}</span>
    </Container>
  )
}
