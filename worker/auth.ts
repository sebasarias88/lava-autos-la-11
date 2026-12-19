import type { SessionUser } from '../shared/types'
import type { Env } from './env'
import { json } from './http'
import { fail, logStmt, now, readBody, str, uid } from './lib'

/*
 * Login for the owner (password, 8+ characters) and the washers (PIN of 4–6 digits).
 * There is no public sign-up: the first visit creates the owner once, and the owner creates the washers.
 * The session lives in an HttpOnly cookie (JavaScript cannot read it) for 60 days, so each phone stays signed in.
 * Secrets are stored as PBKDF2 hashes, never in plain text.
 */

const COOKIE = 'la11_session'
const SESSION_DAYS = 60
const MAX_FAILS = 8
const LOCK_MINUTES = 15

const enc = new TextEncoder()
const hex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('')
const fromHex = (h: string) => new Uint8Array(h.match(/.{2}/g)!.map(b => parseInt(b, 16)))

/** PBKDF2-SHA256 (the strongest key derivation Workers offer natively). Format: iterations$salt$hash. */
export async function hashSecret(secret: string, iterations = 100_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `${iterations}$${hex(salt)}$${await derive(secret, salt, iterations)}`
}

async function derive(secret: string, salt: Uint8Array, iterations: number) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256))
}

async function verifySecret(secret: string, stored: string | null): Promise<boolean> {
  if (!stored) return false
  const [it, salt, hash] = stored.split('$')
  const candidate = await derive(secret, fromHex(salt), Number(it))
  // Constant-time comparison.
  let diff = candidate.length ^ hash.length
  for (let i = 0; i < Math.min(candidate.length, hash.length); i++) diff |= candidate.charCodeAt(i) ^ hash.charCodeAt(i)
  return diff === 0
}

const sha256 = async (text: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)))

function readCookie(request: Request) {
  const raw = request.headers.get('cookie') ?? ''
  return raw
    .split(';')
    .map(p => p.trim().split('='))
    .find(([k]) => k === COOKIE)?.[1]
}

function sessionCookie(value: string, maxAge: number, request: Request) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  // Lax (not Strict) so opening the installed app from a notification keeps the session.
  return `${COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`
}

export const validPassword = (p: unknown): p is string => typeof p === 'string' && p.length >= 8 && p.length <= 200
export const validPin = (p: unknown): p is string => typeof p === 'string' && /^\d{4,6}$/.test(p)
/** "Harry Pérez" → "harry". Letters and digits only. */
export const toUsername = (v: unknown) =>
  typeof v === 'string'
    ? v
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .slice(0, 30)
    : ''

type UserRow = { id: string; name: string; username: string; role: SessionUser['role']; commission_pct: number }
const toSessionUser = (r: UserRow): SessionUser => ({ id: r.id, name: r.name, username: r.username, role: r.role, commissionPct: r.commission_pct })

export async function getUser(request: Request, env: Env): Promise<SessionUser | null> {
  const t = readCookie(request)
  if (!t) return null
  const row = await env.DB.prepare(
    'SELECT u.id, u.name, u.username, u.role, u.commission_pct, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND u.active = 1',
  )
    .bind(await sha256(t))
    .first<UserRow & { expires_at: string }>()
  if (!row || row.expires_at < now()) return null
  return toSessionUser(row)
}

async function startSession(env: Env, request: Request, user: SessionUser) {
  const t = hex(crypto.getRandomValues(new Uint8Array(32)))
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()),
    env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, user_agent) VALUES (?, ?, ?, ?, ?)').bind(
      await sha256(t),
      user.id,
      now(),
      expires,
      (request.headers.get('user-agent') ?? '').slice(0, 200),
    ),
  ])
  return json({ user }, { headers: { 'set-cookie': sessionCookie(t, SESSION_DAYS * 86400, request) } })
}

const ownerExists = async (db: D1Database) => !!(await db.prepare("SELECT 1 FROM users WHERE role = 'owner' LIMIT 1").first())

/** Routes under /api/auth/*. */
export async function authRoute(request: Request, env: Env, path: string): Promise<Response> {
  const db = env.DB

  if (path === 'status' && request.method === 'GET') {
    const user = await getUser(request, env)
    return json({ user, setupNeeded: user ? false : !(await ownerExists(db)) })
  }

  if (path === 'setup' && request.method === 'POST') {
    if (await ownerExists(db)) fail(409, 'La cuenta del dueño ya está creada. Inicia sesión.')
    const b = await readBody<{ name: string; username: string; password: string }>(request)
    const name = str(b.name, 80)
    const username = toUsername(b.username)
    if (!name || username.length < 3 || !validPassword(b.password)) fail(400, 'Revisa los datos: nombre, un usuario de 3 o más letras y una contraseña de 8 o más caracteres.')
    const user: SessionUser = { id: uid(), name: name!, username, role: 'owner', commissionPct: 0 }
    await db.batch([
      db
        .prepare("INSERT INTO users (id, name, username, role, secret_hash, commission_pct, pay_every_days, created_at) VALUES (?, ?, ?, 'owner', ?, 0, 0, ?)")
        .bind(user.id, user.name, user.username, await hashSecret(b.password as string), now()),
      logStmt(db, user, 'setup', 'user', user.id),
    ])
    return startSession(env, request, user)
  }

  if (path === 'login' && request.method === 'POST') {
    const ip = request.headers.get('cf-connecting-ip') ?? 'local'
    const attempt = await db.prepare('SELECT fails, locked_until FROM login_attempts WHERE ip = ?').bind(ip).first<{ fails: number; locked_until: string | null }>()
    if (attempt?.locked_until && attempt.locked_until > now()) fail(429, 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    const b = await readBody<{ username: string; secret: string }>(request)
    const username = toUsername(b.username)
    const row = username ? await db.prepare('SELECT id, name, username, role, commission_pct, secret_hash FROM users WHERE username = ? AND active = 1').bind(username).first<UserRow & { secret_hash: string }>() : null
    const ok = !!row && (await verifySecret(typeof b.secret === 'string' ? b.secret.trim() : '', row.secret_hash))
    if (!ok) {
      const fails = (attempt?.fails ?? 0) + 1
      const lock = fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 6e4).toISOString() : null
      await db
        .prepare('INSERT INTO login_attempts (ip, fails, locked_until) VALUES (?, ?, ?) ON CONFLICT (ip) DO UPDATE SET fails = excluded.fails, locked_until = excluded.locked_until')
        .bind(ip, lock ? 0 : fails, lock)
        .run()
      fail(401, 'Usuario o clave incorrectos')
    }
    await db.prepare('DELETE FROM login_attempts WHERE ip = ?').bind(ip).run()
    return startSession(env, request, toSessionUser(row!))
  }

  if (path === 'logout' && request.method === 'POST') {
    const t = readCookie(request)
    if (t) await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(t)).run()
    return json({ ok: true }, { headers: { 'set-cookie': sessionCookie('', 0, request) } })
  }

  if (path === 'secret' && request.method === 'POST') {
    const user = await getUser(request, env)
    if (!user) fail(401, 'Sesión cerrada')
    const b = await readBody<{ current: string; next: string }>(request)
    const row = await db.prepare('SELECT secret_hash FROM users WHERE id = ?').bind(user!.id).first<{ secret_hash: string }>()
    if (!(await verifySecret(typeof b.current === 'string' ? b.current : '', row?.secret_hash ?? null))) fail(401, 'La clave actual no es correcta')
    if (user!.role === 'owner' ? !validPassword(b.next) : !validPin(b.next)) fail(400, user!.role === 'owner' ? 'La nueva contraseña debe tener 8 o más caracteres' : 'El PIN debe tener de 4 a 6 números')
    // Changing the secret closes every other session (e.g. a lost phone).
    const t = readCookie(request)!
    await db.batch([
      db.prepare('UPDATE users SET secret_hash = ? WHERE id = ?').bind(await hashSecret(b.next as string), user!.id),
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?').bind(user!.id, await sha256(t)),
      logStmt(db, user!, 'change_secret', 'user', user!.id),
    ])
    return json({ ok: true })
  }

  return fail(404, 'Ruta no encontrada')
}

/** Owner resets a washer's PIN (and signs them out everywhere). */
export async function resetPin(db: D1Database, userId: string, pin: string) {
  await db.batch([db.prepare('UPDATE users SET secret_hash = ? WHERE id = ?').bind(await hashSecret(pin), userId), db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId)])
}
