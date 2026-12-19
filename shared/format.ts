import type { JobStatus, PayMethod, ServiceVehicleType, VehicleType } from './types'

const TZ = 'America/Bogota'

const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })
/** "$ 20.000" → "$20.000" */
export const formatMoney = (n: number | null | undefined) => (n == null ? '—' : money.format(n).replace(/\s/g, ''))

/** "$617 mil" style for tight spots. */
export const formatMoneyShort = (n: number) => (Math.abs(n) >= 1_000_000 ? `$${(n / 1_000_000).toFixed(1).replace('.', ',')} M` : formatMoney(n))

const timeFmt = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, hour: 'numeric', minute: '2-digit', hour12: true })
/** "3:40 p. m." */
export const formatTime = (iso: string) => timeFmt.format(new Date(iso)).replace(/\s+/g, ' ')

const longFmt = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' })
/** "sábado 19 de diciembre" */
export const formatLongDate = (iso: string) => longFmt.format(new Date(iso)).replace(',', '')

const shortFmt = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' })
/** "sáb 19 dic" */
export const formatShortDate = (iso: string) => shortFmt.format(new Date(iso)).replace(/[.,]/g, '')

const dayMonthFmt = new Intl.DateTimeFormat('es-CO', { timeZone: TZ, day: 'numeric', month: 'short' })
/** "19 dic" */
export const formatDayMonth = (iso: string) => dayMonthFmt.format(new Date(iso)).replace(/\./g, '')

/** Local day "YYYY-MM-DD" as an instant at noon, handy for the formatters above. */
export const dayToIso = (day: string) => `${day}T17:00:00.000Z`

export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "jjr-881" → "JJR881" */
export const normalizePlate = (p: string) => p.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
/** "JJR881" → "JJR 881" */
export const displayPlate = (p: string) => (/^[A-Z]{3}\d{2,3}[A-Z]?$/.test(p) ? `${p.slice(0, 3)} ${p.slice(3)}` : p)

export const vehicleLabel: Record<VehicleType, string> = { car: 'Carro', suv: 'Camioneta', moto: 'Moto' }
export const vehicleNoun: Record<VehicleType, string> = { car: 'carro', suv: 'camioneta', moto: 'moto' }
export const serviceVehicleLabel: Record<ServiceVehicleType, string> = { car: 'Carro', suv: 'Camioneta', moto: 'Moto', any: 'Todos' }

export const statusLabel: Record<JobStatus, string> = {
  waiting: 'En espera',
  washing: 'Lavando',
  ready: 'Listo',
  delivered: 'Entregado',
  cancelled: 'Anulado',
}

export const methodLabel: Record<PayMethod, string> = { cash: 'Efectivo', transfer: 'Transferencia' }

export const payEveryLabel = (d: number) => (d === 0 ? 'Acumulado (cuando el dueño decida)' : d === 1 ? 'Diario' : d === 7 ? 'Semanal' : `Cada ${d} días`)

export const formatBytes = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : b < 1024 ** 3 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${(b / 1024 ** 3).toFixed(2)} GB`)

/** Replaces {placeholders} in a WhatsApp template. */
export function fillTemplate(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m)
}
