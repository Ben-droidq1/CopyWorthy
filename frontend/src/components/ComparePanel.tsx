import { useEffect, useMemo, useState } from 'react'
import type { ScoredReport } from '../types'
import { getReport } from '../api/client'
import { useApp } from '../store/AppStore'
import { formatLeverage } from '../lib/report'
import { formatPct, formatSignedUsd } from '../lib/format'
import { Modal } from './Modal'
import { ArrowRightIcon, PlusIcon } from './Icons'
import { ReportDetails } from './ReportDetails'
import { ReportSummary } from './ReportSummary'

interface MetricRow {
  key: string
  label: string
  group: string
  values: [string, string]
  winner: 0 | 1 | null
  bars?: [number, number]
}

function winnerFor(a: number, b: number, higherIsBetter = true): 0 | 1 | null {
  if (a === b) return null
  const aWins = higherIsBetter ? a > b : a < b
  return aWins ? 0 : 1
}

function buildRows(a: ScoredReport, b: ScoredReport): MetricRow[] {
  const subScoreRows: MetricRow[] = (
    [
      ['drawdown', 'Drawdown'],
      ['consistency', 'Consistency'],
      ['leverage', 'Leverage'],
      ['payoff', 'Payoff'],
      ['holding', 'Holding'],
    ] as const
  ).map(([key, label]) => ({
    key,
    label,
    group: 'Score breakdown',
    values: [String(a.subScores[key]), String(b.subScores[key])],
    winner: winnerFor(a.subScores[key], b.subScores[key]),
    bars: [a.subScores[key], b.subScores[key]],
  }))

  return [
    {
      key: 'score',
      label: 'Copyworthy score',
      group: 'Overall',
      values: [`${a.score}`, `${b.score}`],
      winner: winnerFor(a.score, b.score),
    },
    ...subScoreRows,
    {
      key: 'pnl',
      label: 'Net PnL',
      group: 'Performance',
      values: [formatSignedUsd(a.stats.pnlUsd), formatSignedUsd(b.stats.pnlUsd)],
      winner: winnerFor(a.stats.pnlUsd, b.stats.pnlUsd),
    },
    {
      key: 'roi',
      label: 'ROI',
      group: 'Performance',
      values: [formatPct(a.stats.roi * 100, true), formatPct(b.stats.roi * 100, true)],
      winner: winnerFor(a.stats.roi, b.stats.roi),
    },
    {
      key: 'win',
      label: 'Win rate',
      group: 'Performance',
      values: [
        formatPct(a.stats.winRate * 100),
        formatPct(b.stats.winRate * 100),
      ],
      winner: winnerFor(a.stats.winRate, b.stats.winRate),
    },
    {
      key: 'profit-factor',
      label: 'Profit factor',
      group: 'Performance',
      values: [
        a.stats.profitFactor === null ? '—' : a.stats.profitFactor.toFixed(2),
        b.stats.profitFactor === null ? '—' : b.stats.profitFactor.toFixed(2),
      ],
      winner:
        a.stats.profitFactor === null || b.stats.profitFactor === null
          ? null
          : winnerFor(a.stats.profitFactor, b.stats.profitFactor),
    },
    {
      key: 'drawdown',
      label: 'Max drawdown',
      group: 'Risk',
      values: [
        formatPct(a.stats.maxDrawdown * 100),
        formatPct(b.stats.maxDrawdown * 100),
      ],
      winner: winnerFor(a.stats.maxDrawdown, b.stats.maxDrawdown, false),
    },
    {
      key: 'leverage',
      label: 'Avg leverage',
      group: 'Risk',
      values: [
        formatLeverage(a.stats.avgLeverage),
        formatLeverage(b.stats.avgLeverage),
      ],
      winner: winnerFor(a.stats.avgLeverage, b.stats.avgLeverage, false),
    },
    {
      key: 'flags',
      label: 'Red flags',
      group: 'Risk',
      values: [String(a.flags.length), String(b.flags.length)],
      winner: winnerFor(a.flags.length, b.flags.length, false),
    },
    {
      key: 'edge',
      label: 'Edge retained',
      group: 'Risk',
      values: [
        formatPct(a.copyability.edgeRetained * 100),
        formatPct(b.copyability.edgeRetained * 100),
      ],
      winner: winnerFor(
        a.copyability.edgeRetained,
        b.copyability.edgeRetained,
      ),
    },
  ]
}

function CompareLoading() {
  return (
    <div className="compare-loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      Loading both reports…
      <div className="compare-loading__cards">
        <div className="skeleton skeleton--compare-card" />
        <div className="skeleton skeleton--compare-card" />
      </div>
    </div>
  )
}

export function ComparePanel() {
  const { compareOpen, comparePair, closeCompare } = useApp()
  const first = comparePair?.[0]
  const second = comparePair?.[1]
  const [reports, setReports] = useState<[ScoredReport, ScoredReport] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [detailsOpen, setDetailsOpen] = useState(false)

  useEffect(() => {
    if (!compareOpen || !first || !second) return
    let active = true
    setLoading(true)
    setError(null)
    setReports(null)

    Promise.all([getReport(first), getReport(second)])
      .then(([a, b]) => {
        if (!active) return
        if (a.status !== 'scored' || b.status !== 'scored') {
          setError('One of these wallets no longer has enough data to compare.')
          setLoading(false)
          return
        }
        setReports([a, b])
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setError('The comparison could not be loaded. Please try again.')
        setLoading(false)
      })

    return () => {
      active = false
    }
  }, [compareOpen, first, second, reloadKey])

  useEffect(() => {
    setDetailsOpen(false)
  }, [compareOpen, first, second])

  const rows = useMemo(
    () => (reports ? buildRows(reports[0], reports[1]) : []),
    [reports],
  )

  const wins = useMemo(() => {
    const counts: [number, number] = [0, 0]
    let decided = 0
    for (const row of rows) {
      if (row.winner === null) continue
      counts[row.winner] += 1
      decided += 1
    }
    return { counts, decided, ties: rows.length - decided }
  }, [rows])

  const overallWinner = reports
    ? winnerFor(reports[0].score, reports[1].score)
    : null

  const winnerText = reports
    ? wins.counts[0] === wins.counts[1]
      ? `Even on the numbers — ${wins.ties} of ${rows.length} metrics are tied.`
      : `${reports[wins.counts[0] > wins.counts[1] ? 0 : 1].label} wins ${
          Math.max(wins.counts[0], wins.counts[1])
        } of ${wins.decided} decided metrics.`
    : ''

  return (
    <Modal
      open={compareOpen}
      onClose={closeCompare}
      titleId="compare-title"
      variant="side"
      className="compare-modal"
    >
      <div className="compare-panel">
        <header className="compare-panel__head">
          <p className="eyebrow">
            Head to head <span className="eyebrow__sep" aria-hidden="true">/</span>{' '}
            Tracked history
          </p>
          <h2 id="compare-title" className="compare-title">
            Compare wallets
          </h2>
          <p className="compare-panel__lede">
            Same copy assumptions for both wallets. The higher value wins each
            row — except drawdown and red flags, where lower is better.
          </p>
        </header>

        {loading && <CompareLoading />}

        {error && !loading && (
          <div className="compare-error" role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setReloadKey((key) => key + 1)}
            >
              Try again
              <ArrowRightIcon size={14} />
            </button>
          </div>
        )}

        {reports && !loading && !error && (
          <>
            <div className="compare-summary" aria-live="polite">
              <span className="compare-summary__label">The verdict</span>
              <p>{winnerText}</p>
            </div>

            <div className="compare-cards">
              {reports.map((report, index) => (
                <div
                  key={report.address}
                  className={`compare-summary-card ${
                    overallWinner === index ? 'is-winner' : ''
                  }`}
                  aria-label={`${report.label} summary`}
                >
                  <ReportSummary
                    report={report}
                    variant="compare"
                    showActions={false}
                    headingId={`compare-heading-${index}`}
                  />
                  {overallWinner === index && (
                    <span className="compare-summary-card__winner">
                      Higher score
                    </span>
                  )}
                </div>
              ))}
            </div>

            <div className="compare-expand">
              <button
                type="button"
                className="btn btn--primary"
                aria-expanded={detailsOpen}
                aria-controls="compare-details"
                onClick={() => setDetailsOpen((open) => !open)}
              >
                {detailsOpen ? 'Show less' : 'View more'}
                <span
                  className={`compare-expand__icon ${
                    detailsOpen ? 'is-open' : ''
                  }`}
                  aria-hidden="true"
                >
                  <PlusIcon size={13} />
                </span>
              </button>
              <p>
                Expand both wallets for the full score breakdown, copy
                simulation, flags, stats, and paginated trades.
              </p>
            </div>

            {detailsOpen && (
              <div id="compare-details" className="compare-details">
                {reports.map((report, index) => (
                  <section
                    className="compare-details__item"
                    key={report.address}
                    aria-label={`${report.label} full report`}
                  >
                    <div className="compare-details__head">
                      <span className="compare-details__index" aria-hidden="true">
                        0{index + 1}
                      </span>
                      <h3 className="compare-details__name">{report.label}</h3>
                      <span className="compare-details__score">
                        {report.grade} · {report.score}/100
                      </span>
                    </div>
                    <ReportDetails
                      report={report}
                      idPrefix={`compare-${index}`}
                      variant="compare"
                    />
                  </section>
                ))}
              </div>
            )}

            <div className="compare-table-wrap">
              <table className="compare-table">
                <caption className="sr-only">
                  Metric-by-metric comparison between {reports[0].label} and{' '}
                  {reports[1].label}. The winning value in each row is highlighted.
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Metric</th>
                    <th scope="col">{reports[0].label}</th>
                    <th scope="col">{reports[1].label}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => {
                    const showGroup =
                      index === 0 || rows[index - 1].group !== row.group
                    return (
                      <MetricRows
                        key={row.key}
                        row={row}
                        showGroup={showGroup}
                        walletLabels={[reports[0].label, reports[1].label]}
                      />
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="compare-panel__foot">
              <p>
                Copy model: 30-second delay on both sides, 0.10% slippage per
                side, the trader&rsquo;s leverage, and a $10,000 follower stake.
                Winners are computed on raw metric values, not rounded labels.
              </p>
              <p className="compare-panel__disclaimer">
                Not financial advice. Past performance does not guarantee future
                results.
              </p>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function MetricRows({
  row,
  showGroup,
  walletLabels,
}: {
  row: MetricRow
  showGroup: boolean
  walletLabels: [string, string]
}) {
  return (
    <>
      {showGroup && (
        <tr className="compare-table__group">
          <th scope="colgroup" colSpan={3}>
            {row.group}
          </th>
        </tr>
      )}
      <tr>
        <th scope="row">{row.label}</th>
        {[0, 1].map((index) => {
          const isWinner = row.winner === index
          return (
            <td
              key={`${row.key}-${index}`}
              className={isWinner ? 'is-winner' : undefined}
              aria-label={`${walletLabels[index]}: ${row.values[index]}${isWinner ? ', winner' : ''}`}
            >
              <span className="compare-value">
                {row.values[index]}
                {row.bars && (
                  <span className="compare-value__bar" aria-hidden="true">
                    <span style={{ width: `${row.bars[index]}%` }} />
                  </span>
                )}
              </span>
              {isWinner && <span className="compare-win">Win</span>}
            </td>
          )
        })}
      </tr>
    </>
  )
}
