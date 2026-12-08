export const SECONDS_PER_DAY = 86_400

export interface MonthRef {
  year: number
  /** 1..12 */
  month: number
  /** `YYYY-MM` */
  label: string
}

export function toIso(ts: number): string {
  return new Date(ts * 1000).toISOString()
}

/** `YYYY-MM` for a unix-seconds timestamp. */
export function monthOf(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 7)
}

/** `YYYY-MM-DD` for a unix-seconds timestamp. */
export function dayOf(ts: number): string {
  return new Date(ts * 1000).toISOString().slice(0, 10)
}

export function monthLabel(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function isCurrentMonth(year: number, month: number, now = new Date()): boolean {
  return year === now.getUTCFullYear() && month === now.getUTCMonth() + 1
}

/** Newest month first, `count` entries, starting at the current UTC month. */
export function monthsBack(count: number, now = new Date()): MonthRef[] {
  const out: MonthRef[] = []
  let year = now.getUTCFullYear()
  let month = now.getUTCMonth() + 1
  for (let index = 0; index < count; index += 1) {
    out.push({ year, month, label: monthLabel(year, month) })
    month -= 1
    if (month === 0) {
      month = 12
      year -= 1
    }
  }
  return out
}

export function daysBetween(startTs: number, endTs: number): number {
  return Math.abs(endTs - startTs) / SECONDS_PER_DAY
}

export function midnightUtc(ts: number): number {
  return Math.floor(ts / SECONDS_PER_DAY) * SECONDS_PER_DAY
}

export function shortLabel(address: string, edge = 4): string {
  if (address.length <= edge * 2 + 1) return address
  return `${address.slice(0, edge)}…${address.slice(-edge)}`
}
