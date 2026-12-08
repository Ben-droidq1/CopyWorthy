/**
 * Assemble a full report: trades, equity, stats, score, flags, verdict and the
 * copy-ability simulation. The raw builder stays synchronous so tests can run
 * without a network; `loadReport` adds candles and upstream history.
 */

import { config } from './config.ts'
import { buildEquityCurve, startingEquity, type EquityCurve } from './build/curve.ts'
import { computeStats } from './build/stats.ts'
import { buildTrades, type BuildTradesOptions, type BuildTradesResult } from './build/trades.ts'
import { CandleWindowStore, simulateCopyability, type CandleSource } from './copy.ts'
import { shortLabel } from './lib/time.ts'
import {
  applyCopyVerdict,
  buildFlags,
  scoreTrader,
  verdictForScore,
} from './score.ts'
import { fetchWalletHistory, type FetchHistoryOptions } from './velocity/history.ts'
import type { VelocityClient } from './velocity/client.ts'
import type { WalletHistory } from './velocity/types.ts'
import type {
  DataQuality,
  InsufficientReport,
  Report,
  ReportStats,
  ScoredReport,
  Trade,
  TraderData,
} from './types.ts'

export class WalletNotFoundError extends Error {
  readonly wallet: string

  constructor(wallet: string) {
    super(`No Velocity account found for ${wallet}`)
    this.name = 'WalletNotFoundError'
    this.wallet = wallet
  }
}

export interface TraderDataOptions extends FetchHistoryOptions, BuildTradesOptions {
  now?: Date
}

export interface TraderDataResult {
  data: TraderData
  curve: EquityCurve
  built: BuildTradesResult
}

export interface BuildReportOptions {
  now?: Date
  candles?: CandleSource
  warnings?: string[]
}

export interface LoadReportOptions extends TraderDataOptions, BuildReportOptions {
  /** Reuse a candle store across reports so the leaderboard clusters fetches. */
  candleStore?: CandleWindowStore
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

function insufficientReason(stats: ReportStats): string {
  if (stats.trades === 0) {
    return 'No closed trades were found, so there is nothing to grade yet.'
  }
  return `Only ${stats.trades} closed trade${stats.trades === 1 ? '' : 's'} found. At least ${config.scoring.minTrades} are needed to grade a wallet.`
}

export async function buildReportFromHistory(
  wallet: string,
  history: WalletHistory,
  options: BuildReportOptions = {},
): Promise<Report> {
  const now = options.now ?? new Date()
  const { data } = buildTraderDataFromHistory(wallet, history, { now })
  const warnings = options.warnings ?? data.dataQuality.warnings

  const scored = scoreTrader(data.trades, data.stats)
  const flags = buildFlags(data.stats, scored, now)

  if (data.stats.trades < config.scoring.minTrades) {
    const report: InsufficientReport = {
      ...data,
      status: 'insufficient',
      score: null,
      grade: null,
      subScores: null,
      subScoreDetails: [],
      flags,
      verdict: insufficientReason(data.stats),
      copyability: null,
      reason: insufficientReason(data.stats),
    }
    return report
  }

  const simulated = await simulateCopyability(data.trades, {
    candles: options.candles,
    warnings,
  })
  const copyability = applyCopyVerdict(simulated, scored.score, flags)

  const report: ScoredReport = {
    ...data,
    status: 'scored',
    score: scored.score,
    grade: scored.grade,
    subScores: scored.subScores,
    subScoreDetails: scored.subScoreDetails,
    flags,
    verdict: verdictForScore(scored.score),
    copyability,
  }

  return report
}

export async function loadReport(
  client: VelocityClient,
  wallet: string,
  options: LoadReportOptions = {},
): Promise<Report> {
  const history = await fetchWalletHistory(client, wallet, options)
  if (history.accounts.length === 0) {
    throw new WalletNotFoundError(wallet)
  }

  const candleStore =
    options.candleStore ?? new CandleWindowStore(client, options.now ? () => options.now! : undefined)

  return buildReportFromHistory(wallet, history, {
    now: options.now,
    warnings: options.warnings,
    candles: candleStore,
  })
}
