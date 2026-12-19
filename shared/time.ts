/**
 * Colombia (America/Bogota) is UTC-5 all year, without daylight saving time,
 * so local dates and times are converted with a fixed offset and no time-zone library.
 * "day" strings are local dates "YYYY-MM-DD"; "minutes" are minutes since local midnight.
 */

const OFFSET_MS = 5 * 60 * 60 * 1000

const pad = (n: number) => String(n).padStart(2, '0')

/** Local date of an instant. */
export function localDay(at: string | number | Date): string {
  const d = new Date(new Date(at).getTime() - OFFSET_MS)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** Minutes since local midnight of an instant. */
export function localMinutes(at: string | number | Date): number {
  const d = new Date(new Date(at).getTime() - OFFSET_MS)
  return d.getUTCHours() * 60 + d.getUTCMinutes()
}

/** Instant (ISO UTC) of a local day + minutes. */
export function toIso(day: string, minutes: number): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d, 0, minutes) + OFFSET_MS).toISOString()
}

export function toMs(day: string, minutes: number): number {
  return new Date(toIso(day, minutes)).getTime()
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + n))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`
}

export function todayLocal(): string {
  return localDay(Date.now())
}

export function isValidDay(day: unknown): day is string {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false
  const [y, m, d] = day.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d))
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d
}

/** Days between two local dates (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((toMs(b, 0) - toMs(a, 0)) / 86_400_000)
}

/** Monday of the week that contains `day`. */
export function startOfWeek(day: string): string {
  const wd = weekday(day)
  return addDays(day, wd === 0 ? -6 : 1 - wd)
}

export function monthDays(month: string): string[] {
  const [y, m] = month.split('-').map(Number)
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return Array.from({ length: count }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`)
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 + n, 1))
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}`
}

export const minutesToLabel = (min: number) => {
  const h = Math.floor(min / 60)
  const m = min % 60
  const suffix = h < 12 ? 'a. m.' : 'p. m.'
  const h12 = h % 12 === 0 ? 12 : h % 12
  return `${h12}:${pad(m)} ${suffix}`
}

export const minutesToHHMM = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`

export const hhmmToMinutes = (v: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v)
  if (!m) return null
  const h = Number(m[1])
  const mm = Number(m[2])
  if (h > 24 || mm > 59) return null
  return h * 60 + mm
}
