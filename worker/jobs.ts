import { displayPlate, formatMoney, normalizePlate, vehicleLabel } from '../shared/format'
import { normalizePhone } from '../shared/phone'
import { earningFor, equalShares, sumValues } from '../shared/split'
import { isValidDay, localDay, todayLocal } from '../shared/time'
import type { Bootstrap, Job, JobStatus, NewJobInput, PayMethod, PlateLookup, SessionUser, Settings, VehicleType } from '../shared/types'
import { loadJobs, loadSettings } from './data'
import { json } from './http'
import { fail, logStmt, money, now, ownerOnly, readBody, Router, str, uid, type Ctx, type Row } from './lib'
import { deleteMedia, storeUpload } from './media'
import { sendPush } from './push'

/*
 * Jobs: one vehicle washed. Washers create them and move them along (en espera → lavando → listo);
 * only the owner collects the money (efectivo / transferencia), because he is the one who receives it.
 */

const VEHICLE_TYPES: VehicleType[] = ['car', 'suv', 'moto']
const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)

export const jobsRouter = new Router()

const jobsFor = async (c: Ctx, settings: Settings, where: string, binds: unknown[], order?: string, limit?: number) => loadJobs(c.env.DB, where, binds, c.user, settings, order, limit)

async function oneJob(c: Ctx, id: string, settings?: Settings): Promise<Job> {
  const s = settings ?? (await loadSettings(c.env.DB))
  const [job] = await jobsFor(c, s, 'j.id = ?', [id])
  if (!job) fail(404, 'No se encontró ese servicio')
  return job
}

/** Washers may only touch jobs they are on (or created). */
function assertParticipant(user: SessionUser, job: Job) {
  if (user.role === 'owner') return
  if (job.createdBy !== user.id && !job.workers.some(w => w.userId === user.id)) fail(403, 'Este servicio no es tuyo')
}

// ---------------------------------------------------------------- bootstrap & plate lookup

jobsRouter.on('GET', 'bootstrap', async ({ env, user }) => {
  const db = env.DB
  const [settings, services, workers] = await Promise.all([
    loadSettings(db),
    db.prepare('SELECT * FROM services WHERE active = 1 ORDER BY sort, name').all<Row>(),
    db.prepare("SELECT id, name, color, active, role FROM users WHERE role = 'washer' ORDER BY active DESC, name").all<Row>(),
  ])
  const data: Bootstrap = {
    user,
    settings,
    services: services.results.map(r => ({ id: r.id as string, name: r.name as string, vehicleType: r.vehicle_type as VehicleType, price: r.price as number, active: !!r.active, sort: r.sort as number })),
    workers: workers.results.map(r => ({ id: r.id as string, name: r.name as string, color: r.color as string, active: !!r.active, role: r.role as 'washer' })),
  }
  return json(data)
})

jobsRouter.on('GET', 'plate/:plate', async ({ env, params }) => {
  const plate = normalizePlate(params[0])
  const db = env.DB
  const v = await db.prepare('SELECT * FROM vehicles WHERE plate = ?').bind(plate).first<Row>()
  const settings = await loadSettings(db)
  if (!v) return json({ vehicle: null, customer: null, visits: 0, lastVisit: null, loyaltyNext: settings.loyaltyEvery ? 1 : null, loyaltyFree: false } satisfies PlateLookup)
  const [c, stats] = await Promise.all([
    v.customer_id ? db.prepare('SELECT * FROM customers WHERE id = ?').bind(v.customer_id).first<Row>() : null,
    db.prepare("SELECT COUNT(*) AS n, MAX(created_at) AS last FROM jobs WHERE vehicle_id = ? AND status != 'cancelled'").bind(v.id).first<{ n: number; last: string | null }>(),
  ])
  const visits = stats?.n ?? 0
  const next = settings.loyaltyEvery ? (visits % settings.loyaltyEvery) + 1 : null
  const data: PlateLookup = {
    vehicle: { id: v.id as string, plate: v.plate as string, vehicleType: v.vehicle_type as VehicleType, brand: (v.brand as string) ?? null, keyCode: (v.key_code as string) ?? null, customerId: (v.customer_id as string) ?? null },
    customer: c ? { id: c.id as string, name: c.name as string, phone: (c.phone as string) ?? null, notes: (c.notes as string) ?? null, createdAt: c.created_at as string } : null,
    visits,
    lastVisit: stats?.last ?? null,
    loyaltyNext: next,
    loyaltyFree: !!settings.loyaltyEvery && next === settings.loyaltyEvery,
  }
  return json(data)
})

/** Plates that start with the typed text (autocomplete). */
jobsRouter.on('GET', 'plates', async ({ env, url }) => {
  const q = normalizePlate(url.searchParams.get('q') ?? '')
  if (q.length < 2) return json([])
  const { results } = await env.DB.prepare('SELECT v.plate, v.vehicle_type, c.name FROM vehicles v LEFT JOIN customers c ON c.id = v.customer_id WHERE v.plate LIKE ? ORDER BY v.plate LIMIT 6')
    .bind(`${q}%`)
    .all<Row>()
  return json(results.map(r => ({ plate: r.plate, vehicleType: r.vehicle_type, customerName: r.name ?? null })))
})

// ---------------------------------------------------------------- create

interface Normalized {
  plate: string
  vehicleType: VehicleType
  brand: string | null
  keyCode: string | null
  customerName: string | null
  customerPhone: string | null
  services: { id: string; name: string; price: number }[]
  total: number
  workers: { id: string; name: string; pct: number }[]
  shares: Record<string, number>
  notes: string | null
}

/** Validates the job form (create and edit share this). */
async function normalizeInput(db: D1Database, user: SessionUser, b: Partial<NewJobInput>): Promise<Normalized> {
  const plate = normalizePlate(String(b.plate ?? ''))
  if (plate.length < 4) fail(400, 'Escribe la placa completa')
  if (!VEHICLE_TYPES.includes(b.vehicleType as VehicleType)) fail(400, 'Elige el tipo de vehículo')
  const serviceIds = Array.isArray(b.serviceIds) ? [...new Set(b.serviceIds.filter((s): s is string => typeof s === 'string'))].slice(0, 10) : []
  const services = serviceIds.length
    ? (await db.prepare(`SELECT id, name, price FROM services WHERE id IN (${serviceIds.map(() => '?').join(',')})`).bind(...serviceIds).all<{ id: string; name: string; price: number }>()).results
    : []
  if (services.length !== serviceIds.length) fail(400, 'Uno de los servicios ya no existe. Recarga la app.')
  // Keep the order the user picked.
  services.sort((a, z) => serviceIds.indexOf(a.id) - serviceIds.indexOf(z.id))
  const sum = services.reduce((a, s) => a + s.price, 0)
  const manual = b.total == null ? null : money(b.total)
  if (b.total != null && manual == null) fail(400, 'El valor no es válido')
  const total = manual ?? sum
  if (!services.length && manual == null) fail(400, 'Elige al menos un servicio')

  const workerIds = Array.isArray(b.workerIds) ? [...new Set(b.workerIds.filter((s): s is string => typeof s === 'string'))].slice(0, 6) : []
  if (!workerIds.length) fail(400, 'Elige quién lo lava')
  const workers = (
    await db
      .prepare(`SELECT id, name, commission_pct FROM users WHERE role = 'washer' AND active = 1 AND id IN (${workerIds.map(() => '?').join(',')})`)
      .bind(...workerIds)
      .all<{ id: string; name: string; commission_pct: number }>()
  ).results
  if (workers.length !== workerIds.length) fail(400, 'Uno de los lavadores ya no está activo. Recarga la app.')
  workers.sort((a, z) => workerIds.indexOf(a.id) - workerIds.indexOf(z.id))

  let shares = equalShares(total, workerIds)
  if (b.shares && typeof b.shares === 'object' && workerIds.length > 1) {
    if (user.role !== 'owner') fail(403, 'Solo el dueño puede repartir el valor de forma distinta')
    const custom: Record<string, number> = {}
    for (const id of workerIds) {
      const v = money((b.shares as Record<string, unknown>)[id])
      if (v == null) fail(400, 'Revisa el reparto entre lavadores')
      custom[id] = v!
    }
    if (sumValues(custom) !== total) fail(400, `El reparto debe sumar ${formatMoney(total)}`)
    shares = custom
  }

  const phoneRaw = str(b.customerPhone, 30)
  const customerPhone = phoneRaw ? normalizePhone(phoneRaw) : null
  if (phoneRaw && !customerPhone) fail(400, 'El celular del cliente no es válido')
  return {
    plate,
    vehicleType: b.vehicleType as VehicleType,
    brand: str(b.brand, 40),
    keyCode: str(b.keyCode, 20),
    customerName: str(b.customerName, 80),
    customerPhone,
    services,
    total,
    workers: workers.map(w => ({ id: w.id, name: w.name, pct: w.commission_pct })),
    shares,
    notes: str(b.notes, 500),
  }
}

/** Finds or creates the vehicle and its customer, updating what changed. */
async function upsertVehicle(db: D1Database, n: Normalized, stamp: string): Promise<{ vehicleId: string; customerId: string | null; stmts: D1PreparedStatement[] }> {
  const stmts: D1PreparedStatement[] = []
  const v = await db.prepare('SELECT id, customer_id FROM vehicles WHERE plate = ?').bind(n.plate).first<{ id: string; customer_id: string | null }>()
  let customerId = v?.customer_id ?? null
  if (!customerId && n.customerPhone) customerId = (await db.prepare('SELECT id FROM customers WHERE phone = ? LIMIT 1').bind(n.customerPhone).first<{ id: string }>())?.id ?? null
  if (customerId) {
    if (n.customerName || n.customerPhone)
      stmts.push(db.prepare('UPDATE customers SET name = COALESCE(?, name), phone = COALESCE(?, phone) WHERE id = ?').bind(n.customerName, n.customerPhone, customerId))
  } else if (n.customerName || n.customerPhone) {
    customerId = uid()
    stmts.push(db.prepare('INSERT INTO customers (id, name, phone, created_at) VALUES (?, ?, ?, ?)').bind(customerId, n.customerName ?? 'Cliente', n.customerPhone, stamp))
  }
  const vehicleId = v?.id ?? uid()
  if (v)
    stmts.push(
      db
        .prepare('UPDATE vehicles SET vehicle_type = ?, brand = COALESCE(?, brand), key_code = COALESCE(?, key_code), customer_id = COALESCE(?, customer_id) WHERE id = ?')
        .bind(n.vehicleType, n.brand, n.keyCode, customerId, vehicleId),
    )
  else
    stmts.push(
      db.prepare('INSERT INTO vehicles (id, plate, vehicle_type, brand, key_code, customer_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(vehicleId, n.plate, n.vehicleType, n.brand, n.keyCode, customerId, stamp),
    )
  return { vehicleId, customerId, stmts }
}

function childStatements(db: D1Database, jobId: string, n: Normalized) {
  return [
    ...n.services.map((s, i) => db.prepare('INSERT INTO job_services (job_id, service_id, name, price, sort) VALUES (?, ?, ?, ?, ?)').bind(jobId, s.id, s.name, s.price, i)),
    ...n.workers.map(w => db.prepare('INSERT INTO job_workers (job_id, user_id, share, pct, earning) VALUES (?, ?, ?, ?, ?)').bind(jobId, w.id, n.shares[w.id], w.pct, earningFor(n.shares[w.id], w.pct))),
  ]
}

jobsRouter.on('POST', 'jobs', async c => {
  const { env, user, request } = c
  const db = env.DB
  const b = await readBody<NewJobInput>(request)
  if (!isUuid(b.id)) fail(400, 'Datos no válidos')
  // Idempotent: a phone that retries after losing signal gets the same job back.
  const existing = await db.prepare('SELECT id FROM jobs WHERE id = ?').bind(b.id).first()
  if (existing) return json(await oneJob(c, b.id!))
  const n = await normalizeInput(db, user, b)
  const stamp = now()
  // A job created offline keeps the time it was really registered (within the last 3 days).
  const created = typeof b.createdAt === 'string' && !Number.isNaN(Date.parse(b.createdAt)) && Date.parse(b.createdAt) <= Date.now() && Date.parse(b.createdAt) > Date.now() - 3 * 864e5 ? new Date(b.createdAt).toISOString() : stamp
  const status: JobStatus = b.status === 'washing' || b.status === 'ready' ? b.status : 'waiting'
  const { vehicleId, customerId, stmts } = await upsertVehicle(db, n, stamp)
  await db.batch([
    ...stmts,
    db
      .prepare('INSERT INTO jobs (id, day, vehicle_id, customer_id, plate, vehicle_type, status, total, notes, created_by, created_at, updated_at, ready_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(b.id, localDay(created), vehicleId, customerId, n.plate, n.vehicleType, status, n.total, n.notes, user.id, created, stamp, status === 'ready' ? stamp : null),
    ...childStatements(db, b.id!, n),
    logStmt(db, user, 'create', 'job', b.id!, { plate: n.plate, total: n.total, workers: n.workers.map(w => w.name) }),
  ])
  if (user.role === 'washer')
    c.ctx.waitUntil(
      sendPush(
        env,
        'owner',
        { title: `Nuevo: ${displayPlate(n.plate)} · ${formatMoney(n.total)}`, body: `${n.services.map(s => s.name).join(' + ') || vehicleLabel[n.vehicleType]} — ${n.workers.map(w => w.name).join(' y ')}`, url: '/servicios', tag: `job-${b.id}` },
        'newJob',
      ),
    )
  return json(await oneJob(c, b.id!), { status: 201 })
})

// ---------------------------------------------------------------- read

/** Patio: everything not finished yet (any day), plus delivered jobs still waiting for the money. */
jobsRouter.on('GET', 'jobs/active', async c => {
  const settings = await loadSettings(c.env.DB)
  return json(await jobsFor(c, settings, "(j.status IN ('waiting','washing','ready') OR (j.status = 'delivered' AND j.paid = 0))", [], 'j.created_at ASC'))
})

jobsRouter.on('GET', 'jobs', async c => {
  const { url, user } = c
  const settings = await loadSettings(c.env.DB)
  const day = url.searchParams.get('day') ?? todayLocal()
  if (!isValidDay(day)) fail(400, 'Fecha no válida')
  const workerFilter = url.searchParams.get('worker')
  // Washers see their own jobs of any day.
  if (user.role === 'washer') return json(await jobsFor(c, settings, 'j.day = ? AND EXISTS (SELECT 1 FROM job_workers x WHERE x.job_id = j.id AND x.user_id = ?)', [day, user.id]))
  if (workerFilter) return json(await jobsFor(c, settings, 'j.day = ? AND EXISTS (SELECT 1 FROM job_workers x WHERE x.job_id = j.id AND x.user_id = ?)', [day, workerFilter]))
  return json(await jobsFor(c, settings, 'j.day = ?', [day]))
})

jobsRouter.on('GET', 'jobs/:id', async c => {
  const job = await oneJob(c, c.params[0])
  if (c.user.role === 'washer' && !['waiting', 'washing', 'ready'].includes(job.status)) assertParticipant(c.user, job)
  return json(job)
})

// ---------------------------------------------------------------- status & money

const washerSteps: JobStatus[] = ['waiting', 'washing', 'ready']

jobsRouter.on('POST', 'jobs/:id/status', async c => {
  const { env, user, request, params } = c
  const db = env.DB
  const job = await oneJob(c, params[0])
  const b = await readBody<{ status: JobStatus }>(request)
  const next = b.status as JobStatus
  if (job.status === 'cancelled') fail(409, 'Este servicio está anulado')
  if (user.role === 'washer') {
    if (!washerSteps.includes(next) || !washerSteps.includes(job.status)) fail(403, 'Solo el dueño puede entregar el vehículo')
    // Any washer can move a car in the patio (they help each other), but it stays logged.
  } else if (!['waiting', 'washing', 'ready', 'delivered'].includes(next)) fail(400, 'Estado no válido')
  if (next === job.status) return json(job)
  const stamp = now()
  await db.batch([
    db
      .prepare('UPDATE jobs SET status = ?, updated_at = ?, ready_at = CASE WHEN ? = \'ready\' THEN ? ELSE ready_at END, delivered_at = CASE WHEN ? = \'delivered\' THEN ? ELSE NULL END WHERE id = ?')
      .bind(next, stamp, next, stamp, next, stamp, job.id),
    logStmt(db, user, `status_${next}`, 'job', job.id, { plate: job.plate }),
  ])
  if (next === 'ready' && user.role === 'washer')
    c.ctx.waitUntil(sendPush(env, 'owner', { title: `${displayPlate(job.plate)} está listo ✨`, body: `${job.customerName ?? 'El cliente'} · ${formatMoney(job.total)}. Toca para avisarle por WhatsApp.`, url: `/servicios/${job.id}`, tag: `ready-${job.id}` }, 'jobReady'))
  return json(await oneJob(c, job.id))
})

jobsRouter.on('POST', 'jobs/:id/collect', async c => {
  const { env, user, request, params } = c
  ownerOnly(user)
  const job = await oneJob(c, params[0])
  if (job.status === 'cancelled') fail(409, 'Este servicio está anulado')
  const b = await readBody<{ method: PayMethod; deliver: boolean }>(request)
  if (b.method !== 'cash' && b.method !== 'transfer') fail(400, 'Elige cómo pagó')
  const stamp = now()
  const deliver = b.deliver !== false
  await env.DB.batch([
    deliver
      ? env.DB.prepare("UPDATE jobs SET paid = 1, payment_method = ?, paid_at = ?, updated_at = ?, status = 'delivered', delivered_at = COALESCE(delivered_at, ?) WHERE id = ?").bind(b.method, stamp, stamp, stamp, job.id)
      : env.DB.prepare('UPDATE jobs SET paid = 1, payment_method = ?, paid_at = ?, updated_at = ? WHERE id = ?').bind(b.method, stamp, stamp, job.id),
    logStmt(env.DB, user, 'collect', 'job', job.id, { plate: job.plate, total: job.total, method: b.method }),
  ])
  return json(await oneJob(c, job.id))
})

jobsRouter.on('POST', 'jobs/:id/uncollect', async c => {
  const { env, user, params } = c
  ownerOnly(user)
  const job = await oneJob(c, params[0])
  await env.DB.batch([
    env.DB.prepare('UPDATE jobs SET paid = 0, payment_method = NULL, paid_at = NULL, updated_at = ? WHERE id = ?').bind(now(), job.id),
    logStmt(env.DB, user, 'uncollect', 'job', job.id, { plate: job.plate, total: job.total }),
  ])
  return json(await oneJob(c, job.id))
})

// ---------------------------------------------------------------- edit & cancel

jobsRouter.on('PUT', 'jobs/:id', async c => {
  const { env, user, request, params } = c
  const db = env.DB
  const settings = await loadSettings(db)
  const job = await oneJob(c, params[0], settings)
  if (!job.canEdit) fail(403, user.role === 'owner' ? 'Este servicio está anulado' : `Ya pasaron más de ${settings.editWindowMin} minutos. Pídele al dueño que lo corrija.`)
  const b = await readBody<NewJobInput>(request)
  const n = await normalizeInput(db, user, { ...b, plate: b.plate ?? job.plate })
  const paidOut = job.workers.filter(w => w.paidOut)
  if (paidOut.length) {
    const sameWorkers = n.workers.length === job.workers.length && n.workers.every(w => job.workers.some(o => o.userId === w.id && o.share === n.shares[w.id]))
    if (!sameWorkers || n.total !== job.total) fail(409, `A ${paidOut.map(w => w.name).join(' y ')} ya se le pagó este servicio: no se puede cambiar el valor ni los lavadores.`)
  }
  const stamp = now()
  const { vehicleId, customerId, stmts } = await upsertVehicle(db, n, stamp)
  // Keep the payout links of washers already paid (only possible when nothing about the money changed).
  const payoutOf = Object.fromEntries(job.workers.map(w => [w.userId, w.paidOut]))
  await db.batch([
    ...stmts,
    db
      .prepare('UPDATE jobs SET vehicle_id = ?, customer_id = ?, plate = ?, vehicle_type = ?, total = ?, notes = ?, updated_at = ? WHERE id = ?')
      .bind(vehicleId, customerId, n.plate, n.vehicleType, n.total, n.notes, stamp, job.id),
    ...(paidOut.length
      ? [db.prepare('DELETE FROM job_services WHERE job_id = ?').bind(job.id), ...childStatements(db, job.id, n).slice(0, n.services.length)]
      : [db.prepare('DELETE FROM job_services WHERE job_id = ?').bind(job.id), db.prepare('DELETE FROM job_workers WHERE job_id = ?').bind(job.id), ...childStatements(db, job.id, n)]),
    logStmt(db, user, 'edit', 'job', job.id, {
      plate: n.plate,
      before: { total: job.total, workers: job.workers.map(w => w.name), services: job.services.map(s => s.name) },
      after: { total: n.total, workers: n.workers.map(w => w.name), services: n.services.map(s => s.name) },
      keptPayouts: Object.values(payoutOf).some(Boolean),
    }),
  ])
  return json(await oneJob(c, job.id, settings))
})

jobsRouter.on('POST', 'jobs/:id/cancel', async c => {
  const { env, user, request, params } = c
  const db = env.DB
  const settings = await loadSettings(db)
  const job = await oneJob(c, params[0], settings)
  if (!job.canEdit) fail(403, `Ya pasaron más de ${settings.editWindowMin} minutos. Pídele al dueño que lo anule.`)
  if (job.workers.some(w => w.paidOut)) fail(409, 'Este servicio ya se le pagó a un lavador. Deshaz ese pago primero.')
  const b = await readBody<{ reason: string }>(request)
  await db.batch([
    db.prepare("UPDATE jobs SET status = 'cancelled', cancel_reason = ?, paid = 0, payment_method = NULL, paid_at = NULL, updated_at = ? WHERE id = ?").bind(str(b.reason, 200), now(), job.id),
    logStmt(db, user, 'cancel', 'job', job.id, { plate: job.plate, total: job.total, reason: str(b.reason, 200) }),
  ])
  return json(await oneJob(c, job.id, settings))
})

jobsRouter.on('POST', 'jobs/:id/restore', async c => {
  const { env, user, params } = c
  ownerOnly(user)
  const job = await oneJob(c, params[0])
  if (job.status !== 'cancelled') return json(job)
  await env.DB.batch([
    env.DB.prepare("UPDATE jobs SET status = 'waiting', cancel_reason = NULL, updated_at = ? WHERE id = ?").bind(now(), job.id),
    logStmt(env.DB, user, 'restore', 'job', job.id, { plate: job.plate }),
  ])
  return json(await oneJob(c, job.id))
})

// ---------------------------------------------------------------- photos & messages

jobsRouter.on('POST', 'jobs/:id/photos', async c => {
  const { env, user, request, params, url } = c
  const job = await oneJob(c, params[0])
  assertParticipant(user, job)
  const stage = url.searchParams.get('stage') === 'departure' ? 'departure' : 'arrival'
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM job_photos WHERE job_id = ?').bind(job.id).first<{ n: number }>()
  if ((count?.n ?? 0) >= 12) fail(400, 'Máximo 12 fotos por vehículo')
  const { key, bytes } = await storeUpload(request, env)
  const id = uid()
  await env.DB.prepare('INSERT INTO job_photos (id, job_id, stage, media_key, bytes, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, job.id, stage, key, bytes, user.id, now()).run()
  return json(await oneJob(c, job.id), { status: 201 })
})

jobsRouter.on('DELETE', 'photos/:id', async c => {
  const { env, user, params } = c
  const p = await env.DB.prepare('SELECT * FROM job_photos WHERE id = ?').bind(params[0]).first<Row>()
  if (!p) fail(404, 'La foto ya no existe')
  if (user.role !== 'owner' && (p!.created_by !== user.id || Date.parse(p!.created_at as string) < Date.now() - 30 * 60_000)) fail(403, 'Solo el dueño puede borrar esta foto')
  await deleteMedia(env, p!.media_key as string)
  await env.DB.prepare('DELETE FROM job_photos WHERE id = ?').bind(params[0]).run()
  return json(await oneJob(c, p!.job_id as string))
})

jobsRouter.on('POST', 'photos/:id/keep', async c => {
  const { env, user, params, request } = c
  ownerOnly(user)
  const b = await readBody<{ keep: boolean }>(request)
  const p = await env.DB.prepare('SELECT job_id FROM job_photos WHERE id = ?').bind(params[0]).first<{ job_id: string }>()
  if (!p) fail(404, 'La foto ya no existe')
  await env.DB.prepare('UPDATE job_photos SET keep = ? WHERE id = ?').bind(b.keep ? 1 : 0, params[0]).run()
  return json(await oneJob(c, p!.job_id))
})

/** Records that a WhatsApp message was opened for this job/customer (so the app shows "avisado"). */
jobsRouter.on('POST', 'messages', async ({ env, user, request }) => {
  const b = await readBody<{ jobId: string; customerId: string; template: string }>(request)
  const template = str(b.template, 30)
  if (!template || !['ready', 'reminder', 'thanks'].includes(template)) fail(400, 'Mensaje no válido')
  await env.DB.prepare('INSERT INTO message_log (id, customer_id, job_id, template, sent_by, sent_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(uid(), str(b.customerId, 40), str(b.jobId, 40), template, user.id, now())
    .run()
  return json({ ok: true })
})

