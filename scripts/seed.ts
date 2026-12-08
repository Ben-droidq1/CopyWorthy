/**
 * Build the leaderboard snapshot.
 *
 *   npm run seed
 *
 * Reads `data/seed-wallets.json`, fetches each wallet's history from Velocity,
 * scores it, writes `data/leaderboard.json`, and warms the SQLite cache. This
 * is what the API serves when a cold start cannot reach Velocity.
 */

import { config } from '../backend/src/config.ts'
import { SqliteCache } from '../backend/src/lib/sqlite-cache.ts'
import { ReportService } from '../backend/src/service.ts'
import { VelocityClient } from '../backend/src/velocity/client.ts'

const cache = new SqliteCache(config.cache.dbPath)
const client = new VelocityClient({ cache })
const service = new ReportService(client, cache)

try {
  const entries = await service.seed()
  if (entries.length === 0) {
    console.warn('No seed wallets were loaded. Check data/seed-wallets.json.')
  } else {
    const rows = entries.map((entry) => ({
      wallet: entry.label,
      address: entry.address,
      status: entry.status,
      grade: entry.grade ?? '—',
      score: entry.score ?? '—',
      pnl: entry.pnlUsd.toFixed(2),
      roi: `${(entry.roi * 100).toFixed(1)}%`,
      flags: entry.flagCount,
    }))
    console.table(rows)
    console.log(`Wrote ${entries.length} entries to ${config.leaderboard.snapshotPath}`)
  }
} finally {
  cache.close()
}
