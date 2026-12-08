/**
 * SQLite-backed cache.
 *
 * Past months are immutable and cached forever, so they need to survive a
 * restart. Reports and leaderboard snapshots share the same tiny table. Values
 * are stored as JSON; a null expiry means "never".
 */

import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import Database from 'better-sqlite3'
import type { CacheStore } from './cache.ts'

interface Row {
  value: string
}

export class SqliteCache implements CacheStore {
  private readonly db: Database.Database
  private readonly readStatement: Database.Statement<[string, number], Row>
  private readonly staleStatement: Database.Statement<[string], Row>
  private readonly writeStatement: Database.Statement<[string, string, number | null]>
  private readonly deleteStatement: Database.Statement<[string]>
  private readonly clearStatement: Database.Statement<[]>
  private readonly sizeStatement: Database.Statement<[], { count: number }>
  private readonly now: () => number

  constructor(path: string, now: () => number = Date.now) {
    this.now = now
    if (path !== ':memory:') {
      mkdirSync(dirname(resolve(path)), { recursive: true })
    }
    this.db = new Database(path)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('synchronous = NORMAL')
    this.db.pragma('busy_timeout = 5000')
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS cache (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        expires_at INTEGER
      )
    `)
    this.readStatement = this.db.prepare(
      'SELECT value FROM cache WHERE key = ? AND (expires_at IS NULL OR expires_at > ?)',
    )
    this.staleStatement = this.db.prepare('SELECT value FROM cache WHERE key = ?')
    this.writeStatement = this.db.prepare(
      `INSERT INTO cache (key, value, expires_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at`,
    )
    this.deleteStatement = this.db.prepare('DELETE FROM cache WHERE key = ?')
    this.clearStatement = this.db.prepare('DELETE FROM cache')
    this.sizeStatement = this.db.prepare('SELECT COUNT(*) AS count FROM cache')
  }

  get<T>(key: string): T | undefined {
    const row = this.readStatement.get(key, this.now())
    if (!row) return undefined
    return JSON.parse(row.value) as T
  }

  getStale<T>(key: string): T | undefined {
    const row = this.staleStatement.get(key)
    if (!row) return undefined
    return JSON.parse(row.value) as T
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    const expiresAt =
      ttlMs === Number.POSITIVE_INFINITY ? null : Math.trunc(this.now() + ttlMs)
    this.writeStatement.run(key, JSON.stringify(value), expiresAt)
  }

  delete(key: string): void {
    this.deleteStatement.run(key)
  }

  clear(): void {
    this.clearStatement.run()
  }

  size(): number {
    return this.sizeStatement.get()?.count ?? 0
  }

  close(): void {
    this.db.close()
  }
}
