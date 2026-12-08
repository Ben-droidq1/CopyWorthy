import type { ReportStats } from '../types'
import {
  formatHold,
  formatNumber,
  formatPct,
  formatSignedUsd,
  formatUsd,
} from '../lib/format'
import { formatLeverage } from '../lib/report'

interface StatsGridProps {
  stats: ReportStats
  idPrefix?: string
}

export function StatsGrid({ stats, idPrefix = 'report' }: StatsGridProps) {
  const items = [
    {
      label: 'Net PnL · 30d',
      value: formatSignedUsd(stats.pnl30d),
      tone: stats.pnl30d >= 0 ? 'positive' : 'negative',
    },
    {
      label: 'ROI · 30d',
      value: formatPct(stats.roi30d, true),
      tone: stats.roi30d >= 0 ? 'positive' : 'negative',
    },
    { label: 'Win rate', value: `${stats.winRate}%` },
    { label: 'Max drawdown', value: formatPct(stats.maxDrawdown), tone: 'negative' },
    {
      label: 'Avg leverage',
      value: formatLeverage(stats.avgLeverage),
      tone: stats.avgLeverage >= 3 ? 'negative' : undefined,
    },
    { label: 'Trades', value: formatNumber(stats.trades30d) },
    { label: 'Avg hold', value: formatHold(stats.avgHoldHours) },
    { label: 'Avg size', value: formatUsd(stats.avgTradeUsd) },
    { label: 'Sharpe · 30d', value: stats.sharpe30d.toFixed(1) },
  ]

  return (
    <section className="stats" aria-labelledby={`${idPrefix}-stats-title`}>
      <div className="stats__head">
        <h3 id={`${idPrefix}-stats-title`} className="stats__title">
          The numbers
        </h3>
        <span className="stats__meta">
          30-day window · {formatUsd(stats.volume30d)} volume
        </span>
      </div>
      <dl className="stats__grid">
        {items.map((item) => (
          <div className="stat" key={item.label}>
            <dt>{item.label}</dt>
            <dd
              className={
                item.tone ? `stat__value stat__value--${item.tone}` : 'stat__value'
              }
            >
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
