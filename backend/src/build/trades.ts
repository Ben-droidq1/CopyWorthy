/**
 * Trade reconstruction.
 *
 * Velocity gives fills, and its own `/positions` records use the position's
 * average entry price. So we model one position per subaccount and market with
 * average-cost accounting, not FIFO lots:
 *
 * - a fill in the same direction as the open position adds to it
 * - an opposing fill closes (part of) it and produces one trade
 * - a fill larger than the position closes it and flips into a new position
 * - opening and closing fees are carried per unit and split across closes
 *
 * Funding is a separate pass. Each add creates a "chunk" with its own open
 * interval, and funding events are allocated pro-rata across the chunks that
 * were open at that second.
 *
 * Entry/exit prices come from the fill's own quote/base ratio. Maker rebates
 * are negative fees and therefore credits.
 */

import { config as defaultConfig } from '../config.ts'
import { daysBetween, toIso } from '../lib/time.ts'
import { round, toNumber } from '../lib/units.ts'
import type { Trade, TradeSide } from '../types.ts'
import type { AccountHistory, FillRecord, SnapshotRecord, WalletHistory } from '../velocity/types.ts'

const EPSILON = 1e-9

interface RoutedFill {
  role: 'taker' | 'maker'
  side: TradeSide
  feeUsd: number
}

interface EquityLookup {
  value: number
  estimated: boolean
}

interface TradeDraft {
  id: string
  accountId: string
  symbol: string
  marketIndex: number
  side: TradeSide
  qty: number
  entryPrice: number
  exitPrice: number
  openTs: number
  closeTs: number
  grossPnlUsd: number
  feesUsd: number
  leverage: number
  equityAtOpen: number
  leverageEstimated: boolean
  chunks: Chunk[]
}

interface Position {
  accountId: string
  marketIndex: number
  symbol: string
  side: TradeSide
  qty: number
  entryNotional: number
  entryPrice: number
  openTs: number
  openKey: string
  /** Unamortised opening fees for the currently open quantity. */
  openFees: number
  leverage: number
  equityAtOpen: number
  leverageEstimated: boolean
  /** Open chunks, FIFO. Closed chunks are removed. */
  chunks: Chunk[]
}

interface Chunk {
  id: string
  position: Position
  qty: number
  openTs: number
  closeTs: number | null
  fundingUsd: number
  trade: TradeDraft | null
}

export interface BuildTradesResult {
  trades: Trade[]
  liquidations: number
  warnings: string[]
}

export interface BuildTradesOptions {
  leverageEstimatedIfSnapshotOlderThanDays?: number
  fallbackEquityUsd?: number
  maxPlausibleLeverage?: number
}

function normalizeSide(value: string | undefined): TradeSide | null {
  if (value === 'long') return 'long'
  if (value === 'short') return 'short'
  return null
}

function routeFill(fill: FillRecord, accountId: string): RoutedFill | null {
  if (fill.taker === accountId) {
    const side = normalizeSide(fill.takerOrderDirection)
    if (!side) return null
    return { role: 'taker', side, feeUsd: toNumber(fill.takerFee) }
  }
  if (fill.maker === accountId) {
    const side = normalizeSide(fill.makerOrderDirection)
    if (!side) return null
    return { role: 'maker', side, feeUsd: toNumber(fill.makerRebate) }
  }
  return null
}

function fillKey(fill: FillRecord): string {
  return fill.fillRecordId ?? `${fill.txSig}:${fill.txSigIndex}`
}

function makeEquityLookup(
  snapshots: SnapshotRecord[],
  options: BuildTradesOptions,
): (ts: number) => EquityLookup {
  const maxDays =
    options.leverageEstimatedIfSnapshotOlderThanDays ??
    defaultConfig.leverage.estimatedIfSnapshotOlderThanDays
  const fallback = options.fallbackEquityUsd ?? defaultConfig.leverage.fallbackEquityUsd

  const points = snapshots
    .map((snapshot) => ({ ts: Number(snapshot.ts), equity: toNumber(snapshot.accountBalance) }))
    .filter((point) => Number.isFinite(point.ts) && point.equity > 0)
    .sort((a, b) => a.ts - b.ts)

  return (ts: number): EquityLookup => {
    if (points.length === 0) return { value: fallback, estimated: true }

    let low = 0
    let high = points.length - 1
    let index = -1
    while (low <= high) {
      const middle = (low + high) >> 1
      if (points[middle].ts <= ts) {
        index = middle
        low = middle + 1
      } else {
        high = middle - 1
      }
    }

    const chosen = index >= 0 ? points[index] : points[0]
    return {
      value: chosen.equity,
      estimated: daysBetween(chosen.ts, ts) > maxDays,
    }
  }
}

export function countLiquidations(history: AccountHistory): number {
  return history.liquidations.length
}

function applyLeverage(
  position: Position,
  equity: EquityLookup,
  maxLeverage: number,
): boolean {
  const raw = equity.value > 0 ? position.entryNotional / equity.value : 0
  const capped = raw > maxLeverage
  position.leverage = capped ? maxLeverage : raw
  position.equityAtOpen = equity.value
  position.leverageEstimated =
    position.leverageEstimated || equity.estimated || equity.value <= 0 || capped
  return capped
}

function makeChunk(position: Position, chunks: Chunk[], qty: number, openTs: number, sequence: number): Chunk {
  const chunk: Chunk = {
    id: `${position.accountId}:${position.marketIndex}:${position.openKey}:chunk:${sequence}`,
    position,
    qty,
    openTs,
    closeTs: null,
    fundingUsd: 0,
    trade: null,
  }
  position.chunks.push(chunk)
  chunks.push(chunk)
  return chunk
}

/**
 * Consume `qty` from the position's open chunks, oldest first. Fully consumed
 * chunks are closed; a partial consume splits a closed chunk off the open one.
 */
function consumeChunks(
  position: Position,
  qty: number,
  closeTs: number,
  chunks: Chunk[],
  sequence: number,
): Chunk[] {
  const consumed: Chunk[] = []
  let remaining = qty

  while (remaining > EPSILON) {
    const chunk = position.chunks.find((candidate) => candidate.qty > EPSILON)
    if (!chunk) break

    if (remaining >= chunk.qty - EPSILON) {
      chunk.closeTs = closeTs
      consumed.push(chunk)
      remaining -= chunk.qty
      const index = position.chunks.indexOf(chunk)
      if (index >= 0) position.chunks.splice(index, 1)
      continue
    }

    chunk.qty -= remaining
    const split: Chunk = {
      ...chunk,
      id: `${chunk.id}:split:${sequence}`,
      qty: remaining,
      closeTs,
      fundingUsd: 0,
      trade: null,
    }
    split.position = position
    chunks.push(split)
    consumed.push(split)
    remaining = 0
  }

  return consumed
}

export function buildTrades(
  history: WalletHistory,
  options: BuildTradesOptions = {},
): BuildTradesResult {
  const warnings: string[] = []
  const chunks: Chunk[] = []
  const drafts: TradeDraft[] = []
  let liquidations = 0
  let chunkSequence = 0
  let tradeSequence = 0
  let cappedPositions = 0
  const maxLeverage = options.maxPlausibleLeverage ?? defaultConfig.leverage.maxPlausibleLeverage

  for (const account of history.accounts) {
    liquidations += countLiquidations(account)
    const equityFor = makeEquityLookup(account.snapshots, options)
    const positions = new Map<number, Position>()

    for (const fill of account.fills) {
      const routed = routeFill(fill, account.accountId)
      if (!routed) {
        warnings.push(`Skipped a fill that does not belong to ${account.accountId}.`)
        continue
      }

      const marketIndex = Number(fill.marketIndex)
      const base = toNumber(fill.baseAssetAmountFilled)
      const quote = toNumber(fill.quoteAssetAmountFilled)
      if (!(base > EPSILON) || !(quote > EPSILON)) continue

      const ts = Number(fill.ts)
      const price = quote / base
      const key = fillKey(fill)
      let position = positions.get(marketIndex) ?? null

      // Same side (or flat): open or add.
      if (!position || position.side === routed.side) {
        if (!position) {
          position = {
            accountId: account.accountId,
            marketIndex,
            symbol: fill.symbol,
            side: routed.side,
            qty: 0,
            entryNotional: 0,
            entryPrice: 0,
            openTs: ts,
            openKey: key,
            openFees: 0,
            leverage: 0,
            equityAtOpen: 0,
            leverageEstimated: false,
            chunks: [],
          }
          positions.set(marketIndex, position)
        }
        position.qty += base
        position.entryNotional += quote
        position.entryPrice = position.entryNotional / position.qty
        position.openFees += routed.feeUsd
        if (applyLeverage(position, equityFor(ts), maxLeverage)) cappedPositions += 1
        makeChunk(position, chunks, base, ts, chunkSequence)
        chunkSequence += 1
        continue
      }

      // Opposite side: close up to the open quantity.
      const closeQty = Math.min(base, position.qty)
      if (closeQty > EPSILON) {
        const openFeePerUnit = position.qty > 0 ? position.openFees / position.qty : 0
        const closeFee = routed.feeUsd * (closeQty / base)
        const fees = openFeePerUnit * closeQty + closeFee
        const gross =
          position.side === 'long'
            ? (price - position.entryPrice) * closeQty
            : (position.entryPrice - price) * closeQty

        const consumed = consumeChunks(position, closeQty, ts, chunks, chunkSequence)
        chunkSequence += 1

        const draft: TradeDraft = {
          id: `${account.accountId}:${position.openKey}:${key}:${tradeSequence}`,
          accountId: account.accountId,
          symbol: position.symbol,
          marketIndex: position.marketIndex,
          side: position.side,
          qty: closeQty,
          entryPrice: position.entryPrice,
          exitPrice: price,
          openTs: position.openTs,
          closeTs: ts,
          grossPnlUsd: gross,
          feesUsd: fees,
          leverage: position.leverage,
          equityAtOpen: position.equityAtOpen,
          leverageEstimated: position.leverageEstimated,
          chunks: consumed,
        }
        for (const chunk of consumed) chunk.trade = draft
        drafts.push(draft)
        tradeSequence += 1

        position.qty -= closeQty
        position.entryNotional -= position.entryPrice * closeQty
        position.openFees -= openFeePerUnit * closeQty
      }

      const openQty = base - closeQty
      if (position.qty <= EPSILON) {
        position.chunks = []
        positions.delete(marketIndex)
        position = null
      }

      if (openQty > EPSILON) {
        const openFee = routed.feeUsd * (openQty / base)
        const opened: Position = {
          accountId: account.accountId,
          marketIndex,
          symbol: fill.symbol,
          side: routed.side,
          qty: openQty,
          entryNotional: openQty * price,
          entryPrice: price,
          openTs: ts,
          openKey: key,
          openFees: openFee,
          leverage: 0,
          equityAtOpen: 0,
          leverageEstimated: false,
          chunks: [],
        }
        applyLeverage(opened, equityFor(ts), maxLeverage)
        positions.set(marketIndex, opened)
        makeChunk(opened, chunks, openQty, ts, chunkSequence)
        chunkSequence += 1
      }
    }
  }

  // Funding is allocated after all chunks exist, by replaying each payment over
  // the chunks that were open at that second.
  const chunksByAccount = new Map<string, Chunk[]>()
  for (const chunk of chunks) {
    const list = chunksByAccount.get(chunk.position.accountId)
    if (list) list.push(chunk)
    else chunksByAccount.set(chunk.position.accountId, [chunk])
  }

  for (const account of history.accounts) {
    const accountChunks = chunksByAccount.get(account.accountId)
    if (!accountChunks?.length) continue

    for (const record of account.funding) {
      const ts = Number(record.ts)
      const marketIndex = Number(record.marketIndex)
      const payment = toNumber(record.fundingPayment)
      if (!Number.isFinite(ts) || !Number.isFinite(marketIndex)) continue
      if (Math.abs(payment) < EPSILON) continue

      const open = accountChunks.filter(
        (chunk) =>
          chunk.position.marketIndex === marketIndex &&
          chunk.openTs <= ts &&
          (chunk.closeTs === null || ts < chunk.closeTs),
      )
      if (open.length === 0) continue

      const totalQty = open.reduce((sum, chunk) => sum + chunk.qty, 0)
      if (!(totalQty > 0)) continue
      for (const chunk of open) {
        chunk.fundingUsd += payment * (chunk.qty / totalQty)
      }
    }
  }

  const trades: Trade[] = []
  for (const draft of drafts) {
    const fundingUsd = draft.chunks.reduce((sum, chunk) => sum + chunk.fundingUsd, 0)
    const pnlUsd = draft.grossPnlUsd - draft.feesUsd - fundingUsd
    const entryNotional = draft.qty * draft.entryPrice
    trades.push({
      id: draft.id,
      symbol: draft.symbol,
      marketIndex: draft.marketIndex,
      side: draft.side,
      size: round(draft.qty, 9),
      notionalUsd: round(entryNotional, 8),
      entryPrice: round(draft.entryPrice, 8),
      exitPrice: round(draft.exitPrice, 8),
      pnlUsd: round(pnlUsd, 8),
      grossPnlUsd: round(draft.grossPnlUsd, 8),
      feesUsd: round(draft.feesUsd, 8),
      fundingUsd: round(fundingUsd, 8),
      pnlPct: entryNotional > 0 ? round(pnlUsd / entryNotional, 8) : 0,
      openTime: toIso(draft.openTs),
      closeTime: toIso(draft.closeTs),
      heldHours: round((draft.closeTs - draft.openTs) / 3_600, 6),
      leverage: round(draft.leverage, 6),
      equityAtOpen: round(draft.equityAtOpen, 8),
      leverageEstimated: draft.leverageEstimated,
    })
  }

  trades.sort(
    (a, b) =>
      Date.parse(a.openTime) - Date.parse(b.openTime) ||
      Date.parse(a.closeTime) - Date.parse(b.closeTime) ||
      a.id.localeCompare(b.id),
  )

  if (cappedPositions > 0) {
    warnings.push(
      `Leverage was capped at ${maxLeverage}x for ${cappedPositions} position update${cappedPositions === 1 ? '' : 's'}; the nearest equity snapshot was too stale to trust.`,
    )
  }

  return { trades, liquidations, warnings: [...new Set(warnings)] }
}
