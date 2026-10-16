import { OnlineRunProvider } from '../components/OnlineRunProvider.tsx'
import { Component, Suspense, type ReactNode } from 'react'
import { RunIntegrityProvider } from '../components/RunIntegrityProvider'
import { gameLoaders } from '../games/loaders'
import { gameRegistry } from '../games/registry'

class GameLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed ? <p role="alert">The game could not load. <a href="#library">Return to Library</a> or refresh to try again.</p> : this.props.children
  }
}

export function GamePage({ gameId }: { gameId: string }) {
  const game = gameRegistry.find((g) => g.id === gameId)
  const Implementation = Object.hasOwn(gameLoaders, gameId) ? gameLoaders[gameId as keyof typeof gameLoaders] : undefined
  if (!Implementation || game?.status !== 'available') return <section className="page-intro"><h1>Game unavailable</h1><a href="#library">Return to Library</a></section>
  return <GameLoadBoundary key={gameId}><OnlineRunProvider gameId={gameId} version={game.scoringVersion!} localOnly={game.localOnly || game.replaySubmission}><RunIntegrityProvider><Suspense fallback={<p role="status">Loading {game.name}…</p>}><Implementation /></Suspense></RunIntegrityProvider></OnlineRunProvider></GameLoadBoundary>
}
