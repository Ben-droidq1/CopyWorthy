/**
 * Equity curve and drawdown.
 *
 * The curve starts from the account's nearest snapshot before the first trade
 * (or $10,000 when no snapshot exists) and adds realised net PnL at each close.
 */

import { config as defaultConfig } from '../config.ts'
import { SECONDS_PER_DAY, toIso } from '../lib/time.ts'
import { clamp, toNumber } from '../lib/units.ts'
import type { EquityPoint, Trade } from '../types.ts'
import type { WalletHistory } from '../velocity/types.ts'

export interface EquityCurve {
  startEquity: number
  endEquity: number
  peakEquity: number
  maxDrawdown: number
  points: EquityPoint[]
}

/**
 * Sum of each account's latest snapshot at or before the first trade. Accounts
 * that traded but have no snapshot fall back to the configured equity.
 *
 * The total is floored at the standard stake. Velocity does not expose deposit
 * and withdrawal records, so a tiny opening balance followed by deposits would
 * otherwise turn every later loss into a nonsensical >100% drawdown. Leverage
 * still uses the real per-account snapshot.
 */
export function startingEquity(
  history: WalletHistory,
  firstTradeTs: number | null,
  fallback = defaultConfig.copy.startEquityUsd,
): number {
  const reference = firstTradeTs ?? Math.floor(Date.now() / 1000)
  let total = 0
  let contributions = 0

  for (const account of history.accounts) {
    if (account.fills.length === 0 && account.snapshots.length === 0) continue

    const points = account.snapshots
      .map((snapshot) => ({ ts: Number(snapshot.ts), equity: toNumber(snapshot.accountBalance) }))
      .filter((point) => Number.isFinite(point.ts) && point.equity > 0)
      .sort((a, b) => a.ts - b.ts)

    if (points.length === 0) {
      if (account.fills.length > 0) {
        total += fallback
        contributions += 1
      }
      continue
    }

    let chosen = points[0]
    for (const point of points) {
      if (point.ts <= reference) chosen = point
      else break
    }
    total += chosen.equity
    contributions += 1
  }

  if (contributions === 0 || total <= 0) return fallback
  return Math.max(total, fallback)
}

export function buildEquityCurve(
  trades: Trade[],
  startEquity: number,
  firstOpenTs?: number | null,
): EquityCurve {
  const ordered = [...trades].sort(
    (a, b) =>
      Date.parse(a.closeTime) - Date.parse(b.closeTime) ||
      Date.parse(a.openTime) - Date.parse(b.openTime) ||
      a.id.localeCompare(b.id),
  )

  const points: EquityPoint[] = []
  let equity = startEquity
  let peak = startEquity
  let maxDrawdown = 0

  const firstPointTs =
    firstOpenTs ??
    (ordered.length > 0
      ? Math.min(...ordered.map((trade) => Math.floor(Date.parse(trade.openTime) / 1000)))
      : null)
  if (firstPointTs !== null) {
    points.push({
      time: toIso(firstPointTs),
      equity: startEquity,
      cumulativePnl: 0,
      drawdown: 0,
    })
  }

  for (const trade of ordered) {
    equity += trade.pnlUsd
    peak = Math.max(peak, equity)
    const drawdown = peak > 0 ? clamp((peak - equity) / peak, 0, 1) : 0
    maxDrawdown = Math.max(maxDrawdown, drawdown)
    points.push({
      time: trade.closeTime,
      equity,
      cumulativePnl: equity - startEquity,
      drawdown,
    })
  }

  return { startEquity, endEquity: equity, peakEquity: peak, maxDrawdown, points }
}

/** Convert the trade curve into one cumulative PnL point per UTC day. */
export function dailyPnlCurve(
  trades: Trade[],
  days: number,
): { labels: string[]; cumulative: number[] } {
  if (trades.length === 0) return { labels: [], cumulative: [] }

  const sorted = [...trades].sort((a, b) => Date.parse(a.closeTime) - Date.parse(b.closeTime))
  const startDay = Math.floor(Date.parse(sorted[0].closeTime) / 1000 / SECONDS_PER_DAY)
  const endDay = Math.floor(Date.parse(sorted.at(-1)!.closeTime) / 1000 / SECONDS_PER_DAY)

  const totals = new Map<number, number>()
  for (const trade of sorted) {
    const day = Math.floor(Date.parse(trade.closeTime) / 1000 / SECONDS_PER_DAY)
    totals.set(day, (totals.get(day) ?? 0) + trade.pnlUsd)
  }

  const labels: string[] = []
  const cumulative: number[] = []
  let running = 0
  for (let day = startDay; day <= endDay; day += 1) {
    running += totals.get(day) ?? 0
    labels.push(new Date(day * SECONDS_PER_DAY * 1000).toISOString().slice(0, 10))
    cumulative.push(running)
  }

  if (labels.length <= days) return { labels, cumulative }
  return {
    labels: labels.slice(-days),
    cumulative: cumulative.slice(-days),
  }
}
