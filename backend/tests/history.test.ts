import { describe, expect, it } from 'vitest'
import { config } from '../src/config.ts'
import type { VelocityClient } from '../src/velocity/client.ts'
import { fetchWalletHistory } from '../src/velocity/history.ts'
import type {
  FillRecord,
  FundingRecord,
  LiquidationRecord,
  SnapshotRecord,
} from '../src/velocity/types.ts'
import { makeFill, makeFunding, makeSnapshot } from './support.ts'

interface MonthData {
  fills?: FillRecord[]
  funding?: FundingRecord[]
  liquidations?: LiquidationRecord[]
}

interface StubOptions {
  accounts?: Array<{ accountId: string; subAccountId?: number }>
  months?: Record<string, MonthData>
  snapshots?: SnapshotRecord[]
  failSnapshots?: boolean
  failPositions?: boolean
  calls?: string[]
}

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

function stubClient(options: StubOptions = {}): VelocityClient {
  const accounts = options.accounts ?? [{ accountId: 'acc-1', subAccountId: 0 }]
  const months = options.months ?? {}

  return {
    async getAccounts() {
      return accounts.map((account) => ({
        accountId: account.accountId,
        subAccountId: account.subAccountId ?? 0,
        name: null,
      }))
    },
    async getSnapshots() {
      if (options.failSnapshots) throw new Error('snapshots down')
      return options.snapshots ?? []
    },
    async getPositions() {
      if (options.failPositions) throw new Error('positions down')
      return []
    },
    async getTradesForMonth(_accountId: string, year: number, month: number) {
      const key = monthKey(year, month)
      options.calls?.push(`trades:${key}`)
      return months[key]?.fills ?? []
    },
    async getFundingForMonth(_accountId: string, year: number, month: number) {
      const key = monthKey(year, month)
      options.calls?.push(`funding:${key}`)
      return months[key]?.funding ?? []
    },
    async getLiquidationsForMonth(_accountId: string, year: number, month: number) {
      const key = monthKey(year, month)
      options.calls?.push(`liquidations:${key}`)
      return months[key]?.liquidations ?? []
    },
  } as unknown as VelocityClient
}

const NOW = new Date(Date.UTC(2026, 11, 8))

function fill(ts: number, overrides: { fillRecordId?: string } = {}): FillRecord {
  const record = makeFill({
    accountId: 'acc-1',
    ts,
    side: 'long',
    qty: 1,
    price: 100,
  })
  return overrides.fillRecordId ? { ...record, fillRecordId: overrides.fillRecordId } : record
}

describe('history walker', () => {
  it('stops after six consecutive months without fills', async () => {
    const client = stubClient({
      months: {
        '2026-12': { fills: [fill(1_798_000_000), fill(1_798_000_060)] },
        '2026-11': { fills: [fill(1_797_000_000)] },
      },
    })

    const history = await fetchWalletHistory(client, 'wallet-1', { now: NOW })

    expect(history.monthsScanned).toEqual([
      '2026-12',
      '2026-11',
      '2026-10',
      '2026-09',
      '2026-08',
      '2026-07',
      '2026-06',
      '2026-05',
    ])
    expect(history.accounts[0].monthsWithTrades).toEqual(['2026-12', '2026-11'])
    expect(history.accounts[0].fills).toHaveLength(3)
  })

  it('only fetches funding and liquidations for months that have fills', async () => {
    const calls: string[] = []
    const client = stubClient({
      calls,
      months: {
        '2026-12': { fills: [fill(1_798_000_000)] },
        '2026-11': { fills: [fill(1_797_000_000)] },
      },
    })

    await fetchWalletHistory(client, 'wallet-2', { now: NOW })

    const fundingCalls = calls.filter((call) => call.startsWith('funding:')).sort()
    const liquidationCalls = calls.filter((call) => call.startsWith('liquidations:')).sort()
    expect(fundingCalls).toEqual(['funding:2026-11', 'funding:2026-12'])
    expect(liquidationCalls).toEqual(['liquidations:2026-11', 'liquidations:2026-12'])
  })

  it('deduplicates and orders fills and funding records', async () => {
    const later = fill(1_798_000_600, { fillRecordId: 'later' })
    const earlier = fill(1_798_000_000, { fillRecordId: 'earlier' })
    const funding = makeFunding({ accountId: 'acc-1', ts: 1_798_000_300, payment: 1 })

    const client = stubClient({
      months: {
        '2026-12': {
          fills: [later, earlier, later],
          funding: [funding, funding],
          liquidations: [],
        },
      },
    })

    const history = await fetchWalletHistory(client, 'wallet-3', { now: NOW })

    expect(history.accounts[0].fills.map((record) => record.fillRecordId)).toEqual([
      'earlier',
      'later',
    ])
    expect(history.accounts[0].funding).toHaveLength(1)
  })

  it('keeps the latest 2,000 fills and warns when older ones are dropped', async () => {
    const base = 1_798_000_000
    const fills = Array.from({ length: 2_005 }, (_, index) => fill(base + index * 60))
    const client = stubClient({ months: { '2026-12': { fills } } })

    const history = await fetchWalletHistory(client, 'wallet-4', { now: NOW })
    const kept = history.accounts[0].fills

    expect(kept).toHaveLength(config.history.maxFills)
    expect(kept[0].ts).toBe(base + 5 * 60)
    expect(kept.at(-1)!.ts).toBe(base + 2_004 * 60)
    expect(history.warnings.some((warning) => warning.includes('2000'))).toBe(true)
  })

  it('warns instead of failing when snapshots or recent positions are unavailable', async () => {
    const client = stubClient({
      failSnapshots: true,
      failPositions: true,
      months: { '2026-12': { fills: [fill(1_798_000_000)] } },
    })

    const history = await fetchWalletHistory(client, 'wallet-5', { now: NOW })

    expect(history.accounts[0].snapshots).toHaveLength(0)
    expect(history.accounts[0].positions).toHaveLength(0)
    expect(history.warnings).toHaveLength(2)
    expect(history.warnings.some((warning) => warning.includes('No equity snapshots'))).toBe(true)
    expect(history.warnings.some((warning) => warning.includes('Recent positions unavailable'))).toBe(
      true,
    )
  })

  it('walks every subaccount under the wallet', async () => {
    const client = stubClient({
      accounts: [
        { accountId: 'acc-1', subAccountId: 0 },
        { accountId: 'acc-2', subAccountId: 1 },
      ],
      months: {
        '2026-12': { fills: [fill(1_798_000_000)] },
      },
      snapshots: [makeSnapshot(1_797_000_000, 10_000)],
    })

    const history = await fetchWalletHistory(client, 'wallet-6', { now: NOW })

    expect(history.accounts).toHaveLength(2)
    expect(history.accounts.map((account) => account.accountId)).toEqual(['acc-1', 'acc-2'])
  })
})
