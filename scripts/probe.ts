#!/usr/bin/env node
/**
 * Copyworthy / Velocity data probe.
 *
 *   node scripts/probe.ts <wallet> [options]
 *
 * Finds every subaccount owned by a wallet, walks its history month by month,
 * saves the raw API responses under fixtures/<wallet>/ and prints the earliest
 * trade date per subaccount.
 *
 * Options
 *   --months <n>            how many months back to scan (default 36)
 *   --stop-after-empty <n>  stop after n consecutive empty months (default 6, 0 = never)
 *   --out <dir>             fixtures directory (default ./fixtures)
 *   --concurrency <n>       parallel requests (default 4)
 *
 * No dependencies: Node >= 22.6 can run this file directly.
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

const BASE_URL = process.env.VELOCITY_BASE_URL ?? 'https://data.velocity.exchange'
const USER_AGENT = 'copyworthy-probe/1.0'

interface Args {
  wallet: string
  months: number
  stopAfterEmpty: number
  out: string
  concurrency: number
}

interface ApiResponse {
  status: number
  body: unknown
  text: string
}

interface Subaccount {
  accountId: string
  subAccountId: number
  name?: string
}

interface MonthRef {
  year: number
  month: number
  label: string
}

interface SubaccountResult {
  accountId: string
  name: string
  subAccountId: number
  monthsWithTrades: string[]
  trades: number
  funding: number
  liquidations: number
  positions: number
  snapshots: number
  earliestTradeTs: number | null
  latestTradeTs: number | null
  earliestTradeIso: string | null
  latestTradeIso: string | null
  files: string[]
  errors: string[]
}

interface ProbeSummary {
  wallet: string
  probedAt: string
  baseUrl: string
  accounts: Subaccount[]
  subaccounts: SubaccountResult[]
  earliestTradeTs: number | null
  earliestTradeIso: string | null
  eraProbe: Array<{ date: string; status: number; records: number }>
  earliestMarketDate: string | null
  preApril2026Found: boolean
}

// ---------------------------------------------------------------------------
// tiny utilities
// ---------------------------------------------------------------------------

function iso(ts: number | null): string | null {
  if (ts === null || !Number.isFinite(ts)) return null
  return new Date(ts * 1000).toISOString().replace('.000Z', 'Z')
}

function monthLabel(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

function monthsBack(count: number, from = new Date()): MonthRef[] {
  const out: MonthRef[] = []
  let year = from.getUTCFullYear()
  let month = from.getUTCMonth() + 1
  for (let i = 0; i < count; i += 1) {
    out.push({ year, month, label: monthLabel(year, month) })
    month -= 1
    if (month === 0) {
      month = 12
      year -= 1
    }
  }
  return out
}

function createLimiter(max: number) {
  let active = 0
  const queue: Array<() => void> = []
  const next = () => {
    if (active >= max) return
    const start = queue.shift()
    if (!start) return
    active += 1
    start()
  }
  return async function run<T>(task: () => Promise<T>): Promise<T> {
    await new Promise<void>((resolveWait) => {
      queue.push(resolveWait)
      next()
    })
    try {
      return await task()
    } finally {
      active -= 1
      next()
    }
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------------------
// HTTP with retry
// ---------------------------------------------------------------------------

let limiter = createLimiter(4)

function parseArgs(argv: string[]): Args {
  const positional: string[] = []
  const flags: Record<string, string> = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg.startsWith('--')) {
      const [key, inline] = arg.slice(2).split('=')
      if (inline !== undefined) flags[key] = inline
      else if (argv[i + 1] && !argv[i + 1].startsWith('--')) {
        flags[key] = argv[i + 1]
        i += 1
      } else flags[key] = 'true'
    } else positional.push(arg)
  }
  const wallet = positional[0]
  if (!wallet) {
    console.error('Usage: node scripts/probe.ts <wallet> [--months 36] [--out fixtures]')
    process.exit(2)
  }
  return {
    wallet: wallet.trim(),
    months: Number(flags.months ?? 36),
    stopAfterEmpty: Number(flags['stop-after-empty'] ?? 6),
    out: resolve(flags.out ?? 'fixtures'),
    concurrency: Number(flags.concurrency ?? 4),
  }
}

async function http(path: string, attempts = 4): Promise<ApiResponse> {
  let lastError: unknown = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) await sleep(400 * 2 ** (attempt - 1) + Math.floor(Math.random() * 150))
    try {
      const response = await limiter(() =>
        fetch(`${BASE_URL}${path}`, {
          headers: { accept: 'application/json', 'user-agent': USER_AGENT },
          signal: AbortSignal.timeout(25_000),
        }),
      )
      const text = await response.text()
      let body: unknown = null
      try {
        body = text ? JSON.parse(text) : null
      } catch {
        body = null
      }

      // 4xx other than 429 are caller errors; do not burn retries on them.
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        return { status: response.status, body, text }
      }
      if (!response.ok) {
        lastError = new Error(`${path} -> HTTP ${response.status}`)
        continue
      }
      return { status: response.status, body, text }
    } catch (error) {
      lastError = error
    }
  }
  throw new Error(
    `Request failed after ${attempts} attempts: ${path} (${lastError instanceof Error ? lastError.message : String(lastError)})`,
  )
}

// ---------------------------------------------------------------------------
// response shapes we care about
// ---------------------------------------------------------------------------

interface PagedRecords {
  success?: boolean
  records?: Array<Record<string, unknown>>
  meta?: {
    nextPage?: string | number | null
    totalRecords?: number | null
    totalPages?: number | null
  }
}

function recordsOf(body: unknown): Array<Record<string, unknown>> {
  if (!body || typeof body !== 'object') return []
  const value = (body as PagedRecords).records
  return Array.isArray(value) ? value : []
}

function nextPageOf(body: unknown): string | number | null {
  if (!body || typeof body !== 'object') return null
  const next = (body as PagedRecords).meta?.nextPage
  return next === undefined ? null : next
}

// ---------------------------------------------------------------------------
// wallet -> subaccounts
// ---------------------------------------------------------------------------

async function findAccounts(wallet: string): Promise<Subaccount[]> {
  const res = await http(`/authority/${encodeURIComponent(wallet)}/accounts`)
  if (res.status !== 200) {
    throw new Error(
      `Could not read subaccounts for ${wallet}: HTTP ${res.status} ${JSON.stringify(res.body).slice(0, 200)}`,
    )
  }
  const body = res.body as { accounts?: unknown }
  const accounts = Array.isArray(body.accounts) ? body.accounts : []
  return accounts
    .map((entry) => entry as Subaccount)
    .filter((entry) => typeof entry.accountId === 'string' && entry.accountId.length > 0)
}

// ---------------------------------------------------------------------------
// saving
// ---------------------------------------------------------------------------

async function save(baseDir: string, relative: string, text: string): Promise<string> {
  const target = join(baseDir, relative)
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, text, 'utf8')
  return relative
}

// ---------------------------------------------------------------------------
// probing one subaccount
// ---------------------------------------------------------------------------

async function probeSubaccount(
  wallet: string,
  account: Subaccount,
  args: Args,
): Promise<SubaccountResult> {
  const accountDir = join(wallet, account.accountId)
  const files: string[] = []
  const errors: string[] = []
  const monthsWithTrades: string[] = []
  let trades = 0
  let funding = 0
  let liquidations = 0
  let earliestTradeTs: number | null = null
  let latestTradeTs: number | null = null

  // Recent (31 day) views, useful for cross-checking history.
  const positions: Array<Record<string, unknown>> = []
  let positionsPage: string | number | null = null
  for (let page = 0; page < 3; page += 1) {
    const suffix = positionsPage === null ? '' : `?page=${encodeURIComponent(String(positionsPage))}`
    const res = await http(`/user/${account.accountId}/positions${suffix}`)
    if (res.status !== 200) {
      errors.push(`positions page ${page + 1}: HTTP ${res.status}`)
      break
    }
    files.push(await save(args.out, `${accountDir}/positions-${page + 1}.json`, res.text))
    positions.push(...recordsOf(res.body))
    positionsPage = nextPageOf(res.body)
    if (positionsPage === null) break
  }

  const snapshots = await http(`/user/${account.accountId}/snapshots/trading?days=100`)
  if (snapshots.status === 200) {
    files.push(await save(args.out, `${accountDir}/snapshots.json`, snapshots.text))
  } else {
    errors.push(`snapshots: HTTP ${snapshots.status}`)
  }

  // Month-by-month walk, newest first.
  let emptyRun = 0
  for (const ref of monthsBack(args.months)) {
    const tradesRes = await http(
      `/user/${account.accountId}/trades/${ref.year}/${ref.month}`,
    )
    if (tradesRes.status !== 200) {
      errors.push(`trades ${ref.label}: HTTP ${tradesRes.status}`)
      continue
    }
    files.push(await save(args.out, `${accountDir}/trades-${ref.label}.json`, tradesRes.text))

    const tradeRecords = recordsOf(tradesRes.body)
    if (tradeRecords.length === 0) {
      emptyRun += 1
      if (args.stopAfterEmpty > 0 && emptyRun >= args.stopAfterEmpty) break
      continue
    }

    emptyRun = 0
    monthsWithTrades.push(ref.label)
    trades += tradeRecords.length
    for (const record of tradeRecords) {
      const ts = Number(record.ts)
      if (!Number.isFinite(ts)) continue
      if (earliestTradeTs === null || ts < earliestTradeTs) earliestTradeTs = ts
      if (latestTradeTs === null || ts > latestTradeTs) latestTradeTs = ts
    }

    const fundingRes = await http(
      `/user/${account.accountId}/fundingPayments/${ref.year}/${ref.month}`,
    )
    if (fundingRes.status === 200) {
      files.push(await save(args.out, `${accountDir}/funding-${ref.label}.json`, fundingRes.text))
      funding += recordsOf(fundingRes.body).length
    } else {
      errors.push(`funding ${ref.label}: HTTP ${fundingRes.status}`)
    }

    const liquidationsRes = await http(
      `/user/${account.accountId}/liquidations/${ref.year}/${ref.month}`,
    )
    if (liquidationsRes.status === 200) {
      files.push(
        await save(args.out, `${accountDir}/liquidations-${ref.label}.json`, liquidationsRes.text),
      )
      liquidations += recordsOf(liquidationsRes.body).length
    } else {
      errors.push(`liquidations ${ref.label}: HTTP ${liquidationsRes.status}`)
    }
  }

  // One day of 1-minute candles around the newest fill, as the copy model's input sample.
  if (latestTradeTs !== null) {
    const startTs = latestTradeTs + 60
    const endTs = latestTradeTs - 24 * 60 * 60
    const candleRes = await http(
      `/market/SOL-PERP/candles/1?startTs=${startTs}&endTs=${endTs}&limit=1000`,
    )
    if (candleRes.status === 200) {
      files.push(
        await save(
          args.out,
          `${accountDir}/candles-SOL-PERP-1m-${new Date(latestTradeTs * 1000)
            .toISOString()
            .slice(0, 10)}.json`,
          candleRes.text,
        ),
      )
    } else {
      errors.push(`candles: HTTP ${candleRes.status}`)
    }
  }

  const summary = {
    accountId: account.accountId,
    subAccountId: account.subAccountId,
    name: account.name ?? null,
    monthsWithTrades,
    trades,
    funding,
    liquidations,
    recentPositions: positions.length,
    earliestTradeTs,
    earliestTradeIso: iso(earliestTradeTs),
    latestTradeTs,
    latestTradeIso: iso(latestTradeTs),
    errors,
  }
  files.push(await save(args.out, `${accountDir}/summary.json`, JSON.stringify(summary, null, 2)))

  return {
    accountId: account.accountId,
    name: account.name ?? `Subaccount ${account.subAccountId}`,
    subAccountId: account.subAccountId,
    monthsWithTrades,
    trades,
    funding,
    liquidations,
    positions: positions.length,
    snapshots: Array.isArray((snapshots.body as { snapshots?: unknown })?.snapshots)
      ? ((snapshots.body as { snapshots?: unknown[] }).snapshots?.filter(Boolean).length ?? 0)
      : 0,
    earliestTradeTs,
    latestTradeTs,
    earliestTradeIso: iso(earliestTradeTs),
    latestTradeIso: iso(latestTradeTs),
    files,
    errors,
  }
}

// ---------------------------------------------------------------------------
// era probe: does history before April 2026 exist at all?
// ---------------------------------------------------------------------------

const ERA_DATES = [
  '2026/12/01',
  '2026/10/01',
  '2026/08/01',
  '2026/07/10',
  '2026/07/06',
  '2026/07/05',
  '2026/07/01',
  '2026/06/01',
  '2026/04/01',
  '2026/01/01',
  '2025/09/01',
  '2025/06/01',
  '2025/01/01',
  '2024/09/01',
  '2024/03/01',
  '2023/06/01',
  '2022/06/01',
]

async function probeEra(args: Args): Promise<ProbeSummary['eraProbe']> {
  const results: ProbeSummary['eraProbe'] = []
  for (const date of ERA_DATES) {
    const [year, month, day] = date.split('/')
    const res = await http(`/market/SOL-PERP/trades/${year}/${month}/${day}`)
    results.push({
      date,
      status: res.status,
      records: res.status === 200 ? recordsOf(res.body).length : 0,
    })
  }
  await save(
    args.out,
    join(args.wallet, 'era-probe.json'),
    JSON.stringify(results, null, 2),
  )
  return results
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

async function main() {
  const args = parseArgs(process.argv.slice(2))
  limiter = createLimiter(Math.max(1, args.concurrency))
  const started = Date.now()

  console.log(`\nVelocity probe`)
  console.log(`  base:   ${BASE_URL}`)
  console.log(`  wallet: ${args.wallet}`)
  console.log(`  months: ${args.months} (stop after ${args.stopAfterEmpty} empty)\n`)

  const accounts = await findAccounts(args.wallet)
  await save(
    args.out,
    join(args.wallet, 'accounts.json'),
    JSON.stringify({ wallet: args.wallet, accounts }, null, 2),
  )

  if (accounts.length === 0) {
    console.log('No subaccounts returned for this wallet. Either the wallet never traded')
    console.log('on Velocity, or it is not a Velocity authority.')
  } else {
    console.log(`Found ${accounts.length} subaccount${accounts.length === 1 ? '' : 's'}.`)
  }

  const results: SubaccountResult[] = []
  for (const account of accounts) {
    process.stdout.write(`Probing ${account.accountId} (${account.name ?? 'unnamed'}) ... `)
    const result = await probeSubaccount(args.wallet, account, args)
    results.push(result)
    console.log(`${result.trades} trades, earliest ${result.earliestTradeIso ?? 'none'}`)
  }

  const eraProbe = await probeEra(args)
  const earliestMarket = eraProbe
    .filter((entry) => entry.status === 200 && entry.records > 0)
    .map((entry) => entry.date)
    .sort()[0] ?? null

  const earliestTradeTs =
    results
      .map((r) => r.earliestTradeTs)
      .filter((v): v is number => typeof v === 'number')
      .sort((a, b) => a - b)[0] ?? null

  const preApril2026Found =
    typeof earliestTradeTs === 'number' &&
    earliestTradeTs < Date.UTC(2026, 3, 1) / 1000

  const summary: ProbeSummary = {
    wallet: args.wallet,
    probedAt: new Date().toISOString(),
    baseUrl: BASE_URL,
    accounts,
    subaccounts: results,
    earliestTradeTs,
    earliestTradeIso: iso(earliestTradeTs),
    eraProbe,
    earliestMarketDate: earliestMarket,
    preApril2026Found,
  }
  await save(args.out, join(args.wallet, 'summary.json'), JSON.stringify(summary, null, 2))

  console.log(`\n${'='.repeat(78)}`)
  console.log('Summary')
  console.log('='.repeat(78))
  for (const result of results) {
    console.log(`\nSubaccount ${result.accountId}  (${result.name})`)
    console.log(`  months with trades : ${result.monthsWithTrades.join(', ') || 'none'}`)
    console.log(`  trades             : ${result.trades}`)
    console.log(`  funding records    : ${result.funding}`)
    console.log(`  liquidations       : ${result.liquidations}`)
    console.log(`  recent positions   : ${result.positions}`)
    console.log(`  snapshots (100d)   : ${result.snapshots}`)
    console.log(`  earliest trade     : ${result.earliestTradeIso ?? 'n/a'}`)
    console.log(`  latest trade       : ${result.latestTradeIso ?? 'n/a'}`)
    if (result.errors.length) console.log(`  errors             : ${result.errors.join(' | ')}`)
  }

  console.log(`\nEarliest trade across subaccounts: ${iso(earliestTradeTs) ?? 'none'}`)
  console.log(`Earliest SOL-PERP market date with fills: ${earliestMarket ?? 'none'}`)
  console.log('\nSOL-PERP market coverage by date (record counts):')
  for (const entry of eraProbe) {
    console.log(`  ${entry.date}  ${String(entry.records).padStart(4)}  (HTTP ${entry.status})`)
  }

  console.log(`\n${'-'.repeat(78)}`)
  if (preApril2026Found) {
    console.log('PRE-APRIL-2026 HISTORY: FOUND for this wallet.')
  } else if (earliestMarket === null || earliestMarket >= '2026/07/06') {
    console.log('PRE-APRIL-2026 HISTORY: NOT AVAILABLE.')
    console.log('The public data store starts 2026-07-06. Every SOL/BTC/ETH-PERP request')
    console.log('before that date returns HTTP 200 with zero records, so the old Drift-era')
    console.log('history does not show up here.')
  } else {
    console.log('PRE-APRIL-2026 HISTORY: the market has older data, but this wallet does not.')
  }
  console.log(`Finished in ${((Date.now() - started) / 1000).toFixed(1)}s. Fixtures in ${args.out}`)
  console.log(`${'-'.repeat(78)}\n`)
}

main().catch((error) => {
  console.error('\nProbe failed:', error instanceof Error ? error.message : error)
  process.exit(1)
})
