import { Logo } from './Logo'

export function Footer() {
  return (
    <footer className="footer">
      <div className="container footer__inner">
        <div className="footer__brand">
          <a href="#top" className="footer__logo" aria-label="Back to top">
            <Logo markSize={22} />
          </a>
          <p className="footer__tagline">Copy the wallet. Not the luck.</p>
        </div>

        <nav className="footer__nav" aria-label="Footer">
          <a href="#score">Score a wallet</a>
          <a href="#leaderboard">Leaderboard</a>
          <a href="#how-it-works">How it works</a>
        </nav>

        <div className="footer__legal">
          <span>© 2026 Copyworthy</span>
          <span className="footer__sep" aria-hidden="true">·</span>
          <span>Not financial advice</span>
        </div>
      </div>
    </footer>
  )
}
