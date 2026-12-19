import type { SessionUser } from '../shared/types'

export const uid = () => crypto.randomUUID()
export const now = () => new Date().toISOString()

/** Error with an HTTP status and a message that is safe to show to the user. */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

export const fail = (status: number, message: string): never => {
  throw new HttpError(status, message)
}

export async function readBody<T>(request: Request): Promise<Partial<T>> {
  const text = await request.text()
  if (text.length > 200_000) fail(413, 'Solicitud demasiado grande')
  try {
    return (text ? JSON.parse(text) : {}) as Partial<T>
  } catch {
    return fail(400, 'Datos no válidos')
  }
}

export const str = (v: unknown, max = 500): string | null => {
  if (typeof v !== 'string') return null
  const t = v.trim()
  return t ? t.slice(0, max) : null
}

export const int = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null)
export const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** Pesos between 0 and 100 million. */
export const money = (v: unknown): number | null => {
  const n = int(v)
  return n != null && n >= 0 && n <= 100_000_000 ? n : null
}

export const ownerOnly = (user: SessionUser) => {
  if (user.role !== 'owner') fail(403, 'Solo el dueño puede hacer esto')
}

/** Writes one line in the activity log (who did what). */
export function logStmt(db: D1Database, user: SessionUser | null, action: string, entity: string, entityId: string | null, detail?: unknown) {
  return db
    .prepare('INSERT INTO activity (id, user_id, action, entity, entity_id, detail, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(uid(), user?.id ?? null, action, entity, entityId, detail == null ? null : typeof detail === 'string' ? detail : JSON.stringify(detail), now())
}

export type Row = Record<string, unknown>

export interface Ctx {
  request: Request
  env: Env
  user: SessionUser
  params: string[]
  url: URL
  ctx: ExecutionContext
}

import type { Env } from './env'

type Handler = (c: Ctx) => Promise<Response>

/** Tiny router: "jobs/:id/status" patterns, matched in order. */
export class Router {
  private routes: { method: string; parts: string[]; handler: Handler }[] = []
  on(method: string, pattern: string, handler: Handler) {
    this.routes.push({ method, parts: pattern.split('/'), handler })
    return this
  }
  match(method: string, path: string): { handler: Handler; params: string[] } | null {
    const segs = path.split('/').filter(Boolean)
    for (const r of this.routes) {
      if (r.method !== method || r.parts.length !== segs.length) continue
      const params: string[] = []
      let ok = true
      for (let i = 0; i < segs.length; i++) {
        if (r.parts[i].startsWith(':')) params.push(decodeURIComponent(segs[i]))
        else if (r.parts[i] !== segs[i]) {
          ok = false
          break
        }
      }
      if (ok) return { handler: r.handler, params }
    }
    return null
  }
}
