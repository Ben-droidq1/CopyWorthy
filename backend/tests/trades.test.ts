import { describe, expect, it } from 'vitest'
import { buildTrades } from '../src/build/trades.ts'
import {
  HOUR,
  makeFill,
  makeFunding,
  makeHistory,
  makeSnapshot,
  utc,
} from './support.ts'

const ACCOUNT = 'account-under-test'

function snapshots(...points: Array<[number, number]>) {
  return points.map(([ts, equity]) => makeSnapshot(ts, equity))
}

describe('trade reconstruction mechanics', () => {
  it('uses average cost across adds', () => {
    const t1 = utc(2026, 1, 1)
    const t2 = utc(2026, 1, 2)
    const t3 = utc(2026, 1, 3)
    const history = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 10, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: t2, side: 'long', qty: 10, price: 120 }),
        makeFill({ accountId: ACCOUNT, ts: t3, side: 'short', qty: 20, price: 130 }),
      ],
      snapshots: snapshots([utc(2025, 12, 31), 10_000]),
    })

    const { trades } = buildTrades(history)
    expect(trades).toHaveLength(1)
    const [trade] = trades
    expect(trade.side).toBe('long')
    expect(trade.size).toBe(20)
    expect(trade.entryPrice).toBe(110)
    expect(trade.exitPrice).toBe(130)
    expect(trade.grossPnlUsd).toBe(400)
    expect(trade.feesUsd).toBeCloseTo(2.4, 6)
    expect(trade.pnlUsd).toBeCloseTo(397.6, 6)
  })

  it('splits partial closes and carries opening fees', () => {
    const t1 = utc(2026, 2, 1)
    const history = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 10, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: t1 + HOUR, side: 'short', qty: 4, price: 110 }),
        makeFill({ accountId: ACCOUNT, ts: t1 + 2 * HOUR, side: 'short', qty: 6, price: 90 }),
      ],
      snapshots: snapshots([t1 - 24 * HOUR, 10_000]),
    })

    const { trades } = buildTrades(history)
    expect(trades).toHaveLength(2)
    expect(trades[0].size).toBe(4)
    expect(trades[0].grossPnlUsd).toBe(40)
    expect(trades[0].entryPrice).toBe(100)
    expect(trades[1].size).toBe(6)
    expect(trades[1].grossPnlUsd).toBe(-60)
    expect(trades[1].openTime).toBe(trades[0].openTime)
  })

  it('handles a fill that closes and flips the position', () => {
    const t1 = utc(2026, 3, 1)
    const history = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 10, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: t1 + HOUR, side: 'short', qty: 15, price: 110 }),
        makeFill({ accountId: ACCOUNT, ts: t1 + 2 * HOUR, side: 'long', qty: 5, price: 100 }),
      ],
      snapshots: snapshots([t1 - 24 * HOUR, 10_000]),
    })

    const { trades } = buildTrades(history)
    expect(trades).toHaveLength(2)
    expect(trades[0].side).toBe('long')
    expect(trades[0].size).toBe(10)
    expect(trades[0].grossPnlUsd).toBe(100)
    expect(trades[1].side).toBe('short')
    expect(trades[1].size).toBe(5)
    expect(trades[1].entryPrice).toBe(110)
    expect(trades[1].grossPnlUsd).toBe(50)
  })

  it('treats maker rebates as a credit', () => {
    const t1 = utc(2026, 4, 1)
    const history = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 10, price: 100, role: 'maker' }),
        makeFill({
          accountId: ACCOUNT,
          ts: t1 + HOUR,
          side: 'short',
          qty: 10,
          price: 110,
          role: 'maker',
        }),
      ],
      snapshots: snapshots([t1 - 24 * HOUR, 10_000]),
    })

    const { trades } = buildTrades(history)
    expect(trades).toHaveLength(1)
    expect(trades[0].feesUsd).toBeLessThan(0)
    expect(trades[0].pnlUsd).toBeGreaterThan(100)
  })

  it('allocates funding pro-rata across open chunks', () => {
    const t1 = utc(2026, 5, 1)
    const t2 = t1 + HOUR
    const fundingAt = t1 + 2 * HOUR
    const close1 = t1 + 3 * HOUR
    const close2 = t1 + 4 * HOUR
    const history = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 10, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: t2, side: 'long', qty: 20, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: close1, side: 'short', qty: 10, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: close2, side: 'short', qty: 20, price: 100 }),
      ],
      funding: [makeFunding({ accountId: ACCOUNT, ts: fundingAt, payment: 30 })],
      snapshots: snapshots([t1 - 24 * HOUR, 10_000]),
    })

    const { trades } = buildTrades(history)
    expect(trades).toHaveLength(2)
    expect(trades[0].fundingUsd).toBeCloseTo(10, 6)
    expect(trades[1].fundingUsd).toBeCloseTo(20, 6)
  })

  it('derives leverage from the nearest snapshot', () => {
    const t1 = utc(2026, 6, 10)
    const withSnapshot = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 300, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: t1 + HOUR, side: 'short', qty: 300, price: 100 }),
      ],
      snapshots: snapshots([t1 - 24 * HOUR, 10_000]),
    })
    const result = buildTrades(withSnapshot)
    expect(result.trades[0].leverage).toBeCloseTo(3, 5)
    expect(result.trades[0].leverageEstimated).toBe(false)
  })

  it('falls back to $10,000 and marks leverage estimated when there is no snapshot', () => {
    const t1 = utc(2026, 7, 10)
    const noSnapshot = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 100, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: t1 + HOUR, side: 'short', qty: 100, price: 100 }),
      ],
    })
    const result = buildTrades(noSnapshot)
    expect(result.trades[0].leverage).toBeCloseTo(1, 5)
    expect(result.trades[0].leverageEstimated).toBe(true)
  })

  it('caps impossible leverage and marks it estimated', () => {
    const t1 = utc(2026, 8, 10)
    const history = makeHistory(ACCOUNT, {
      fills: [
        makeFill({ accountId: ACCOUNT, ts: t1, side: 'long', qty: 500, price: 100 }),
        makeFill({ accountId: ACCOUNT, ts: t1 + HOUR, side: 'short', qty: 500, price: 100 }),
      ],
      snapshots: snapshots([t1 - 24 * HOUR, 100]),
    })
    const result = buildTrades(history)
    expect(result.trades[0].leverage).toBe(100)
    expect(result.trades[0].leverageEstimated).toBe(true)
    expect(result.warnings.some((warning) => warning.includes('capped'))).toBe(true)
  })

  it('skips fills where the account is neither taker nor maker', () => {
    const t1 = utc(2026, 9, 1)
    const foreign = makeFill({ accountId: 'someone-else', ts: t1, side: 'long', qty: 1, price: 100 })
    const history = makeHistory(ACCOUNT, { fills: [foreign] })
    const result = buildTrades(history)
    expect(result.trades).toHaveLength(0)
    expect(result.warnings).toHaveLength(1)
  })

  it('counts liquidation records', () => {
    const t1 = utc(2026, 10, 1)
    const history = makeHistory(ACCOUNT, {
      liquidations: [
        { ts: t1, txSig: 'liq-1', txSigIndex: 0, user: ACCOUNT, liquidationType: 'liquidatePerp' },
        { ts: t1 + 1, txSig: 'liq-2', txSigIndex: 1, user: ACCOUNT, liquidationType: 'liquidatePerp' },
      ],
    })
    expect(buildTrades(history).liquidations).toBe(2)
  })
})
