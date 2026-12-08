import { useEffect, useState } from 'react'
import halftoneShare from '../assets/halftone-share.jpg'
import type { ScoredReport } from '../types'
import {
  formatDateTime,
  formatPct,
  formatSignedUsd,
  shortAddress,
} from '../lib/format'
import {
  edgeTone,
  followerPnl,
  formatLeverage,
  sortFlagsBySeverity,
  topFlags,
  verdictFor,
} from '../lib/report'
import { useApp } from '../store/AppStore'
import { CopyButton } from './CopyButton'
import { ArrowUpRightIcon, CheckIcon, PlusIcon } from './Icons'
import { RankDelta } from './RankDelta'

interface ReportSummaryProps {
  report: ScoredReport
  variant?: 'report' | 'compare'
  expanded?: boolean
  controlsId?: string
  onToggle?: () => void
  showActions?: boolean
  headingId?: string
  className?: string
}

export function ReportSummary({
  report,
  variant = 'report',
  expanded = false,
  controlsId,
  onToggle,
  showActions = true,
  headingId = 'report-title',
  className,
}: ReportSummaryProps) {
  const { setShareOpen } = useApp()
  const [showAllFlags, setShowAllFlags] = useState(false)

  useEffect(() => {
    setShowAllFlags(false)
  }, [report.address])

  const sortedFlags = sortFlagsBySeverity(report.flags)
  const visibleFlags = showAllFlags ? sortedFlags : topFlags(report.flags, 2)
  const remainingFlags = Math.max(0, sortedFlags.length - 2)

  const trader = report.stats.pnl30d
  const follower = followerPnl(report)
  const gap = follower - trader
  const gapTone = edgeTone(report.copyability.edgeRetained)
  const leverageTone =
    report.stats.avgLeverage >= 4
      ? 'bad'
      : report.stats.avgLeverage >= 2.5
        ? 'warn'
        : undefined

  const tiles = [
    {
      label: 'Max drawdown',
      value: formatPct(report.stats.maxDrawdown),
      tone: 'warn' as const,
    },
    {
      label: 'Avg leverage',
      value: formatLeverage(report.stats.avgLeverage),
      tone: leverageTone,
    },
    {
      label: 'Win rate',
      value: `${report.stats.winRate}%`,
      tone: undefined,
    },
  ]

  return (
    <div
      className={`report-summary ${variant === 'compare' ? 'report-summary--compare' : ''} ${
        expanded ? 'is-expanded' : ''
      } ${className ?? ''}`}
    >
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
            {variant === 'compare' ? 'Head to head' : '30-day window'}
          </p>
          <div className="rs-name-row">
            <h2 id={headingId} className="rs-name">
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

        <div className="rs-grade">
          <div className="rs-grade__row">
            <span className="rs-grade__letter" aria-label={`Grade ${report.grade}`}>
              {report.grade}
            </span>
            <span className="rs-grade__score">
              <strong>{report.score}</strong>
              <span>/100</span>
            </span>
          </div>
          <span className="rs-grade__rank">
            {report.rank ? `#${report.rank} on the leaderboard` : 'Unranked wallet'}
            {report.rankDelta !== null && <RankDelta delta={report.rankDelta} />}
          </span>
        </div>
      </header>

      <p className="rs-verdict">
        <span className="rs-verdict__label">The read</span>
        {verdictFor(report)}
      </p>

      <section className="rs-flags" aria-label="Top red flags">
        {sortedFlags.length === 0 ? (
          <span className="rs-flags__clear">
            <CheckIcon size={12} />
            No material red flags
          </span>
        ) : (
          <>
            <ul className="rs-flags__list">
              {visibleFlags.map((flag) => (
                <li className={`rs-flag rs-flag--${flag.severity}`} key={flag.id}>
                  <span
                    className={`rs-flag__dot rs-flag__dot--${flag.severity}`}
                    aria-hidden="true"
                  />
                  <span className="rs-flag__title">{flag.title}</span>
                </li>
              ))}
            </ul>
            {remainingFlags > 0 && (
              <button
                type="button"
                className="rs-flags__more"
                aria-expanded={showAllFlags}
                onClick={() => setShowAllFlags((value) => !value)}
              >
                {showAllFlags ? 'Show fewer' : `+${remainingFlags} more`}
              </button>
            )}
          </>
        )}
      </section>

      <dl className="rs-tiles">
        {tiles.map((tile) => (
          <div className="rs-tile" key={tile.label}>
            <dt>{tile.label}</dt>
            <dd
              className={
                tile.tone ? `rs-tile__value rs-tile__value--${tile.tone}` : 'rs-tile__value'
              }
            >
              {tile.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="rs-pnl">
        <div className="rs-pnl__leg">
          <span className="rs-pnl__label">Trader</span>
          <strong
            className={`rs-pnl__value ${trader >= 0 ? 'is-up' : 'is-down'}`}
          >
            {formatSignedUsd(trader)}
          </strong>
          <span className="rs-pnl__sub">{formatPct(report.stats.roi30d, true)} ROI</span>
        </div>

        <span className="rs-pnl__divider" aria-hidden="true" />

        <div className="rs-pnl__leg">
          <span className="rs-pnl__label">Follower</span>
          <strong
            className={`rs-pnl__value ${follower >= 0 ? 'is-up' : 'is-down'}`}
          >
            {formatSignedUsd(follower)}
          </strong>
          <span className="rs-pnl__sub">
            {formatPct(report.copyability.copyRoi, true)} after drag
          </span>
        </div>

        <span className={`rs-pnl__gap rs-pnl__gap--${gapTone}`}>
          <span>
            {gap < 0 ? '−' : '+'}
            {formatSignedUsd(Math.abs(gap)).replace(/^[+−]/, '')} gap
          </span>
          <span className="rs-pnl__gap-bar" aria-hidden="true">
            <span style={{ width: `${report.copyability.edgeRetained}%` }} />
          </span>
          <span>{report.copyability.edgeRetained}% kept</span>
        </span>
      </div>

      {showActions && (
        <div className="rs-actions">
          {onToggle && (
            <button
              type="button"
              className="btn btn--primary rs-actions__toggle"
              aria-expanded={expanded}
              aria-controls={controlsId}
              onClick={onToggle}
            >
              {expanded ? 'Show less' : 'View more'}
              <span className="rs-actions__icon" aria-hidden="true">
                <PlusIcon size={13} />
              </span>
            </button>
          )}
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => setShareOpen(true)}
          >
            Share
            <ArrowUpRightIcon size={14} />
          </button>
        </div>
      )}
    </div>
  )
}
