import { adminRouter } from './admin'
import { authRoute, getUser } from './auth'
import type { Env } from './env'
import { errorResponse, isSameOrigin, json } from './http'
import { jobsRouter } from './jobs'
import { HttpError } from './lib'
import { serveMedia } from './media'
import { moneyRouter } from './money'
import { pushRoute, scheduled } from './push'

/**
 * API Worker. Only /api/* and /media/* reach this code (see `run_worker_first` in wrangler.jsonc);
 * the React app is served as free static assets.
 * Every /api/app/* call needs a session; owner-only routes check the role inside (ownerOnly).
 */
const routers = [jobsRouter, moneyRouter, adminRouter]

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url)
    const { pathname } = url
    try {
      if (pathname === '/api/health') {
        const db = await env.DB.prepare('SELECT COUNT(*) AS services FROM services').first<{ services: number }>()
        return json({ ok: true, time: new Date().toISOString(), services: db?.services ?? 0 })
      }
      if (pathname.startsWith('/media/')) return await serveMedia(request, env, ctx)
      // Writes must come from this same site (blocks other websites from acting with the user's cookie).
      if (request.method !== 'GET' && !isSameOrigin(request)) return errorResponse(403, 'Origen no permitido')
      if (pathname.startsWith('/api/auth/')) return await authRoute(request, env, pathname.slice('/api/auth/'.length))
      if (pathname.startsWith('/api/app/')) {
        const user = await getUser(request, env)
        if (!user) return errorResponse(401, 'Sesión cerrada')
        const path = pathname.slice('/api/app/'.length)
        if (path.startsWith('push/')) return await pushRoute(request, env, user, path.slice('push/'.length))
        for (const r of routers) {
          const m = r.match(request.method, path)
          if (m) return await m.handler({ request, env, user, params: m.params, url, ctx })
        }
      }
      return errorResponse(404, 'Ruta no encontrada')
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error.status, error.message)
      console.error('Unhandled API error', error)
      return errorResponse(500, 'Algo salió mal. Inténtalo de nuevo.')
    }
  },
  /** Cron triggers (see wrangler.jsonc): summaries, paydays, low stock and photo cleanup. */
  async scheduled(event, env, ctx) {
    ctx.waitUntil(scheduled(env, event.cron))
  },
} satisfies ExportedHandler<Env>
