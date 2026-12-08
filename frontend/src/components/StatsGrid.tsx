import type { ReportStats } from '../types'
import {
  formatDate,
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
      label: 'Net PnL',
      value: formatSignedUsd(stats.pnlUsd),
      tone: stats.pnlUsd >= 0 ? 'positive' : 'negative',
    },
    {
      label: 'ROI',
      value: formatPct(stats.roi * 100, true),
      tone: stats.roi >= 0 ? 'positive' : 'negative',
    },
    { label: 'Win rate', value: formatPct(stats.winRate * 100) },
    {
      label: 'Profit factor',
      value: stats.profitFactor === null ? '—' : stats.profitFactor.toFixed(2),
    },
    {
      label: 'Max drawdown',
      value: formatPct(stats.maxDrawdown * 100),
      tone: 'negative',
    },
    {
      label: 'Avg leverage',
      value: formatLeverage(stats.avgLeverage),
      tone: stats.avgLeverage >= 3 ? 'negative' : undefined,
    },
    {
      label: 'Peak leverage',
      value: formatLeverage(stats.peakLeverage),
      tone: stats.peakLeverage >= 25 ? 'negative' : undefined,
    },
    { label: 'Trades', value: formatNumber(stats.trades) },
    { label: 'Avg hold', value: formatHold(stats.avgHoldHours) },
    { label: 'Avg size', value: formatUsd(stats.avgTradeUsd) },
    { label: 'Volume', value: formatUsd(stats.volumeUsd) },
    { label: 'Fees', value: formatUsd(stats.feesUsd) },
    { label: 'Funding', value: formatUsd(stats.fundingUsd) },
    {
      label: 'Liquidations',
      value: formatNumber(stats.liquidations),
      tone: stats.liquidations > 0 ? 'negative' : undefined,
    },
  ]

  const period =
    stats.periodStart && stats.periodEnd
      ? `${formatDate(stats.periodStart)} – ${formatDate(stats.periodEnd)}`
      : 'No closed trades yet'

  return (
    <section className="stats" aria-labelledby={`${idPrefix}-stats-title`}>
      <div className="stats__head">
        <h3 id={`${idPrefix}-stats-title`} className="stats__title">
          The numbers
        </h3>
        <span className="stats__meta">
          {period} · {formatUsd(stats.volumeUsd)} volume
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
