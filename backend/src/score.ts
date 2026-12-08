/**
 * Scoring, grades, red flags and the plain-English verdict.
 *
 * Five weighted dimensions, all driven by `config.scoring`. Nothing here talks
 * to the network, which keeps the behaviour easy to test against synthetic
 * wallets. The copy-ability simulation is layered on afterwards because its
 * verdict also considers the score and the flags.
 */

import { config } from './config.ts'
import { clamp, mean, round } from './lib/units.ts'
import type {
  CopyVerdict,
  Copyability,
  Grade,
  RedFlag,
  ReportStats,
  SubScoreDefinition,
  SubScoreKey,
  SubScoreResult,
  SubScores,
  Trade,
} from './types.ts'

export const SUB_SCORE_DEFINITIONS: readonly SubScoreDefinition[] = [
  {
    key: 'drawdown',
    label: 'Drawdown',
    shortLabel: 'Drawdown',
    weight: config.scoring.weights.drawdown,
    description: 'The worst peak-to-trough drop. Shallow beats deep every time.',
  },
  {
    key: 'consistency',
    label: 'Consistency',
    shortLabel: 'Consistency',
    weight: config.scoring.weights.consistency,
    description: 'How evenly profit is earned. One trade should not carry the record.',
  },
  {
    key: 'leverage',
    label: 'Leverage',
    shortLabel: 'Leverage',
    weight: config.scoring.weights.leverage,
    description: 'Average and peak leverage, with a penalty for revenge sizing.',
  },
  {
    key: 'payoff',
    label: 'Payoff',
    shortLabel: 'Payoff',
    weight: config.scoring.weights.payoff,
    description: 'Profit factor: gross wins divided by gross losses.',
  },
  {
    key: 'holding',
    label: 'Holding',
    shortLabel: 'Holding',
    weight: config.scoring.weights.holding,
    description: 'Whether losses are cut faster than winners are held.',
  },
]

const SEVERITY_RANK: Record<RedFlag['severity'], number> = {
  danger: 0,
  warning: 1,
  info: 2,
}

export function flagSeverityRank(severity: RedFlag['severity']): number {
  return SEVERITY_RANK[severity]
}

export function sortFlags(flags: RedFlag[]): RedFlag[] {
  return [...flags].sort(
    (a, b) => flagSeverityRank(a.severity) - flagSeverityRank(b.severity),
  )
}

/** 100 when `value <= best`, 0 when `value >= worst`, linear in between. */
function lowerIsBetter(value: number, best: number, worst: number): number {
  if (!Number.isFinite(value)) return 0
  if (worst <= best) return value <= best ? 100 : 0
  return clamp(((worst - value) / (worst - best)) * 100, 0, 100)
}

export function gradeFor(score: number): Grade {
  const band = config.scoring.grades.find(
    (entry) => score >= entry.min && score <= entry.max,
  )
  return band?.grade ?? 'F'
}

export interface RevengeSignal {
  /** Trades opened immediately after a loss at a much larger size. */
  jumps: number
  /** Largest multiple of the prior average leverage seen after a loss. */
  worstRatio: number
}

export function detectRevenge(trades: Trade[]): RevengeSignal {
  const ordered = [...trades].sort(
    (a, b) => Date.parse(a.closeTime) - Date.parse(b.closeTime) || a.id.localeCompare(b.id),
  )
  const prior: number[] = []
  let jumps = 0
  let worstRatio = 1

  for (let index = 0; index < ordered.length; index += 1) {
    const trade = ordered[index]
    if (index > 0 && ordered[index - 1].pnlUsd < 0 && prior.length > 0) {
      const average = mean(prior)
      if (average > 0) {
        const ratio = trade.leverage / average
        worstRatio = Math.max(worstRatio, ratio)
        if (ratio >= config.flags.revengeLeverageJump) jumps += 1
      }
    }
    prior.push(trade.leverage)
    if (prior.length > 5) prior.shift()
  }

  return { jumps, worstRatio: round(worstRatio, 4) }
}

export interface HoldingSignal {
  winnerHoldHours: number
  loserHoldHours: number
  /** Loser hold time divided by winner hold time. */
  ratio: number
  winners: number
  losers: number
}

export function holdingSignal(trades: Trade[]): HoldingSignal {
  const winners = trades.filter((trade) => trade.pnlUsd > 0)
  const losers = trades.filter((trade) => trade.pnlUsd < 0)
  const winnerHoldHours = mean(winners.map((trade) => trade.heldHours))
  const loserHoldHours = mean(losers.map((trade) => trade.heldHours))
  const ratio = winnerHoldHours > 0 ? loserHoldHours / winnerHoldHours : 0
  return {
    winnerHoldHours: round(winnerHoldHours, 4),
    loserHoldHours: round(loserHoldHours, 4),
    ratio: round(ratio, 4),
    winners: winners.length,
    losers: losers.length,
  }
}

function interpolate(value: number, anchors: ReadonlyArray<readonly [number, number]>): number {
  if (!Number.isFinite(value)) return 0
  if (value <= anchors[0][0]) return anchors[0][1]
  for (let index = 1; index < anchors.length; index += 1) {
    const [rightX, rightY] = anchors[index]
    const [leftX, leftY] = anchors[index - 1]
    if (value <= rightX) {
      const span = rightX - leftX
      if (span <= 0) return rightY
      return clamp(leftY + ((value - leftX) / span) * (rightY - leftY), 0, 100)
    }
  }
  return anchors[anchors.length - 1][1]
}

function consistencyScore(stats: ReportStats): number {
  const { bestShare, worstShare, monthlyWeight } = config.scoring.consistency
  const concentration =
    stats.bestTradeShare === null ? 0 : lowerIsBetter(stats.bestTradeShare, bestShare, worstShare)
  const monthly = clamp(stats.monthlyConsistency * 100, 0, 100)
  return clamp(
    monthlyWeight * monthly + (1 - monthlyWeight) * concentration,
    0,
    100,
  )
}

function leverageScore(stats: ReportStats, revenge: RevengeSignal): number {
  const { best, worst, peakPenaltyThreshold, peakPenalty, revengePenalty } =
    config.scoring.leverage
  let score = lowerIsBetter(stats.avgLeverage, best, worst)
  if (stats.peakLeverage >= peakPenaltyThreshold) score -= peakPenalty
  if (revenge.jumps >= config.flags.revengeMinJumps) score -= revengePenalty
  return clamp(score, 0, 100)
}

function payoffScore(stats: ReportStats): number {
  if (stats.profitFactor === null) {
    return stats.wins > 0 && stats.losses === 0 ? 100 : 0
  }
  return interpolate(stats.profitFactor, config.scoring.payoff.anchors)
}

function holdingScore(signal: HoldingSignal): number {
  if (signal.losers === 0) return 100
  if (signal.winners === 0) return 0
  const { ratioBest, ratioWorst } = config.scoring.holding
  return lowerIsBetter(signal.ratio, ratioBest, ratioWorst)
}

export interface ScoreResult {
  score: number
  grade: Grade
  subScores: SubScores
  subScoreDetails: SubScoreResult[]
  revenge: RevengeSignal
  holding: HoldingSignal
}

export function scoreTrader(trades: Trade[], stats: ReportStats): ScoreResult {
  const revenge = detectRevenge(trades)
  const holding = holdingSignal(trades)
  const drawdownConfig = config.scoring.drawdown
  const liquidationPenalty = Math.min(
    drawdownConfig.liquidationPenaltyCap,
    stats.liquidations * drawdownConfig.liquidationPenalty,
  )
  const drawdownScore = clamp(
    lowerIsBetter(stats.maxDrawdown, drawdownConfig.best, drawdownConfig.worst) -
      liquidationPenalty,
    0,
    100,
  )

  const raw: SubScores = {
    drawdown: round(drawdownScore, 1),
    consistency: round(consistencyScore(stats), 1),
    leverage: round(leverageScore(stats, revenge), 1),
    payoff: round(payoffScore(stats), 1),
    holding: round(holdingScore(holding), 1),
  }

  const notes: Record<SubScoreKey, string> = {
    drawdown:
      `Max drawdown ${(stats.maxDrawdown * 100).toFixed(1)}%` +
      (stats.liquidations > 0 ? ` across ${stats.liquidations} liquidation${stats.liquidations === 1 ? '' : 's'}.` : '.'),
    consistency:
      stats.bestTradeShare === null
        ? 'No profitable trade to concentrate the record.'
        : `Best trade was ${(stats.bestTradeShare * 100).toFixed(0)}% of net profit; ` +
          `${stats.monthsProfitable}/${stats.monthsCounted} months green.`,
    leverage:
      `Average ${stats.avgLeverage.toFixed(1)}x, peak ${stats.peakLeverage.toFixed(1)}x` +
      (revenge.jumps >= config.flags.revengeMinJumps ? '; sizing jumped after losses.' : '.'),
    payoff:
      stats.profitFactor === null
        ? 'No losing trades in the sample.'
        : `Profit factor ${stats.profitFactor.toFixed(2)}.`,
    holding:
      holding.winners === 0 || holding.losers === 0
        ? 'Not enough winners and losers to compare holding times.'
        : `Losers held ${holding.ratio.toFixed(2)}x as long as winners.`,
  }

  const subScoreDetails = SUB_SCORE_DEFINITIONS.map((definition) => ({
    ...definition,
    score: raw[definition.key],
    note: notes[definition.key],
  }))

  const weighted = SUB_SCORE_DEFINITIONS.reduce(
    (total, definition) => total + raw[definition.key] * definition.weight,
    0,
  )
  const score = Math.round(clamp(weighted / 100, 0, 100))

  return {
    score,
    grade: gradeFor(score),
    subScores: raw,
    subScoreDetails,
    revenge,
    holding,
  }
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`
}

export function buildFlags(
  stats: ReportStats,
  score: ScoreResult,
  now: Date,
): RedFlag[] {
  const flags: RedFlag[] = []

  if (stats.bestTradeShare !== null) {
    if (stats.bestTradeShare > config.flags.luckyTrade.danger) {
      flags.push({
        id: 'lucky-trade',
        title: 'One trade carried the profit',
        detail: `The best trade was ${percent(stats.bestTradeShare)} of net profit. That is concentration, not a repeatable edge.`,
        severity: 'danger',
      })
    } else if (stats.bestTradeShare > config.flags.luckyTrade.warning) {
      flags.push({
        id: 'lucky-trade',
        title: 'Profit leans on one trade',
        detail: `The best trade was ${percent(stats.bestTradeShare)} of net profit. Remove it and the record looks ordinary.`,
        severity: 'warning',
      })
    }
  }

  if (stats.peakLeverage >= config.flags.peakLeverage.danger) {
    flags.push({
      id: 'peak-leverage',
      title: 'Peak leverage is extreme',
      detail: `Peak leverage reached ${stats.peakLeverage.toFixed(1)}x. A small adverse move can erase the account.`,
      severity: 'danger',
    })
  } else if (stats.peakLeverage >= config.flags.peakLeverage.warning) {
    flags.push({
      id: 'peak-leverage',
      title: 'Peak leverage is high',
      detail: `Peak leverage reached ${stats.peakLeverage.toFixed(1)}x. Copying the same size would carry serious liquidation risk.`,
      severity: 'warning',
    })
  }

  if (stats.liquidations >= config.flags.liquidation.danger) {
    flags.push({
      id: 'liquidations',
      title: 'Multiple liquidations',
      detail: `${stats.liquidations} liquidations in the sample. The risk process is not working.`,
      severity: 'danger',
    })
  } else if (stats.liquidations >= config.flags.liquidation.warning) {
    flags.push({
      id: 'liquidations',
      title: 'Liquidation on record',
      detail: `${stats.liquidations} liquidation in the sample. Size and stops need a hard look.`,
      severity: 'warning',
    })
  }

  if (score.revenge.jumps >= config.flags.revengeMinJumps) {
    flags.push({
      id: 'revenge-trading',
      title: 'Leverage rises after losses',
      detail: `After losing trades the wallet scaled up ${score.revenge.jumps} times, by as much as ${score.revenge.worstRatio.toFixed(1)}x its prior average. That is revenge sizing.`,
      severity: 'warning',
    })
  }

  if (
    score.holding.winners > 0 &&
    score.holding.losers > 0 &&
    score.holding.ratio >= config.flags.loserHoldRatio
  ) {
    flags.push({
      id: 'holding-losers',
      title: 'Losers are held much longer',
      detail: `Losers stayed open ${score.holding.ratio.toFixed(1)}x as long as winners. Cut the mistakes faster.`,
      severity: 'warning',
    })
  }

  if (stats.trades > 0 && stats.trades < config.flags.smallSampleTrades) {
    flags.push({
      id: 'small-sample',
      title: 'Small sample',
      detail: `Only ${stats.trades} closed trades. One hot streak can dominate a sample this size.`,
      severity: 'warning',
    })
  }

  if (stats.periodEnd) {
    const inactiveDays =
      (now.getTime() - Date.parse(stats.periodEnd)) / 86_400_000
    if (inactiveDays >= config.flags.inactiveDays) {
      flags.push({
        id: 'inactive',
        title: 'No recent activity',
        detail: `The last closed trade was ${Math.floor(inactiveDays)} days ago. A stale edge is harder to trust.`,
        severity: 'warning',
      })
    }
  }

  const grossProfit = stats.pnlUsd + stats.fundingUsd + stats.feesUsd
  if (
    grossProfit > 0 &&
    stats.fundingUsd > grossProfit * config.flags.fundingShareOfProfit
  ) {
    flags.push({
      id: 'funding-drag',
      title: 'Funding eats the profit',
      detail: `Funding cost ${percent(stats.fundingUsd / grossProfit)} of gross profit. Long holds carry a real carry cost.`,
      severity: 'warning',
    })
  }

  return sortFlags(flags)
}

export function verdictForScore(score: number): string {
  if (score >= 80) return 'A rare, durable edge. Copy it small and watch the tail.'
  if (score >= 70) return 'A durable edge — not a lucky month.'
  if (score >= 55) return 'A real edge, with caveats worth pricing in.'
  if (score >= 40) return 'A workable record. Copy it smaller than you think.'
  return 'Not a wallet to copy. The losses are the strategy.'
}

export function applyCopyVerdict(
  copy: Copyability,
  score: number,
  flags: RedFlag[],
): Copyability {
  const danger = flags.some((flag) => flag.severity === 'danger')
  let verdict: CopyVerdict
  let tone: Copyability['verdictTone']

  if (copy.edgeRetained >= 0.7 && score >= 70 && !danger) {
    verdict = 'HIGHLY COPYABLE'
    tone = 'good'
  } else if (copy.edgeRetained >= 0.55 && score >= 55) {
    verdict = 'COPYABLE WITH CAVEATS'
    tone = 'warn'
  } else if (copy.edgeRetained > 0) {
    verdict = 'FRAGILE EDGE'
    tone = 'warn'
  } else {
    verdict = 'NOT COPYABLE'
    tone = 'bad'
  }

  return { ...copy, verdict, verdictTone: tone }
}
