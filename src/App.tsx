import { useEffect, useState } from 'react'
import { Header } from './components/Header'
import { HomePage } from './pages/HomePage'
import { LibraryPage } from './pages/LibraryPage'
import { ProfilePage } from './pages/ProfilePage'
import { LeaderboardsPage } from './pages/LeaderboardsPage'
import { GamePage } from './pages/GamePage'
import { gameRegistry } from './games/registry'

function currentPage() {
  if (window.location.hash.startsWith('#game/')) return 'game'
  switch (window.location.hash) {
    case '#library': return 'library'
    case '#profile': return 'profile'
    case '#leaderboards': return 'leaderboards'
    default: return 'home'
  }
}

function MarginRail() {
  return (
    <div className="margin-rail">
      <span className="rail-end" />
      {['△', '□', '⬡', '╳', '☆'].map((shape) => <span className="rail-shape" key={shape}>{shape}</span>)}
      <span className="rail-end" />
    </div>
  )
}

export default function App() {
  const [page, setPage] = useState(currentPage)
  const [gameId, setGameId] = useState(() => window.location.hash.slice(6))

  useEffect(() => {
    const handleNavigation = () => { setPage(currentPage()); setGameId(window.location.hash.slice(6)) }
    window.addEventListener('hashchange', handleNavigation)
    return () => window.removeEventListener('hashchange', handleNavigation)
  }, [])

  useEffect(() => {
    const title = page === 'game' ? gameRegistry.find((g) => g.id === gameId)?.name ?? 'Game unavailable'
      : { home: 'Home', library: 'Game Library', profile: 'Profile', leaderboards: 'Leaderboards' }[page]
    document.title = `${title} | Pieman Olympics`
    document.getElementById('main-content')?.focus()
  }, [page, gameId])

  return (
    <>
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>Skip to content</a>
      <Header page={page === 'game' ? 'library' : page} />
      <div className="side-decoration side-decoration-left" aria-hidden="true">
        <MarginRail />
        <span>♤</span><span>♧</span><span>♡</span><span>♢</span>
      </div>
      <div className="side-decoration side-decoration-right" aria-hidden="true">
        <MarginRail />
        <span>♢</span><span>♡</span><span>♧</span><span>♤</span>
      </div>
      <main id="main-content" className={`container${page === 'home' ? ' main-home' : ''}${page === 'game' ? ' main-game' : ''}`} tabIndex={-1}>
        {page === 'home' && <HomePage />}
        {page === 'library' && <LibraryPage />}
        {page === 'profile' && <ProfilePage />}
        {page === 'leaderboards' && <LeaderboardsPage />}
        {page === 'game' && <GamePage key={gameId} gameId={gameId} />}
      </main>
      <footer className="container site-footer">
        <span><strong>Pieman Olympics</strong> · <span className="text-ornament" aria-hidden="true">♬ ~</span> Let’s have a little fun ! <span className="text-ornament" aria-hidden="true">~ ♬</span></span>
        <a href="#leaderboards">Leaderboards coming soon <span aria-hidden="true">↗</span></a>
      </footer>
    </>
  )
}
