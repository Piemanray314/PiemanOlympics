import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { SideDecorations } from './components/SideDecorations'
import { Header } from './components/Header'
import { HomePage } from './pages/HomePage'
import { LibraryPage, type LibraryView } from './pages/LibraryPage'
import { ProfilePage } from './pages/ProfilePage'
import { LeaderboardsPage } from './pages/LeaderboardsPage'
import { PrivacyPage, TermsPage } from './pages/PolicyPages'
import { GamePage } from './pages/GamePage'
import { gameRegistry } from './games/registry'
import { useGameFullscreen } from './components/fullscreenContext.ts'
import { ModerationPage } from './pages/ModerationPage.tsx'

function currentPage() {
  if (window.location.hash.startsWith('#game/')) return 'game'
  if (window.location.hash.startsWith('#profile/')) return 'profile'
  switch (window.location.hash.split('?')[0]) {
    case '#library': return 'library'
    case '#profile': return 'profile'
    case '#leaderboards': return 'leaderboards'
    case '#moderation': return 'moderation'
    case '#privacy': return 'privacy'
    case '#terms': return 'terms'
    default: return 'home'
  }
}

export default function App() {
  const { screen, state: fullscreen } = useGameFullscreen()
  const libraryScroll = useRef<number | null>(null)
  const route = useRef(currentPage())
  const [libraryView, setLibraryView] = useState<LibraryView>({ category: 'all', search: '' })
  const [page, setPage] = useState(currentPage)
  const [gameId, setGameId] = useState(() => window.location.hash.slice(6))

  useLayoutEffect(() => {
    screen.navigate(page === 'game' ? gameId : null, page === 'library')
  }, [screen, page, gameId])

  const fullscreenGame = page === 'game' && fullscreen.active

  useLayoutEffect(() => {
    if (!fullscreenGame) return
    const root = document.documentElement
    const previous = root.style.getPropertyValue('--game-fullscreen-height')
    const viewport = window.visualViewport
    const resize = () => root.style.setProperty('--game-fullscreen-height', `${viewport?.height ?? window.innerHeight}px`)
    resize()
    viewport?.addEventListener('resize', resize)
    window.addEventListener('resize', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      window.removeEventListener('resize', resize)
      if (previous) root.style.setProperty('--game-fullscreen-height', previous)
      else root.style.removeProperty('--game-fullscreen-height')
    }
  }, [fullscreenGame])

  useEffect(() => {
    const handleNavigation = () => {
      if (route.current === 'library') libraryScroll.current = window.scrollY
      route.current = currentPage()
      setPage(route.current)
      setGameId(window.location.hash.slice(6))
    }
    window.addEventListener('hashchange', handleNavigation)
    return () => window.removeEventListener('hashchange', handleNavigation)
  }, [])

  useLayoutEffect(() => {
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => { history.scrollRestoration = previous }
  }, [])

  useLayoutEffect(() => {
    window.scrollTo({ top: page === 'library' ? libraryScroll.current ?? 0 : 0, behavior: 'instant' })
  }, [page, gameId])

  useEffect(() => {
    const title = page === 'game' ? gameRegistry.find((g) => g.id === gameId)?.name ?? 'Game unavailable'
      : { home: 'Home', library: 'Game Library', profile: 'Profile', leaderboards: 'Leaderboards', moderation: 'Moderation', privacy: 'Privacy Policy', terms: 'Terms of Service' }[page]
    document.title = `${title} | Pieman Olympics`
    document.getElementById('main-content')?.focus({ preventScroll: true })
  }, [page, gameId])

  return (
    <div className={fullscreenGame ? 'app-shell app-game-fullscreen' : 'app-shell'}>
      <a className="skip-link" href="#main-content" onClick={(event) => {
        event.preventDefault()
        document.getElementById('main-content')?.focus()
      }}>Skip to content</a>
      {!fullscreenGame && <Header page={page === 'game' ? 'library' : page} />}
      {!fullscreenGame && <SideDecorations />}
      <main id="main-content" className={`container${page === 'home' ? ' main-home' : ''}${page === 'game' ? ' main-game' : ''}`} tabIndex={-1}>
        {page === 'home' && <HomePage />}
        {page === 'library' && <LibraryPage view={libraryView} onChange={setLibraryView} />}
        {page === 'profile' && <ProfilePage />}
        {page === 'leaderboards' && <LeaderboardsPage key={window.location.hash} />}
        {page === 'moderation' && <ModerationPage />}
        {page === 'privacy' && <PrivacyPage />}
        {page === 'terms' && <TermsPage />}
        {page === 'game' && <GamePage key={gameId} gameId={gameId} />}
      </main>
      {!fullscreenGame && <footer className="container site-footer">
        <span><strong>Pieman Olympics</strong> · <span className="text-ornament" aria-hidden="true">♬ ~</span> Let’s have a little fun ! <span className="text-ornament" aria-hidden="true">~ ♬</span></span>
        <nav aria-label="Footer navigation">
          <a href="#leaderboards">Leaderboards <span aria-hidden="true">↗</span></a>
          <a href="#privacy" aria-current={page === 'privacy' ? 'page' : undefined}>Privacy Policy</a>
          <a href="#terms" aria-current={page === 'terms' ? 'page' : undefined}>Terms of Service</a>
        </nav>
      </footer>}
    </div>
  )
}
