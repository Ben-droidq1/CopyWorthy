import { describe, expect, it } from 'vitest'
import { config } from '../src/config.ts'
import { buildLeaderboard, sortLeaderboard } from '../src/leaderboard.ts'
import { buildReportFromHistory } from '../src/report.ts'
import type { Report, ScoredReport, TradeSide } from '../src/types.ts'
import { DAY, HOUR, makeFill, makeHistory, makeSnapshot, utc } from './support.ts'

/**
 * End-to-end scoring scenarios. Each wallet is built from synthetic fills so
 * the grades, flags and copy verdicts are deterministic and do not touch the
 * network.
 */

const ACCOUNT = 'scoring-account'
const EQUITY = 10_000
const NOW = new Date('2026-12-08T00:00:00Z')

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

function historyFor(trips: Trip[]) {
  const fills = trips.flatMap((trip) => {
    const side = trip.side ?? 'long'
    const closingSide: TradeSide = side === 'long' ? 'short' : 'long'
    const entry = trip.entryPrice ?? 100
    const exit = entry * (1 + trip.move)
    const qty = (trip.leverage * EQUITY) / entry
    return [
      makeFill({ accountId: ACCOUNT, ts: trip.openTs, side, qty, price: entry, feeRate: 0 }),
      makeFill({
        accountId: ACCOUNT,
        ts: trip.closeTs,
        side: closingSide,
        qty,
        price: exit,
        feeRate: 0,
      }),
    ]
  })

  const firstOpen = Math.min(...trips.map((trip) => trip.openTs))
  return makeHistory(ACCOUNT, {
    fills,
    snapshots: [makeSnapshot(firstOpen - DAY, EQUITY)],
  })
}

async function reportFor(wallet: string, trips: Trip[]): Promise<Report> {
  return buildReportFromHistory(wallet, historyFor(trips), { now: NOW })
}

function steadyTrips(): Trip[] {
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
  return trips
}

function luckyTrips(): Trip[] {
  const trips: Trip[] = []
  for (let slot = 0; slot < 50; slot += 1) {
    const month = 1 + Math.floor(slot / 17)
    const openTs = utc(2026, month, 1 + (slot % 17), 0)
    if (slot === 25) {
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
  return trips
}

function revengeTrips(): Trip[] {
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
  return trips
}

function smallSampleTrips(): Trip[] {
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
  return trips
}

function scored(report: Report): ScoredReport {
  expect(report.status).toBe('scored')
  return report as ScoredReport
}

describe('scoring scenarios', () => {
  it('steady good trader earns an A or B and survives copying', async () => {
    const report = scored(await reportFor('steady-wallet', steadyTrips()))

    expect(report.score).toBeGreaterThanOrEqual(80)
    expect(['A', 'B']).toContain(report.grade)
    expect(report.stats.winRate).toBeGreaterThan(0.6)
    expect(report.stats.maxDrawdown).toBeLessThan(0.15)
    expect(report.subScores.consistency).toBeGreaterThan(80)

    const danger = report.flags.filter((flag) => flag.severity === 'danger')
    expect(danger).toHaveLength(0)

    expect(report.copyability.delaySeconds).toBe(config.copy.delaySeconds)
    expect(report.copyability.slippageBps).toBe(config.copy.slippageBps)
    expect(report.copyability.rawRoi).toBeGreaterThan(0)
    expect(report.copyability.copyRoi).toBeGreaterThan(0)
    // Slippage on both sides always costs a little of the edge.
    expect(report.copyability.copyRoi).toBeLessThan(report.copyability.rawRoi)
    expect(report.copyability.edgeRetained).toBeGreaterThan(0)
    expect(report.copyability.edgeRetained).toBeLessThanOrEqual(1)
    expect(report.copyability.traderCurve.length).toBe(report.copyability.followerCurve.length)
    expect(report.copyability.traderCurve[0]).toBe(0)
    expect(report.copyability.followerCurve[0]).toBe(0)
    expect(['HIGHLY COPYABLE', 'COPYABLE WITH CAVEATS', 'FRAGILE EDGE', 'NOT COPYABLE']).toContain(
      report.copyability.verdict,
    )
    expect(report.copyability.note).toContain('30s late')
  })

  it('one lucky trade is flagged and drags the score down', async () => {
    const report = scored(await reportFor('lucky-wallet', luckyTrips()))

    expect(report.stats.bestTradeShare).not.toBeNull()
    expect(report.stats.bestTradeShare!).toBeGreaterThan(config.flags.luckyTrade.danger)

    const lucky = report.flags.find((flag) => flag.id === 'lucky-trade')
    expect(lucky).toBeDefined()
    expect(lucky!.severity).toBe('danger')

    expect(report.score).toBeLessThan(80)
    expect(report.grade).not.toBe('A')
    expect(report.copyability.verdict).not.toBe('HIGHLY COPYABLE')
  })

  it('revenge trading with rising leverage earns an F', async () => {
    const report = scored(await reportFor('revenge-wallet', revengeTrips()))

    expect(report.stats.pnlUsd).toBeLessThan(0)
    expect(report.stats.peakLeverage).toBe(10)
    expect(report.grade).toBe('F')
    expect(report.score).toBeLessThan(35)

    const revenge = report.flags.find((flag) => flag.id === 'revenge-trading')
    expect(revenge).toBeDefined()
    expect(revenge!.severity).toBe('warning')
  })

  it('a small sample is returned as insufficient with stats intact', async () => {
    const report = await reportFor('small-wallet', smallSampleTrips())

    expect(report.status).toBe('insufficient')
    if (report.status !== 'insufficient') throw new Error('expected insufficient')
    expect(report.score).toBeNull()
    expect(report.grade).toBeNull()
    expect(report.copyability).toBeNull()
    expect(report.reason).toContain('10 closed trades')
    expect(report.stats.trades).toBe(10)
    expect(report.stats.periodStart).not.toBeNull()
    expect(report.stats.periodEnd).not.toBeNull()
    expect(report.trades).toHaveLength(10)
    expect(report.flags.some((flag) => flag.id === 'small-sample')).toBe(true)
  })

  it('score and PnL rank orders diverge', async () => {
    const steady = scored(await reportFor('steady-wallet', steadyTrips()))
    const lucky = scored(await reportFor('lucky-wallet', luckyTrips()))

    // The lucky wallet made more money but scored worse.
    expect(lucky.stats.pnlUsd).toBeGreaterThan(steady.stats.pnlUsd)
    expect(steady.score).toBeGreaterThan(lucky.score)

    const entries = buildLeaderboard([steady, lucky])
    const byScore = sortLeaderboard(entries, 'score')
    const byPnl = sortLeaderboard(entries, 'pnl')

    expect(byScore.entries.map((entry) => entry.address)).toEqual([
      'steady-wallet',
      'lucky-wallet',
    ])
    expect(byPnl.entries.map((entry) => entry.address)).toEqual([
      'lucky-wallet',
      'steady-wallet',
    ])
    expect(byScore.entries[0].rankScore).toBe(1)
    expect(byPnl.entries[0].rankPnl).toBe(1)
    expect(byScore.entries[0].rankPnl).toBe(2)
    expect(byPnl.entries[0].rankScore).toBe(2)
  })

  it('keeps a snapshot row when a wallet fails to refresh', async () => {
    const steady = scored(await reportFor('steady-wallet', steadyTrips()))
    const lucky = scored(await reportFor('lucky-wallet', luckyTrips()))

    const full = buildLeaderboard([steady, lucky])
    const luckyEntry = full.find((entry) => entry.address === 'lucky-wallet')!
    const steadyEntry = full.find((entry) => entry.address === 'steady-wallet')!

    // Only the steady wallet refreshed; the lucky one falls back to its row.
    const merged = buildLeaderboard([steady], {
      fallbacks: [luckyEntry, steadyEntry],
    })

    // The fallback for a wallet that did refresh must not duplicate it.
    expect(merged).toHaveLength(2)
    const byPnl = sortLeaderboard(merged, 'pnl')
    expect(byPnl.entries.map((entry) => entry.address)).toEqual([
      'lucky-wallet',
      'steady-wallet',
    ])
    expect(byPnl.entries[0].rankPnl).toBe(1)
    expect(byPnl.entries[0].rankScore).toBe(2)
  })
})
