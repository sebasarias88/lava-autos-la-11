/**
 * How a job's money is shared among the washers who did it.
 * Equal split by default; any rounding remainder goes to the first washer, so shares always add up to the total.
 * Each washer earns `share × pct / 100`, rounded to the peso.
 */
export function equalShares(total: number, workerIds: string[]): Record<string, number> {
  const n = workerIds.length
  if (!n) return {}
  const base = Math.floor(total / n)
  const out: Record<string, number> = {}
  workerIds.forEach((id, i) => (out[id] = base + (i === 0 ? total - base * n : 0)))
  return out
}

export const earningFor = (share: number, pct: number) => Math.round((share * pct) / 100)

export const sumValues = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0)
