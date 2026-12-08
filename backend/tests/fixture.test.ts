import { describe, expect, it } from 'vitest'
import { buildTrades } from '../src/build/trades.ts'
import { buildTraderDataFromHistory } from '../src/report.ts'
import { loadFixtureWallet, PROBE_ACCOUNT, PROBE_WALLET } from './support.ts'

const history = loadFixtureWallet()
const built = buildTrades(history)
const { data, curve } = buildTraderDataFromHistory(PROBE_WALLET, history, {
  now: new Date('2026-12-08T00:00:00Z'),
})

describe('real probe wallet', () => {
  it('loads the saved fixture', () => {
    expect(history.accounts).toHaveLength(1)
    expect(history.accounts[0].accountId).toBe(PROBE_ACCOUNT)
    expect(history.accounts[0].fills).toHaveLength(642)
    expect(history.accounts[0].funding.length).toBeGreaterThan(2_000)
    expect(history.accounts[0].snapshots.length).toBe(64)
  })

  it('reconstructs a trade per closing fill, not per raw fill', () => {
    expect(built.trades.length).toBeGreaterThan(300)
    expect(built.trades.length).toBeLessThan(history.accounts[0].fills.length)
    expect(built.liquidations).toBe(0)
    expect(built.warnings.some((warning) => warning.includes('capped'))).toBe(true)
  })

  it('produces internally consistent trades', () => {
    for (const trade of built.trades) {
      expect(trade.size).toBeGreaterThan(0)
      expect(trade.entryPrice).toBeGreaterThan(0)
      expect(trade.exitPrice).toBeGreaterThan(0)
      expect(Number.isFinite(trade.pnlUsd)).toBe(true)
      expect(Date.parse(trade.closeTime)).toBeGreaterThanOrEqual(Date.parse(trade.openTime))
      expect(trade.leverage).toBeGreaterThan(0)
      expect(trade.leverage).toBeLessThanOrEqual(100)
      expect(trade.heldHours).toBeGreaterThanOrEqual(0)
      expect(trade.pnlPct).toBeCloseTo(trade.pnlUsd / trade.notionalUsd, 5)
    }
  })

  it('allocates funding to open positions', () => {
    const funded = built.trades.filter((trade) => Math.abs(trade.fundingUsd) > 0.0001)
    expect(funded.length).toBeGreaterThan(100)
    const total = built.trades.reduce((sum, trade) => sum + trade.fundingUsd, 0)
    expect(total).toBeGreaterThan(0)
    expect(total).toBeLessThan(400)
  })

  it('matches the exchange average entry on a known close', () => {
    const close = built.trades.find(
      (trade) =>
        trade.closeTime === '2026-12-07T14:25:01.000Z' && Math.abs(trade.size - 10) < 1e-6,
    )
    expect(close).toBeDefined()
    expect(close!.entryPrice).toBeCloseTo(70.2473, 3)
    expect(close!.exitPrice).toBeCloseTo(60.8861, 3)
    expect(close!.pnlUsd).toBeGreaterThan(90)
    expect(close!.pnlUsd).toBeLessThan(96)
  })

  it('builds stats and an equity curve from the same trades', () => {
    const summed = built.trades.reduce((sum, trade) => sum + trade.pnlUsd, 0)
    expect(data.stats.trades).toBe(built.trades.length)
    expect(data.stats.periodStart).toBe('2026-10-04T17:19:15.000Z')
    expect(data.stats.pnlUsd).toBeCloseTo(summed, 4)
    expect(data.stats.pnlUsd).toBeGreaterThan(19_000)
    expect(data.stats.winRate).toBeGreaterThan(0.7)
    expect(data.stats.maxDrawdown).toBeGreaterThan(0)
    expect(data.stats.maxDrawdown).toBeLessThan(0.2)
    expect(curve.startEquity).toBe(10_000)
    expect(curve.points).toHaveLength(built.trades.length + 1)
    expect(data.equity).toHaveLength(built.trades.length + 1)
    expect(data.dataQuality.fills).toBe(642)
    expect(data.dataQuality.leverageEstimatedTrades).toBeGreaterThan(0)
    expect(data.trades).toEqual(built.trades)
  })
})
