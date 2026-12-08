import type { ExampleWallet, LeaderboardEntry, Report } from '../types'
import { isValidAddress, normalizeAddress } from '../lib/format'

/**
 * API base. Empty by default so the app uses same-origin `/api` requests:
 * Vite proxies them in dev, and the backend serves the built app in prod.
 * Set VITE_API_BASE_URL when the API lives on a different origin.
 */
const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export class WalletApiError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WalletApiError'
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
    try {
      const body = (await response.json()) as { error?: unknown }
      if (typeof body.error === 'string' && body.error) {
        message = body.error
      }
    } catch {
      // Keep the status-based fallback when the body is not JSON.
    }
    throw new WalletApiError(message)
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
  return request<Report>(`/api/wallets/${encodeURIComponent(address)}/report`)
}

export function getLeaderboard(): Promise<LeaderboardEntry[]> {
  return request<LeaderboardEntry[]>('/api/leaderboard')
}

export function getExamples(): Promise<ExampleWallet[]> {
  return request<ExampleWallet[]>('/api/examples')
}
