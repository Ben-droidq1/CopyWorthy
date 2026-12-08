/**
 * Velocity Data API client.
 *
 * - 4 requests in flight by default.
 * - Retries network errors, 429s and 5xx a few times with a short wait.
 * - Falls back to cached data when retries run out.
 * - Closed months are cached forever, the current month for 5 minutes.
 */

import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import { config as defaultConfig } from '../config.ts'
import { MemoryCache, type CacheStore } from '../lib/cache.ts'
import { isCurrentMonth } from '../lib/time.ts'
import type {
  AccountsResponse,
  CandleRecord,
  FillRecord,
  FundingRecord,
  LiquidationRecord,
  PagedResponse,
  PositionRecord,
  SnapshotRecord,
  SnapshotsResponse,
  Subaccount,
} from './types.ts'

export class VelocityError extends Error {
  readonly status: number | null
  readonly path: string
  readonly transient: boolean

  constructor(message: string, status: number | null, path: string, transient: boolean) {
    super(message)
    this.name = 'VelocityError'
    this.status = status
    this.path = path
    this.transient = transient
  }
}

export interface VelocityClientOptions {
  baseUrl?: string
  cache?: CacheStore
  fetchImpl?: typeof fetch
  concurrency?: number
  timeoutMs?: number
  retries?: number
  retryBaseDelayMs?: number
  now?: () => Date
  onWarning?: (message: string) => void
}

interface PagedBody<T> extends PagedResponse<T> {
  records?: T[]
}

const recordSchema = z.record(z.string(), z.unknown())

const pagedSchema = z
  .object({
    success: z.boolean().optional(),
    records: z.array(recordSchema).optional(),
    meta: z
      .object({
        nextPage: z.union([z.string(), z.number(), z.null()]).optional(),
      })
      .optional(),
  })
  .passthrough()

const accountsSchema = z
  .object({
    success: z.boolean().optional(),
    accounts: z
      .array(
        z
          .object({
            accountId: z.string().min(1),
            subAccountId: z.number().optional(),
            name: z.string().nullable().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough()

const snapshotsSchema = z
  .object({
    success: z.boolean().optional(),
    snapshots: z.array(recordSchema).optional(),
  })
  .passthrough()

const candlesSchema = z
  .object({
    success: z.boolean().optional(),
    records: z.array(recordSchema).optional(),
  })
  .passthrough()

class Limiter {
  private active = 0
  private readonly queue: Array<() => void> = []
  private readonly max: number

  constructor(max: number) {
    this.max = max
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    await new Promise<void>((resolve) => {
      this.queue.push(resolve)
      this.pump()
    })
    try {
      return await task()
    } finally {
      this.active -= 1
      this.pump()
    }
  }

  private pump(): void {
    while (this.active < this.max && this.queue.length > 0) {
      const start = this.queue.shift()
      if (!start) return
      this.active += 1
      start()
    }
  }
}

function durationToTtl(current: boolean): number {
  return current ? defaultConfig.cache.currentMonthTtlMs : defaultConfig.cache.closedMonthTtlMs
}

export class VelocityClient {
  readonly baseUrl: string
  readonly cache: CacheStore
  private readonly fetchImpl: typeof fetch
  private readonly timeoutMs: number
  private readonly retries: number
  private readonly retryBaseDelayMs: number
  private readonly maxPages: number
  private readonly limiter: Limiter
  private readonly now: () => Date
  private readonly onWarning?: (message: string) => void

  constructor(options: VelocityClientOptions = {}) {
    this.baseUrl = (options.baseUrl ?? defaultConfig.velocity.baseUrl).replace(/\/$/, '')
    this.cache = options.cache ?? new MemoryCache()
    this.fetchImpl = options.fetchImpl ?? fetch
    this.timeoutMs = options.timeoutMs ?? defaultConfig.velocity.timeoutMs
    this.retries = options.retries ?? defaultConfig.velocity.retries
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? defaultConfig.velocity.retryBaseDelayMs
    this.maxPages = defaultConfig.velocity.maxPages
    this.limiter = new Limiter(options.concurrency ?? defaultConfig.velocity.concurrency)
    this.now = options.now ?? (() => new Date())
    this.onWarning = options.onWarning
  }

  // -------------------------------------------------------------------------
  // wallet -> accounts
  // -------------------------------------------------------------------------

  async getAccounts(wallet: string): Promise<Subaccount[]> {
    const body = await this.request<AccountsResponse>(
      `/authority/${encodeURIComponent(wallet)}/accounts`,
      `vel:accounts:${wallet}`,
      defaultConfig.cache.accountsTtlMs,
      (value) => accountsSchema.parse(value),
    )
    return (body.accounts ?? [])
      .filter((entry) => typeof entry.accountId === 'string' && entry.accountId.length > 0)
      .map((entry) => ({
        accountId: entry.accountId,
        subAccountId: Number(entry.subAccountId ?? 0),
        name: entry.name ?? null,
      }))
  }

  // -------------------------------------------------------------------------
  // monthly history
  // -------------------------------------------------------------------------

  async getTradesForMonth(accountId: string, year: number, month: number): Promise<FillRecord[]> {
    return this.requestPaged<FillRecord>(
      `/user/${encodeURIComponent(accountId)}/trades/${year}/${month}`,
      `vel:trades:${accountId}:${year}-${month}`,
      durationToTtl(isCurrentMonth(year, month, this.now())),
    )
  }

  async getFundingForMonth(accountId: string, year: number, month: number): Promise<FundingRecord[]> {
    return this.requestPaged<FundingRecord>(
      `/user/${encodeURIComponent(accountId)}/fundingPayments/${year}/${month}`,
      `vel:funding:${accountId}:${year}-${month}`,
      durationToTtl(isCurrentMonth(year, month, this.now())),
    )
  }

  async getLiquidationsForMonth(
    accountId: string,
    year: number,
    month: number,
  ): Promise<LiquidationRecord[]> {
    return this.requestPaged<LiquidationRecord>(
      `/user/${encodeURIComponent(accountId)}/liquidations/${year}/${month}`,
      `vel:liquidations:${accountId}:${year}-${month}`,
      durationToTtl(isCurrentMonth(year, month, this.now())),
    )
  }

  // -------------------------------------------------------------------------
  // rolling views (31 days)
  // -------------------------------------------------------------------------

  async getSnapshots(accountId: string, days = defaultConfig.history.snapshotDays): Promise<SnapshotRecord[]> {
    const capped = Math.min(defaultConfig.history.snapshotDays, Math.max(1, Math.trunc(days)))
    const body = await this.request<SnapshotsResponse>(
      `/user/${encodeURIComponent(accountId)}/snapshots/trading?days=${capped}`,
      `vel:snapshots:${accountId}:${capped}`,
      defaultConfig.cache.snapshotsTtlMs,
      (value) => snapshotsSchema.parse(value),
    )
    return (body.snapshots ?? []).filter((snapshot) => Number.isFinite(Number(snapshot.ts)))
  }

  async getPositions(accountId: string, maxPages = defaultConfig.history.maxPositionPages): Promise<PositionRecord[]> {
    const records: PositionRecord[] = []
    let page: string | number | null = null
    for (let index = 0; index < maxPages; index += 1) {
      const path: string =
        page === null
          ? `/user/${encodeURIComponent(accountId)}/positions`
          : `/user/${encodeURIComponent(accountId)}/positions?page=${encodeURIComponent(String(page))}`
      const body: PagedBody<PositionRecord> = await this.request<PagedBody<PositionRecord>>(
        path,
        `vel:positions:${accountId}:${page ?? 1}`,
        defaultConfig.cache.positionsTtlMs,
        (value) => pagedSchema.parse(value),
      )
      records.push(...(body.records ?? []))
      const next: string | number | null = body.meta?.nextPage ?? null
      if (next === null) break
      page = next
    }
    return records
  }

  // -------------------------------------------------------------------------
  // candles
  // -------------------------------------------------------------------------

  async getCandles(
    symbol: string,
    resolution: string,
    startTs: number,
    endTs: number,
    limit = defaultConfig.copy.candleLimit,
  ): Promise<CandleRecord[]> {
    // The API requires startTs to be newer than endTs and returns newest first.
    const newer = Math.max(startTs, endTs)
    const older = Math.min(startTs, endTs)
    const path =
      `/market/${encodeURIComponent(symbol)}/candles/${encodeURIComponent(resolution)}` +
      `?startTs=${Math.floor(newer)}&endTs=${Math.floor(older)}&limit=${Math.min(1_000, Math.max(1, limit))}`
    const body = await this.request<{ records?: CandleRecord[] }>(
      path,
      `vel:candles:${symbol}:${resolution}:${Math.floor(newer)}:${Math.floor(older)}:${limit}`,
      defaultConfig.cache.candlesTtlMs,
      (value) => candlesSchema.parse(value),
    )
    return (body.records ?? []).filter((candle) => Number.isFinite(Number(candle.ts)))
  }

  // -------------------------------------------------------------------------
  // request plumbing
  // -------------------------------------------------------------------------

  private async request<T>(
    path: string,
    key: string,
    ttlMs: number,
    validate: (value: unknown) => void,
  ): Promise<T> {
    const cached = this.cache.get<T>(key)
    if (cached !== undefined) return cached

    try {
      const body = await this.fetchJson(path)
      validate(body)
      this.cache.set(key, body, ttlMs)
      return body as T
    } catch (error) {
      const stale = this.cache.getStale<T>(key)
      if (stale !== undefined) {
        this.onWarning?.(`Upstream failed for ${path}; serving cached data.`)
        return stale
      }
      if (error instanceof VelocityError) throw error
      const message = error instanceof Error ? error.message : String(error)
      throw new VelocityError(`Velocity request failed: ${path} (${message})`, null, path, true)
    }
  }

  private async requestPaged<T>(basePath: string, keyPrefix: string, ttlMs: number): Promise<T[]> {
    const records: T[] = []
    let page: string | number | null = null
    for (let index = 0; index < this.maxPages; index += 1) {
      const separator = basePath.includes('?') ? '&' : '?'
      const path: string =
        page === null ? basePath : `${basePath}${separator}page=${encodeURIComponent(String(page))}`
      const body: PagedBody<T> = await this.request<PagedBody<T>>(
        path,
        `${keyPrefix}:page:${page ?? 1}`,
        ttlMs,
        (value) => pagedSchema.parse(value),
      )
      records.push(...(body.records ?? []))
      const next: string | number | null = body.meta?.nextPage ?? null
      if (next === null) break
      page = next
    }
    return records
  }

  private async fetchJson(path: string): Promise<unknown> {
    const url = `${this.baseUrl}${path}`
    let lastError: VelocityError | Error | null = null

    for (let attempt = 0; attempt <= this.retries; attempt += 1) {
      if (attempt > 0) {
        await sleep(this.retryBaseDelayMs * 2 ** (attempt - 1))
      }
      try {
        const response = await this.limiter.run(() =>
          this.fetchImpl(url, {
            headers: {
              accept: 'application/json',
              'user-agent': defaultConfig.velocity.userAgent,
            },
            signal: AbortSignal.timeout(this.timeoutMs),
          }),
        )
        const text = await response.text()
        let body: unknown = null
        try {
          body = text ? JSON.parse(text) : null
        } catch {
          body = null
        }

        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          throw new VelocityError(
            `Velocity rejected ${path}: HTTP ${response.status}`,
            response.status,
            path,
            false,
          )
        }
        if (!response.ok) {
          lastError = new VelocityError(
            `Velocity failed ${path}: HTTP ${response.status}`,
            response.status,
            path,
            true,
          )
          continue
        }
        if (body && typeof body === 'object' && (body as { success?: boolean }).success === false) {
          throw new VelocityError(`Velocity reported failure for ${path}`, response.status, path, false)
        }
        return body
      } catch (error) {
        if (error instanceof VelocityError && !error.transient) throw error
        lastError = error instanceof Error ? error : new Error(String(error))
      }
    }

    if (lastError instanceof VelocityError) throw lastError
    throw new VelocityError(
      `Velocity request failed after ${this.retries + 1} attempts: ${path}`,
      null,
      path,
      true,
    )
  }
}
