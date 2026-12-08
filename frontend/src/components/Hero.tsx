import halftoneHero from '../assets/halftone-hero.jpg'
import { shortAddress } from '../lib/format'
import { useApp } from '../store/AppStore'
import { GradeBadge } from './GradeBadge'
import { WalletForm } from './WalletForm'

export function Hero() {
  const { isCompactHero, status, wallet, scoreWallet, examples, examplesStatus } =
    useApp()
  const loading = status === 'loading'

  return (
    <section
      id="score"
      className={`hero ${isCompactHero ? 'hero--compact' : ''}`}
      aria-labelledby="hero-title"
    >
      <img
        src={halftoneHero}
        alt=""
        className="hero__image"
        fetchPriority="high"
        aria-hidden="true"
      />
      <div className="hero__wash" aria-hidden="true" />

      {isCompactHero ? (
        <div className="container hero__compact-inner">
          <div className="hero__compact-copy">
            <p className="kicker kicker--light">
              <span className="kicker__dot" aria-hidden="true" />
              Report ready
              {wallet && (
                <span className="hero__compact-address">
                  {shortAddress(wallet)}
                </span>
              )}
            </p>
            <h1 id="hero-title" className="hero__compact-title">
              Score another wallet.
            </h1>
          </div>
          <WalletForm variant="compact" />
        </div>
      ) : (
        <div className="container hero__inner">
          <div className="hero__content">
            <p className="kicker kicker--light">
              <span className="kicker__dot" aria-hidden="true" />
              On-chain wallet intelligence
              <span className="kicker__slash" aria-hidden="true">/</span>
              full-history scorecards
            </p>
            <h1 id="hero-title" className="hero__title">
              <span>Copy the wallet.</span>
              <span>
                Not the <em>luck.</em>
              </span>
            </h1>

            <p className="hero__lede">
              Paste any Solana wallet. We reconstruct its perps trades and grade
              the full record on drawdown, consistency, leverage, payoff, and
              holding — then ask whether the edge actually survives being copied.
            </p>

            <WalletForm variant="hero" />

            <div className="hero__examples">
              <p className="hero__examples-label">Start with a wallet</p>
              {examples.length > 0 ? (
                <div className="hero__example-grid">
                  {examples.map((example) => (
                    <button
                      key={example.address}
                      type="button"
                      className="example-wallet"
                      onClick={() => {
                        void scoreWallet(example.address, { scroll: 'smooth' })
                      }}
                      disabled={loading}
                      title={`Score ${example.name} — ${example.address}`}
                    >
                      <span className="example-wallet__copy">
                        <span className="example-wallet__role">{example.role}</span>
                        <span className="example-wallet__name">{example.name}</span>
                        <span className="example-wallet__address">
                          {shortAddress(example.address)}
                        </span>
                      </span>
                      <GradeBadge grade={example.grade} size="sm" />
                    </button>
                  ))}
                </div>
              ) : examplesStatus === 'loading' ? (
                <div className="hero__example-grid" aria-hidden="true">
                  {[0, 1, 2].map((index) => (
                    <div
                      className="example-wallet example-wallet--placeholder"
                      key={index}
                    >
                      <span className="example-wallet__copy">
                        <span className="example-wallet__placeholder-line" />
                        <span className="example-wallet__placeholder-line example-wallet__placeholder-line--wide" />
                      </span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>

            <p className="hero__micro">
              No login <span aria-hidden="true">·</span> full tracked history{' '}
              <span aria-hidden="true">·</span> 5 weighted signals{' '}
              <span aria-hidden="true">·</span> copy-adjusted return
            </p>
          </div>

          <p className="hero__credit" aria-hidden="true">
            Grand Central Terminal, New York — 40.75°N
          </p>
        </div>
      )}
    </section>
  )
}
