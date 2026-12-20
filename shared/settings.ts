import type { Settings } from './types'

export const DEFAULT_SETTINGS: Settings = {
  businessName: 'Lava Autos La 11',
  businessPhone: '',
  address: '',
  defaultPct: 50,
  editWindowMin: 20,
  photoRetentionDays: 30,
  reminderDays: 20,
  loyaltyEvery: 0,
  messages: {
    ready: 'Hola {nombre} 👋 Tu {vehiculo} de placa {placa} ya está listo en {negocio} 🚿✨ Total: {total}. ¡Te esperamos!',
    reminder: 'Hola {nombre} 👋 Hace {dias} días no vemos tu {vehiculo} ({placa}) por {negocio}. ¿Le damos una lavada esta semana? 🚿',
    thanks: '¡Gracias por venir a {negocio}, {nombre}! 🙌 Tu {vehiculo} quedó como nuevo. Te esperamos pronto.',
  },
  notifications: { newJob: true, jobReady: true, daySummary: true, lowStock: true, payday: true },
}

/** Merges stored values over the defaults (so new settings get a sensible value). */
export function mergeSettings(stored: Partial<Settings>): Settings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    messages: { ...DEFAULT_SETTINGS.messages, ...(stored.messages ?? {}) },
    notifications: { ...DEFAULT_SETTINGS.notifications, ...(stored.notifications ?? {}) },
  }
}
