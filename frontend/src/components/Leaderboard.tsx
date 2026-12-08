import { useMemo } from 'react'
import { useApp } from '../store/AppStore'
import type { LeaderboardEntry } from '../types'
import {
  formatPct,
  formatSignedUsd,
  shortAddress,
} from '../lib/format'
import { GradeBadge } from './GradeBadge'
import { RankDelta } from './RankDelta'
import { Sparkline } from './Sparkline'
import { ArrowUpRightIcon } from './Icons'

function LeaderboardRow({
  entry,
  rank,
  sort,
  active,
  selected,
  selectionFull,
  onLoad,
  onToggleCompare,
}: {
  entry: LeaderboardEntry
  rank: number
  sort: 'score' | 'pnl'
  active: boolean
  selected: boolean
  selectionFull: boolean
  onLoad: () => void
  onToggleCompare: () => void
}) {
  const delta = sort === 'score' ? entry.rankDeltaScore : entry.rankDeltaPnl
  const scored = entry.status === 'scored' && entry.score !== null

  return (
    <tr
      className={`leaderboard-row ${active ? 'is-active' : ''} ${selected ? 'is-selected' : ''} ${
        scored ? '' : 'is-unscored'
      }`}
      onClick={onLoad}
    >
      <td className="leaderboard__rank" data-label="Rank">
        <span className="rank-number">{rank}</span>
        <RankDelta delta={delta} />
      </td>
      <td className="leaderboard__check" onClick={(event) => event.stopPropagation()}>
        <label
          className={`compare-check ${selectionFull ? 'is-disabled' : ''}`}
          title={
            selectionFull
              ? 'Two wallets already selected. Clear the comparison to choose another.'
              : `Select ${entry.label} for comparison`
          }
          onClick={(event) => event.stopPropagation()}
        >
          <input
            type="checkbox"
            checked={selected}
            disabled={selectionFull}
            onChange={onToggleCompare}
            onClick={(event) => event.stopPropagation()}
            aria-label={`Select ${entry.label} for comparison`}
          />
          <span className="compare-check__box" aria-hidden="true" />
        </label>
      </td>
      <td className="leaderboard__wallet" data-label="Wallet">
        <button
          type="button"
          className="leaderboard-wallet"
          onClick={(event) => {
            event.stopPropagation()
            onLoad()
          }}
        >
          <span className="leaderboard-wallet__name">
            {entry.label}
            {active && <span className="leaderboard-wallet__viewing">Viewing</span>}
          </span>
          <span className="leaderboard-wallet__address">
            {shortAddress(entry.address)}
          </span>
        </button>
        <ArrowUpRightIcon size={13} className="leaderboard-wallet__arrow" />
      </td>
      <td className="leaderboard__grade" data-label="Grade">
        <GradeBadge grade={entry.grade} size="sm" />
      </td>
      <td className="leaderboard__score" data-label="Score">
        <span>{entry.score ?? '—'}</span>
        <span className="leaderboard__score-denom">
          {entry.score === null ? '' : '/100'}
        </span>
      </td>
      <td
        className={`leaderboard__pnl ${entry.pnlUsd >= 0 ? 'is-positive' : 'is-negative'}`}
        data-label="Net PnL"
      >
        <span>{formatSignedUsd(entry.pnlUsd)}</span>
        <span className="leaderboard__pnl-sub">{formatPct(entry.roi * 100, true)} ROI</span>
      </td>
      <td className="leaderboard__win" data-label="Win rate" data-col="win">
        {formatPct(entry.winRate * 100)}
      </td>
      <td className="leaderboard__flags" data-label="Flags" data-col="flags">
        <span className={`flag-count ${entry.flagCount > 0 ? 'has-flags' : ''}`}>
          {entry.flagCount}
        </span>
      </td>
      <td className="leaderboard__trend" data-label="Trend" data-col="trend">
        <Sparkline
          values={entry.sparkline}
          label={`${entry.label} cumulative PnL trend`}
        />
      </td>
    </tr>
  )
}

export function LeaderboardSection() {
  const {
    leaderboard,
    leaderboardStatus,
    sort,
    setSort,
    compareSelection,
    currentReport,
    toggleCompare,
    reloadLeaderboard,
    scoreWallet,
  } = useApp()

  const sorted = useMemo(() => {
    return [...leaderboard].sort((a, b) => {
      if (sort === 'score') {
        return (
          (a.rankScore ?? Number.MAX_SAFE_INTEGER) -
            (b.rankScore ?? Number.MAX_SAFE_INTEGER) ||
          a.rankPnl - b.rankPnl ||
          a.address.localeCompare(b.address)
        )
      }
      return a.rankPnl - b.rankPnl || a.address.localeCompare(b.address)
    })
  }, [leaderboard, sort])

  const loadWallet = (address: string) => {
    if (currentReport?.address === address) {
      document.getElementById('report')?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'auto'
          : 'smooth',
        block: 'start',
      })
      return
    }
    void scoreWallet(address, { scroll: 'smooth' })
  }

  return (
    <section
      id="leaderboard"
      className="leaderboard-section"
      aria-labelledby="leaderboard-title"
    >
      <div className="container">
        <div className="leaderboard-head">
          <div className="leaderboard-head__copy">
            <p className="eyebrow">
              02 <span className="eyebrow__sep" aria-hidden="true">/</span> Leaderboard
            </p>
            <h2 id="leaderboard-title" className="section-title">
              The leaderboard<span className="section-title__dot">.</span>
            </h2>
            <p className="section-lede">
              Ranked by repeatable edge — or by raw PnL if you want to see who got
              lucky. Click any wallet to load its full report.
            </p>
          </div>

          <div className="leaderboard-controls">
            <div className="sort-toggle" role="group" aria-label="Rank leaderboard by">
              <button
                type="button"
                className={`sort-toggle__button ${sort === 'score' ? 'is-active' : ''}`}
                aria-pressed={sort === 'score'}
                onClick={() => setSort('score')}
              >
                Copyworthy score
              </button>
              <button
                type="button"
                className={`sort-toggle__button ${sort === 'pnl' ? 'is-active' : ''}`}
                aria-pressed={sort === 'pnl'}
                onClick={() => setSort('pnl')}
              >
                Raw PnL
              </button>
            </div>
            <p className="leaderboard-controls__note" aria-live="polite">
              {compareSelection.length === 0
                ? 'Tick two wallets to compare. Rank change vs. last snapshot.'
                : compareSelection.length === 1
                  ? '1 selected — pick one more, or compare with the open report.'
                  : '2 selected — open the Compare bar below.'}
            </p>
          </div>
        </div>

        <div className="leaderboard-table-wrap">
          {leaderboardStatus === 'loading' && (
            <div className="leaderboard-loading" role="status" aria-live="polite">
              <span className="spinner" aria-hidden="true" />
              Loading the leaderboard…
            </div>
          )}

          {leaderboardStatus === 'error' && (
            <div className="leaderboard-error" role="alert">
              <p>The leaderboard could not be loaded.</p>
              <button type="button" className="btn btn--ghost" onClick={reloadLeaderboard}>
                Try again
              </button>
            </div>
          )}

          {leaderboardStatus === 'ready' && leaderboard.length === 0 && (
            <div className="leaderboard-error" role="status">
              <p>
                The leaderboard is empty. Seed it with <code>npm run seed</code>.
              </p>
            </div>
          )}

          {leaderboardStatus === 'ready' && leaderboard.length > 0 && (
            <div
              className="leaderboard__scroll"
              role="region"
              aria-label="Wallet leaderboard"
              tabIndex={0}
            >
              <table className="leaderboard-table">
                <caption className="sr-only">
                  Wallets ranked by {sort === 'score' ? 'Copyworthy score' : 'net PnL'}.
                  Use the checkbox in each row to select wallets for comparison.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">
                      <span className="sr-only">Compare</span>
                    </th>
                    <th scope="col">Wallet</th>
                    <th scope="col">Grade</th>
                    <th scope="col">Score</th>
                    <th scope="col">Net PnL</th>
                    <th scope="col" data-col="win">Win rate</th>
                    <th scope="col" data-col="flags">Flags</th>
                    <th scope="col" data-col="trend">Trend</th>
                  </tr>
                </thead>
                <tbody key={sort}>
                  {sorted.map((entry, index) => (
                    <LeaderboardRow
                      key={entry.address}
                      entry={entry}
                      rank={index + 1}
                      sort={sort}
                      active={
                        currentReport?.address === entry.address
                      }
                      selected={compareSelection.includes(entry.address)}
                      selectionFull={
                        compareSelection.length >= 2 &&
                        !compareSelection.includes(entry.address)
                      }
                      onLoad={() => loadWallet(entry.address)}
                      onToggleCompare={() => toggleCompare(entry.address)}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <p className="leaderboard-foot">
          <span className="leaderboard-foot__mark" aria-hidden="true">↳</span>
          Scores refresh daily. Rank movement compares against the previous
          snapshot. Selection is limited to two wallets.
        </p>
      </div>
    </section>
  )
}
