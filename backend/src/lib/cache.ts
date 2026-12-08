/**
 * Small TTL cache. Step 6 will back this with SQLite so closed months and
 * finished reports survive restarts. Everything here is interface-first.
 */

interface Entry {
  value: unknown
  expiresAt: number
}

export interface CacheStore {
  get<T>(key: string): T | undefined
  /** Ignores the TTL. Used for the "fall back to cached data" path. */
  getStale<T>(key: string): T | undefined
  set<T>(key: string, value: T, ttlMs: number): void
  delete(key: string): void
  clear(): void
  size(): number
}

export class MemoryCache implements CacheStore {
  private readonly entries = new Map<string, Entry>()
  private readonly now: () => number

  constructor(now: () => number = Date.now) {
    this.now = now
  }

  get<T>(key: string): T | undefined {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    // Keep expired entries so `getStale` can still serve them if the upstream
    // request fails. `set` overwrites them, so this only grows with distinct keys.
    if (entry.expiresAt <= this.now()) return undefined
    return entry.value as T
  }

  getStale<T>(key: string): T | undefined {
    return this.entries.get(key)?.value as T | undefined
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.entries.set(key, {
      value,
      expiresAt: ttlMs === Number.POSITIVE_INFINITY ? Number.POSITIVE_INFINITY : this.now() + ttlMs,
    })
  }

  delete(key: string): void {
    this.entries.delete(key)
  }

  clear(): void {
    this.entries.clear()
  }

  size(): number {
    return this.entries.size
  }
}
