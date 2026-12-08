import { isSolanaAddress, normalizeSolanaAddress } from './solana'

const usd = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
})

const usdPrecise = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
})

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function shortAddress(address: string, lead = 6, tail = 4): string {
  if (!address) return ''
  if (address.length <= lead + tail + 1) return address
  return `${address.slice(0, lead)}…${address.slice(-tail)}`
}

export function formatUsd(value: number, precise = false): string {
  return (precise ? usdPrecise : usd).format(value)
}

export function formatSignedUsd(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${usd.format(Math.abs(value))}`
}

export function formatPct(value: number, signed = false): string {
  const sign = signed ? (value > 0 ? '+' : value < 0 ? '−' : '') : ''
  return `${sign}${Math.abs(value).toFixed(1)}%`
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value))
}

export function formatCompactUsd(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1_000_000) {
    return `${value < 0 ? '−' : ''}$${(abs / 1_000_000).toFixed(1)}M`
  }
  if (abs >= 1_000) {
    return `${value < 0 ? '−' : ''}$${(abs / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}k`
  }
  return `${value < 0 ? '−' : ''}$${abs.toFixed(0)}`
}

export function formatPrice(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 1000) {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }
  if (abs >= 1) {
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(value)
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 4,
    maximumFractionDigits: 8,
  }).format(value)
}

export function formatHold(hours: number): string {
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`
  if (hours < 24) {
    return `${hours >= 10 || Number.isInteger(hours) ? Math.round(hours) : hours.toFixed(1)}h`
  }
  const days = hours / 24
  return `${days >= 10 ? Math.round(days) : days.toFixed(1)}d`
}

export function timeAgo(iso: string): string {
  const then = new Date(iso).getTime()
  const diff = Math.max(0, Date.now() - then)
  const minutes = Math.floor(diff / 60_000)
  if (minutes < 60) return `${Math.max(1, minutes)}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days}d ago`
  const months = Math.floor(days / 30)
  return `${months}mo ago`
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(iso))
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(iso))
}

export function normalizeAddress(raw: string): string {
  return normalizeSolanaAddress(raw)
}

export function isValidAddress(raw: string): boolean {
  return isSolanaAddress(raw)
}
