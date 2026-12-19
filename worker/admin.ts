import { normalizePhone } from '../shared/phone'
import { mergeSettings } from '../shared/settings'
import { addDays, localDay, todayLocal } from '../shared/time'
import type { Activity, CustomerDetail, CustomerSummary, Settings, StorageSummary, SupplyMovement, VehicleType } from '../shared/types'
import { hashSecret, resetPin, toUsername, validPin } from './auth'
import { loadJobs, loadSettings, toWorker } from './data'
import { json } from './http'
import { fail, int, logStmt, money, now, num, ownerOnly, readBody, Router, str, uid, type Row } from './lib'
import { deleteMedia } from './media'
import { createAdvance, toSupply } from './money'

/* Owner-only management: washers, services, settings, customers, inventory, activity and storage. */

export const adminRouter = new Router()

const COLORS = ['#0A4D7A', '#0E7C86', '#B45309', '#7C3AED', '#BE185D', '#15803D', '#1D4ED8', '#9A3412']

// ---------------------------------------------------------------- washers

adminRouter.on('GET', 'workers', async ({ env, user }) => {
  ownerOnly(user)
  const { results } = await env.DB.prepare("SELECT * FROM users WHERE role = 'washer' ORDER BY active DESC, name").all<Row>()
  return json(results.map(toWorker))
})

adminRouter.on('POST', 'workers', async ({ env, user, request }) => {
  ownerOnly(user)
  const db = env.DB
  const b = await readBody<{ name: string; username: string; pin: string; phone: string; commissionPct: number; payEveryDays: number }>(request)
  const name = str(b.name, 60)
  const username = toUsername(b.username || b.name)
  if (!name || username.length < 3) fail(400, 'Escribe el nombre (el usuario debe tener 3 o más letras)')
  if (!validPin(b.pin)) fail(400, 'El PIN debe tener de 4 a 6 números')
  if (await db.prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first()) fail(409, `Ya existe el usuario "${username}". Usa otro.`)
  const settings = await loadSettings(db)
  const pct = int(b.commissionPct) ?? settings.defaultPct
  if (pct < 0 || pct > 100) fail(400, 'El porcentaje debe estar entre 0 y 100')
  const every = int(b.payEveryDays) ?? 1
  if (every < 0 || every > 31) fail(400, 'Frecuencia de pago no válida')
  const count = (await db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'washer'").first<{ n: number }>())?.n ?? 0
  const phoneRaw = str(b.phone, 30)
  const id = uid()
  await db.batch([
    db
      .prepare("INSERT INTO users (id, name, username, role, secret_hash, phone, commission_pct, pay_every_days, color, created_at) VALUES (?, ?, ?, 'washer', ?, ?, ?, ?, ?, ?)")
      .bind(id, name, username, await hashSecret(b.pin as string), phoneRaw ? normalizePhone(phoneRaw) : null, pct, every, COLORS[count % COLORS.length], now()),
    logStmt(db, user, 'create_worker', 'user', id, { name, pct }),
  ])
  return json({ id, username }, { status: 201 })
})

adminRouter.on('PUT', 'workers/:id', async ({ env, user, request, params }) => {
  ownerOnly(user)
  const db = env.DB
  const w = await db.prepare("SELECT * FROM users WHERE id = ? AND role = 'washer'").bind(params[0]).first<Row>()
  if (!w) fail(404, 'No se encontró ese lavador')
  const b = await readBody<{ name: string; phone: string; commissionPct: number; payEveryDays: number; active: boolean; pin: string; color: string }>(request)
  const name = str(b.name, 60) ?? (w!.name as string)
  const pct = b.commissionPct == null ? (w!.commission_pct as number) : int(b.commissionPct)
  if (pct == null || pct < 0 || pct > 100) fail(400, 'El porcentaje debe estar entre 0 y 100')
  const every = b.payEveryDays == null ? (w!.pay_every_days as number) : int(b.payEveryDays)
  if (every == null || every < 0 || every > 31) fail(400, 'Frecuencia de pago no válida')
  const phoneRaw = b.phone === undefined ? undefined : str(b.phone, 30)
  const phone = phoneRaw === undefined ? (w!.phone as string | null) : phoneRaw ? normalizePhone(phoneRaw) : null
  const active = b.active === undefined ? !!w!.active : !!b.active
  const color = typeof b.color === 'string' && /^#[0-9A-Fa-f]{6}$/.test(b.color) ? b.color : (w!.color as string)
  const stmts = [
    db.prepare('UPDATE users SET name = ?, phone = ?, commission_pct = ?, pay_every_days = ?, active = ?, color = ? WHERE id = ?').bind(name, phone, pct, every, active ? 1 : 0, color, params[0]),
    logStmt(db, user, 'edit_worker', 'user', params[0], {
      name,
      ...(pct !== w!.commission_pct ? { pct: { from: w!.commission_pct, to: pct } } : {}),
      ...(every !== w!.pay_every_days ? { payEvery: { from: w!.pay_every_days, to: every } } : {}),
      ...(active !== !!w!.active ? { active } : {}),
    }),
  ]
  // Deactivating signs the washer out of every phone.
  if (!active) stmts.push(db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(params[0]))
  await db.batch(stmts)
  if (b.pin) {
    if (!validPin(b.pin)) fail(400, 'El PIN debe tener de 4 a 6 números')
    await resetPin(db, params[0], b.pin)
    await logStmt(db, user, 'reset_pin', 'user', params[0], { name }).run()
  }
  return json({ ok: true })
})

// ---------------------------------------------------------------- services (catalog)

adminRouter.on('GET', 'services', async ({ env, user }) => {
  ownerOnly(user)
  const { results } = await env.DB.prepare('SELECT * FROM services ORDER BY active DESC, sort, name').all<Row>()
  return json(results.map(r => ({ id: r.id, name: r.name, vehicleType: r.vehicle_type, price: r.price, active: !!r.active, sort: r.sort })))
})

const TYPES = ['car', 'suv', 'moto', 'any']

adminRouter.on('POST', 'services', async ({ env, user, request }) => {
  ownerOnly(user)
  const b = await readBody<{ name: string; vehicleType: string; price: number }>(request)
  const name = str(b.name, 80)
  const price = money(b.price)
  if (!name || price == null || !TYPES.includes(b.vehicleType as string)) fail(400, 'Escribe el nombre, el precio y para qué vehículo es')
  const sort = ((await env.DB.prepare('SELECT MAX(sort) AS s FROM services').first<{ s: number }>())?.s ?? 0) + 1
  const id = uid()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO services (id, name, vehicle_type, price, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, name, b.vehicleType, price, sort, now()),
    logStmt(env.DB, user, 'create_service', 'service', id, { name, price }),
  ])
  return json({ id }, { status: 201 })
})

adminRouter.on('PUT', 'services/:id', async ({ env, user, request, params }) => {
  ownerOnly(user)
  const s = await env.DB.prepare('SELECT * FROM services WHERE id = ?').bind(params[0]).first<Row>()
  if (!s) fail(404, 'Ese servicio ya no existe')
  const b = await readBody<{ name: string; vehicleType: string; price: number; active: boolean; sort: number }>(request)
  const name = str(b.name, 80) ?? (s!.name as string)
  const price = b.price == null ? (s!.price as number) : money(b.price)
  if (price == null) fail(400, 'Precio no válido')
  const type = TYPES.includes(b.vehicleType as string) ? b.vehicleType : s!.vehicle_type
  const active = b.active === undefined ? !!s!.active : !!b.active
  const sort = int(b.sort) ?? (s!.sort as number)
  await env.DB.batch([
    env.DB.prepare('UPDATE services SET name = ?, vehicle_type = ?, price = ?, active = ?, sort = ? WHERE id = ?').bind(name, type, price, active ? 1 : 0, sort, params[0]),
    logStmt(env.DB, user, 'edit_service', 'service', params[0], { name, ...(price !== s!.price ? { price: { from: s!.price, to: price } } : {}), ...(active !== !!s!.active ? { active } : {}) }),
  ])
  return json({ ok: true })
})

/** Deletes a service. Past jobs keep their own copy of its name and price, so history is not affected. */
adminRouter.on('DELETE', 'services/:id', async ({ env, user, params }) => {
  ownerOnly(user)
  const s = await env.DB.prepare('SELECT name FROM services WHERE id = ?').bind(params[0]).first<{ name: string }>()
  if (!s) fail(404, 'Ese servicio ya no existe')
  await env.DB.batch([env.DB.prepare('DELETE FROM services WHERE id = ?').bind(params[0]), logStmt(env.DB, user, 'delete_service', 'service', params[0], { name: s!.name })])
  return json({ ok: true })
})

// ---------------------------------------------------------------- settings

adminRouter.on('PUT', 'settings', async ({ env, user, request }) => {
  ownerOnly(user)
  const b = await readBody<Settings>(request)
  const current = await loadSettings(env.DB)
  const next = mergeSettings({ ...current, ...b, messages: { ...current.messages, ...(b.messages ?? {}) }, notifications: { ...current.notifications, ...(b.notifications ?? {}) } })
  const clampInt = (v: unknown, min: number, max: number, fallback: number) => {
    const n = int(v)
    return n == null ? fallback : Math.min(max, Math.max(min, n))
  }
  const clean: Settings = {
    businessName: str(next.businessName, 60) ?? current.businessName,
    businessPhone: str(next.businessPhone, 30) ?? '',
    address: str(next.address, 120) ?? '',
    defaultPct: clampInt(next.defaultPct, 0, 100, current.defaultPct),
    editWindowMin: clampInt(next.editWindowMin, 0, 24 * 60, current.editWindowMin),
    photoRetentionDays: clampInt(next.photoRetentionDays, 0, 3650, current.photoRetentionDays),
    reminderDays: clampInt(next.reminderDays, 3, 365, current.reminderDays),
    loyaltyEvery: clampInt(next.loyaltyEvery, 0, 50, current.loyaltyEvery),
    messages: {
      ready: str(next.messages.ready, 600) ?? current.messages.ready,
      reminder: str(next.messages.reminder, 600) ?? current.messages.reminder,
      thanks: str(next.messages.thanks, 600) ?? current.messages.thanks,
    },
    notifications: {
      newJob: !!next.notifications.newJob,
      jobReady: !!next.notifications.jobReady,
      daySummary: !!next.notifications.daySummary,
      lowStock: !!next.notifications.lowStock,
      payday: !!next.notifications.payday,
    },
  }
  const stmts = Object.entries(clean).map(([k, v]) => env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(k, JSON.stringify(v)))
  await env.DB.batch([...stmts, logStmt(env.DB, user, 'settings', 'settings', null)])
  return json(clean)
})

// ---------------------------------------------------------------- customers & reminders

adminRouter.on('GET', 'customers', async ({ env, user, url }) => {
  ownerOnly(user)
  const db = env.DB
  const q = (url.searchParams.get('q') ?? '').trim().toLowerCase()
  const due = url.searchParams.get('due') === '1'
  const settings = await loadSettings(db)
  const cut = addDays(todayLocal(), -settings.reminderDays)
  const like = `%${q.replace(/[%_]/g, '')}%`
  const plateLike = `%${q.toUpperCase().replace(/[^A-Z0-9]/g, '')}%`
  const { results } = await db
    .prepare(
      `SELECT c.*,
        (SELECT GROUP_CONCAT(plate, ',') FROM vehicles v WHERE v.customer_id = c.id) AS plates,
        (SELECT COUNT(*) FROM jobs j WHERE j.customer_id = c.id AND j.status != 'cancelled') AS visits,
        (SELECT COALESCE(SUM(total), 0) FROM jobs j WHERE j.customer_id = c.id AND j.status != 'cancelled') AS spent,
        (SELECT MAX(day) FROM jobs j WHERE j.customer_id = c.id AND j.status != 'cancelled') AS last_day,
        (SELECT MAX(sent_at) FROM message_log m WHERE m.customer_id = c.id AND m.template = 'reminder') AS last_reminder
       FROM customers c
       WHERE (? = '' OR LOWER(c.name) LIKE ? OR c.phone LIKE ? OR EXISTS (SELECT 1 FROM vehicles v WHERE v.customer_id = c.id AND v.plate LIKE ?))
       ${due ? 'AND c.phone IS NOT NULL' : ''}
       ORDER BY last_day DESC NULLS LAST, c.name LIMIT 300`,
    )
    .bind(q, like, like, plateLike)
    .all<Row>()
  let list: CustomerSummary[] = results.map(r => ({
    id: r.id as string,
    name: r.name as string,
    phone: (r.phone as string) ?? null,
    notes: (r.notes as string) ?? null,
    createdAt: r.created_at as string,
    plates: r.plates ? String(r.plates).split(',') : [],
    visits: r.visits as number,
    spent: r.spent as number,
    lastVisit: (r.last_day as string) ?? null,
    lastReminder: (r.last_reminder as string) ?? null,
  }))
  // Due for a reminder: haven't come in `reminderDays` and weren't reminded since their last visit.
  if (due) list = list.filter(c => c.lastVisit && c.lastVisit <= cut && (!c.lastReminder || localDay(c.lastReminder) < c.lastVisit!)).sort((a, z) => (a.lastVisit! < z.lastVisit! ? 1 : -1))
  return json(list)
})

adminRouter.on('GET', 'customers/:id', async ({ env, user, params }) => {
  ownerOnly(user)
  const db = env.DB
  const c = await db.prepare('SELECT * FROM customers WHERE id = ?').bind(params[0]).first<Row>()
  if (!c) fail(404, 'Ese cliente ya no existe')
  const settings = await loadSettings(db)
  const [vehicles, jobs] = await Promise.all([
    db.prepare('SELECT * FROM vehicles WHERE customer_id = ? ORDER BY plate').bind(params[0]).all<Row>(),
    loadJobs(db, 'j.customer_id = ?', [params[0]], user, settings, 'j.created_at DESC', 100),
  ])
  const valid = jobs.filter(j => j.status !== 'cancelled')
  const data: CustomerDetail = {
    customer: { id: c!.id as string, name: c!.name as string, phone: (c!.phone as string) ?? null, notes: (c!.notes as string) ?? null, createdAt: c!.created_at as string },
    vehicles: vehicles.results.map(v => ({ id: v.id as string, plate: v.plate as string, vehicleType: v.vehicle_type as VehicleType, brand: (v.brand as string) ?? null, keyCode: (v.key_code as string) ?? null, customerId: (v.customer_id as string) ?? null })),
    jobs,
    visits: valid.length,
    spent: valid.reduce((a, j) => a + j.total, 0),
  }
  return json(data)
})

adminRouter.on('PUT', 'customers/:id', async ({ env, user, request, params }) => {
  ownerOnly(user)
  const b = await readBody<{ name: string; phone: string; notes: string }>(request)
  const name = str(b.name, 80)
  if (!name) fail(400, 'Escribe el nombre')
  const phoneRaw = str(b.phone, 30)
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null
  if (phoneRaw && !phone) fail(400, 'El celular no es válido')
  await env.DB.batch([
    env.DB.prepare('UPDATE customers SET name = ?, phone = ?, notes = ? WHERE id = ?').bind(name, phone, str(b.notes, 500), params[0]),
    logStmt(env.DB, user, 'edit_customer', 'customer', params[0], { name }),
  ])
  return json({ ok: true })
})

adminRouter.on('PUT', 'vehicles/:id', async ({ env, user, request, params }) => {
  ownerOnly(user)
  const b = await readBody<{ vehicleType: VehicleType; brand: string; keyCode: string }>(request)
  const v = await env.DB.prepare('SELECT * FROM vehicles WHERE id = ?').bind(params[0]).first<Row>()
  if (!v) fail(404, 'Ese vehículo ya no existe')
  const type = ['car', 'suv', 'moto'].includes(String(b.vehicleType)) ? b.vehicleType : v!.vehicle_type
  await env.DB.prepare('UPDATE vehicles SET vehicle_type = ?, brand = ?, key_code = ? WHERE id = ?').bind(type, str(b.brand, 40), str(b.keyCode, 20), params[0]).run()
  return json({ ok: true })
})

// ---------------------------------------------------------------- inventory

adminRouter.on('GET', 'supplies', async ({ env, user }) => {
  ownerOnly(user)
  const { results } = await env.DB.prepare('SELECT * FROM supplies ORDER BY active DESC, name').all<Row>()
  return json(results.map(toSupply))
})

adminRouter.on('POST', 'supplies', async ({ env, user, request }) => {
  ownerOnly(user)
  const b = await readBody<{ name: string; unit: string; stock: number; minStock: number; unitCost: number }>(request)
  const name = str(b.name, 80)
  if (!name) fail(400, 'Escribe el nombre del producto')
  const id = uid()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO supplies (id, name, unit, stock, min_stock, unit_cost, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(
      id,
      name,
      str(b.unit, 20) ?? 'unidad',
      Math.max(0, num(b.stock) ?? 0),
      Math.max(0, num(b.minStock) ?? 0),
      money(b.unitCost),
      now(),
    ),
    logStmt(env.DB, user, 'create_supply', 'supply', id, { name }),
  ])
  return json({ id }, { status: 201 })
})

adminRouter.on('PUT', 'supplies/:id', async ({ env, user, request, params }) => {
  ownerOnly(user)
  const s = await env.DB.prepare('SELECT * FROM supplies WHERE id = ?').bind(params[0]).first<Row>()
  if (!s) fail(404, 'Ese producto ya no existe')
  const b = await readBody<{ name: string; unit: string; minStock: number; unitCost: number; active: boolean }>(request)
  await env.DB.prepare('UPDATE supplies SET name = ?, unit = ?, min_stock = ?, unit_cost = ?, active = ? WHERE id = ?')
    .bind(
      str(b.name, 80) ?? s!.name,
      str(b.unit, 20) ?? s!.unit,
      Math.max(0, num(b.minStock) ?? (s!.min_stock as number)),
      b.unitCost === undefined ? s!.unit_cost : money(b.unitCost),
      b.active === undefined ? s!.active : b.active ? 1 : 0,
      params[0],
    )
    .run()
  return json({ ok: true })
})

/** Stock movement: purchase (+, optional expense), give to a washer (−, optional advance), use (−), adjust (±). */
adminRouter.on('POST', 'supplies/:id/movements', async ({ env, user, request, params }) => {
  ownerOnly(user)
  const db = env.DB
  const s = await db.prepare('SELECT * FROM supplies WHERE id = ?').bind(params[0]).first<Row>()
  if (!s) fail(404, 'Ese producto ya no existe')
  const b = await readBody<{ kind: SupplyMovement['kind']; qty: number; userId: string; costTotal: number; asExpense: boolean; charge: boolean; chargeAmount: number; note: string; method: 'cash' | 'transfer' }>(request)
  const qty = num(b.qty)
  if (!['purchase', 'give', 'use', 'adjust'].includes(b.kind as string)) fail(400, 'Movimiento no válido')
  if (qty == null || qty === 0 || Math.abs(qty) > 100000) fail(400, 'Escribe la cantidad')
  const delta = b.kind === 'purchase' ? Math.abs(qty!) : b.kind === 'adjust' ? qty! : -Math.abs(qty!)
  const id = uid()
  const stamp = now()
  const cost = money(b.costTotal)
  const stmts: D1PreparedStatement[] = []
  let advanceId: string | null = null
  if (b.kind === 'give') {
    if (!b.userId) fail(400, 'Elige a qué lavador se lo entregaste')
    if (b.charge) {
      const amount = money(b.chargeAmount) ?? (s!.unit_cost ? Math.round((s!.unit_cost as number) * Math.abs(qty!)) : null)
      if (!amount) fail(400, 'Escribe cuánto se le descuenta')
      const adv = await createAdvance(db, user, b.userId!, amount!, `${s!.name} × ${Math.abs(qty!)}`)
      advanceId = adv.id
      stmts.push(...adv.stmts)
    }
  }
  if (b.kind === 'purchase' && b.asExpense && cost)
    stmts.push(
      db
        .prepare('INSERT INTO expenses (id, day, category, description, amount, method, supply_movement_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(uid(), todayLocal(), 'Insumos', `${s!.name} × ${Math.abs(qty!)}`, cost, b.method === 'transfer' ? 'transfer' : 'cash', id, user.id, stamp),
    )
  stmts.push(
    db
      .prepare('INSERT INTO supply_movements (id, supply_id, kind, qty, user_id, cost_total, advance_id, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, params[0], b.kind, delta, b.kind === 'give' ? b.userId : null, cost, advanceId, str(b.note, 200), user.id, stamp),
    db.prepare(`UPDATE supplies SET stock = MAX(0, stock + ?)${b.kind === 'purchase' && cost ? ', unit_cost = ?' : ''} WHERE id = ?`).bind(...(b.kind === 'purchase' && cost ? [delta, Math.round(cost! / Math.abs(qty!)), params[0]] : [delta, params[0]])),
  )
  await db.batch(stmts)
  return json({ ok: true }, { status: 201 })
})

adminRouter.on('GET', 'supply-movements', async ({ env, user, url }) => {
  ownerOnly(user)
  const supply = url.searchParams.get('supply')
  const { results } = await env.DB.prepare(
    `SELECT m.*, s.name AS supply_name, u.name AS user_name FROM supply_movements m JOIN supplies s ON s.id = m.supply_id LEFT JOIN users u ON u.id = m.user_id ${supply ? 'WHERE m.supply_id = ?' : ''} ORDER BY m.created_at DESC LIMIT 100`,
  )
    .bind(...(supply ? [supply] : []))
    .all<Row>()
  const list: SupplyMovement[] = results.map(r => ({
    id: r.id as string,
    supplyId: r.supply_id as string,
    supplyName: r.supply_name as string,
    kind: r.kind as SupplyMovement['kind'],
    qty: r.qty as number,
    userId: (r.user_id as string) ?? null,
    userName: (r.user_name as string) ?? null,
    costTotal: (r.cost_total as number) ?? null,
    charged: !!r.advance_id,
    note: (r.note as string) ?? null,
    createdAt: r.created_at as string,
  }))
  return json(list)
})

// ---------------------------------------------------------------- activity

adminRouter.on('GET', 'activity', async ({ env, user, url }) => {
  ownerOnly(user)
  const before = url.searchParams.get('before') ?? '9999'
  const { results } = await env.DB.prepare('SELECT a.*, u.name AS user_name FROM activity a LEFT JOIN users u ON u.id = a.user_id WHERE a.created_at < ? ORDER BY a.created_at DESC LIMIT 80').bind(before).all<Row>()
  const list: Activity[] = results.map(r => ({
    id: r.id as string,
    userName: (r.user_name as string) ?? null,
    action: r.action as string,
    entity: r.entity as string,
    entityId: (r.entity_id as string) ?? null,
    detail: (r.detail as string) ?? null,
    createdAt: r.created_at as string,
  }))
  return json(list)
})

// ---------------------------------------------------------------- storage

/** D1 Free: 5 GB per database. Workers KV Free: 1 GB. */
const DB_LIMIT = 5 * 1024 ** 3
const MEDIA_LIMIT = 1024 ** 3

adminRouter.on('GET', 'storage', async ({ env, user }) => {
  ownerOnly(user)
  const db = env.DB
  const probe = await db.prepare('SELECT 1').run()
  const dbBytes = (probe.meta as { size_after?: number }).size_after ?? 0
  const count = (t: string) => db.prepare(`SELECT COUNT(*) AS n FROM ${t}`)
  const [media, jobs, customers, vehicles, activity, messages] = await db.batch([
    db.prepare('SELECT COALESCE(SUM(bytes), 0) AS bytes, COUNT(*) AS n, MIN(created_at) AS oldest, SUM(keep) AS kept FROM job_photos'),
    count('jobs'),
    count('customers'),
    count('vehicles'),
    count('activity'),
    count('message_log'),
  ])
  const m = media.results[0] as Row
  const n = (r: D1Result) => ((r.results[0] as Row).n as number) ?? 0
  const settings = await loadSettings(db)
  const data: StorageSummary = {
    database: { bytes: dbBytes, limit: DB_LIMIT },
    photos: { bytes: (m.bytes as number) ?? 0, limit: env.MEDIA_R2 ? 10 * MEDIA_LIMIT : MEDIA_LIMIT, files: (m.n as number) ?? 0, oldest: (m.oldest as string) ?? null, kept: (m.kept as number) ?? 0 },
    counts: { jobs: n(jobs), customers: n(customers), vehicles: n(vehicles), activity: n(activity), messages: n(messages) },
    retentionDays: settings.photoRetentionDays,
  }
  return json(data)
})

/** Frees space. Jobs, customers and money are never deleted here: they are the business history. */
adminRouter.on('POST', 'storage/cleanup', async ({ env, user, request }) => {
  ownerOnly(user)
  const b = await readBody<{ target: 'photos' | 'activity' | 'messages'; olderThanDays: number; includeKept: boolean }>(request)
  const days = int(b.olderThanDays)
  if (days == null || days < 0 || days > 3650) fail(400, 'Elige un periodo válido')
  const cut = new Date(Date.now() - days! * 864e5).toISOString()
  let removed = 0
  if (b.target === 'photos') {
    const { results } = await env.DB.prepare(`SELECT id, media_key FROM job_photos WHERE created_at < ?${b.includeKept ? '' : ' AND keep = 0'} LIMIT 500`).bind(cut).all<{ id: string; media_key: string }>()
    for (const p of results) {
      await deleteMedia(env, p.media_key)
      await env.DB.prepare('DELETE FROM job_photos WHERE id = ?').bind(p.id).run()
      removed++
    }
  } else if (b.target === 'activity') {
    if (days! < 30) fail(400, 'El historial de cambios se guarda mínimo 30 días')
    removed = (await env.DB.prepare('DELETE FROM activity WHERE created_at < ?').bind(cut).run()).meta.changes ?? 0
  } else if (b.target === 'messages') {
    removed = (await env.DB.prepare('DELETE FROM message_log WHERE sent_at < ?').bind(cut).run()).meta.changes ?? 0
  } else fail(400, 'Acción no válida')
  await logStmt(env.DB, user, 'cleanup', 'storage', null, { target: b.target, days, removed }).run()
  return json({ removed })
})


