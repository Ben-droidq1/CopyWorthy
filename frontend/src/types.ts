/**
 * Copyworthy domain model.
 *
 * These are the shapes the API returns and the frontend consumes. They replace
 * the old mock model (profitability / consistency / risk / activity /
 * copyability). One report covers all the history Velocity can give us.
 */

export type Grade = 'A' | 'B' | 'C' | 'D' | 'F'

export type SubScoreKey =
  | 'drawdown'
  | 'consistency'
  | 'leverage'
  | 'payoff'
  | 'holding'

export type SubScores = Record<SubScoreKey, number>

/** `danger` sorts before `warning`, which sorts before `info`. */
export type FlagSeverity = 'danger' | 'warning' | 'info'

export type SortKey = 'score' | 'pnl'

export type TradeSide = 'long' | 'short'

export type CopyVerdict =
  | 'HIGHLY COPYABLE'
  | 'COPYABLE WITH CAVEATS'
  | 'FRAGILE EDGE'
  | 'NOT COPYABLE'

export interface SubScoreDefinition {
  key: SubScoreKey
  label: string
  shortLabel: string
  weight: number
  description: string
}

export interface GradeBand {
  grade: Grade
  min: number
  max: number
}

export interface SubScoreResult extends SubScoreDefinition {
  score: number
  note: string
}

export interface RedFlag {
  id: string
  title: string
  detail: string
  severity: FlagSeverity
}

/** One realised round trip, reconstructed from fills. */
export interface Trade {
  id: string
  symbol: string
  marketIndex: number
  side: TradeSide
  /** Base units closed. */
  size: number
  /** Entry notional of the closed size, USD. */
  notionalUsd: number
  entryPrice: number
  exitPrice: number
  /** Net profit: gross price move minus fees, minus funding paid. */
  pnlUsd: number
  grossPnlUsd: number
  /** Fees paid on both legs. Negative means a maker rebate earned. */
  feesUsd: number
  /** Funding paid while the position was open. Positive means paid. */
  fundingUsd: number
  /** Net profit divided by entry notional (a fraction). */
  pnlPct: number
  openTime: string
  closeTime: string
  heldHours: number
  /** Entry notional divided by account equity when the position opened. */
  leverage: number
  /** Account equity when the position opened, used to size the copy replay. */
  equityAtOpen: number
  /** True when no usable snapshot was close enough to the open time. */
  leverageEstimated: boolean
}

export interface MonthlyResult {
  /** UTC month, `YYYY-MM`. */
  month: string
  pnlUsd: number
  trades: number
  wins: number
  winRate: number
}

export interface EquityPoint {
  time: string
  equity: number
  cumulativePnl: number
  /** Fraction below the running peak, 0..1. */
  drawdown: number
}

export interface ReportStats {
  periodStart: string | null
  periodEnd: string | null
  /** Calendar days covered by the first open to the last close. */
  days: number
  trades: number
  wins: number
  losses: number
  pnlUsd: number
  /** Net profit divided by the starting equity. */
  roi: number
  winRate: number
  /** Gross wins divided by gross losses. Null when there were no losing trades. */
  profitFactor: number | null
  /** Peak-to-trough drop on the equity curve, as a fraction of the peak. */
  maxDrawdown: number
  avgLeverage: number
  peakLeverage: number
  avgHoldHours: number
  avgTradeUsd: number
  volumeUsd: number
  feesUsd: number
  /** Funding paid, positive means a cost. */
  fundingUsd: number
  liquidations: number
  bestTradePnl: number
  /** Best trade as a share of total profit. Null when the wallet lost money. */
  bestTradeShare: number | null
  months: MonthlyResult[]
  monthsProfitable: number
  monthsCounted: number
  monthlyConsistency: number
}

export interface Copyability {
  verdict: CopyVerdict
  verdictTone: 'good' | 'warn' | 'bad'
  startEquity: number
  rawRoi: number
  copyRoi: number
  /** Follower ROI divided by trader ROI. 1 means the edge survived copying. */
  edgeRetained: number
  traderTotalPnl: number
  followerTotalPnl: number
  delaySeconds: number
  slippageBps: number
  note: string
  /** Daily cumulative PnL for the trader, starting at 0. */
  traderCurve: number[]
  /** Daily cumulative PnL for the follower, starting at 0. */
  followerCurve: number[]
  /** UTC day for every point in the two curves, `YYYY-MM-DD`. */
  dayLabels: string[]
}

export interface DataQuality {
  monthsScanned: string[]
  fills: number
  liquidations: number
  leverageEstimatedTrades: number
  warnings: string[]
}

/** Everything we can derive from the fills without scoring. */
export interface TraderData {
  address: string
  label: string
  chain: 'Solana'
  scoredAt: string
  trades: Trade[]
  equity: EquityPoint[]
  stats: ReportStats
  dataQuality: DataQuality
}

interface ReportBase extends TraderData {
  /** Null on an `insufficient` report. */
  score: number | null
  grade: Grade | null
  subScores: SubScores | null
  subScoreDetails: SubScoreResult[]
  flags: RedFlag[]
  verdict: string
  copyability: Copyability | null
  /** Filled when the report is served alongside the leaderboard. */
  rank?: number | null
  rankDelta?: number | null
}

export interface ScoredReport extends ReportBase {
  status: 'scored'
  score: number
  grade: Grade
  subScores: SubScores
  copyability: Copyability
}

export interface InsufficientReport extends ReportBase {
  status: 'insufficient'
  reason: string
}

export type Report = ScoredReport | InsufficientReport

export interface LeaderboardEntry {
  address: string
  label: string
  status: 'scored' | 'insufficient'
  grade: Grade | null
  score: number | null
  pnlUsd: number
  roi: number
  winRate: number
  maxDrawdown: number
  flagCount: number
  /** Rank by score, 1 is best. Null when the wallet cannot be scored. */
  rankScore: number | null
  /** Rank by net PnL, 1 is best. */
  rankPnl: number
  /** Difference from the previous snapshot; null until the next run. */
  rankDeltaScore: number | null
  rankDeltaPnl: number | null
  /** Copy-ability ROI, exposed as a number for the table. */
  copyability: number | null
  /** Last 14 daily cumulative PnL points. */
  sparkline: number[]
}

export interface Leaderboard {
  sort: SortKey
  entries: LeaderboardEntry[]
}

export interface ExampleWallet {
  address: string
  name: string
  role: string
  grade: Grade
}

export function isScoredReport(report: Report | null): report is ScoredReport {
  return report?.status === 'scored'
}
