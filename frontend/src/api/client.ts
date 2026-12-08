import type { ExampleWallet, Leaderboard, LeaderboardEntry, Report, SortKey } from '../types'
import { isValidAddress, normalizeAddress } from '../lib/format'

/**
 * API base. Empty by default so the app uses same-origin `/api` requests:
 * Vite proxies them in dev, and the backend serves the built app in prod.
 * A separately hosted frontend (Vercel, Netlify, a custom domain) falls back
 * to the public backend. Set VITE_API_BASE_URL to override either behaviour.
 */
const PRODUCTION_API = 'https://copyworthy.onrender.com'

function defaultApiBase(): string {
  if (typeof window === 'undefined') return ''
  const { hostname } = window.location
  const local =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  if (local) return ''
  // The backend serves the app itself at this host, so stay same-origin.
  if (hostname === 'copyworthy.onrender.com') return ''
  return PRODUCTION_API
}

const configuredApiBase = import.meta.env.VITE_API_BASE_URL?.trim()
const API_BASE = (
  configuredApiBase ? configuredApiBase : defaultApiBase()
).replace(/\/+$/, '')

export class WalletApiError extends Error {
  readonly code: string | null

  constructor(message: string, code: string | null = null) {
    super(message)
    this.name = 'WalletApiError'
    this.code = code
  }
}

async function request<T>(path: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { Accept: 'application/json' },
    })
  } catch {
    throw new WalletApiError(
      'Could not reach the Copyworthy API. Make sure the backend is running.',
    )
  }

  if (!response.ok) {
    let message = `The request failed (${response.status}).`
    let code: string | null = null
    try {
      const body = (await response.json()) as { error?: unknown; code?: unknown }
      if (typeof body.error === 'string' && body.error) {
        message = body.error
      }
      if (typeof body.code === 'string' && body.code) {
        code = body.code
      }
    } catch {
      // Keep the status-based fallback when the body is not JSON.
    }
    throw new WalletApiError(message, code)
  }

  return (await response.json()) as T
}

export async function getReport(rawAddress: string): Promise<Report> {
  const address = normalizeAddress(rawAddress)
  if (!isValidAddress(address)) {
    throw new WalletApiError(
      'That is not a valid Solana address. Use 32–44 base58 characters.',
    )
  }
  return request<Report>(`/api/report/${encodeURIComponent(address)}`)
}

export async function getLeaderboard(sort: SortKey = 'score'): Promise<LeaderboardEntry[]> {
  const body = await request<Leaderboard>(
    `/api/leaderboard?sort=${encodeURIComponent(sort)}`,
  )
  return body.entries
}

export function getExamples(): Promise<ExampleWallet[]> {
  return request<ExampleWallet[]>('/api/examples')
}
