/**
 * Leaderboard assembly and seed-file persistence.
 *
 * Every entry carries both ranks (score and raw PnL) so the frontend never has
 * to re-sort locally. Deltas compare against the previous snapshot written by
 * `npm run seed`.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { config } from './config.ts'
import { dailyPnlCurve } from './build/curve.ts'
import type {
  Leaderboard,
  LeaderboardEntry,
  Report,
  SortKey,
} from './types.ts'

export interface SeedWallet {
  address: string
  name?: string
  role?: string
}

interface SnapshotFile {
  generatedAt?: string
  entries?: LeaderboardEntry[]
}

function readJson<T>(path: string): T | null {
  try {
    if (!existsSync(path)) return null
    return JSON.parse(readFileSync(path, 'utf8')) as T
  } catch {
    return null
  }
}

export function loadSeedWallets(path = config.leaderboard.seedPath): SeedWallet[] {
  const body = readJson<SeedWallet[] | { wallets?: SeedWallet[] }>(path)
  const list = Array.isArray(body) ? body : body?.wallets
  if (!list) return []
  return list
    .filter(
      (entry): entry is SeedWallet =>
        Boolean(entry) &&
        typeof entry.address === 'string' &&
        entry.address.trim().length > 0,
    )
    .map((entry) => ({
      address: entry.address.trim(),
      name: entry.name?.trim() || undefined,
      role: entry.role?.trim() || undefined,
    }))
    .slice(0, config.leaderboard.maxEntries)
}

export function loadLeaderboardSnapshot(
  path = config.leaderboard.snapshotPath,
): LeaderboardEntry[] {
  const body = readJson<SnapshotFile>(path)
  return Array.isArray(body?.entries) ? body.entries : []
}

export function saveLeaderboardSnapshot(
  entries: LeaderboardEntry[],
  path = config.leaderboard.snapshotPath,
): void {
  const target = resolve(path)
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(
    target,
    JSON.stringify({ generatedAt: new Date().toISOString(), entries }, null, 2),
    'utf8',
  )
}

function sparklineFor(report: Report): number[] {
  return dailyPnlCurve(report.trades, config.leaderboard.sparklineDays).cumulative.slice(
    -config.leaderboard.sparklineDays,
  )
}

function entryFor(report: Report, label?: string): LeaderboardEntry {
  return {
    address: report.address,
    label: label ?? report.label,
    status: report.status,
    grade: report.grade,
    score: report.score,
    pnlUsd: report.stats.pnlUsd,
    roi: report.stats.roi,
    winRate: report.stats.winRate,
    maxDrawdown: report.stats.maxDrawdown,
    flagCount: report.flags.length,
    rankScore: null,
    rankPnl: 0,
    rankDeltaScore: null,
    rankDeltaPnl: null,
    copyability: report.copyability ? report.copyability.copyRoi : null,
    sparkline: sparklineFor(report),
  }
}

function assignRanks(entries: LeaderboardEntry[]): void {
  const byScore = [...entries].sort((a, b) => {
    const aScored = a.status === 'scored' && a.score !== null
    const bScored = b.status === 'scored' && b.score !== null
    if (aScored !== bScored) return aScored ? -1 : 1
    if (aScored && bScored) {
      const diff = (b.score ?? 0) - (a.score ?? 0)
      if (diff !== 0) return diff
    }
    return b.pnlUsd - a.pnlUsd || a.address.localeCompare(b.address)
  })
  byScore.forEach((entry, index) => {
    entry.rankScore = entry.status === 'scored' && entry.score !== null ? index + 1 : null
  })

  const byPnl = [...entries].sort(
    (a, b) => b.pnlUsd - a.pnlUsd || a.address.localeCompare(b.address),
  )
  byPnl.forEach((entry, index) => {
    entry.rankPnl = index + 1
  })
}

export interface BuildLeaderboardOptions {
  previous?: LeaderboardEntry[]
  labels?: Map<string, string>
  /**
   * Snapshot rows to keep for wallets whose live fetch failed. Without this a
   * single transient upstream error would quietly shrink the leaderboard.
   */
  fallbacks?: LeaderboardEntry[]
}

export function buildLeaderboard(
  reports: Report[],
  options: BuildLeaderboardOptions = {},
): LeaderboardEntry[] {
  const entries = reports.map((report) =>
    entryFor(report, options.labels?.get(report.address)),
  )

  const present = new Set(entries.map((entry) => entry.address))
  for (const fallback of options.fallbacks ?? []) {
    if (present.has(fallback.address)) continue
    entries.push({ ...fallback })
    present.add(fallback.address)
  }

  assignRanks(entries)

  const previous = new Map(
    (options.previous ?? []).map((entry) => [entry.address, entry]),
  )
  for (const entry of entries) {
    const before = previous.get(entry.address)
    if (!before) continue
    entry.rankDeltaScore =
      before.rankScore !== null && entry.rankScore !== null
        ? before.rankScore - entry.rankScore
        : null
    entry.rankDeltaPnl = before.rankPnl - entry.rankPnl
  }

  return entries
}

export function sortLeaderboard(entries: LeaderboardEntry[], sort: SortKey): Leaderboard {
  const ordered = [...entries].sort((a, b) =>
    sort === 'score'
      ? (a.rankScore ?? Number.MAX_SAFE_INTEGER) - (b.rankScore ?? Number.MAX_SAFE_INTEGER)
      : a.rankPnl - b.rankPnl,
  )
  return { sort, entries: ordered }
}
