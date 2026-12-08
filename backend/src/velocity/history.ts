/**
 * Wallet history walker.
 *
 * Velocity has no dated closed-positions endpoint, so a wallet's trades are
 * rebuilt from monthly fills. We walk backwards month by month, stop after six
 * consecutive months without fills, and cap the stored fills per subaccount.
 */

import { config as defaultConfig } from '../config.ts'
import { monthsBack } from '../lib/time.ts'
import type { VelocityClient } from './client.ts'
import type {
  AccountHistory,
  FillRecord,
  FundingRecord,
  LiquidationRecord,
  PositionRecord,
  SnapshotRecord,
  WalletHistory,
} from './types.ts'

export interface FetchHistoryOptions {
  months?: number
  stopAfterEmptyMonths?: number
  now?: Date
}

function fillKey(fill: FillRecord): string {
  return `${fill.txSig}:${fill.txSigIndex}:${fill.fillRecordId ?? ''}`
}

function fundingKey(record: FundingRecord): string {
  return `${record.txSig ?? ''}:${record.txSigIndex ?? 0}:${record.marketIndex}`
}

function liquidationKey(record: LiquidationRecord): string {
  return `${record.txSig ?? ''}:${record.txSigIndex ?? 0}:${record.liquidationType ?? ''}`
}

function compareFills(a: FillRecord, b: FillRecord): number {
  return (
    Number(a.ts) - Number(b.ts) ||
    Number(a.slot) - Number(b.slot) ||
    Number(a.txSigIndex) - Number(b.txSigIndex) ||
    Number(a.fillRecordId ?? 0) - Number(b.fillRecordId ?? 0)
  )
}

function dedupeAndSortFills(fills: FillRecord[]): FillRecord[] {
  const seen = new Set<string>()
  const unique: FillRecord[] = []
  for (const fill of fills) {
    if (!Number.isFinite(Number(fill.ts))) continue
    const key = fillKey(fill)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(fill)
  }
  return unique.sort(compareFills)
}

function dedupeFunding(records: FundingRecord[]): FundingRecord[] {
  const seen = new Set<string>()
  const unique: FundingRecord[] = []
  for (const record of records) {
    if (!Number.isFinite(Number(record.ts))) continue
    const key = fundingKey(record)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(record)
  }
  return unique.sort((a, b) => Number(a.ts) - Number(b.ts))
}

function dedupeLiquidations(records: LiquidationRecord[]): LiquidationRecord[] {
  const seen = new Set<string>()
  const unique: LiquidationRecord[] = []
  for (const record of records) {
    if (!Number.isFinite(Number(record.ts))) continue
    const key = liquidationKey(record)
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(record)
  }
  return unique.sort((a, b) => Number(a.ts) - Number(b.ts))
}

function dedupeSnapshots(records: SnapshotRecord[]): SnapshotRecord[] {
  const seen = new Set<number>()
  const unique: SnapshotRecord[] = []
  for (const record of records) {
    const ts = Number(record.ts)
    if (!Number.isFinite(ts) || seen.has(ts)) continue
    seen.add(ts)
    unique.push(record)
  }
  return unique.sort((a, b) => Number(a.ts) - Number(b.ts))
}

function dedupePositions(records: PositionRecord[]): PositionRecord[] {
  const seen = new Set<string>()
  const unique: PositionRecord[] = []
  for (const record of records) {
    if (!Number.isFinite(Number(record.ts))) continue
    const key = `${record.ts}:${record.symbol ?? ''}:${record.marketIndex ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(record)
  }
  return unique.sort((a, b) => Number(a.ts) - Number(b.ts))
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function fetchWalletHistory(
  client: VelocityClient,
  wallet: string,
  options: FetchHistoryOptions = {},
): Promise<WalletHistory> {
  const now = options.now ?? new Date()
  const months = options.months ?? defaultConfig.history.monthsToScan
  const stopAfterEmptyMonths =
    options.stopAfterEmptyMonths ?? defaultConfig.history.stopAfterEmptyMonths

  const warnings: string[] = []
  const monthsScanned = new Set<string>()
  const accounts = await client.getAccounts(wallet)
  const histories: AccountHistory[] = []

  for (const account of accounts) {
    let snapshots: SnapshotRecord[] = []
    try {
      snapshots = await client.getSnapshots(account.accountId, defaultConfig.history.snapshotDays)
    } catch (error) {
      warnings.push(
        `No equity snapshots for ${account.accountId}; leverage for its trades is estimated (${messageOf(error)}).`,
      )
    }

    let positions: PositionRecord[] = []
    try {
      positions = await client.getPositions(account.accountId)
    } catch (error) {
      warnings.push(
        `Recent positions unavailable for ${account.accountId}; the report uses fills only (${messageOf(error)}).`,
      )
    }

    const fills: FillRecord[] = []
    const funding: FundingRecord[] = []
    const liquidations: LiquidationRecord[] = []
    const monthsWithTrades: string[] = []
    let emptyRun = 0

    for (const ref of monthsBack(months, now)) {
      monthsScanned.add(ref.label)
      const monthFills = await client.getTradesForMonth(account.accountId, ref.year, ref.month)

      if (monthFills.length === 0) {
        emptyRun += 1
        if (emptyRun >= stopAfterEmptyMonths) break
        continue
      }

      const [monthFunding, monthLiquidations] = await Promise.all([
        client.getFundingForMonth(account.accountId, ref.year, ref.month),
        client.getLiquidationsForMonth(account.accountId, ref.year, ref.month),
      ])

      emptyRun = 0
      monthsWithTrades.push(ref.label)
      fills.push(...monthFills)
      funding.push(...monthFunding)
      liquidations.push(...monthLiquidations)
    }

    let sortedFills = dedupeAndSortFills(fills)
    if (sortedFills.length > defaultConfig.history.maxFills) {
      const dropped = sortedFills.length - defaultConfig.history.maxFills
      sortedFills = sortedFills.slice(-defaultConfig.history.maxFills)
      warnings.push(
        `Kept the latest ${defaultConfig.history.maxFills} fills for ${account.accountId}; ${dropped} older fills were dropped.`,
      )
    }

    histories.push({
      accountId: account.accountId,
      subAccountId: account.subAccountId,
      name: account.name ?? null,
      fills: sortedFills,
      funding: dedupeFunding(funding),
      liquidations: dedupeLiquidations(liquidations),
      snapshots: dedupeSnapshots(snapshots),
      positions: dedupePositions(positions),
      monthsWithTrades,
    })
  }

  return {
    wallet,
    fetchedAt: now.toISOString(),
    monthsScanned: [...monthsScanned].sort().reverse(),
    accounts: histories,
    warnings,
  }
}
