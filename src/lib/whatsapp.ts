import { displayPlate, fillTemplate, firstName, formatMoney, vehicleNoun } from '@shared/format'
import { daysBetween, localDay, todayLocal } from '@shared/time'
import type { Job, Settings, VehicleType } from '@shared/types'
import { api } from './api'

/*
 * WhatsApp only through wa.me links with the message already written: the owner (or washer) presses send.
 * No bots, no Meta API — the business number is never at risk of being blocked.
 */

export const waLink = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`

export function readyMessage(settings: Settings, job: Job) {
  return fillTemplate(settings.messages.ready, {
    nombre: job.customerName ? firstName(job.customerName) : '',
    vehiculo: vehicleNoun[job.vehicleType],
    placa: displayPlate(job.plate),
    negocio: settings.businessName,
    total: formatMoney(job.total),
  })
    .replace(/\s{2,}/g, ' ')
    .replace(' 👋', ' 👋')
}

export function thanksMessage(settings: Settings, job: Job) {
  return fillTemplate(settings.messages.thanks, {
    nombre: job.customerName ? firstName(job.customerName) : '',
    vehiculo: vehicleNoun[job.vehicleType],
    placa: displayPlate(job.plate),
    negocio: settings.businessName,
    total: formatMoney(job.total),
  }).replace(/\s{2,}/g, ' ')
}

export function reminderMessage(settings: Settings, c: { name: string; lastVisit: string | null; plate?: string; vehicleType?: VehicleType }) {
  const days = c.lastVisit ? daysBetween(c.lastVisit, todayLocal()) : settings.reminderDays
  return fillTemplate(settings.messages.reminder, {
    nombre: firstName(c.name),
    dias: String(days),
    vehiculo: c.vehicleType ? vehicleNoun[c.vehicleType] : 'vehículo',
    placa: c.plate ? displayPlate(c.plate) : '',
    negocio: settings.businessName,
  })
    .replace(/\(\)/g, '')
    .replace(/\s{2,}/g, ' ')
}

/** Logs the message (best effort) so the app shows it was sent. */
export function logMessage(template: 'ready' | 'reminder' | 'thanks', customerId: string | null, jobId: string | null) {
  api('app/messages', { body: { template, customerId, jobId } }).catch(() => {})
}

export const sentToday = (iso: string | null) => !!iso && localDay(iso) === todayLocal()
