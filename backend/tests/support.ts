/**
 * Test support: load the real probe fixtures and build small synthetic wallets.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  AccountHistory,
  FillRecord,
  FundingRecord,
  LiquidationRecord,
  PositionRecord,
  SnapshotRecord,
  WalletHistory,
} from '../src/velocity/types.ts'
import type { TradeSide } from '../src/types.ts'

const HERE = fileURLToPath(new URL('.', import.meta.url))
export const REPO_ROOT = resolve(HERE, '../..')
export const FIXTURE_DIR = join(REPO_ROOT, 'fixtures')

export const PROBE_WALLET = 'D339PUapa7kxBLArE1YNsJ3APKt3HGANXpbZBTvJ5jHL'
export const PROBE_ACCOUNT = '48bCa1vEDeeGnBHi6FS1T9ZnMCy1AbV7J66QmdAqB3ct'

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8')) as T
}

function monthFromFilename(filename: string, prefix: string): string {
  return filename.slice(prefix.length, -'.json'.length)
}

export function loadFixtureWallet(wallet = PROBE_WALLET): WalletHistory {
  const walletDir = join(FIXTURE_DIR, wallet)
  const accountsFile = readJson<{
    wallet: string
    accounts: Array<{ accountId: string; subAccountId: number; name?: string | null }>
  }>(join(walletDir, 'accounts.json'))

  const accounts: AccountHistory[] = []
  const monthsScanned = new Set<string>()

  for (const account of accountsFile.accounts) {
    const accountDir = join(walletDir, account.accountId)
    const files = readdirSync(accountDir)
    const fills: FillRecord[] = []
    const funding: FundingRecord[] = []
    const liquidations: LiquidationRecord[] = []
    const positions: PositionRecord[] = []
    const monthsWithTrades = new Set<string>()

    for (const file of files) {
      if (file.startsWith('trades-') && file.endsWith('.json')) {
        const month = monthFromFilename(file, 'trades-')
        monthsScanned.add(month)
        const body = readJson<{ records?: FillRecord[] }>(join(accountDir, file))
        if ((body.records?.length ?? 0) > 0) monthsWithTrades.add(month)
        fills.push(...(body.records ?? []))
      } else if (file.startsWith('funding-') && file.endsWith('.json')) {
        const body = readJson<{ records?: FundingRecord[] }>(join(accountDir, file))
        funding.push(...(body.records ?? []))
      } else if (file.startsWith('liquidations-') && file.endsWith('.json')) {
        const body = readJson<{ records?: LiquidationRecord[] }>(join(accountDir, file))
        liquidations.push(...(body.records ?? []))
      } else if (/^positions-\d+\.json$/.test(file)) {
        const body = readJson<{ records?: PositionRecord[] }>(join(accountDir, file))
        positions.push(...(body.records ?? []))
      }
    }

    const snapshotFile = join(accountDir, 'snapshots.json')
    const snapshots = readJson<{ snapshots?: SnapshotRecord[] }>(snapshotFile).snapshots ?? []

    fills.sort((a, b) => Number(a.ts) - Number(b.ts) || Number(a.txSigIndex) - Number(b.txSigIndex))
    funding.sort((a, b) => Number(a.ts) - Number(b.ts))
    liquidations.sort((a, b) => Number(a.ts) - Number(b.ts))
    snapshots.sort((a, b) => Number(a.ts) - Number(b.ts))

    accounts.push({
      accountId: account.accountId,
      subAccountId: account.subAccountId,
      name: account.name ?? null,
      fills,
      funding,
      liquidations,
      snapshots,
      positions,
      monthsWithTrades: [...monthsWithTrades].sort().reverse(),
    })
  }

  return {
    wallet,
    fetchedAt: new Date().toISOString(),
    monthsScanned: [...monthsScanned].sort().reverse(),
    accounts,
    warnings: [],
  }
}

// ---------------------------------------------------------------------------
// synthetic wallets
// ---------------------------------------------------------------------------

let fillSequence = 0

export interface FillInput {
  accountId: string
  ts: number
  /** The order direction: `long` buys, `short` sells. */
  side: TradeSide
  qty: number
  price: number
  role?: 'taker' | 'maker'
  /** Fee as a fraction of notional. Taker pays it, maker receives a rebate. */
  feeRate?: number
  symbol?: string
  marketIndex?: number
}

export function makeFill(input: FillInput): FillRecord {
  fillSequence += 1
  const role = input.role ?? 'taker'
  const symbol = input.symbol ?? 'SOL-PERP'
  const marketIndex = input.marketIndex ?? 0
  const notional = input.qty * input.price
  const feeRate = input.feeRate ?? (role === 'taker' ? 0.0005 : 0.0002)
  const takerFee = role === 'taker' ? notional * feeRate : 0
  const makerRebate = role === 'maker' ? -notional * feeRate : 0

  return {
    ts: input.ts,
    txSig: `synthetic-tx-${fillSequence}`,
    txSigIndex: 0,
    slot: 1_000_000 + fillSequence,
    symbol,
    marketIndex,
    marketType: 'perp',
    baseAssetAmountFilled: input.qty.toFixed(9),
    quoteAssetAmountFilled: notional.toFixed(6),
    takerFee: takerFee.toFixed(9),
    makerRebate: makerRebate.toFixed(9),
    referrerReward: '0',
    oraclePrice: input.price.toFixed(6),
    action: 'fill',
    actionExplanation: 'orderFilledWithMatch',
    fillRecordId: String(500_000 + fillSequence),
    user: input.accountId,
    taker: role === 'taker' ? input.accountId : 'counterparty-taker',
    maker: role === 'maker' ? input.accountId : '',
    takerOrderId: role === 'taker' ? String(fillSequence) : '',
    takerOrderDirection: role === 'taker' ? input.side : '',
    makerOrderId: role === 'maker' ? String(fillSequence) : '',
    makerOrderDirection: role === 'maker' ? input.side : '',
    takerExistingQuoteEntryAmount: '0',
    takerExistingBaseAssetAmount: '',
    makerExistingQuoteEntryAmount: '',
    makerExistingBaseAssetAmount: '',
  }
}

export function roundTrip(input: {
  accountId: string
  side: TradeSide
  openTs: number
  closeTs: number
  qty: number
  entryPrice: number
  exitPrice: number
  role?: 'taker' | 'maker'
}): [FillRecord, FillRecord] {
  const closingSide: TradeSide = input.side === 'long' ? 'short' : 'long'
  return [
    makeFill({
      accountId: input.accountId,
      ts: input.openTs,
      side: input.side,
      qty: input.qty,
      price: input.entryPrice,
      role: input.role,
    }),
    makeFill({
      accountId: input.accountId,
      ts: input.closeTs,
      side: closingSide,
      qty: input.qty,
      price: input.exitPrice,
      role: input.role,
    }),
  ]
}

export function makeSnapshot(ts: number, equity: number): SnapshotRecord {
  return {
    ts,
    accountBalance: equity.toFixed(6),
    unrealizedPnl: '0',
    cumulativeRealizedPnl: '0',
    cumulativeFunding: '0',
  }
}

export function makeFunding(input: {
  accountId: string
  ts: number
  marketIndex?: number
  payment: number
  baseAmount?: number
}): FundingRecord {
  return {
    ts: input.ts,
    txSig: `funding-${input.ts}-${fillSequence}`,
    txSigIndex: 0,
    user: input.accountId,
    marketIndex: input.marketIndex ?? 0,
    fundingPayment: input.payment.toFixed(9),
    baseAssetAmount: (input.baseAmount ?? -1).toFixed(9),
  }
}

export function makeHistory(
  accountId: string,
  parts: {
    fills?: FillRecord[]
    funding?: FundingRecord[]
    liquidations?: LiquidationRecord[]
    snapshots?: SnapshotRecord[]
    positions?: PositionRecord[]
  } = {},
  wallet = 'synthetic-wallet',
): WalletHistory {
  const account: AccountHistory = {
    accountId,
    subAccountId: 0,
    name: 'Synthetic',
    fills: [...(parts.fills ?? [])].sort(
      (a, b) => Number(a.ts) - Number(b.ts) || Number(a.txSigIndex) - Number(b.txSigIndex),
    ),
    funding: [...(parts.funding ?? [])].sort((a, b) => Number(a.ts) - Number(b.ts)),
    liquidations: parts.liquidations ?? [],
    snapshots: [...(parts.snapshots ?? [])].sort((a, b) => Number(a.ts) - Number(b.ts)),
    positions: parts.positions ?? [],
    monthsWithTrades: [],
  }
  return {
    wallet,
    fetchedAt: new Date().toISOString(),
    monthsScanned: [],
    accounts: [account],
    warnings: [],
  }
}

export const DAY = 86_400
export const HOUR = 3_600

/** Unix seconds for a UTC date. */
export function utc(year: number, month: number, day: number, hour = 0): number {
  return Date.UTC(year, month - 1, day, hour) / 1000
}
