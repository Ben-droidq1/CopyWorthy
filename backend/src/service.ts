/**
 * Application services: report caching and leaderboard assembly.
 *
 * Upstream month data is cached by the Velocity client (closed months forever,
 * current month five minutes). Reports sit on top for fifteen minutes. When
 * the upstream is down the service serves the last cached report before it
 * gives up with a 502.
 */

import { config } from './config.ts'
import { CandleWindowStore } from './copy.ts'
import type { CacheStore } from './lib/cache.ts'
import {
  buildLeaderboard,
  loadLeaderboardSnapshot,
  loadSeedWallets,
  saveLeaderboardSnapshot,
  sortLeaderboard,
  type SeedWallet,
} from './leaderboard.ts'
import { loadReport, WalletNotFoundError } from './report.ts'
import type { VelocityClient } from './velocity/client.ts'
import type {
  ExampleWallet,
  Leaderboard,
  LeaderboardEntry,
  Report,
  SortKey,
} from './types.ts'

const LEADERBOARD_KEY = 'leaderboard:v1'
const REPORT_PREFIX = 'report:v1:'

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor
      cursor += 1
      results[index] = await worker(items[index])
    }
  })
  await Promise.all(runners)
  return results
}

export interface ReportServiceOptions {
  now?: () => Date
  candleStore?: CandleWindowStore
  concurrency?: number
}

export class ReportService {
  private readonly now: () => Date
  private readonly candleStore: CandleWindowStore
  private readonly concurrency: number
  private readonly client: VelocityClient
  private readonly cache: CacheStore

  constructor(
    client: VelocityClient,
    cache: CacheStore,
    options: ReportServiceOptions = {},
  ) {
    this.client = client
    this.cache = cache
    this.now = options.now ?? (() => new Date())
    this.candleStore =
      options.candleStore ?? new CandleWindowStore(client, this.now)
    this.concurrency = options.concurrency ?? config.velocity.concurrency
  }

  private reportKey(wallet: string): string {
    return `${REPORT_PREFIX}${wallet}`
  }

  private rankReport(report: Report): Report {
    const entries = this.cache.get<LeaderboardEntry[]>(LEADERBOARD_KEY) ??
      this.cache.getStale<LeaderboardEntry[]>(LEADERBOARD_KEY)
    const entry = entries?.find((row) => row.address === report.address)
    if (!entry) return report
    return {
      ...report,
      rank: entry.rankScore,
      rankDelta: entry.rankDeltaScore,
    }
  }

  async getReport(wallet: string): Promise<Report> {
    const key = this.reportKey(wallet)
    const cached = this.cache.get<Report>(key)
    if (cached) return this.rankReport(cached)

    try {
      const report = await loadReport(this.client, wallet, {
        now: this.now(),
        candleStore: this.candleStore,
      })
      this.cache.set(key, report, config.cache.reportTtlMs)
      return this.rankReport(report)
    } catch (error) {
      if (error instanceof WalletNotFoundError) throw error
      const stale = this.cache.getStale<Report>(key)
      if (stale) return this.rankReport(stale)
      throw error
    }
  }

  async getLeaderboard(sort: SortKey): Promise<Leaderboard> {
    const cached = this.cache.get<LeaderboardEntry[]>(LEADERBOARD_KEY)
    if (cached) return sortLeaderboard(cached, sort)

    const seeds = loadSeedWallets()
    if (seeds.length === 0) return { sort, entries: [] }

    const outcomes = await mapLimit(seeds, this.concurrency, async (seed) => {
      try {
        return { seed, report: await this.getReport(seed.address) }
      } catch {
        return { seed, report: null }
      }
    })

    const reports = outcomes
      .map((outcome) => outcome.report)
      .filter((report): report is Report => report !== null)

    if (reports.length === 0) {
      const stale =
        this.cache.getStale<LeaderboardEntry[]>(LEADERBOARD_KEY) ??
        loadLeaderboardSnapshot()
      if (stale.length > 0) return sortLeaderboard(stale, sort)
      throw new Error('The leaderboard could not be loaded from Velocity.')
    }

    const labels = new Map<string, string>()
    for (const { seed, report } of outcomes) {
      if (report && seed.name) labels.set(report.address, seed.name)
    }

    const previous =
      this.cache.getStale<LeaderboardEntry[]>(LEADERBOARD_KEY) ??
      loadLeaderboardSnapshot()

    // A wallet that failed to load keeps its last known snapshot row instead of
    // disappearing from the board. Live reports still win when they exist.
    const liveAddresses = new Set(reports.map((report) => report.address))
    const snapshotByAddress = new Map(
      previous.map((entry) => [entry.address, entry]),
    )
    const fallbacks = seeds
      .filter((seed) => !liveAddresses.has(seed.address))
      .map((seed) => snapshotByAddress.get(seed.address))
      .filter((entry): entry is LeaderboardEntry => entry !== undefined)

    const entries = buildLeaderboard(reports, { previous, labels, fallbacks })
    this.cache.set(LEADERBOARD_KEY, entries, config.cache.leaderboardTtlMs)
    return sortLeaderboard(entries, sort)
  }

  async getExamples(limit = 3): Promise<ExampleWallet[]> {
    const seeds = new Map(loadSeedWallets().map((seed) => [seed.address, seed]))
    const entries = (await this.getLeaderboard('score')).entries
      .filter((entry) => entry.status === 'scored' && entry.grade !== null)
      .slice(0, limit)

    return entries.map((entry) => {
      const seed: SeedWallet | undefined = seeds.get(entry.address)
      return {
        address: entry.address,
        name: seed?.name ?? entry.label,
        role: seed?.role ?? 'Velocity trader',
        grade: entry.grade!,
      }
    })
  }

  async seed(): Promise<LeaderboardEntry[]> {
    const seeds = loadSeedWallets()
    const reports: Report[] = []
    const labels = new Map<string, string>()

    await mapLimit(seeds, this.concurrency, async (seed) => {
      try {
        const report = await this.getReport(seed.address)
        reports.push(report)
        if (seed.name) labels.set(report.address, seed.name)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.warn(`Skipping ${seed.address}: ${message}`)
      }
    })

    const previous = loadLeaderboardSnapshot()
    const entries = buildLeaderboard(reports, { previous, labels })
    saveLeaderboardSnapshot(entries)
    this.cache.set(LEADERBOARD_KEY, entries, config.cache.leaderboardTtlMs)
    return entries
  }
}
