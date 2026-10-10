import { gameCategories } from '../games/categories'
import type { GameMetadata, GameStatus } from '../types/game'
import { bestGameScore } from '../data/gameRecords'
import { formatScore } from '../types/records'

const statusLabels: Record<GameStatus, string> = {
  'coming-soon': 'Coming soon',
  available: 'Available',
  unavailable: 'Unavailable',
}

export function GameCard({ game }: { game: GameMetadata }) {
  const available = game.status === 'available'
  const best = available && game.scoringVersion !== undefined ? bestGameScore(game.id, game.scoringVersion) : null
  const Container = available ? 'a' : 'article'
  return (
    <Container className={`game-card${available ? ' game-card-link' : ''}`} href={available ? `#game/${game.id}` : undefined} aria-label={available ? game.name : undefined}>
      {game.thumbnail && <img className="game-thumbnail" src={game.thumbnail} alt="" />}
      <div className="game-card-heading">
        <span className="game-icon" aria-hidden="true">{game.icon}</span>
        <div className="game-title-space"><h3>{game.name}{available && ' ↗'}</h3></div>
      </div>
      <p className="category-label">{gameCategories[game.category]}</p>
      <p>{game.description}</p>
      <span className="status-label">{available ? `Best: ${best === null ? '—' : formatScore(best, game.scorePrecision ?? 0)}` : statusLabels[game.status]}</span>
    </Container>
  )
}
