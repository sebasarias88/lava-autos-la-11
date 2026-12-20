import { formatMoney } from '../shared/format'
import { addDays, todayLocal } from '../shared/time'
import type { NotificationSettings, SessionUser } from '../shared/types'
import { loadSettings } from './data'
import type { Env } from './env'
import { json } from './http'
import { deleteMedia } from './media'
import { balances } from './money'
import { fail, now, readBody, str, uid } from './lib'
import { buildPushRequest } from './webpush'

/*
 * Web Push to the installed app (free, no third-party service).
 * The owner gets business alerts; each washer can get their own (e.g. "te pagaron").
 * On iPhone it works when the app is added to the home screen (iOS 16.4+); on Android, in Chrome.
 */

export interface PushMessage {
  title: string
  body: string
  url?: string
  tag?: string
}

export const pushConfigured = (env: Env) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY)

/** Sends to every device of the given users ("owner" = every owner). Dead subscriptions are removed. */
export async function sendPush(env: Env, to: 'owner' | string[], msg: PushMessage, kind?: keyof NotificationSettings): Promise<number> {
  if (!pushConfigured(env)) return 0
  if (kind) {
    const settings = await loadSettings(env.DB)
    if (!settings.notifications[kind]) return 0
  }
  const subs =
    to === 'owner'
      ? await env.DB.prepare("SELECT p.id, p.endpoint, p.p256dh, p.auth FROM push_subscriptions p JOIN users u ON u.id = p.user_id WHERE u.role = 'owner' AND u.active = 1").all<Sub>()
      : to.length
        ? await env.DB.prepare(`SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id IN (${to.map(() => '?').join(',')})`)
            .bind(...to)
            .all<Sub>()
        : { results: [] as Sub[] }
  if (!subs.results.length) return 0
  const privateJWK = JSON.parse(env.VAPID_PRIVATE_KEY!) as JsonWebKey
  let sent = 0
  await Promise.all(
    subs.results.map(async sub => {
      try {
        const req = await buildPushRequest({
          privateJwk: privateJWK,
          subscription: sub,
          payload: { title: msg.title, body: msg.body, url: msg.url ?? '/', tag: msg.tag ?? null },
          subject: 'mailto:avisos@lavaautosla11.app',
          ttl: 6 * 3600,
          urgency: 'high',
        })
        const res = await fetch(req.endpoint, { method: 'POST', headers: req.headers, body: req.body })
        if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(sub.id).run()
        else if (res.ok) sent++
        else console.warn('Push rejected', res.status, await res.text().catch(() => ''))
      } catch (e) {
        console.error('Push failed', e)
      }
    }),
  )
  return sent
}

type Sub = { id: string; endpoint: string; p256dh: string; auth: string }

// ---------------------------------------------------------------- routes (any signed-in user, own devices)

export async function pushRoute(request: Request, env: Env, user: SessionUser, path: string): Promise<Response> {
  if (path === 'key' && request.method === 'GET') return json({ publicKey: env.VAPID_PUBLIC_KEY || null, configured: pushConfigured(env) })

  if (path === 'subscribe' && request.method === 'POST') {
    const b = await readBody<{ endpoint: string; keys: { p256dh: string; auth: string }; device: string }>(request)
    const endpoint = str(b.endpoint, 1000)
    if (!endpoint || !/^https:\/\//.test(endpoint) || !b.keys?.p256dh || !b.keys?.auth) fail(400, 'Suscripción no válida')
    await env.DB.prepare(
      'INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, device = excluded.device',
    )
      .bind(uid(), user.id, endpoint, String(b.keys!.p256dh).slice(0, 200), String(b.keys!.auth).slice(0, 100), str(b.device, 120), now())
      .run()
    return json({ ok: true })
  }

  if (path === 'unsubscribe' && request.method === 'POST') {
    const b = await readBody<{ endpoint: string }>(request)
    await env.DB.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').bind(String(b.endpoint ?? ''), user.id).run()
    return json({ ok: true })
  }

  if (path === 'test' && request.method === 'POST') {
    if (!pushConfigured(env)) fail(503, 'Las notificaciones aún no están configuradas en el servidor (falta correr pnpm setup:push).')
    const sent = await sendPush(env, [user.id], { title: 'Lava Autos La 11 🚿', body: '¡Listo! Así te van a llegar los avisos.', tag: 'test' })
    if (!sent) fail(400, 'Este celular no tiene las notificaciones activas, o el aviso no se pudo entregar.')
    return json({ sent })
  }

  return fail(404, 'Ruta no encontrada')
}

// ---------------------------------------------------------------- scheduled (cron, UTC)

/**
 * "0 12 * * *" = 7 a. m. Colombia: low stock + washers to pay today.
 * "0 0 * * *"  = 7 p. m. Colombia: summary of the day for the owner.
 * "0 8 * * *"  = 3 a. m. Colombia: deletes vehicle photos older than the retention period (unless protected).
 */
export async function scheduled(env: Env, cron: string) {
  const db = env.DB
  const day = todayLocal()
  if (cron === '0 12 * * *') {
    const low = (await db.prepare('SELECT name FROM supplies WHERE active = 1 AND min_stock > 0 AND stock <= min_stock ORDER BY name').all<{ name: string }>()).results.map(r => r.name)
    if (low.length) await sendPush(env, 'owner', { title: 'Se están acabando productos', body: `${low.slice(0, 4).join(', ')}${low.length > 4 ? '…' : ''}. Revisa el inventario.`, url: '/mas/inventario', tag: 'stock' }, 'lowStock')
    // Yesterday's balances: whose payday is today.
    const due = (await balances(db)).filter(b => b.due && b.balance > 0)
    if (due.length)
      await sendPush(
        env,
        'owner',
        { title: 'Hoy toca pagar', body: due.map(b => `${b.user.name}: ${formatMoney(b.balance)}`).join(' · '), url: '/pagos', tag: 'payday' },
        'payday',
      )
  }
  if (cron === '0 0 * * *') {
    const row = await db
      .prepare(
        "SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS income, COALESCE(SUM(CASE WHEN paid = 0 THEN total ELSE 0 END), 0) AS pending FROM jobs WHERE day = ? AND status != 'cancelled'",
      )
      .bind(day)
      .first<{ n: number; income: number; pending: number }>()
    const cost = await db
      .prepare("SELECT COALESCE(SUM(jw.earning), 0) AS c FROM job_workers jw JOIN jobs j ON j.id = jw.job_id WHERE j.day = ? AND j.status != 'cancelled'")
      .bind(day)
      .first<{ c: number }>()
    if (row && row.n)
      await sendPush(
        env,
        'owner',
        {
          title: `Hoy: ${row.n} ${row.n === 1 ? 'vehículo' : 'vehículos'} · ${formatMoney(row.income)}`,
          body: `Tu ganancia: ${formatMoney(row.income - (cost?.c ?? 0))}.${row.pending ? ` Falta cobrar ${formatMoney(row.pending)}.` : ''} Toca para ver el cierre.`,
          url: '/',
          tag: 'summary',
        },
        'daySummary',
      )
  }
  if (cron === '0 8 * * *') {
    const settings = await loadSettings(db)
    if (settings.photoRetentionDays > 0) {
      const cut = new Date(Date.now() - settings.photoRetentionDays * 864e5).toISOString()
      const { results } = await db.prepare('SELECT id, media_key FROM job_photos WHERE keep = 0 AND created_at < ? LIMIT 200').bind(cut).all<{ id: string; media_key: string }>()
      for (const p of results) {
        await deleteMedia(env, p.media_key)
        await db.prepare('DELETE FROM job_photos WHERE id = ?').bind(p.id).run()
      }
    }
    // Old sessions and login attempts.
    await db.batch([db.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()), db.prepare('DELETE FROM activity WHERE created_at < ?').bind(`${addDays(day, -400)}T00:00:00.000Z`)])
  }
}
