/**
 * Raw Velocity data, as the API returns it. Amounts stay strings until
 * `lib/units.ts` parses them. Field names match the live payloads.
 */

export interface Subaccount {
  accountId: string
  subAccountId: number
  name?: string | null
}

export interface FillRecord {
  ts: number
  txSig: string
  txSigIndex: number
  slot: number
  symbol: string
  marketIndex: number
  marketType?: string
  baseAssetAmountFilled: string
  quoteAssetAmountFilled: string
  takerFee?: string
  makerRebate?: string
  referrerReward?: string
  oraclePrice?: string
  action?: string
  actionExplanation?: string
  fillRecordId?: string
  user?: string
  taker?: string
  maker?: string
  takerOrderId?: string
  takerOrderDirection?: string
  makerOrderId?: string
  makerOrderDirection?: string
  takerExistingQuoteEntryAmount?: string
  takerExistingBaseAssetAmount?: string
  makerExistingQuoteEntryAmount?: string
  makerExistingBaseAssetAmount?: string
  [key: string]: unknown
}

export interface FundingRecord {
  ts: number
  txSig?: string
  txSigIndex?: number
  user?: string
  userAuthority?: string
  marketIndex: number
  fundingPayment: string
  baseAssetAmount: string
  userLastCumulativeFunding?: string
  [key: string]: unknown
}

export interface LiquidationRecord {
  ts: number
  txSig?: string
  txSigIndex?: number
  user?: string
  liquidationType?: string
  [key: string]: unknown
}

export interface SnapshotRecord {
  ts: number
  accountBalance: string
  unrealizedPnl?: string
  cumulativeRealizedPnl?: string
  cumulativeFunding?: string
  [key: string]: unknown
}

export interface PositionRecord {
  ts: number
  symbol?: string
  marketIndex?: number
  baseClosedForPnl?: string
  baseAssetAmountFilled?: string
  quoteAssetAmountFilled?: string
  userFee?: string
  takerOrderDirection?: string
  takerExistingQuoteEntryAmount?: string
  userExistingQuoteEntryAmount?: string
  [key: string]: unknown
}

export interface CandleRecord {
  ts: number
  fillOpen: number
  fillHigh: number
  fillLow: number
  fillClose: number
  oracleOpen: number
  oracleHigh: number
  oracleLow: number
  oracleClose: number
  quoteVolume: number
  baseVolume: number
}

export interface PagedResponse<T> {
  success?: boolean
  records?: T[]
  meta?: {
    nextPage?: string | number | null
    totalRecords?: number | null
    totalPages?: number | null
  } | null
}

export interface AccountsResponse {
  success?: boolean
  accounts?: Subaccount[]
  builderRevenueShareAccount?: { accountId?: string } | null
  revenueShareEscrow?: { accountId?: string } | null
}

export interface SnapshotsResponse {
  success?: boolean
  accountId?: string
  snapshots?: SnapshotRecord[]
  metrics?: unknown
}

export interface AccountHistory {
  accountId: string
  subAccountId: number
  name: string | null
  fills: FillRecord[]
  funding: FundingRecord[]
  liquidations: LiquidationRecord[]
  snapshots: SnapshotRecord[]
  positions: PositionRecord[]
  monthsWithTrades: string[]
}

export interface WalletHistory {
  wallet: string
  fetchedAt: string
  /** Newest month first, including the empty months that ended the walk. */
  monthsScanned: string[]
  accounts: AccountHistory[]
  warnings: string[]
}
