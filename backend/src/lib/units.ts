/**
 * Number parsing.
 *
 * Velocity returns every monetary value as a decimal string that is already in
 * human units (`"10.000000000"` SOL, `"608.860632"` USD). There is exactly one
 * place where a string becomes a number, and it does not scale anything. If a
 * future endpoint turns out to be raw, the scale factor belongs here.
 */

export function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed === '') return fallback
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : fallback
  }
  return fallback
}

/** Empty strings and nulls stay null instead of becoming zero. */
export function optionalNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null
  if (typeof value === 'string' && value.trim() === '') return null
  const parsed = toNumber(value, Number.NaN)
  return Number.isFinite(parsed) ? parsed : null
}

export function bpsToRate(bps: number): number {
  return bps / 10_000
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function mean(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((total, value) => total + value, 0) / values.length
}

export function round(value: number, digits = 6): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
