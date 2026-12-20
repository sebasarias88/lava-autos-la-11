import { api } from './api'

/*
 * Push notifications on the phone. On iPhone they only work when the app is
 * installed on the home screen (Safari → Compartir → Agregar a inicio) — iOS 16.4 or newer.
 */

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on'

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent)

const b64ToBytes = (b64: string) => {
  const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4))
  return Uint8Array.from(s, c => c.charCodeAt(0))
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'))
}

export async function pushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'needs-install'
  if (!('PushManager' in window) || !('Notification' in window) || !('serviceWorker' in navigator)) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  return sub && Notification.permission === 'granted' ? 'on' : 'off'
}

/** Must run from a tap (iOS asks for permission only after a user gesture). */
export async function enablePush(): Promise<void> {
  const { publicKey, configured } = await api<{ publicKey: string | null; configured: boolean }>('app/push/key')
  if (!configured || !publicKey) throw new Error('Falta configurar las notificaciones en el servidor (pnpm setup:push).')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') throw new Error('No diste permiso. Puedes activarlo en Ajustes → Notificaciones → Lava Autos La 11.')
  const reg = await registration()
  if (!reg) throw new Error('Este navegador no permite notificaciones.')
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) }))
  const json = sub.toJSON()
  await api('app/push/subscribe', { body: { endpoint: json.endpoint, keys: json.keys, device: `${isIos() ? 'iPhone' : navigator.platform} · ${new Date().toLocaleDateString('es-CO')}` } })
}

export async function disablePush(): Promise<void> {
  const reg = await registration()
  const sub = await reg?.pushManager.getSubscription()
  if (sub) {
    await api('app/push/unsubscribe', { body: { endpoint: sub.endpoint } })
    await sub.unsubscribe()
  }
}

/** Number on the app icon (vehicles ready to collect). Silently ignored where unsupported. */
export function setBadge(n: number) {
  const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
  if (n > 0) nav.setAppBadge?.(n).catch(() => {})
  else nav.clearAppBadge?.().catch(() => {})
}
