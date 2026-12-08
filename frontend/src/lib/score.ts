import type {
  FlagSeverity,
  Grade,
  GradeBand,
  SubScoreDefinition,
} from '../types'

export const SUB_SCORES: readonly SubScoreDefinition[] = [
  {
    key: 'profitability',
    label: 'Profitability',
    shortLabel: 'Profit',
    weight: 30,
    description: 'Net 30-day return, adjusted for position size and risk taken.',
  },
  {
    key: 'consistency',
    label: 'Consistency',
    shortLabel: 'Consistency',
    weight: 25,
    description: 'How evenly returns are earned. One lucky trade cannot carry the month.',
  },
  {
    key: 'risk',
    label: 'Risk control',
    shortLabel: 'Risk',
    weight: 20,
    description: 'Drawdown, leverage, concentration, and how the wallet sizes positions.',
  },
  {
    key: 'copyability',
    label: 'Copyability',
    shortLabel: 'Copyability',
    weight: 15,
    description: 'Whether the edge survives a 30-second delay and 50 bps of slippage.',
  },
  {
    key: 'activity',
    label: 'Activity',
    shortLabel: 'Activity',
    weight: 10,
    description: 'Trade frequency and recency. Too quiet is hard to follow; too busy is costly.',
  },
] as const

export const GRADE_BANDS: readonly GradeBand[] = [
  { grade: 'A+', min: 90, max: 100 },
  { grade: 'A', min: 82, max: 89 },
  { grade: 'B+', min: 74, max: 81 },
  { grade: 'B', min: 65, max: 73 },
  { grade: 'C+', min: 55, max: 64 },
  { grade: 'C', min: 45, max: 54 },
  { grade: 'D', min: 30, max: 44 },
  { grade: 'F', min: 0, max: 29 },
]

export const COPY_ASSUMPTIONS = [
  'Trades execute 30 seconds after the source wallet.',
  'Every fill pays 0.50% slippage, both in and out.',
  'No leverage; maximum 5% of the portfolio in any one position.',
  'Solana network and priority fees are excluded from both returns.',
] as const

export function gradeTone(grade: Grade): 'good' | 'mid' | 'warn' | 'bad' {
  if (grade === 'A+' || grade === 'A') return 'good'
  if (grade === 'B+' || grade === 'B') return 'mid'
  if (grade === 'C+' || grade === 'C') return 'warn'
  return 'bad'
}

export function flagSeverityRank(severity: FlagSeverity): number {
  return severity === 'high' ? 0 : severity === 'medium' ? 1 : 2
}
