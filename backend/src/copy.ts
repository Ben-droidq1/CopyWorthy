/**
 * Copy-ability simulation.
 *
 * A follower starts with the configured stake and replays every closed trade
 * 30 seconds later, at the same leverage, paying 10 bps of slippage on each
 * side plus the trader's own funding and fees scaled to the follower's size.
 *
 * Candle windows are fetched per trade and cached by symbol + resolution + day.
 * When a candle is missing the trade's own fill price is used instead, and the
 * note records how many trades fell back.
 */

import { config } from './config.ts'
import { bpsToRate, clamp, round } from './lib/units.ts'
import { dayOf, SECONDS_PER_DAY } from './lib/time.ts'
import type { CandleRecord } from './velocity/types.ts'
import type { Copyability, Trade } from './types.ts'

export interface CandleSource {
  getCandles(
    symbol: string,
    resolution: string,
    startTs: number,
    endTs: number,
    limit?: number,
  ): Promise<CandleRecord[]>
}

export interface SimulateCopyOptions {
  candles?: CandleSource
  startEquity?: number
  delaySeconds?: number
  slippageBps?: number
  warnings?: string[]
}

const RESOLUTION_SECONDS: Record<string, number> = {
  '1': 60,
  '5': 300,
  '15': 900,
  '60': 3_600,
  '240': 14_400,
}

function resolutionForHold(heldHours: number): string {
  const seconds = heldHours * 3_600
  for (const entry of config.copy.candleResolutions) {
    if (seconds <= entry.maxHoldSeconds) return entry.resolution
  }
  return config.copy.candleResolutions[config.copy.candleResolutions.length - 1].resolution
}

function priceAt(candles: CandleRecord[], targetTs: number, resolution: string): number | null {
  if (candles.length === 0) return null
  const step = RESOLUTION_SECONDS[resolution] ?? 60
  const ordered = [...candles].sort((a, b) => Number(a.ts) - Number(b.ts))

  let chosen: CandleRecord | null = null
  for (const candle of ordered) {
    const ts = Number(candle.ts)
    if (!Number.isFinite(ts)) continue
    if (ts <= targetTs) chosen = candle
    else break
  }
  if (!chosen) chosen = ordered[0]

  const ts = Number(chosen.ts)
  // A candle that is far away from the target is not a usable delayed price.
  if (targetTs - ts > step * 3 || ts - targetTs > step * 3) return null
  const close = Number(chosen.fillClose)
  return Number.isFinite(close) && close > 0 ? close : null
}

/** True when a candle price is close enough to the fill price to trust it. */
function plausible(price: number, reference: number): boolean {
  if (!Number.isFinite(price) || price <= 0) return false
  if (!Number.isFinite(reference) || reference <= 0) return false
  return Math.abs(price / reference - 1) <= config.copy.maxPriceDeviation
}

/**
 * Fetches candle windows once per symbol, resolution and UTC day. Trades
 * cluster, so this turns hundreds of lookups into a handful of upstream calls.
 */
export class CandleWindowStore implements CandleSource {
  private readonly memory = new Map<string, CandleRecord[]>()
  private readonly now: () => Date
  private readonly source: CandleSource

  constructor(source: CandleSource, now: () => Date = () => new Date()) {
    this.source = source
    this.now = now
  }

  async getCandles(
    symbol: string,
    resolution: string,
    startTs: number,
    endTs: number,
    limit = config.copy.candleLimit,
  ): Promise<CandleRecord[]> {
    const newer = Math.max(startTs, endTs)
    const older = Math.min(startTs, endTs)
    const step = RESOLUTION_SECONDS[resolution] ?? 60
    const olderDay = Math.floor(older / SECONDS_PER_DAY)
    const newerDay = Math.floor(newer / SECONDS_PER_DAY)

    // Short trades inside one day share a full-day fetch.
    if (olderDay === newerDay && SECONDS_PER_DAY / step <= limit) {
      const key = `${symbol}|${resolution}|${olderDay}`
      const cached = this.memory.get(key)
      if (cached) return cached
      const records = await this.source.getCandles(
        symbol,
        resolution,
        (olderDay + 1) * SECONDS_PER_DAY - 1,
        olderDay * SECONDS_PER_DAY,
        limit,
      )
      this.memory.set(key, records)
      return records
    }

    const key = `${symbol}|${resolution}|${Math.floor(newer)}|${Math.floor(older)}`
    const cached = this.memory.get(key)
    if (cached) return cached
    const records = await this.source.getCandles(symbol, resolution, newer, older, limit)
    this.memory.set(key, records)
    return records
  }

  /** Only used by tests; production data is refreshed by the outer cache TTL. */
  clear(): void {
    this.memory.clear()
  }

  get nowDate(): Date {
    return this.now()
  }
}

interface DailyCurves {
  labels: string[]
  trader: number[]
  follower: number[]
}

function buildDailyCurves(
  trades: Trade[],
  traderById: Map<string, number>,
  followerById: Map<string, number>,
): DailyCurves {
  if (trades.length === 0) return { labels: [], trader: [], follower: [] }

  const ordered = [...trades].sort(
    (a, b) => Date.parse(a.closeTime) - Date.parse(b.closeTime) || a.id.localeCompare(b.id),
  )
  const traderDays = new Map<number, number>()
  const followerDays = new Map<number, number>()

  for (const trade of ordered) {
    const day = Math.floor(Date.parse(trade.closeTime) / 1000 / SECONDS_PER_DAY)
    traderDays.set(day, (traderDays.get(day) ?? 0) + (traderById.get(trade.id) ?? 0))
    followerDays.set(day, (followerDays.get(day) ?? 0) + (followerById.get(trade.id) ?? 0))
  }

  const days = [...traderDays.keys()].sort((a, b) => a - b)
  const labels: string[] = [dayOf(days[0] * SECONDS_PER_DAY)]
  const trader: number[] = [0]
  const follower: number[] = [0]
  let traderRunning = 0
  let followerRunning = 0

  for (const day of days) {
    traderRunning += traderDays.get(day) ?? 0
    followerRunning += followerDays.get(day) ?? 0
    labels.push(dayOf(day * SECONDS_PER_DAY))
    trader.push(round(traderRunning, 8))
    follower.push(round(followerRunning, 8))
  }

  return { labels, trader, follower }
}

export async function simulateCopyability(
  trades: Trade[],
  options: SimulateCopyOptions = {},
): Promise<Copyability> {
  const delaySeconds = options.delaySeconds ?? config.copy.delaySeconds
  const slippageBps = options.slippageBps ?? config.copy.slippageBps
  const startEquity = options.startEquity ?? config.copy.startEquityUsd
  const slip = bpsToRate(slippageBps)
  const warnings = options.warnings

  const ordered = [...trades].sort(
    (a, b) => Date.parse(a.closeTime) - Date.parse(b.closeTime) || a.id.localeCompare(b.id),
  )

  let followerEquity = startEquity
  let followerTotal = 0
  let proxyEquity = startEquity
  let proxyTotal = 0
  let fallbackTrades = 0
  let cappedEstimated = 0
  const followerById = new Map<string, number>()
  const traderById = new Map<string, number>()

  for (const trade of ordered) {
    const resolution = resolutionForHold(trade.heldHours)
    const openTs = Date.parse(trade.openTime) / 1000
    const closeTs = Date.parse(trade.closeTime) / 1000

    let entryPrice = trade.entryPrice
    let exitPrice = trade.exitPrice
    let usedCandles = false

    if (options.candles && trade.symbol) {
      const step = RESOLUTION_SECONDS[resolution] ?? 60
      const newer = Math.max(openTs, closeTs) + delaySeconds + step * 2
      const older = Math.min(openTs, closeTs) - step * 2
      try {
        const candles = await options.candles.getCandles(
          trade.symbol,
          resolution,
          newer,
          older,
          config.copy.candleLimit,
        )
        const delayedEntry = priceAt(candles, openTs + delaySeconds, resolution)
        const delayedExit = priceAt(candles, closeTs + delaySeconds, resolution)
        if (
          delayedEntry !== null &&
          delayedExit !== null &&
          plausible(delayedEntry, trade.entryPrice) &&
          plausible(delayedExit, trade.exitPrice)
        ) {
          entryPrice = delayedEntry
          exitPrice = delayedExit
          usedCandles = true
        }
      } catch {
        // Fall through to the fill price. One bad window should not sink the report.
      }
    }

    if (!usedCandles) fallbackTrades += 1

    // A partial close should only re-lever the share of equity that this trade
    // represents, not the whole position's leverage across the whole book.
    // Otherwise scaling out of one winner compounds into a rocket.
    const exposureLeverage =
      trade.equityAtOpen > 0 && trade.notionalUsd > 0
        ? trade.notionalUsd / trade.equityAtOpen
        : trade.leverage > 0
          ? trade.leverage
          : 1
    const rawLeverage = Math.min(
      exposureLeverage > 0 ? exposureLeverage : 1,
      config.leverage.maxPlausibleLeverage,
    )
    const leverage = trade.leverageEstimated
      ? Math.min(rawLeverage, config.copy.maxEstimatedLeverage)
      : rawLeverage
    if (leverage < rawLeverage) cappedEstimated += 1

    const direction = trade.side === 'long' ? 1 : -1

    // Frictionless proxy: what a $10k book would have made at the trader's own
    // fills and full exposure. It is the baseline that edge-retained is measured
    // against, so the two curves live on the same capital scale.
    const proxyReturn = direction * (trade.exitPrice / trade.entryPrice - 1)
    const proxyNotional = rawLeverage * Math.max(0, proxyEquity)
    const proxyScale = trade.notionalUsd > 0 ? proxyNotional / trade.notionalUsd : 0
    let proxyPnl =
      proxyNotional * proxyReturn -
      trade.feesUsd * proxyScale -
      trade.fundingUsd * proxyScale
    proxyPnl = Math.max(proxyPnl, -proxyEquity)
    proxyEquity = Math.max(0, proxyEquity + proxyPnl)
    proxyTotal += proxyPnl
    traderById.set(trade.id, proxyPnl)

    // Follower replay: delayed prices, adverse slippage per side, and estimated
    // leverage capped to a level a normal account could actually carry.
    const followerEntry = entryPrice * (1 + direction * slip)
    const followerExit = exitPrice * (1 - direction * slip)
    const priceReturn = direction * (followerExit / followerEntry - 1)
    const notional = leverage * Math.max(0, followerEquity)
    const scale = trade.notionalUsd > 0 ? notional / trade.notionalUsd : 0
    let pnl =
      notional * priceReturn -
      trade.feesUsd * scale -
      trade.fundingUsd * scale

    // A follower cannot lose more than the stake on one copied trade.
    pnl = Math.max(pnl, -followerEquity)
    followerEquity = Math.max(0, followerEquity + pnl)
    followerTotal += pnl
    followerById.set(trade.id, pnl)
  }

  const traderTotalPnl = proxyTotal
  const rawRoi = startEquity > 0 ? proxyTotal / startEquity : 0
  const copyRoi = startEquity > 0 ? followerTotal / startEquity : 0
  const edgeRetained = rawRoi > 0 ? clamp(copyRoi / rawRoi, 0, 1) : 0
  const curves = buildDailyCurves(ordered, traderById, followerById)

  const notes: string[] = []
  if (fallbackTrades > 0) {
    notes.push(
      `${fallbackTrades} trade${fallbackTrades === 1 ? '' : 's'} used fill prices because candles were unavailable.`,
    )
  }
  if (warnings && fallbackTrades > 0) {
    warnings.push(
      `${fallbackTrades} copied trade${fallbackTrades === 1 ? '' : 's'} used fill prices; candle coverage was incomplete.`,
    )
  }
  if (cappedEstimated > 0) {
    notes.push(
      `${cappedEstimated} trade${cappedEstimated === 1 ? '' : 's'} with estimated leverage ${cappedEstimated === 1 ? 'was' : 'were'} replayed at ${config.copy.maxEstimatedLeverage}x or less.`,
    )
  }

  return {
    verdict: 'FRAGILE EDGE',
    verdictTone: 'warn',
    startEquity: round(startEquity, 2),
    rawRoi: round(rawRoi, 8),
    copyRoi: round(copyRoi, 8),
    edgeRetained: round(edgeRetained, 6),
    traderTotalPnl: round(traderTotalPnl, 8),
    followerTotalPnl: round(followerTotal, 8),
    delaySeconds,
    slippageBps,
    note: [
      `Replayed ${ordered.length} trades ${delaySeconds}s late with ${slippageBps} bps slippage per side. Both bars assume a $10,000 book sized to the trader's equity share, paying the same funding and fees.`,
      ...notes,
    ].join(' '),
    traderCurve: curves.trader,
    followerCurve: curves.follower,
    dayLabels: curves.labels,
  }
}
