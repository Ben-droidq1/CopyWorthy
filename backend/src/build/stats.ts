/**
 * Aggregate statistics for a trader. No scoring here — that lives in the next
 * step and only reads these numbers.
 */

import { monthOf } from '../lib/time.ts'
import { mean, round } from '../lib/units.ts'
import type { EquityCurve } from './curve.ts'
import type { MonthlyResult, ReportStats, Trade } from '../types.ts'

export function computeStats(
  trades: Trade[],
  curve: EquityCurve,
  liquidations: number,
): ReportStats {
  const ordered = [...trades].sort(
    (a, b) => Date.parse(a.closeTime) - Date.parse(b.closeTime) || a.id.localeCompare(b.id),
  )

  const wins = ordered.filter((trade) => trade.pnlUsd > 0)
  const losses = ordered.filter((trade) => trade.pnlUsd < 0)
  const grossWins = wins.reduce((sum, trade) => sum + trade.pnlUsd, 0)
  const grossLosses = Math.abs(losses.reduce((sum, trade) => sum + trade.pnlUsd, 0))
  const pnlUsd = ordered.reduce((sum, trade) => sum + trade.pnlUsd, 0)

  const months = new Map<string, { pnlUsd: number; trades: number; wins: number }>()
  for (const trade of ordered) {
    const key = monthOf(Date.parse(trade.closeTime) / 1000)
    const bucket = months.get(key) ?? { pnlUsd: 0, trades: 0, wins: 0 }
    bucket.pnlUsd += trade.pnlUsd
    bucket.trades += 1
    if (trade.pnlUsd > 0) bucket.wins += 1
    months.set(key, bucket)
  }

  const monthly: MonthlyResult[] = [...months.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, bucket]) => ({
      month,
      pnlUsd: round(bucket.pnlUsd, 8),
      trades: bucket.trades,
      wins: bucket.wins,
      winRate: bucket.trades > 0 ? round(bucket.wins / bucket.trades, 8) : 0,
    }))

  const monthsProfitable = monthly.filter((month) => month.pnlUsd > 0).length
  const monthsCounted = monthly.length

  const bestTradePnl =
    ordered.length > 0 ? Math.max(...ordered.map((trade) => trade.pnlUsd)) : 0
  const bestTradeShare = pnlUsd > 0 ? round(bestTradePnl / pnlUsd, 8) : null

  const periodStart = ordered.length > 0
    ? ordered.reduce((earliest, trade) =>
        Date.parse(trade.openTime) < Date.parse(earliest) ? trade.openTime : earliest,
      ordered[0].openTime)
    : null
  const periodEnd = ordered.length > 0
    ? ordered.reduce((latest, trade) =>
        Date.parse(trade.closeTime) > Date.parse(latest) ? trade.closeTime : latest,
      ordered[0].closeTime)
    : null
  const days =
    periodStart && periodEnd
      ? Math.max(0, (Date.parse(periodEnd) - Date.parse(periodStart)) / 86_400_000)
      : 0

  return {
    periodStart,
    periodEnd,
    days: round(days, 4),
    trades: ordered.length,
    wins: wins.length,
    losses: losses.length,
    pnlUsd: round(pnlUsd, 8),
    roi: curve.startEquity > 0 ? round(pnlUsd / curve.startEquity, 8) : 0,
    winRate: ordered.length > 0 ? round(wins.length / ordered.length, 8) : 0,
    profitFactor: grossLosses > 0 ? round(grossWins / grossLosses, 8) : null,
    maxDrawdown: round(curve.maxDrawdown, 8),
    avgLeverage: round(mean(ordered.map((trade) => trade.leverage)), 6),
    peakLeverage: ordered.length > 0 ? round(Math.max(...ordered.map((trade) => trade.leverage)), 6) : 0,
    avgHoldHours: round(mean(ordered.map((trade) => trade.heldHours)), 6),
    avgTradeUsd: round(mean(ordered.map((trade) => trade.notionalUsd)), 8),
    volumeUsd: round(
      ordered.reduce((sum, trade) => sum + trade.notionalUsd, 0),
      8,
    ),
    feesUsd: round(ordered.reduce((sum, trade) => sum + trade.feesUsd, 0), 8),
    fundingUsd: round(ordered.reduce((sum, trade) => sum + trade.fundingUsd, 0), 8),
    liquidations,
    bestTradePnl: round(bestTradePnl, 8),
    bestTradeShare,
    months: monthly,
    monthsProfitable,
    monthsCounted,
    monthlyConsistency:
      monthsCounted > 0 ? round(monthsProfitable / monthsCounted, 8) : 0,
  }
}
