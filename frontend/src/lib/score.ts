import type {
  FlagSeverity,
  Grade,
  GradeBand,
  SubScoreDefinition,
} from '../types'

export const SUB_SCORES: readonly SubScoreDefinition[] = [
  {
    key: 'drawdown',
    label: 'Drawdown',
    shortLabel: 'Drawdown',
    weight: 25,
    description: 'The worst peak-to-trough drop. Shallow beats deep every time.',
  },
  {
    key: 'consistency',
    label: 'Consistency',
    shortLabel: 'Consistency',
    weight: 25,
    description: 'How evenly profit is earned. One trade should not carry the record.',
  },
  {
    key: 'leverage',
    label: 'Leverage',
    shortLabel: 'Leverage',
    weight: 20,
    description: 'Average and peak leverage, with a penalty for revenge sizing.',
  },
  {
    key: 'payoff',
    label: 'Payoff',
    shortLabel: 'Payoff',
    weight: 15,
    description: 'Profit factor: gross wins divided by gross losses.',
  },
  {
    key: 'holding',
    label: 'Holding',
    shortLabel: 'Holding',
    weight: 15,
    description: 'Whether losses are cut faster than winners are held.',
  },
] as const

export const GRADE_BANDS: readonly GradeBand[] = [
  { grade: 'A', min: 80, max: 100 },
  { grade: 'B', min: 65, max: 79 },
  { grade: 'C', min: 50, max: 64 },
  { grade: 'D', min: 35, max: 49 },
  { grade: 'F', min: 0, max: 34 },
]

export const COPY_ASSUMPTIONS = [
  'Trades execute 30 seconds after the source wallet, on both entry and exit.',
  'Every fill pays 10 bps of slippage, both in and out.',
  'The follower uses the same leverage as the trader, starting from $10,000.',
  'The trader’s own fees and funding are scaled to the follower’s position size.',
] as const

export function gradeTone(grade: Grade): 'good' | 'mid' | 'warn' | 'bad' {
  if (grade === 'A') return 'good'
  if (grade === 'B') return 'mid'
  if (grade === 'C') return 'warn'
  return 'bad'
}

export function flagSeverityRank(severity: FlagSeverity): number {
  return severity === 'danger' ? 0 : severity === 'warning' ? 1 : 2
}
