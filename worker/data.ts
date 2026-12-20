import { mergeSettings } from '../shared/settings'
import type { Job, JobStatus, PayMethod, SessionUser, Settings, VehicleType, Worker } from '../shared/types'
import type { Row } from './lib'

export async function loadSettings(db: D1Database): Promise<Settings> {
  const { results } = await db.prepare('SELECT key, value FROM settings').all<{ key: string; value: string }>()
  const stored: Record<string, unknown> = {}
  for (const r of results) {
    try {
      stored[r.key] = JSON.parse(r.value)
    } catch {
      // Ignore a broken value: the default is used instead.
    }
  }
  return mergeSettings(stored as Partial<Settings>)
}

export const toWorker = (r: Row): Worker => ({
  id: r.id as string,
  name: r.name as string,
  username: r.username as string,
  role: r.role as Worker['role'],
  phone: (r.phone as string) ?? null,
  commissionPct: r.commission_pct as number,
  payEveryDays: r.pay_every_days as number,
  color: r.color as string,
  active: !!r.active,
  createdAt: r.created_at as string,
})

/**
 * Loads jobs with services, washers, photos and messages.
 * A washer only sees their own earning; other washers' money stays hidden.
 */
export async function loadJobs(db: D1Database, where: string, binds: unknown[], viewer: SessionUser, settings: Settings, order = 'j.created_at DESC', limit = 300): Promise<Job[]> {
  const { results } = await db
    .prepare(
      `SELECT j.*, v.brand, v.key_code, c.name AS customer_name, c.phone AS customer_phone, u.name AS created_by_name
       FROM jobs j
       JOIN vehicles v ON v.id = j.vehicle_id
       LEFT JOIN customers c ON c.id = j.customer_id
       JOIN users u ON u.id = j.created_by
       WHERE ${where} ORDER BY ${order} LIMIT ${limit}`,
    )
    .bind(...binds)
    .all<Row>()
  if (!results.length) return []
  const ids = results.map(r => r.id as string)
  // D1 allows up to 100 bound parameters per query: load the children in chunks.
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 90) chunks.push(ids.slice(i, i + 90))
  const lines: Row[] = []
  const workers: Row[] = []
  const photos: Row[] = []
  const msgs: Row[] = []
  for (const chunk of chunks) {
    const marks = chunk.map(() => '?').join(',')
    const [l, w, p, m] = await db.batch([
      db.prepare(`SELECT * FROM job_services WHERE job_id IN (${marks}) ORDER BY sort`).bind(...chunk),
      db.prepare(`SELECT jw.*, u.name FROM job_workers jw JOIN users u ON u.id = jw.user_id WHERE jw.job_id IN (${marks}) ORDER BY u.name`).bind(...chunk),
      db.prepare(`SELECT * FROM job_photos WHERE job_id IN (${marks}) ORDER BY created_at`).bind(...chunk),
      db.prepare(`SELECT job_id, template FROM message_log WHERE job_id IN (${marks})`).bind(...chunk),
    ])
    lines.push(...(l.results as Row[]))
    workers.push(...(w.results as Row[]))
    photos.push(...(p.results as Row[]))
    msgs.push(...(m.results as Row[]))
  }
  const editUntil = Date.now() - settings.editWindowMin * 60_000
  const isOwner = viewer.role === 'owner'
  return results.map(r => {
    const status = r.status as JobStatus
    const open = status !== 'cancelled' && !(status === 'delivered' && r.paid)
    return {
      id: r.id as string,
      day: r.day as string,
      plate: r.plate as string,
      vehicleType: r.vehicle_type as VehicleType,
      vehicleId: r.vehicle_id as string,
      brand: (r.brand as string) ?? null,
      keyCode: (r.key_code as string) ?? null,
      customerId: (r.customer_id as string) ?? null,
      customerName: (r.customer_name as string) ?? null,
      customerPhone: (r.customer_phone as string) ?? null,
      status,
      total: r.total as number,
      paid: !!r.paid,
      paymentMethod: (r.payment_method as PayMethod) ?? null,
      paidAt: (r.paid_at as string) ?? null,
      notes: (r.notes as string) ?? null,
      services: lines.filter(l => l.job_id === r.id).map(l => ({ serviceId: (l.service_id as string) ?? null, name: l.name as string, price: l.price as number })),
      workers: workers
        .filter(w => w.job_id === r.id)
        .map(w => ({
          userId: w.user_id as string,
          name: w.name as string,
          share: w.share as number,
          pct: w.pct as number,
          earning: isOwner || w.user_id === viewer.id ? (w.earning as number) : null,
          paidOut: !!w.payout_id,
        })),
      photos: photos
        .filter(p => p.job_id === r.id)
        .map(p => ({ id: p.id as string, stage: p.stage as 'arrival' | 'departure', key: p.media_key as string, bytes: p.bytes as number, keep: !!p.keep, createdAt: p.created_at as string })),
      createdBy: r.created_by as string,
      createdByName: r.created_by_name as string,
      createdAt: r.created_at as string,
      updatedAt: r.updated_at as string,
      readyAt: (r.ready_at as string) ?? null,
      deliveredAt: (r.delivered_at as string) ?? null,
      cancelReason: (r.cancel_reason as string) ?? null,
      canEdit: isOwner ? status !== 'cancelled' : open && !r.paid && r.created_by === viewer.id && new Date(r.created_at as string).getTime() > editUntil,
      messages: msgs.filter(m => m.job_id === r.id).map(m => m.template as string),
    }
  })
}
