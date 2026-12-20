import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellRing, Download, HardDrive, Share, ShieldCheck, Smartphone } from 'lucide-react'
import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { formatBytes, formatMoney, formatShortDate, formatTime } from '@shared/format'
import type { Activity, NotificationSettings, Settings, StorageSummary } from '@shared/types'
import { BackLink, PageHeader } from '@/components/brand'
import { ease, Page } from '@/components/motion'
import { useConfirm } from '@/components/confirm'
import { useToast } from '@/components/toast'
import { Button, Card, cx, ErrorBox, Field, Picker, SkeletonList, TextArea, TextInput, Toggle } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { disablePush, enablePush, isStandalone, pushState, type PushState } from '@/lib/push'
import { keys, useAuth, useBootstrap } from '@/lib/queries'
import { LogoutButton } from './More'

// ---------------------------------------------------------------- business settings

export function SettingsPage() {
  const { data: boot } = useBootstrap()
  return (
    <Page>
      <BackLink />
      <PageHeader title="Ajustes" />
      {!boot ? <SkeletonList rows={4} /> : <SettingsForm initial={boot.settings} />}
    </Page>
  )
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [s, setS] = useState(initial)
  const qc = useQueryClient()
  const toast = useToast()
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS(x => ({ ...x, [k]: v }))
  const save = useMutation({
    mutationFn: () => api<Settings>('app/settings', { method: 'PUT', body: s }),
    onSuccess: async v => {
      setS(v)
      await qc.invalidateQueries({ queryKey: keys.bootstrap })
      toast('Ajustes guardados')
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  const numberField = (k: 'defaultPct' | 'editWindowMin' | 'photoRetentionDays' | 'reminderDays' | 'loyaltyEvery') => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value.replace(/\D/g, '')) || 0)
  return (
    <div className="flex flex-col gap-5 pb-24 lg:max-w-2xl">
      <Card className="flex flex-col gap-4">
        <h2 className="font-bold">El negocio</h2>
        <Field label="Nombre" htmlFor="bn">
          <TextInput id="bn" value={s.businessName} onChange={e => set('businessName', e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Celular" htmlFor="bp">
            <TextInput id="bp" type="tel" value={s.businessPhone} onChange={e => set('businessPhone', e.target.value)} />
          </Field>
          <Field label="Dirección" htmlFor="ba">
            <TextInput id="ba" value={s.address} onChange={e => set('address', e.target.value)} placeholder="Calle 11…" />
          </Field>
        </div>
      </Card>
      <Card className="flex flex-col gap-4">
        <h2 className="font-bold">Lavadores</h2>
        <Field label="Porcentaje para lavadores nuevos" htmlFor="dp" hint="Cada lavador puede tener el suyo en Más → Lavadores.">
          <TextInput id="dp" inputMode="numeric" value={String(s.defaultPct)} onChange={numberField('defaultPct')} />
        </Field>
        <Field label="Minutos que un lavador puede corregir o anular lo que registró" htmlFor="ew" hint="Después solo tú puedes cambiarlo. Todo queda en Actividad.">
          <TextInput id="ew" inputMode="numeric" value={String(s.editWindowMin)} onChange={numberField('editWindowMin')} />
        </Field>
      </Card>
      <Card className="flex flex-col gap-4">
        <h2 className="font-bold">Clientes</h2>
        <Field label="Recordar a clientes que no vienen hace (días)" htmlFor="rd">
          <TextInput id="rd" inputMode="numeric" value={String(s.reminderDays)} onChange={numberField('reminderDays')} />
        </Field>
        <Field label="Fidelidad: avisar cada cuántas lavadas le toca una gratis" htmlFor="le" hint="0 = apagado. Ej: 10 → la lavada #10 se avisa al registrarla.">
          <TextInput id="le" inputMode="numeric" value={String(s.loyaltyEvery)} onChange={numberField('loyaltyEvery')} />
        </Field>
        <p className="text-sm text-muted">
          En los mensajes puedes usar: <code className="rounded bg-chip px-1">{'{nombre}'}</code> <code className="rounded bg-chip px-1">{'{placa}'}</code> <code className="rounded bg-chip px-1">{'{vehiculo}'}</code>{' '}
          <code className="rounded bg-chip px-1">{'{total}'}</code> <code className="rounded bg-chip px-1">{'{dias}'}</code> <code className="rounded bg-chip px-1">{'{negocio}'}</code>
        </p>
        <Field label="Mensaje: vehículo listo" htmlFor="mr">
          <TextArea id="mr" value={s.messages.ready} onChange={e => set('messages', { ...s.messages, ready: e.target.value })} />
        </Field>
        <Field label="Mensaje: recordatorio" htmlFor="mrem">
          <TextArea id="mrem" value={s.messages.reminder} onChange={e => set('messages', { ...s.messages, reminder: e.target.value })} />
        </Field>
        <Field label="Mensaje: agradecimiento" htmlFor="mt">
          <TextArea id="mt" value={s.messages.thanks} onChange={e => set('messages', { ...s.messages, thanks: e.target.value })} />
        </Field>
      </Card>
      <Card className="flex flex-col gap-4">
        <h2 className="font-bold">Fotos</h2>
        <Field label="Borrar fotos de vehículos después de (días)" htmlFor="pr" hint="Se borran solas para no llenar el espacio. Las marcadas como protegidas (reclamos) se quedan. 0 = nunca.">
          <TextInput id="pr" inputMode="numeric" value={String(s.photoRetentionDays)} onChange={numberField('photoRetentionDays')} />
        </Field>
      </Card>
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 border-t border-line bg-foam/95 px-4 py-3 backdrop-blur md:bottom-0 md:left-64">
        <div className="mx-auto max-w-2xl">
          <Button block size="lg" loading={save.isPending} onClick={() => save.mutate()}>
            Guardar ajustes
          </Button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- notifications

const notifLabels: { key: keyof NotificationSettings; label: string; hint: string }[] = [
  { key: 'newJob', label: 'Nuevo vehículo', hint: 'Cuando un lavador registra un carro' },
  { key: 'jobReady', label: 'Vehículo listo', hint: 'Para cobrar y avisarle al cliente' },
  { key: 'daySummary', label: 'Cierre del día', hint: '7 p. m.: cuánto entró y tu ganancia' },
  { key: 'payday', label: 'Día de pago', hint: '7 a. m.: a quién le toca pagar hoy' },
  { key: 'lowStock', label: 'Productos por acabarse', hint: '7 a. m., si algo está bajo el mínimo' },
]

export function NotificationsPage() {
  const me = useAuth().data!.user!
  const { data: boot } = useBootstrap()
  const qc = useQueryClient()
  const toast = useToast()
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null)
  useEffect(() => {
    pushState().then(setState)
  }, [])
  const saveKind = useMutation({
    mutationFn: (n: NotificationSettings) => api<Settings>('app/settings', { method: 'PUT', body: { notifications: n } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.bootstrap }),
    onError: e => toast(errorMessage(e), 'error'),
  })
  const run = async (kind: 'on' | 'off' | 'test') => {
    setBusy(kind)
    try {
      if (kind === 'on') await enablePush()
      if (kind === 'off') await disablePush()
      if (kind === 'test') await api('app/push/test', { body: {} })
      setState(await pushState())
      toast(kind === 'on' ? 'Notificaciones activadas en este celular' : kind === 'off' ? 'Notificaciones desactivadas' : 'Aviso de prueba enviado')
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(null)
    }
  }
  return (
    <Page>
      <BackLink />
      <PageHeader title="Notificaciones" />
      <div className="flex flex-col gap-5 lg:max-w-2xl">
        <Card className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-soft text-deep">
              <BellRing className="size-5" />
            </span>
            <div>
              <p className="font-bold">En este celular</p>
              <p className="text-sm text-muted">
                {state === null
                  ? 'Revisando…'
                  : state === 'on'
                    ? 'Activadas ✅'
                    : state === 'needs-install'
                      ? 'En iPhone primero hay que instalar la app (Más → Instalar).'
                      : state === 'denied'
                        ? 'Bloqueadas. Actívalas en los ajustes del celular.'
                        : state === 'unsupported'
                          ? 'Este navegador no permite notificaciones.'
                          : 'Apagadas'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {state === 'off' && (
              <Button loading={busy === 'on'} onClick={() => run('on')}>
                Activar notificaciones
              </Button>
            )}
            {state === 'on' && (
              <>
                <Button variant="soft" loading={busy === 'test'} onClick={() => run('test')}>
                  Enviar prueba
                </Button>
                <Button variant="secondary" loading={busy === 'off'} onClick={() => run('off')}>
                  Desactivar
                </Button>
              </>
            )}
          </div>
          {me.role === 'washer' && <p className="text-sm text-muted">Te avisamos cuando el dueño te registre un pago.</p>}
        </Card>
        {me.role === 'owner' && boot && (
          <Card className="flex flex-col gap-2">
            <h2 className="mb-1 font-bold">¿De qué quieres que te avise?</h2>
            {notifLabels.map(n => (
              <Toggle
                key={n.key}
                label={n.label}
                description={n.hint}
                checked={boot.settings.notifications[n.key]}
                loading={saveKind.isPending && saveKind.variables?.[n.key] !== boot.settings.notifications[n.key]}
                disabled={saveKind.isPending}
                onChange={v => saveKind.mutate({ ...boot.settings.notifications, [n.key]: v })}
              />
            ))}
          </Card>
        )}
      </div>
    </Page>
  )
}

// ---------------------------------------------------------------- storage

export function StoragePage() {
  const qc = useQueryClient()
  const toast = useToast()
  const storage = useQuery({ queryKey: keys.storage, queryFn: () => api<StorageSummary>('app/storage') })
  const [days, setDays] = useState('30')
  const ask = useConfirm()
  const clean = useMutation({
    mutationFn: (b: { target: 'photos' | 'activity' | 'messages'; olderThanDays: number; includeKept?: boolean }) => api<{ removed: number }>('app/storage/cleanup', { body: b }),
    onSuccess: async r => {
      await qc.invalidateQueries({ queryKey: keys.storage })
      toast(r.removed ? `Listo: se liberó espacio (${r.removed} borrados)` : 'No había nada para borrar en ese periodo')
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  const s = storage.data
  return (
    <Page>
      <BackLink />
      <PageHeader title="Almacenamiento" subtitle="Espacio gratis de Cloudflare" />
      {storage.isPending ? (
        <SkeletonList rows={2} />
      ) : storage.isError ? (
        <ErrorBox message={errorMessage(storage.error)} onRetry={() => storage.refetch()} />
      ) : (
        <div className="flex flex-col gap-5 lg:max-w-2xl">
          <Meter label="Base de datos (servicios, clientes, pagos)" used={s!.database.bytes} limit={s!.database.limit} />
          <Meter label={`Fotos de vehículos · ${s!.photos.files} fotos`} used={s!.photos.bytes} limit={s!.photos.limit} />
          <Card className="text-sm text-muted">
            {s!.counts.jobs} servicios · {s!.counts.customers} clientes · {s!.counts.vehicles} vehículos · {s!.counts.activity} registros de actividad.
            {s!.retentionDays > 0 ? ` Las fotos se borran solas a los ${s!.retentionDays} días (salvo ${s!.photos.kept} protegidas).` : ' El borrado automático de fotos está apagado.'}
          </Card>
          <Card className="flex flex-col gap-4">
            <h2 className="font-bold">Liberar espacio</h2>
            <p className="text-sm text-muted">Los servicios, clientes y pagos nunca se borran desde aquí: son el historial del negocio.</p>
            <Field label="Borrar lo que tenga más de">
              <Picker
                label="Antigüedad"
                value={days}
                onChange={setDays}
                columns={2}
                options={[
                  { value: '0', label: 'Todo' },
                  { value: '7', label: '7 días' },
                  { value: '30', label: '30 días' },
                  { value: '90', label: '3 meses' },
                  { value: '180', label: '6 meses' },
                  { value: '365', label: '1 año' },
                ]}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="danger"
                loading={clean.isPending && clean.variables?.target === 'photos'}
                disabled={clean.isPending}
                onClick={async () => (await ask({ title: 'Borrar fotos', message: 'Se borran las fotos de vehículos de ese periodo. Las protegidas (reclamos) se conservan. No se puede deshacer.', confirmLabel: 'Borrar fotos', danger: true })) && clean.mutate({ target: 'photos', olderThanDays: Number(days) })}
              >
                Borrar fotos
              </Button>
              <Button
                variant="secondary"
                loading={clean.isPending && clean.variables?.target === 'activity'}
                disabled={clean.isPending || Number(days) < 30}
                onClick={() => clean.mutate({ target: 'activity', olderThanDays: Number(days) })}
              >
                Borrar actividad
              </Button>
              <Button variant="secondary" loading={clean.isPending && clean.variables?.target === 'messages'} disabled={clean.isPending} onClick={() => clean.mutate({ target: 'messages', olderThanDays: Number(days) })}>
                Borrar registro de mensajes
              </Button>
            </div>
          </Card>
        </div>
      )}
    </Page>
  )
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = Math.min(100, (used / limit) * 100)
  const tone = pct > 85 ? 'bg-danger' : pct > 65 ? 'bg-amber' : 'bg-deep'
  return (
    <Card>
      <div className="flex items-center gap-3">
        <HardDrive className="size-5 text-deep" />
        <p className="flex-1 font-semibold">{label}</p>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-chip">
        <motion.div className={cx('h-full rounded-full', tone)} initial={{ width: 0 }} animate={{ width: `${Math.max(1, pct)}%` }} transition={{ duration: 0.8, ease }} />
      </div>
      <p className="mt-2 text-sm text-muted">
        {formatBytes(used)} de {formatBytes(limit)} ({pct < 1 ? 'menos de 1' : Math.round(pct)}%)
        {pct > 85 ? ' · ¡Casi lleno! Libera espacio abajo.' : ''}
      </p>
    </Card>
  )
}

// ---------------------------------------------------------------- activity

const actionText: Record<string, string> = {
  create: 'registró',
  edit: 'editó',
  cancel: 'anuló',
  restore: 'recuperó',
  collect: 'cobró',
  uncollect: 'deshizo el cobro de',
  status_washing: 'empezó a lavar',
  status_ready: 'marcó listo',
  status_delivered: 'entregó',
  status_waiting: 'puso en espera',
  payout: 'pagó a',
  undo_payout: 'deshizo un pago a',
  advance: 'dio un adelanto a',
  delete_advance: 'borró un adelanto de',
  expense: 'anotó un gasto',
  delete_expense: 'borró un gasto',
  create_worker: 'creó al lavador',
  edit_worker: 'editó al lavador',
  reset_pin: 'cambió el PIN de',
  create_service: 'creó el servicio',
  edit_service: 'editó el servicio',
  delete_service: 'eliminó el servicio',
  settings: 'cambió los ajustes',
  create_supply: 'agregó el producto',
  edit_customer: 'editó al cliente',
  cleanup: 'liberó espacio',
  change_secret: 'cambió su clave',
  setup: 'creó la cuenta',
}

function describe(a: Activity) {
  let d: Record<string, unknown> = {}
  try {
    d = a.detail ? JSON.parse(a.detail) : {}
  } catch {
    // Plain text detail.
  }
  const what = [d.plate, d.name, d.category].filter(Boolean).join(' ')
  const money = typeof d.total === 'number' ? formatMoney(d.total) : typeof d.amount === 'number' ? formatMoney(d.amount) : ''
  const pct = d.pct && typeof d.pct === 'object' ? ` (porcentaje ${(d.pct as { from: number }).from}% → ${(d.pct as { to: number }).to}%)` : ''
  const before = d.before as { total: number } | undefined
  const after = d.after as { total: number } | undefined
  const change = before && after && before.total !== after.total ? ` (${formatMoney(before.total)} → ${formatMoney(after.total)})` : ''
  return `${actionText[a.action] ?? a.action} ${what}${money ? ` · ${money}` : ''}${pct}${change}`.trim()
}

export function ActivityPage() {
  const list = useQuery({ queryKey: keys.activity, queryFn: () => api<Activity[]>('app/activity') })
  return (
    <Page>
      <BackLink />
      <PageHeader title="Actividad" subtitle="Quién hizo qué y cuándo" />
      {list.isPending ? (
        <SkeletonList rows={6} />
      ) : list.isError ? (
        <ErrorBox message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : (
        <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line lg:max-w-3xl">
          {list.data.map((a, i) => (
            <li key={a.id} className={cx('flex gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted" />
              <div className="min-w-0">
                <p className="text-sm">
                  <strong>{a.userName ?? 'Sistema'}</strong> {describe(a)}
                </p>
                <p className="text-xs text-muted">
                  {formatShortDate(a.createdAt)}, {formatTime(a.createdAt)}
                </p>
              </div>
            </li>
          ))}
          {!list.data.length && <li className="px-4 py-6 text-center text-sm text-muted">Sin actividad todavía.</li>}
        </ul>
      )}
    </Page>
  )
}

// ---------------------------------------------------------------- install

export function InstallPage() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const installed = isStandalone()
  return (
    <Page>
      <BackLink />
      <PageHeader title="Instalar en el celular" />
      <div className="flex flex-col gap-4 lg:max-w-2xl">
        {installed ? (
          <Card className="flex items-center gap-3">
            <Smartphone className="size-6 text-deep" />
            <p className="font-semibold">Ya estás usando la app instalada ✅</p>
          </Card>
        ) : (
          <>
            <Card className={cx('flex flex-col gap-3', !ios && 'order-2')}>
              <h2 className="font-bold">iPhone (Safari)</h2>
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-[15px]">
                <li>
                  Abre esta página en <strong>Safari</strong>.
                </li>
                <li>
                  Toca <Share className="inline size-4 align-[-2px]" /> <strong>Compartir</strong> (abajo).
                </li>
                <li>
                  Elige <strong>Agregar a inicio</strong> y luego <strong>Agregar</strong>.
                </li>
              </ol>
            </Card>
            <Card className="flex flex-col gap-3">
              <h2 className="font-bold">Android (Chrome)</h2>
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-[15px]">
                <li>Abre esta página en Chrome.</li>
                <li>
                  Toca los <strong>tres puntos ⋮</strong> arriba a la derecha.
                </li>
                <li>
                  Elige <strong>Instalar aplicación</strong> o <strong>Agregar a la pantalla principal</strong>.
                </li>
              </ol>
            </Card>
          </>
        )}
        <p className="text-sm text-muted">
          <Download className="mr-1 inline size-4" /> Así queda con su icono, abre más rápido, funciona sin internet para registrar carros y puede recibir notificaciones.
        </p>
      </div>
    </Page>
  )
}

// ---------------------------------------------------------------- account

export function AccountPage() {
  const me = useAuth().data!.user!
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const owner = me.role === 'owner'
  const save = useMutation({
    mutationFn: () => api('auth/secret', { body: { current, next } }),
    onSuccess: () => {
      toast(owner ? 'Contraseña cambiada' : 'PIN cambiado')
      setCurrent('')
      setNext('')
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Page>
      <BackLink />
      <PageHeader title="Mi cuenta" subtitle={`${me.name} · usuario ${me.username}`} />
      <Card className="flex flex-col gap-4 lg:max-w-xl">
        <h2 className="font-bold">{owner ? 'Cambiar contraseña' : 'Cambiar PIN'}</h2>
        <Field label={owner ? 'Contraseña actual' : 'PIN actual'} htmlFor="cur">
          <TextInput id="cur" type="password" inputMode={owner ? undefined : 'numeric'} value={current} onChange={e => setCurrent(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label={owner ? 'Nueva contraseña' : 'Nuevo PIN'} htmlFor="nxt" hint={owner ? 'Mínimo 8 caracteres.' : '4 a 6 números.'}>
          <TextInput id="nxt" type="password" inputMode={owner ? undefined : 'numeric'} value={next} onChange={e => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Button loading={save.isPending} disabled={!current || !next} onClick={() => save.mutate()}>
          Guardar
        </Button>
        <p className="text-sm text-muted">Al cambiarla se cierra la sesión en los demás celulares.</p>
      </Card>
      <div className="lg:max-w-xl">
        <LogoutButton />
      </div>
    </Page>
  )
}
