import { displayPlate, formatMoney, formatTime, methodLabel, statusLabel, vehicleLabel } from '../shared/format'
import { addDays, daysBetween, isValidDay, localMinutes, todayLocal } from '../shared/time'
import type { Advance, Expense, OwnerDashboard, PayMethod, Payout, Report, ReportRow, SessionUser, Supply, WasherDay, WasherSummary, WorkerBalance } from '../shared/types'
import { loadJobs, loadSettings, toWorker } from './data'
import { json } from './http'
import { fail, logStmt, money, now, ownerOnly, readBody, Router, str, uid, type Row } from './lib'
import { sendPush } from './push'

/*
 * The money side: what each washer has earned and not been paid, payouts, advances,
 * expenses, the owner's dashboard and reports.
 * A washer's earning per job is frozen when the job is created (share × their % at that moment).
 */

export const moneyRouter = new Router()

const toPayout = (r: Row): Payout => ({
  id: r.id as string,
  userId: r.user_id as string,
  userName: r.user_name as string,
  earnings: r.earnings as number,
  advances: r.advances as number,
  amount: r.amount as number,
  jobsCount: r.jobs_count as number,
  fromDay: (r.from_day as string) ?? null,
  toDay: (r.to_day as string) ?? null,
  method: r.method as PayMethod,
  note: (r.note as string) ?? null,
  createdAt: r.created_at as string,
})

const toSupply = (r: Row): Supply => ({
  id: r.id as string,
  name: r.name as string,
  unit: r.unit as string,
  stock: r.stock as number,
  minStock: r.min_stock as number,
  unitCost: (r.unit_cost as number) ?? null,
  active: !!r.active,
})
export { toSupply }

/** Unpaid earnings and advances of every washer (active ones, plus inactive ones who are still owed money). */
export async function balances(db: D1Database, onlyUser?: string): Promise<WorkerBalance[]> {
  const today = todayLocal()
  const [users, earn, adv, last, todayJobs] = await db.batch([
    db.prepare(`SELECT * FROM users WHERE role = 'washer'${onlyUser ? ' AND id = ?' : ''} ORDER BY name`).bind(...(onlyUser ? [onlyUser] : [])),
    db.prepare(
      "SELECT jw.user_id, COALESCE(SUM(jw.earning), 0) AS earnings, COALESCE(SUM(jw.share), 0) AS produced, COUNT(*) AS jobs, MIN(j.day) AS since FROM job_workers jw JOIN jobs j ON j.id = jw.job_id WHERE jw.payout_id IS NULL AND j.status != 'cancelled' GROUP BY jw.user_id",
    ),
    db.prepare('SELECT user_id, COALESCE(SUM(amount), 0) AS advances FROM advances WHERE payout_id IS NULL GROUP BY user_id'),
    db.prepare('SELECT user_id, MAX(created_at) AS last FROM payouts GROUP BY user_id'),
    db.prepare("SELECT jw.user_id, COUNT(*) AS n FROM job_workers jw JOIN jobs j ON j.id = jw.job_id WHERE j.day = ? AND j.status != 'cancelled' GROUP BY jw.user_id").bind(today),
  ])
  const by = <T extends Row>(rows: T[]) => Object.fromEntries(rows.map(r => [r.user_id as string, r]))
  const e = by(earn.results as Row[])
  const a = by(adv.results as Row[])
  const l = by(last.results as Row[])
  const t = by(todayJobs.results as Row[])
  return (users.results as Row[])
    .map(r => {
      const user = toWorker(r)
      const earnings = (e[user.id]?.earnings as number) ?? 0
      const advances = (a[user.id]?.advances as number) ?? 0
      const since = (e[user.id]?.since as string) ?? null
      return {
        user,
        earnings,
        advances,
        balance: earnings - advances,
        jobs: (e[user.id]?.jobs as number) ?? 0,
        produced: (e[user.id]?.produced as number) ?? 0,
        since,
        lastPayoutAt: (l[user.id]?.last as string) ?? null,
        due: user.payEveryDays > 0 && earnings > 0 && !!since && daysBetween(since, today) >= user.payEveryDays - 1,
        todayJobs: (t[user.id]?.n as number) ?? 0,
      }
    })
    .filter(b => b.user.active || b.balance !== 0 || b.earnings > 0)
}

async function dayStats(db: D1Database, userId: string, from: string, to: string): Promise<WasherDay[]> {
  const { results } = await db
    .prepare(
      "SELECT j.day, COUNT(*) AS jobs, COALESCE(SUM(jw.share), 0) AS produced, COALESCE(SUM(jw.earning), 0) AS earned FROM job_workers jw JOIN jobs j ON j.id = jw.job_id WHERE jw.user_id = ? AND j.status != 'cancelled' AND j.day BETWEEN ? AND ? GROUP BY j.day ORDER BY j.day",
    )
    .bind(userId, from, to)
    .all<Row>()
  return results.map(r => ({ day: r.day as string, jobs: r.jobs as number, produced: r.produced as number, earned: r.earned as number }))
}

/** A washer's own numbers (the owner can ask for any washer with ?user=). */
moneyRouter.on('GET', 'me/summary', async ({ env, user, url }) => {
  const userId = user.role === 'owner' ? (url.searchParams.get('user') ?? fail(400, 'Falta el lavador')) : user.id
  const db = env.DB
  const today = todayLocal()
  const [bal] = await balances(db, userId as string)
  const week = await dayStats(db, userId as string, addDays(today, -6), today)
  const last = await db.prepare('SELECT p.*, u.name AS user_name FROM payouts p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 1').bind(userId).first<Row>()
  const filled: WasherDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6)
    return week.find(w => w.day === d) ?? { day: d, jobs: 0, produced: 0, earned: 0 }
  })
  const data: WasherSummary = {
    today: filled[6],
    pending: { earnings: bal?.earnings ?? 0, advances: bal?.advances ?? 0, balance: bal?.balance ?? 0, jobs: bal?.jobs ?? 0, since: bal?.since ?? null },
    lastPayout: last ? toPayout(last) : null,
    week: filled,
  }
  return json(data)
})

/** Washer's own payouts and advances history. */
moneyRouter.on('GET', 'me/payments', async ({ env, user, url }) => {
  const userId = user.role === 'owner' ? (url.searchParams.get('user') ?? user.id) : user.id
  const [p, a] = await env.DB.batch([
    env.DB.prepare('SELECT p.*, u.name AS user_name FROM payouts p JOIN users u ON u.id = p.user_id WHERE p.user_id = ? ORDER BY p.created_at DESC LIMIT 60').bind(userId),
    env.DB.prepare('SELECT a.*, u.name AS user_name FROM advances a JOIN users u ON u.id = a.user_id WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 60').bind(userId),
  ])
  return json({ payouts: (p.results as Row[]).map(toPayout), advances: (a.results as Row[]).map(toAdvance) })
})

const toAdvance = (r: Row): Advance => ({
  id: r.id as string,
  userId: r.user_id as string,
  userName: r.user_name as string,
  amount: r.amount as number,
  note: (r.note as string) ?? null,
  day: r.day as string,
  settled: !!r.payout_id,
  createdAt: r.created_at as string,
})

// ---------------------------------------------------------------- owner: balances & payouts

moneyRouter.on('GET', 'balances', async ({ env, user }) => {
  ownerOnly(user)
  return json(await balances(env.DB))
})

moneyRouter.on('GET', 'payouts', async ({ env, user, url }) => {
  ownerOnly(user)
  const who = url.searchParams.get('user')
  const { results } = await env.DB.prepare(`SELECT p.*, u.name AS user_name FROM payouts p JOIN users u ON u.id = p.user_id${who ? ' WHERE p.user_id = ?' : ''} ORDER BY p.created_at DESC LIMIT 100`)
    .bind(...(who ? [who] : []))
    .all<Row>()
  return json(results.map(toPayout))
})

/** Pays a washer everything pending up to a day (default today), discounting unsettled advances. */
moneyRouter.on('POST', 'payouts', async ({ env, user, request, ctx }) => {
  ownerOnly(user)
  const db = env.DB
  const b = await readBody<{ userId: string; method: PayMethod; note: string; upToDay: string }>(request)
  if (b.method !== 'cash' && b.method !== 'transfer') fail(400, 'Elige cómo le pagaste')
  const upTo = isValidDay(b.upToDay) ? b.upToDay : todayLocal()
  const washer = await db.prepare("SELECT * FROM users WHERE id = ? AND role = 'washer'").bind(String(b.userId ?? '')).first<Row>()
  if (!washer) fail(404, 'No se encontró ese lavador')
  const sums = await db
    .prepare(
      "SELECT COALESCE(SUM(jw.earning), 0) AS earnings, COUNT(*) AS jobs, MIN(j.day) AS from_day, MAX(j.day) AS to_day FROM job_workers jw JOIN jobs j ON j.id = jw.job_id WHERE jw.user_id = ? AND jw.payout_id IS NULL AND j.status != 'cancelled' AND j.day <= ?",
    )
    .bind(washer!.id, upTo)
    .first<{ earnings: number; jobs: number; from_day: string | null; to_day: string | null }>()
  const adv = await db.prepare('SELECT COALESCE(SUM(amount), 0) AS a FROM advances WHERE user_id = ? AND payout_id IS NULL').bind(washer!.id).first<{ a: number }>()
  const earnings = sums?.earnings ?? 0
  const advances = adv?.a ?? 0
  if (!earnings && !advances) fail(400, 'No tiene nada pendiente por pagar')
  const amount = earnings - advances
  if (amount < 0) fail(400, `Los adelantos (${formatMoney(advances)}) son más que lo ganado (${formatMoney(earnings)}). Espera a que trabaje más o borra un adelanto.`)
  const id = uid()
  const stamp = now()
  await db.batch([
    db
      .prepare('INSERT INTO payouts (id, user_id, earnings, advances, amount, jobs_count, from_day, to_day, method, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, washer!.id, earnings, advances, amount, sums?.jobs ?? 0, sums?.from_day ?? null, sums?.to_day ?? null, b.method, str(b.note, 200), user.id, stamp),
    db
      .prepare("UPDATE job_workers SET payout_id = ? WHERE user_id = ? AND payout_id IS NULL AND job_id IN (SELECT id FROM jobs WHERE status != 'cancelled' AND day <= ?)")
      .bind(id, washer!.id, upTo),
    db.prepare('UPDATE advances SET payout_id = ? WHERE user_id = ? AND payout_id IS NULL').bind(id, washer!.id),
    logStmt(db, user, 'payout', 'user', washer!.id as string, { name: washer!.name, amount, earnings, advances }),
  ])
  ctx.waitUntil(sendPush(env, [washer!.id as string], { title: `Te pagaron ${formatMoney(amount)} 💸`, body: `${sums?.jobs ?? 0} servicios${advances ? `, menos ${formatMoney(advances)} de adelantos` : ''}. ¡Gracias por tu trabajo!`, url: '/mi-dia', tag: 'payout' }))
  const row = await db.prepare('SELECT p.*, u.name AS user_name FROM payouts p JOIN users u ON u.id = p.user_id WHERE p.id = ?').bind(id).first<Row>()
  return json(toPayout(row!), { status: 201 })
})

/** Undo a payout (a mistake): its jobs and advances go back to pending. */
moneyRouter.on('DELETE', 'payouts/:id', async ({ env, user, params }) => {
  ownerOnly(user)
  const db = env.DB
  const p = await db.prepare('SELECT p.*, u.name AS user_name FROM payouts p JOIN users u ON u.id = p.user_id WHERE p.id = ?').bind(params[0]).first<Row>()
  if (!p) fail(404, 'Ese pago ya no existe')
  await db.batch([
    db.prepare('UPDATE job_workers SET payout_id = NULL WHERE payout_id = ?').bind(params[0]),
    db.prepare('UPDATE advances SET payout_id = NULL WHERE payout_id = ?').bind(params[0]),
    db.prepare('DELETE FROM payouts WHERE id = ?').bind(params[0]),
    logStmt(db, user, 'undo_payout', 'user', p!.user_id as string, { name: p!.user_name, amount: p!.amount }),
  ])
  return json({ ok: true })
})

// ---------------------------------------------------------------- advances

moneyRouter.on('GET', 'advances', async ({ env, user }) => {
  ownerOnly(user)
  const { results } = await env.DB.prepare('SELECT a.*, u.name AS user_name FROM advances a JOIN users u ON u.id = a.user_id ORDER BY a.payout_id IS NOT NULL, a.created_at DESC LIMIT 100').all<Row>()
  return json(results.map(toAdvance))
})

export async function createAdvance(db: D1Database, user: SessionUser, userId: string, amount: number, note: string | null) {
  const washer = await db.prepare("SELECT id, name FROM users WHERE id = ? AND role = 'washer'").bind(userId).first<{ id: string; name: string }>()
  if (!washer) fail(404, 'No se encontró ese lavador')
  const id = uid()
  return {
    id,
    stmts: [
      db.prepare('INSERT INTO advances (id, user_id, amount, note, day, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, userId, amount, note, todayLocal(), user.id, now()),
      logStmt(db, user, 'advance', 'user', userId, { name: washer!.name, amount, note }),
    ],
  }
}

moneyRouter.on('POST', 'advances', async ({ env, user, request }) => {
  ownerOnly(user)
  const b = await readBody<{ userId: string; amount: number; note: string }>(request)
  const amount = money(b.amount)
  if (!amount) fail(400, 'Escribe el valor del adelanto')
  const { stmts } = await createAdvance(env.DB, user, String(b.userId ?? ''), amount!, str(b.note, 200))
  await env.DB.batch(stmts)
  return json({ ok: true }, { status: 201 })
})

moneyRouter.on('DELETE', 'advances/:id', async ({ env, user, params }) => {
  ownerOnly(user)
  const a = await env.DB.prepare('SELECT * FROM advances WHERE id = ?').bind(params[0]).first<Row>()
  if (!a) fail(404, 'Ese adelanto ya no existe')
  if (a!.payout_id) fail(409, 'Ese adelanto ya se descontó en un pago. Deshaz el pago primero.')
  await env.DB.batch([env.DB.prepare('DELETE FROM advances WHERE id = ?').bind(params[0]), logStmt(env.DB, user, 'delete_advance', 'user', a!.user_id as string, { amount: a!.amount })])
  return json({ ok: true })
})

// ---------------------------------------------------------------- expenses

const toExpense = (r: Row): Expense => ({
  id: r.id as string,
  day: r.day as string,
  category: r.category as string,
  description: (r.description as string) ?? null,
  amount: r.amount as number,
  method: r.method as PayMethod,
  createdAt: r.created_at as string,
})

function range(url: URL) {
  const today = todayLocal()
  const from = url.searchParams.get('from') ?? today
  const to = url.searchParams.get('to') ?? today
  if (!isValidDay(from) || !isValidDay(to) || from > to) fail(400, 'Fechas no válidas')
  if (daysBetween(from, to) > 400) fail(400, 'Elige un periodo de máximo un año')
  return { from, to }
}

moneyRouter.on('GET', 'expenses', async ({ env, user, url }) => {
  ownerOnly(user)
  const { from, to } = range(url)
  const { results } = await env.DB.prepare('SELECT * FROM expenses WHERE day BETWEEN ? AND ? ORDER BY day DESC, created_at DESC').bind(from, to).all<Row>()
  return json(results.map(toExpense))
})

moneyRouter.on('POST', 'expenses', async ({ env, user, request }) => {
  ownerOnly(user)
  const b = await readBody<{ day: string; category: string; description: string; amount: number; method: PayMethod }>(request)
  const amount = money(b.amount)
  const category = str(b.category, 40)
  if (!amount || !category) fail(400, 'Escribe el valor y la categoría')
  if (b.method !== 'cash' && b.method !== 'transfer') fail(400, 'Elige cómo se pagó')
  const day = isValidDay(b.day) ? b.day : todayLocal()
  const id = uid()
  await env.DB.batch([
    env.DB.prepare('INSERT INTO expenses (id, day, category, description, amount, method, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, day, category, str(b.description, 200), amount, b.method, user.id, now()),
    logStmt(env.DB, user, 'expense', 'expense', id, { category, amount }),
  ])
  return json({ ok: true }, { status: 201 })
})

moneyRouter.on('DELETE', 'expenses/:id', async ({ env, user, params }) => {
  ownerOnly(user)
  const e = await env.DB.prepare('SELECT * FROM expenses WHERE id = ?').bind(params[0]).first<Row>()
  if (!e) fail(404, 'Ese gasto ya no existe')
  await env.DB.batch([env.DB.prepare('DELETE FROM expenses WHERE id = ?').bind(params[0]), logStmt(env.DB, user, 'delete_expense', 'expense', params[0], { category: e!.category, amount: e!.amount })])
  return json({ ok: true })
})

// ---------------------------------------------------------------- dashboard

moneyRouter.on('GET', 'dashboard', async ({ env, user, url }) => {
  ownerOnly(user)
  const db = env.DB
  const day = url.searchParams.get('day') ?? todayLocal()
  if (!isValidDay(day)) fail(400, 'Fecha no válida')
  const prev = addDays(day, -7)
  const settings = await loadSettings(db)
  const [totals, prevTotals, cost, exp, low] = await db.batch([
    db
      .prepare(
        "SELECT COUNT(CASE WHEN status != 'cancelled' THEN 1 END) AS jobs, COUNT(CASE WHEN status = 'cancelled' THEN 1 END) AS cancelled, COALESCE(SUM(CASE WHEN status != 'cancelled' THEN total END), 0) AS income, COALESCE(SUM(CASE WHEN status != 'cancelled' AND paid = 1 AND payment_method = 'cash' THEN total END), 0) AS cash, COALESCE(SUM(CASE WHEN status != 'cancelled' AND paid = 1 AND payment_method = 'transfer' THEN total END), 0) AS transfer, COALESCE(SUM(CASE WHEN status != 'cancelled' AND paid = 0 THEN total END), 0) AS pending FROM jobs WHERE day = ?",
      )
      .bind(day),
    db.prepare("SELECT COUNT(*) AS jobs, COALESCE(SUM(total), 0) AS income FROM jobs WHERE day = ? AND status != 'cancelled'").bind(prev),
    db.prepare("SELECT COALESCE(SUM(jw.earning), 0) AS c FROM job_workers jw JOIN jobs j ON j.id = jw.job_id WHERE j.day = ? AND j.status != 'cancelled'").bind(day),
    db.prepare('SELECT COALESCE(SUM(amount), 0) AS e FROM expenses WHERE day = ?').bind(day),
    db.prepare('SELECT * FROM supplies WHERE active = 1 AND min_stock > 0 AND stock <= min_stock ORDER BY name'),
  ])
  const t = totals.results[0] as Row
  const p = prevTotals.results[0] as Row
  const workersCost = ((cost.results[0] as Row).c as number) ?? 0
  const [bal, active] = await Promise.all([balances(db), loadJobs(db, "(j.status IN ('waiting','washing','ready') OR (j.status = 'delivered' AND j.paid = 0))", [], user, settings, 'j.created_at ASC')])
  const data: OwnerDashboard = {
    day,
    income: t.income as number,
    collected: { cash: t.cash as number, transfer: t.transfer as number },
    pendingCollection: t.pending as number,
    workersCost,
    profit: (t.income as number) - workersCost,
    expenses: ((exp.results[0] as Row).e as number) ?? 0,
    jobs: t.jobs as number,
    cancelled: t.cancelled as number,
    compare: { day: prev, income: p.income as number, jobs: p.jobs as number },
    balances: bal,
    active: active.filter(j => j.status !== 'delivered'),
    toCollect: active.filter(j => !j.paid && (j.status === 'ready' || j.status === 'delivered')),
    lowStock: (low.results as Row[]).map(toSupply),
  }
  return json(data)
})

// ---------------------------------------------------------------- reports

const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`

moneyRouter.on('GET', 'reports', async ({ env, user, url }) => {
  ownerOnly(user)
  const db = env.DB
  const { from, to } = range(url)
  const [jobs, workers, services, expenses] = await db.batch([
    db.prepare('SELECT id, day, total, paid, payment_method, created_at FROM jobs WHERE day BETWEEN ? AND ? AND status != \'cancelled\'').bind(from, to),
    db
      .prepare(
        "SELECT u.id, u.name, COUNT(*) AS jobs, COALESCE(SUM(jw.share), 0) AS produced, COALESCE(SUM(jw.earning), 0) AS earned FROM job_workers jw JOIN jobs j ON j.id = jw.job_id JOIN users u ON u.id = jw.user_id WHERE j.day BETWEEN ? AND ? AND j.status != 'cancelled' GROUP BY u.id ORDER BY produced DESC",
      )
      .bind(from, to),
    db
      .prepare(
        "SELECT js.name, COUNT(*) AS n, COALESCE(SUM(js.price), 0) AS income FROM job_services js JOIN jobs j ON j.id = js.job_id WHERE j.day BETWEEN ? AND ? AND j.status != 'cancelled' GROUP BY js.name ORDER BY income DESC",
      )
      .bind(from, to),
    db.prepare('SELECT category, COUNT(*) AS n, COALESCE(SUM(amount), 0) AS total FROM expenses WHERE day BETWEEN ? AND ? GROUP BY category ORDER BY total DESC').bind(from, to),
  ])
  const rows = jobs.results as Row[]
  const income = rows.reduce((a, r) => a + (r.total as number), 0)
  const workersCost = (workers.results as Row[]).reduce((a, r) => a + (r.earned as number), 0)
  const expensesTotal = (expenses.results as Row[]).reduce((a, r) => a + (r.total as number), 0)
  const byDayMap = new Map<string, ReportRow>()
  for (let d = from; d <= to; d = addDays(d, 1)) byDayMap.set(d, { key: d, label: d, jobs: 0, income: 0 })
  const byHourMap = new Map<number, ReportRow>()
  let cash = 0
  let transfer = 0
  for (const r of rows) {
    const d = byDayMap.get(r.day as string)
    if (d) {
      d.jobs++
      d.income += r.total as number
    }
    const h = Math.floor(localMinutes(r.created_at as string) / 60)
    const hr = byHourMap.get(h) ?? { key: String(h), label: hourLabel(h), jobs: 0, income: 0 }
    hr.jobs++
    hr.income += r.total as number
    byHourMap.set(h, hr)
    if (r.paid && r.payment_method === 'cash') cash += r.total as number
    if (r.paid && r.payment_method === 'transfer') transfer += r.total as number
  }
  const data: Report = {
    from,
    to,
    income,
    collected: { cash, transfer },
    workersCost,
    expenses: expensesTotal,
    net: income - workersCost - expensesTotal,
    jobs: rows.length,
    avgTicket: rows.length ? Math.round(income / rows.length) : 0,
    byDay: [...byDayMap.values()],
    byWorker: (workers.results as Row[]).map(r => ({ key: r.id as string, label: r.name as string, jobs: r.jobs as number, income: r.produced as number, extra: r.earned as number })),
    byService: (services.results as Row[]).map(r => ({ key: r.name as string, label: r.name as string, jobs: r.n as number, income: r.income as number })),
    byHour: [...byHourMap.values()].sort((a, z) => Number(a.key) - Number(z.key)),
    byExpense: (expenses.results as Row[]).map(r => ({ key: r.category as string, label: r.category as string, jobs: r.n as number, income: r.total as number })),
  }
  return json(data)
})

/** CSV (opens in Excel / Google Sheets) with every job of the period. */
moneyRouter.on('GET', 'export/jobs', async ({ env, user, url }) => {
  ownerOnly(user)
  const db = env.DB
  const { from, to } = range(url)
  const settings = await loadSettings(db)
  const jobs = await loadJobs(db, 'j.day BETWEEN ? AND ?', [from, to], user, settings, 'j.created_at ASC', 20000)
  const cell = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const header = ['Fecha', 'Hora', 'Placa', 'Tipo', 'Cliente', 'Celular', 'Servicios', 'Valor', 'Estado', 'Pagado', 'Medio de pago', 'Lavadores', 'Pago a lavadores', 'Ganancia', 'Notas']
  const lines = jobs.map(j => {
    const cost = j.status === 'cancelled' ? 0 : j.workers.reduce((a, w) => a + (w.earning ?? 0), 0)
    return [
      j.day,
      formatTime(j.createdAt),
      displayPlate(j.plate),
      vehicleLabel[j.vehicleType],
      j.customerName,
      j.customerPhone,
      j.services.map(s => s.name).join(' + '),
      j.total,
      statusLabel[j.status],
      j.paid ? 'Sí' : 'No',
      j.paymentMethod ? methodLabel[j.paymentMethod] : '',
      j.workers.map(w => w.name).join(' y '),
      cost,
      j.status === 'cancelled' ? 0 : j.total - cost,
      j.notes,
    ]
      .map(cell)
      .join(';')
  })
  // BOM so Excel reads the accents correctly; ";" because Excel in Spanish uses it as the separator.
  const body = `\uFEFF${header.join(';')}\n${lines.join('\n')}\n`
  return new Response(body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="servicios-${from}-a-${to}.csv"`,
      'cache-control': 'no-store',
    },
  })
})


