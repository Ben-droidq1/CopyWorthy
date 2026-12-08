import { describe, expect, it } from 'vitest'
import { config } from '../src/config.ts'
import { buildTraderDataFromHistory } from '../src/report.ts'
import type { TradeSide } from '../src/types.ts'
import { DAY, HOUR, makeFill, makeHistory, makeSnapshot, utc } from './support.ts'

/**
 * These wallets are not run through scoring yet (that arrives in the next
 * step). Each one is checked for the raw signals scoring will read: trade
 * count, drawdown, best-trade concentration, monthly consistency and how
 * leverage behaves after losses.
 */

const ACCOUNT = 'scenario-account'
const EQUITY = 10_000

interface Trip {
  openTs: number
  closeTs: number
  /** Entry notional as a multiple of EQUITY. */
  leverage: number
  /** Fractional price change between entry and exit. */
  move: number
  side?: TradeSide
  entryPrice?: number
}

function runScenario(trips: Trip[]) {
  const fills = trips.flatMap((trip) => {
    const side = trip.side ?? 'long'
    const closingSide: TradeSide = side === 'long' ? 'short' : 'long'
    const entry = trip.entryPrice ?? 100
    const exit = entry * (1 + trip.move)
    const qty = (trip.leverage * EQUITY) / entry
    return [
      makeFill({ accountId: ACCOUNT, ts: trip.openTs, side, qty, price: entry, feeRate: 0 }),
      makeFill({ accountId: ACCOUNT, ts: trip.closeTs, side: closingSide, qty, price: exit, feeRate: 0 }),
    ]
  })

  const firstOpen = Math.min(...trips.map((trip) => trip.openTs))
  const history = makeHistory(ACCOUNT, {
    fills,
    snapshots: [makeSnapshot(firstOpen - DAY, EQUITY)],
  })
  return buildTraderDataFromHistory('scenario-wallet', history, {
    now: new Date('2026-12-08T00:00:00Z'),
  })
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

describe('scenario signals', () => {
  it('steady good trader: broad win rate, shallow drawdown, even months', () => {
    const trips: Trip[] = []
    for (let month = 1; month <= 4; month += 1) {
      for (let index = 0; index < 12; index += 1) {
        const openTs = utc(2026, month, 1 + index * 2, 0)
        trips.push({
          openTs,
          closeTs: openTs + 6 * HOUR,
          leverage: 2,
          move: index < 8 ? 0.006 : -0.005,
        })
      }
    }

    const { data } = runScenario(trips)
    const { stats } = data

    expect(stats.trades).toBe(48)
    expect(stats.winRate).toBeCloseTo(32 / 48, 6)
    expect(stats.pnlUsd).toBeCloseTo(4 * (8 * 120 - 4 * 100), 4)
    expect(stats.bestTradeShare).not.toBeNull()
    expect(stats.bestTradeShare!).toBeLessThan(config.scoring.consistency.bestShare)
    expect(stats.maxDrawdown).toBeLessThan(0.15)
    expect(stats.monthsCounted).toBe(4)
    expect(stats.monthsProfitable).toBe(4)
    expect(stats.monthlyConsistency).toBe(1)
    expect(stats.avgLeverage).toBeLessThanOrEqual(config.scoring.leverage.best)
    expect(stats.peakLeverage).toBeLessThan(config.flags.peakLeverage.warning)
  })

  it('one lucky trade: a single win dominates total profit', () => {
    const trips: Trip[] = []
    for (let slot = 0; slot < 50; slot += 1) {
      const month = 1 + Math.floor(slot / 17)
      const openTs = utc(2026, month, 1 + (slot % 17), 0)
      if (slot === 25) {
        // 3x notional and a 13.3% move: +$4,000 on a $10k stake.
        trips.push({ openTs, closeTs: openTs + 6 * HOUR, leverage: 3, move: 0.13334 })
      } else {
        const win = slot % 5 < 3
        trips.push({
          openTs,
          closeTs: openTs + 6 * HOUR,
          leverage: 1,
          move: win ? 0.002 : -0.003,
        })
      }
    }

    const { data } = runScenario(trips)
    const { stats } = data

    expect(stats.trades).toBe(50)
    expect(stats.pnlUsd).toBeGreaterThan(0)
    expect(stats.bestTradePnl).toBeCloseTo(4_000, 0)
    expect(stats.bestTradeShare).not.toBeNull()
    expect(stats.bestTradeShare!).toBeGreaterThan(config.flags.luckyTrade.danger)
  })

  it('revenge trading: losses followed by a sharp leverage increase and deep drawdown', () => {
    const trips: Trip[] = []
    for (let index = 0; index < 20; index += 1) {
      const openTs = utc(2026, 1, 1 + index, 0)
      const phaseTwo = index >= 10
      trips.push({
        openTs,
        closeTs: openTs + 6 * HOUR,
        leverage: phaseTwo ? 10 : 1,
        move: phaseTwo ? -0.005 : -0.01,
      })
    }

    const { data } = runScenario(trips)
    const { stats } = data
    const early = average(data.trades.slice(0, 10).map((trade) => trade.leverage))
    const late = average(data.trades.slice(10).map((trade) => trade.leverage))

    expect(stats.trades).toBe(20)
    expect(stats.pnlUsd).toBeLessThan(0)
    expect(stats.maxDrawdown).toBeGreaterThan(0.5)
    expect(stats.peakLeverage).toBe(10)
    expect(late).toBeGreaterThan(early * 5)
    expect(late / early).toBeGreaterThanOrEqual(10)
  })

  it('small sample: still returns stats, but under the scoring minimum', () => {
    const trips: Trip[] = []
    for (let index = 0; index < 10; index += 1) {
      const openTs = utc(2026, 3, 1 + index, 0)
      trips.push({
        openTs,
        closeTs: openTs + 6 * HOUR,
        leverage: 2,
        move: index < 7 ? 0.005 : -0.005,
      })
    }

    const { data } = runScenario(trips)
    const { stats } = data

    expect(stats.trades).toBe(10)
    expect(stats.trades).toBeLessThan(config.scoring.minTrades)
    expect(stats.periodStart).not.toBeNull()
    expect(stats.periodEnd).not.toBeNull()
    expect(stats.months.length).toBeGreaterThan(0)
    expect(stats.winRate).toBeCloseTo(0.7, 6)
    expect(data.trades).toHaveLength(10)
  })
})
