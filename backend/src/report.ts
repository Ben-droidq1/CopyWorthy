/**
 * Assemble everything Step 3 knows how to produce: trades, equity curve, stats
 * and coverage. Scoring, flags, verdict and copy-ability are layered on later.
 */

import { config } from './config.ts'
import { buildEquityCurve, startingEquity, type EquityCurve } from './build/curve.ts'
import { computeStats } from './build/stats.ts'
import { buildTrades, type BuildTradesOptions, type BuildTradesResult } from './build/trades.ts'
import { shortLabel } from './lib/time.ts'
import { fetchWalletHistory, type FetchHistoryOptions } from './velocity/history.ts'
import type { VelocityClient } from './velocity/client.ts'
import type { WalletHistory } from './velocity/types.ts'
import type { DataQuality, Trade, TraderData } from './types.ts'

export interface TraderDataOptions extends FetchHistoryOptions, BuildTradesOptions {
  now?: Date
}

export interface TraderDataResult {
  data: TraderData
  curve: EquityCurve
  built: BuildTradesResult
}

function firstOpenTs(trades: Trade[]): number | null {
  if (trades.length === 0) return null
  return Math.min(...trades.map((trade) => Math.floor(Date.parse(trade.openTime) / 1000)))
}

export function buildTraderDataFromHistory(
  wallet: string,
  history: WalletHistory,
  options: { now?: Date; build?: BuildTradesOptions } = {},
): TraderDataResult {
  const now = options.now ?? new Date()
  const built = buildTrades(history, options.build)
  const startEquity = startingEquity(history, firstOpenTs(built.trades), config.copy.startEquityUsd)
  const curve = buildEquityCurve(built.trades, startEquity, firstOpenTs(built.trades))
  const stats = computeStats(built.trades, curve, built.liquidations)

  const fills = history.accounts.reduce((sum, account) => sum + account.fills.length, 0)
  const leverageEstimatedTrades = built.trades.filter((trade) => trade.leverageEstimated).length

  const warnings = [...new Set([...history.warnings, ...built.warnings])]

  const dataQuality: DataQuality = {
    monthsScanned: history.monthsScanned,
    fills,
    liquidations: built.liquidations,
    leverageEstimatedTrades,
    warnings,
  }

  return {
    data: {
      address: wallet,
      label: shortLabel(wallet, config.report.labelLength),
      chain: 'Solana',
      scoredAt: now.toISOString(),
      trades: built.trades,
      equity: curve.points,
      stats,
      dataQuality,
    },
    curve,
    built,
  }
}

export async function loadTraderData(
  client: VelocityClient,
  wallet: string,
  options: TraderDataOptions = {},
): Promise<TraderDataResult> {
  const history = await fetchWalletHistory(client, wallet, options)
  return buildTraderDataFromHistory(wallet, history, {
    now: options.now,
    build: {
      leverageEstimatedIfSnapshotOlderThanDays: options.leverageEstimatedIfSnapshotOlderThanDays,
      fallbackEquityUsd: options.fallbackEquityUsd,
    },
  })
}
