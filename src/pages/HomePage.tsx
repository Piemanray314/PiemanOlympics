import { HomeActivity } from '../components/HomeActivity.tsx'

export function HomePage() {
  return (
    <div className="home-page">
      <section className="arcade-intro" aria-labelledby="arcade-title">
        <div className="hero-band hero-band-top">
          <p className="eyebrow moshpit-banner"><span className="banner-star text-ornament" aria-hidden="true">★</span><span>Introducing... Infinite Skillcap !!~</span><span className="banner-accent" aria-hidden="true">(˵ •̀ ᴗ •́ ˵ )</span></p>
          <span className="hero-band-rule" aria-hidden="true"><span>☆</span></span>
        </div>
        <div className="intro-copy">
          <span className="intro-triangle intro-triangle-top" aria-hidden="true" />
          <h1 id="arcade-title">Are YOU a<br />certified pieman?</h1>
          <p className="intro-description"><span className="description-arrow" aria-hidden="true">&gt;&gt;</span> A comprehensive moshpit of every testable skill <span aria-hidden="true">&gt;:D</span></p>
          <span className="intro-triangle intro-triangle-bottom" aria-hidden="true" />
        </div>
        <aside className="welcome-note" aria-label="A note for players">
          <div className="welcome-rule" aria-hidden="true">× × × × × × × × × × × × × × × × × × × ×</div>
          <div className="welcome-message">
            <svg className="welcome-bracket welcome-bracket-left" viewBox="0 0 20 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="18,2 2,50 18,98" /></svg>
            <span className="welcome-face" aria-hidden="true">٩(˃̶͈̀௰˂̶͈́)و</span>
            <h2>Let’s get this party started !</h2>
            <p>Do you have what it takes to be a pieman?</p>
            <svg className="welcome-bracket welcome-bracket-right" viewBox="0 0 20 100" preserveAspectRatio="none" aria-hidden="true"><polyline points="2,2 18,50 2,98" /></svg>
          </div>
          <span className="welcome-signoff"><span className="text-ornament" aria-hidden="true">✧</span> Oh yeah~! <span aria-hidden="true">(￣▽￣)</span> <span className="text-ornament" aria-hidden="true">✧</span></span>
        </aside>
        <div className="hero-band hero-band-bottom">
          <span className="intro-note"><span className="text-ornament" aria-hidden="true">♬ ~</span> <em>Let’s have a little fun !</em> <span className="text-ornament" aria-hidden="true">~ ♬</span></span>
          <span className="hero-band-rule" aria-hidden="true"><span>☆</span></span>
        </div>
      </section>
      <nav className="home-destinations" aria-label="Explore Pieman Olympics">
        <a className="destination-card" href="#library">
          <div className="destination-heading"><span className="game-icon" aria-hidden="true">▦</span><h2>Game Library</h2><span aria-hidden="true">↗</span></div>
          <p>What skill are you maxing today?</p>
        </a>
        <a className="destination-card" href="#profile">
          <div className="destination-heading"><span className="game-icon" aria-hidden="true">◇</span><h2>Your Profile</h2><span aria-hidden="true">↗</span></div>
          <p>Check out your stats!</p>
        </a>
        <a className="destination-card" href="#leaderboards">
          <div className="destination-heading"><span className="game-icon" aria-hidden="true">☆</span><h2>Leaderboards</h2><span aria-hidden="true">↗</span></div>
          <p>Exclusively for sweaty nerds.</p>
        </a>
      </nav>
      <HomeActivity />
    </div>
  )
}
