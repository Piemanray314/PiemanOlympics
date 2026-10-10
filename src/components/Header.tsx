export function Header({ page }: { page: string }) {
  return (
    <header className="site-header">
      <div className="container header-content">
        <a className="brand" href="#home"><span className="brand-mark" aria-hidden="true" />Pieman Olympics</a>
        <nav aria-label="Main navigation">
          <a href="#home" aria-current={page === 'home' ? 'page' : undefined}>Home</a>
          <a href="#library" aria-current={page === 'library' ? 'page' : undefined}>Library</a>
          <a href="#profile" aria-current={page === 'profile' ? 'page' : undefined}>Profile</a>
          <a href="#leaderboards" aria-current={page === 'leaderboards' ? 'page' : undefined}>Leaderboards</a>
        </nav>
      </div>
    </header>
  )
}
