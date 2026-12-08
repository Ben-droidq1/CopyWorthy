import { describe, expect, it, vi } from 'vitest'
import { config } from '../src/config.ts'
import { MemoryCache } from '../src/lib/cache.ts'
import { VelocityClient, VelocityError } from '../src/velocity/client.ts'

const OK_ACCOUNTS = { success: true, accounts: [{ accountId: 'acc-1', subAccountId: 0 }] }

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function makeClient(fetchImpl: ReturnType<typeof vi.fn>, overrides: Record<string, unknown> = {}) {
  return new VelocityClient({
    baseUrl: 'http://velocity.test',
    fetchImpl: fetchImpl as unknown as typeof fetch,
    retries: 2,
    retryBaseDelayMs: 1,
    ...overrides,
  })
}

describe('Velocity client', () => {
  it('retries a 500 and then succeeds', async () => {
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      return calls === 1 ? jsonResponse({ error: 'boom' }, 500) : jsonResponse(OK_ACCOUNTS)
    })

    const accounts = await makeClient(fetchImpl).getAccounts('wallet-a')

    expect(accounts).toHaveLength(1)
    expect(accounts[0].accountId).toBe('acc-1')
    expect(calls).toBe(2)
  })

  it('retries a 429 and then succeeds', async () => {
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      return calls === 1 ? jsonResponse({ error: 'slow down' }, 429) : jsonResponse(OK_ACCOUNTS)
    })

    const accounts = await makeClient(fetchImpl).getAccounts('wallet-b')

    expect(accounts[0].accountId).toBe('acc-1')
    expect(calls).toBe(2)
  })

  it('does not retry a 400', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'bad request' }, 400))
    const client = makeClient(fetchImpl)

    await expect(client.getAccounts('wallet-c')).rejects.toMatchObject({
      status: 400,
      transient: false,
    })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('treats a success:false body as permanent', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ success: false }))
    const client = makeClient(fetchImpl)

    await expect(client.getAccounts('wallet-d')).rejects.toBeInstanceOf(VelocityError)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
  })

  it('surfaces the last status after retries run out', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ error: 'upstream' }, 502))
    const client = makeClient(fetchImpl)

    await expect(client.getAccounts('wallet-e')).rejects.toMatchObject({ status: 502 })
    expect(fetchImpl).toHaveBeenCalledTimes(3)
  })

  it('falls back to stale cached data and warns when retries fail', async () => {
    let clock = Date.UTC(2026, 11, 8)
    const cache = new MemoryCache(() => clock)
    let calls = 0
    const fetchImpl = vi.fn(async () => {
      calls += 1
      return calls === 1 ? jsonResponse(OK_ACCOUNTS) : jsonResponse({ error: 'down' }, 503)
    })
    const warnings: string[] = []
    const client = new VelocityClient({
      baseUrl: 'http://velocity.test',
      cache,
      fetchImpl: fetchImpl as unknown as typeof fetch,
      retries: 0,
      retryBaseDelayMs: 1,
      now: () => new Date(clock),
      onWarning: (message) => warnings.push(message),
    })

    const first = await client.getAccounts('wallet-f')
    clock += config.cache.accountsTtlMs + 1
    const second = await client.getAccounts('wallet-f')

    expect(second).toEqual(first)
    expect(calls).toBe(2)
    expect(warnings.some((warning) => warning.includes('cached'))).toBe(true)
  })

  it('follows the nextPage cursor for monthly records', async () => {
    const fetchImpl = vi.fn(async (input: string) => {
      const url = String(input)
      if (url.includes('page=cursor-1')) {
        return jsonResponse({
          success: true,
          records: [{ ts: 2, fillRecordId: 'b' }],
          meta: { nextPage: null },
        })
      }
      return jsonResponse({
        success: true,
        records: [{ ts: 1, fillRecordId: 'a' }],
        meta: { nextPage: 'cursor-1' },
      })
    })
    const client = makeClient(fetchImpl, { now: () => new Date(Date.UTC(2026, 11, 8)) })

    const records = await client.getTradesForMonth('acc-1', 2026, 11)

    expect(records.map((record) => record.fillRecordId)).toEqual(['a', 'b'])
    expect(String(fetchImpl.mock.calls[0][0])).toContain('/user/acc-1/trades/2026/11')
    expect(String(fetchImpl.mock.calls[1][0])).toContain('page=cursor-1')
  })

  it('caches the current month for five minutes and closed months forever', async () => {
    const cache = new MemoryCache()
    const setSpy = vi.spyOn(cache, 'set')
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ success: true, records: [], meta: { nextPage: null } }),
    )
    const client = makeClient(fetchImpl, {
      cache,
      now: () => new Date(Date.UTC(2026, 11, 8)),
    })

    await client.getTradesForMonth('acc-1', 2026, 12)
    await client.getTradesForMonth('acc-1', 2026, 11)

    const current = setSpy.mock.calls.find(([key]) => String(key).endsWith('2026-12:page:1'))
    const closed = setSpy.mock.calls.find(([key]) => String(key).endsWith('2026-11:page:1'))

    expect(current?.[2]).toBe(config.cache.currentMonthTtlMs)
    expect(closed?.[2]).toBe(Number.POSITIVE_INFINITY)
  })

  it('never has more than the configured number of requests in flight', async () => {
    let active = 0
    let maxActive = 0
    let total = 0
    const fetchImpl = vi.fn(async () => {
      total += 1
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 10))
      active -= 1
      return jsonResponse(OK_ACCOUNTS)
    })
    const client = makeClient(fetchImpl, { concurrency: 4, retries: 0 })

    await Promise.all(
      Array.from({ length: 8 }, (_, index) => client.getAccounts(`wallet-concurrent-${index}`)),
    )

    expect(total).toBe(8)
    expect(maxActive).toBeLessThanOrEqual(config.velocity.concurrency)
    expect(maxActive).toBeGreaterThan(1)
  })
})
