import type { RedFlag, ScoredReport } from '../types'
import { flagSeverityRank } from './score'

const EXPANDED_KEY = 'copyworthy:report-expanded'

/** The backend writes the plain-English read; keep one source of truth. */
export function verdictFor(report: ScoredReport): string {
  return report.verdict
}

export function sortFlagsBySeverity(flags: RedFlag[]): RedFlag[] {
  return [...flags].sort(
    (a, b) => flagSeverityRank(a.severity) - flagSeverityRank(b.severity),
  )
}

export function topFlags(flags: RedFlag[], count = 2): RedFlag[] {
  return sortFlagsBySeverity(flags).slice(0, count)
}

export function followerPnl(report: ScoredReport): number {
  return report.copyability.followerTotalPnl
}

export function copyGap(report: ScoredReport): number {
  return followerPnl(report) - report.stats.pnlUsd
}

/** `edgeRetained` is a fraction: 1 means the full edge survived. */
export function edgeTone(edgeRetained: number): 'good' | 'warn' | 'bad' {
  if (edgeRetained >= 0.7) return 'good'
  if (edgeRetained >= 0.4) return 'warn'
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
