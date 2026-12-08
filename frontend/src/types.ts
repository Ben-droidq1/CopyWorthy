export type Grade = 'A+' | 'A' | 'B+' | 'B' | 'C+' | 'C' | 'D' | 'F'

export type SubScoreKey =
  | 'profitability'
  | 'consistency'
  | 'risk'
  | 'activity'
  | 'copyability'

export type SubScores = Record<SubScoreKey, number>

export type FlagSeverity = 'high' | 'medium' | 'low'

export type SortKey = 'score' | 'pnl'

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

export interface RedFlag {
  id: string
  title: string
  detail: string
  severity: FlagSeverity
}

export interface Copyability {
  verdict: 'HIGHLY COPYABLE' | 'COPYABLE WITH CAVEATS' | 'FRAGILE EDGE' | 'NOT COPYABLE'
  verdictTone: 'good' | 'warn' | 'bad'
  rawRoi: number
  copyRoi: number
  edgeRetained: number
  delaySeconds: number
  slippageBps: number
  note: string
  traderCurve: number[]
  followerCurve: number[]
}

export interface Trade {
  id: string
  token: string
  tokenName: string
  side: 'BUY' | 'SELL'
  sizeUsd: number
  entryPrice: number
  exitPrice: number
  pnlUsd: number
  pnlPct: number
  heldHours: number
  leverage: number
  executedAt: string
}

export interface ReportStats {
  pnl30d: number
  roi30d: number
  winRate: number
  maxDrawdown: number
  avgLeverage: number
  trades30d: number
  avgHoldHours: number
  avgTradeUsd: number
  sharpe30d: number
  volume30d: number
}

interface ReportBase {
  address: string
  label: string
  chain: 'Solana'
  scoredAt: string
}

export interface ScoredReport extends ReportBase {
  status: 'scored'
  score: number
  grade: Grade
  rank: number | null
  rankDelta: number | null
  subScores: SubScores
  flags: RedFlag[]
  copyability: Copyability
  stats: ReportStats
  trades: Trade[]
}

export interface InsufficientReport extends ReportBase {
  status: 'insufficient'
  reason: string
  coverage: {
    days: number
    swaps: number
    tokens: number
  }
}

export type Report = ScoredReport | InsufficientReport

export interface LeaderboardEntry {
  address: string
  label: string
  grade: Grade
  score: number
  pnl30d: number
  roi30d: number
  winRate: number
  maxDrawdown: number
  flagCount: number
  rankDeltaScore: number
  rankDeltaPnl: number
  copyability: number
  sparkline: number[]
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
