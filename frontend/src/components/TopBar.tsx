import { useEffect, useState } from 'react'
import { useApp } from '../store/AppStore'
import { Logo } from './Logo'
import { SearchIcon, CloseIcon } from './Icons'
import { WalletForm } from './WalletForm'

export function TopBar() {
  const { isCompactHero } = useApp()
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)

  useEffect(() => {
    if (!isCompactHero) setMobileSearchOpen(false)
  }, [isCompactHero])

  return (
    <header className="topbar">
      <div className="topbar__inner">
        <a href="#top" className="topbar__home" aria-label="Copyworthy — home">
          <Logo />
        </a>

        <nav className="topbar__nav" aria-label="Primary">
          <a href="#score" className="topbar__nav-link">
            <span className="nav__full">Score a wallet</span>
            <span className="nav__short">Score</span>
          </a>
          <a href="#leaderboard" className="topbar__nav-link">
            <span className="nav__full">Leaderboard</span>
            <span className="nav__short">Ranks</span>
          </a>
          <a href="#how-it-works" className="topbar__nav-link">
            <span className="nav__full">How it works</span>
            <span className="nav__short">How</span>
          </a>
        </nav>

        <div className="topbar__right">
          {isCompactHero ? (
            <>
              <div className="topbar__bar-search">
                <WalletForm variant="bar" />
              </div>
              <button
                type="button"
                className="topbar__search-toggle"
                aria-expanded={mobileSearchOpen}
                aria-controls="mobile-wallet-search"
                onClick={() => setMobileSearchOpen((open) => !open)}
              >
                {mobileSearchOpen ? <CloseIcon size={17} /> : <SearchIcon size={17} />}
                <span className="sr-only">
                  {mobileSearchOpen ? 'Close wallet search' : 'Search another wallet'}
                </span>
              </button>
            </>
          ) : (
            <span className="topbar__status">
              <span className="topbar__status-dot" aria-hidden="true" />
              Solana · perps
            </span>
          )}
        </div>
      </div>

      {isCompactHero && mobileSearchOpen && (
        <div className="topbar__mobile" id="mobile-wallet-search">
          <WalletForm
            variant="compact"
            onSubmitted={() => setMobileSearchOpen(false)}
          />
        </div>
      )}
    </header>
  )
}
