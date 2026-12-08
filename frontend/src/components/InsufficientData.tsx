import halftoneShare from '../assets/halftone-share.jpg'
import type { InsufficientReport } from '../types'
import {
  formatDateTime,
  formatNumber,
  shortAddress,
} from '../lib/format'
import { CopyButton } from './CopyButton'
import { ArrowRightIcon, ArrowUpRightIcon } from './Icons'

interface InsufficientDataProps {
  report: InsufficientReport
}

export function InsufficientData({ report }: InsufficientDataProps) {
  return (
    <article
      className="report-card report-card--empty"
      aria-labelledby="report-title"
    >
      <div className="report-summary report-summary--empty">
        <header className="rs-head">
          <div
            className="rs-head__halftone"
            style={{ backgroundImage: `url(${halftoneShare})` }}
            aria-hidden="true"
          />
          <div className="rs-ident">
            <p className="rs-eyebrow">
              Wallet report
              <span className="eyebrow__sep" aria-hidden="true">/</span>
              30-day window
            </p>
            <div className="rs-name-row">
              <h2 id="report-title" className="rs-name">
                {report.label}
              </h2>
              <span className="rs-chain">{report.chain}</span>
            </div>
            <div className="rs-meta">
              <CopyButton
                text={report.address}
                label="Copy wallet address"
                copiedLabel="Address copied"
                className="rs-address"
              >
                <span className="rs-address__text">
                  {shortAddress(report.address, 6, 4)}
                </span>
              </CopyButton>
              <span className="rs-meta__dot" aria-hidden="true" />
              <span className="rs-updated">
                Updated {formatDateTime(report.scoredAt)}
              </span>
            </div>
          </div>

          <div className="rs-grade rs-grade--empty">
            <span className="rs-badge">Not enough data</span>
            <span className="rs-grade__rank">Unscored wallet</span>
          </div>
        </header>

        <p className="rs-verdict">
          <span className="rs-verdict__label">The read</span>
          No trading history to grade. There is nothing to copy — or charge for.
        </p>

        <dl className="rs-tiles">
          <div className="rs-tile">
            <dt>Swaps · 30d</dt>
            <dd className="rs-tile__value">{formatNumber(report.coverage.swaps)}</dd>
          </div>
          <div className="rs-tile">
            <dt>Active days</dt>
            <dd className="rs-tile__value">{formatNumber(report.coverage.days)}</dd>
          </div>
          <div className="rs-tile">
            <dt>Tokens traded</dt>
            <dd className="rs-tile__value">{formatNumber(report.coverage.tokens)}</dd>
          </div>
        </dl>

        <div className="rs-empty">
          <p className="rs-empty__reason">{report.reason}</p>
          <p className="rs-empty__need">
            Before scoring we need 10+ swaps across 7+ active days and at least
            $1,000 in tracked volume.
          </p>
        </div>

        <div className="rs-actions">
          <a className="btn btn--primary" href="#leaderboard">
            Browse the leaderboard
            <ArrowRightIcon size={15} />
          </a>
          <a className="btn btn--ghost" href="#score">
            Try another wallet
            <ArrowUpRightIcon size={14} />
          </a>
        </div>
      </div>
    </article>
  )
}
