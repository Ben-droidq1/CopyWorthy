import type { RedFlag, ScoredReport } from '../types'
import { flagSeverityRank } from './score'

const EXPANDED_KEY = 'copyworthy:report-expanded'

export function verdictFor(report: ScoredReport): string {
  if (report.score >= 90) {
    return 'A rare, durable edge. Copy it small and watch the tail.'
  }
  if (report.score >= 82) return 'A durable edge — not a lucky month.'
  if (report.score >= 74) return 'A real edge, with caveats worth pricing in.'
  if (report.score >= 65) {
    return 'A workable record. Copy it smaller than you think.'
  }
  if (report.score >= 45) {
    return 'A mixed record. Risk is doing too much of the work.'
  }
  return 'Not a wallet to copy. The losses are the strategy.'
}

export function sortFlagsBySeverity(flags: RedFlag[]): RedFlag[] {
  return [...flags].sort(
    (a, b) => flagSeverityRank(a.severity) - flagSeverityRank(b.severity),
  )
}

export function topFlags(flags: RedFlag[], count = 2): RedFlag[] {
  return sortFlagsBySeverity(flags).slice(0, count)
}

export function followerPnlFrom(
  pnl30d: number,
  rawRoi: number,
  copyRoi: number,
): number {
  if (rawRoi === 0) return Math.round(pnl30d * 0.5)
  return Math.round(pnl30d * (copyRoi / rawRoi))
}

export function followerPnl(report: ScoredReport): number {
  const { rawRoi, copyRoi } = report.copyability
  return followerPnlFrom(report.stats.pnl30d, rawRoi, copyRoi)
}

export function copyGap(report: ScoredReport): number {
  return followerPnl(report) - report.stats.pnl30d
}

export function edgeTone(edgeRetained: number): 'good' | 'warn' | 'bad' {
  if (edgeRetained >= 70) return 'good'
  if (edgeRetained >= 40) return 'warn'
  return 'bad'
}

export function formatLeverage(value: number): string {
  return `${value.toFixed(1)}x`
}

export function readExpandedPreference(): boolean {
  try {
    return window.sessionStorage.getItem(EXPANDED_KEY) === 'true'
  } catch {
    return false
  }
}

export function writeExpandedPreference(expanded: boolean): void {
  try {
    window.sessionStorage.setItem(EXPANDED_KEY, String(expanded))
  } catch {
    // Session storage can be unavailable in privacy modes; the card still works.
  }
}
