import { useMutation } from '@tanstack/react-query'
import { Banknote, Ban, Camera, Check, Eye, Lock, MessageCircle, Pencil, Phone, RotateCcw, Shield, Trash2, Undo2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState } from 'react'
import { displayPlate, formatMoney, formatShortDate, formatTime, methodLabel, statusLabel, vehicleLabel } from '@shared/format'
import { photoUrl } from '@shared/media'
import { formatPhone } from '@shared/phone'
import type { Job, JobStatus, PayMethod } from '@shared/types'
import { Avatar, Plate, StatusChip, VehicleIcon } from '@/components/brand'
import { ease } from '@/components/motion'
import { useCelebrate } from '@/components/celebrate'
import { useToast } from '@/components/toast'
import { Button, cx, ErrorBox, Field, Sheet, Skeleton, TextInput } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { nextStep, useJob, useJobAction, useJobUpdated, usePhotoUpload } from '@/lib/jobs'
import { useAuth, useBootstrap } from '@/lib/queries'
import { logMessage, readyMessage, thanksMessage, waLink } from '@/lib/whatsapp'
import { NewJobSheet } from './NewJobSheet'

export function JobSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const job = useJob(id)
  return (
    <Sheet open={!!id} onClose={onClose} title="Detalle del servicio" wide>
      {job.isPending ? (
        <div role="status" aria-busy className="flex flex-col gap-3">
          <span className="sr-only">Cargando…</span>
          <Skeleton className="h-24" />
          <Skeleton className="h-14" />
          <Skeleton className="h-40" />
        </div>
      ) : job.isError ? (
        <ErrorBox message={errorMessage(job.error)} onRetry={() => job.refetch()} />
      ) : (
        <JobDetail job={job.data} onGone={onClose} />
      )}
    </Sheet>
  )
}

const steps: JobStatus[] = ['waiting', 'washing', 'ready', 'delivered']

export function JobDetail({ job, onGone }: { job: Job; onGone?: () => void }) {
  const me = useAuth().data!.user!
  const { data: boot } = useBootstrap()
  const isOwner = me.role === 'owner'
  const action = useJobAction(job.id)
  const [collectOpen, setCollectOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const step = nextStep[job.status]
  const cancelled = job.status === 'cancelled'
  const idx = steps.indexOf(job.status)
  const settings = boot!.settings
  const pending = (k: string) => action.isPending && (action.variables?.kind === k || (action.variables?.kind === 'status' && action.variables.status === k))

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex items-start gap-4">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-soft text-deep">
          <VehicleIcon type={job.vehicleType} className="size-7" />
        </span>
        <div className="min-w-0 flex-1">
          <Plate plate={job.plate} className="text-[28px] leading-none" />
          <p className="mt-1 text-sm text-muted">
            {vehicleLabel[job.vehicleType]}
            {job.brand ? ` · ${job.brand}` : ''} · {formatShortDate(job.createdAt)}, {formatTime(job.createdAt)}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <StatusChip status={job.status} unpaid={isOwner && !job.paid} />
            {job.paid && (
              <span className="inline-flex items-center gap-1 rounded-full bg-money-soft px-2.5 py-1 text-[11px] font-bold text-money">
                <Check className="size-3" strokeWidth={3} /> Pagado · {methodLabel[job.paymentMethod!]}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Progress */}
      {!cancelled && (
        <ol className="grid grid-cols-4 gap-1.5" aria-label="Estado">
          {steps.map((s, i) => (
            <li key={s} className="flex flex-col gap-1.5">
              <span className="h-1.5 overflow-hidden rounded-full bg-line">
                <motion.span className="block h-full rounded-full bg-deep" initial={false} animate={{ width: i <= idx ? '100%' : '0%' }} transition={{ duration: 0.5, ease }} />
              </span>
              <span className={cx('text-[11px] font-semibold', i <= idx ? 'text-deep' : 'text-muted')}>{statusLabel[s]}</span>
            </li>
          ))}
        </ol>
      )}
      {cancelled && <p className="rounded-2xl bg-danger/8 px-4 py-3 text-sm font-medium text-danger">Anulado{job.cancelReason ? `: ${job.cancelReason}` : ''}. No cuenta en las cuentas del día.</p>}

      {/* Main actions */}
      {!cancelled && (
        <div className="flex flex-col gap-2">
          {step && (
            <Button size="lg" block loading={pending(step.status)} disabled={action.isPending} onClick={() => action.mutate({ kind: 'status', status: step.status })}>
              {step.label}
            </Button>
          )}
          {isOwner && !job.paid && (
            <Button size="lg" block variant={job.status === 'ready' || job.status === 'delivered' ? 'money' : 'secondary'} icon={<Banknote className="size-5" />} onClick={() => setCollectOpen(true)}>
              Cobrar {formatMoney(job.total)}
            </Button>
          )}
          {isOwner && job.paid && job.status !== 'delivered' && (
            <Button block variant="secondary" loading={pending('delivered')} disabled={action.isPending} onClick={() => action.mutate({ kind: 'status', status: 'delivered' })}>
              Marcar entregado
            </Button>
          )}
          {job.customerPhone && (job.status === 'ready' || job.status === 'washing') && (
            <a
              href={waLink(job.customerPhone, readyMessage(settings, job))}
              target="_blank"
              rel="noopener"
              onClick={() => logMessage('ready', job.customerId, job.id)}
              className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-whatsapp font-semibold text-white transition hover:brightness-95"
            >
              <MessageCircle className="size-5" /> {job.messages.includes('ready') ? 'Avisar otra vez que está listo' : 'Avisar por WhatsApp que está listo'}
            </a>
          )}
          {job.customerPhone && job.status === 'delivered' && (
            <a
              href={waLink(job.customerPhone, thanksMessage(settings, job))}
              target="_blank"
              rel="noopener"
              onClick={() => logMessage('thanks', job.customerId, job.id)}
              className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-surface font-semibold text-whatsapp ring-1 ring-line"
            >
              <MessageCircle className="size-5" /> {job.messages.includes('thanks') ? 'Agradecimiento enviado' : 'Enviar agradecimiento'}
            </a>
          )}
        </div>
      )}

      {/* Customer */}
      {(job.customerName || job.customerPhone || job.keyCode) && (
        <section className="rounded-2xl bg-surface p-4 ring-1 ring-line">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-bold">{job.customerName ?? 'Cliente'}</p>
              {job.customerPhone && <p className="text-sm text-muted">{formatPhone(job.customerPhone)}</p>}
            </div>
            {job.customerPhone && (
              <a href={`tel:+${job.customerPhone}`} aria-label="Llamar" className="grid size-11 place-items-center rounded-full bg-soft text-deep">
                <Phone className="size-5" />
              </a>
            )}
          </div>
          {job.keyCode && (
            <button type="button" onClick={() => setShowKey(v => !v)} className="mt-3 flex w-full items-center justify-between rounded-xl bg-foam px-3 py-2.5 text-sm">
              <span className="flex items-center gap-2 text-muted">
                <Lock className="size-4" /> Clave del control
              </span>
              <span className="flex items-center gap-2 font-bold tracking-[0.2em]">
                {showKey ? job.keyCode : '••••'} <Eye className="size-4 text-muted" />
              </span>
            </button>
          )}
        </section>
      )}

      {/* Services & money */}
      <section className="rounded-2xl bg-surface p-4 ring-1 ring-line">
        <ul className="flex flex-col gap-2 text-[15px]">
          {job.services.map((s, i) => (
            <li key={i} className="flex justify-between gap-3">
              <span>{s.name}</span>
              <span className="tabular-nums">{formatMoney(s.price)}</span>
            </li>
          ))}
        </ul>
        {job.total !== job.services.reduce((a, s) => a + s.price, 0) && <p className="mt-2 text-sm text-muted">Valor acordado distinto al de lista.</p>}
        <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
          <span className="font-semibold">Total</span>
          <span className="font-display text-2xl font-bold tabular-nums">{formatMoney(job.total)}</span>
        </div>
        <ul className="mt-4 flex flex-col gap-2.5">
          {job.workers.map(w => (
            <li key={w.userId} className="flex items-center gap-3">
              <Avatar name={w.name} className="size-9" color={boot!.workers.find(x => x.id === w.userId)?.color} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{w.name}</p>
                <p className="text-xs text-muted">
                  {job.workers.length > 1 ? `Le corresponde ${formatMoney(w.share)} · ` : ''}
                  {w.pct}%{w.paidOut ? ' · ya pagado' : ''}
                </p>
              </div>
              {w.earning != null && <span className="font-bold text-money tabular-nums">{formatMoney(w.earning)}</span>}
            </li>
          ))}
        </ul>
        {isOwner && !cancelled && (
          <div className="mt-3 flex justify-between rounded-xl bg-foam px-3 py-2 text-sm">
            <span className="text-muted">Queda para el negocio</span>
            <span className="font-bold tabular-nums">{formatMoney(job.total - job.workers.reduce((a, w) => a + (w.earning ?? 0), 0))}</span>
          </div>
        )}
      </section>

      {job.notes && <p className="rounded-2xl bg-amber-soft px-4 py-3 text-sm text-ink">📝 {job.notes}</p>}

      <Photos job={job} />

      {/* Secondary actions */}
      <div className="flex flex-wrap gap-2">
        {job.canEdit && (
          <Button variant="secondary" size="sm" icon={<Pencil className="size-4" />} onClick={() => setEditOpen(true)}>
            Editar
          </Button>
        )}
        {job.canEdit && !cancelled && (
          <Button variant="danger" size="sm" icon={<Ban className="size-4" />} onClick={() => setCancelOpen(true)}>
            Anular
          </Button>
        )}
        {isOwner && job.paid && (
          <Button variant="secondary" size="sm" icon={<Undo2 className="size-4" />} loading={pending('uncollect')} onClick={() => action.mutate({ kind: 'uncollect' })}>
            Deshacer cobro
          </Button>
        )}
        {isOwner && cancelled && (
          <Button variant="secondary" size="sm" icon={<RotateCcw className="size-4" />} loading={pending('restore')} onClick={() => action.mutate({ kind: 'restore' })}>
            Recuperar
          </Button>
        )}
        {isOwner && job.status === 'delivered' && (
          <Button variant="ghost" size="sm" loading={pending('ready')} onClick={() => action.mutate({ kind: 'status', status: 'ready' })}>
            Volver a "Listo"
          </Button>
        )}
      </div>
      <p className="text-xs text-muted">
        Registrado por {job.createdByName}
        {!isOwner && !job.canEdit && !cancelled ? ' · Para corregirlo, pídeselo al dueño.' : ''}
      </p>

      <CollectSheet job={job} open={collectOpen} onClose={() => setCollectOpen(false)} />
      <NewJobSheet open={editOpen} onClose={() => setEditOpen(false)} edit={job} />
      <CancelSheet
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        loading={pending('cancel')}
        onConfirm={reason =>
          action.mutate(
            { kind: 'cancel', reason },
            {
              onSuccess: () => {
                setCancelOpen(false)
                if (!isOwner) onGone?.()
              },
            },
          )
        }
      />
    </div>
  )
}

export function CollectSheet({ job, open, onClose }: { job: Job; open: boolean; onClose: () => void }) {
  const action = useJobAction(job.id)
  const celebrate = useCelebrate()
  const collect = (method: PayMethod) =>
    action.mutate(
      { kind: 'collect', method },
      {
        onSuccess: () => {
          celebrate({ title: `Cobrado ${formatMoney(job.total)}`, subtitle: `${displayPlate(job.plate)} · ${methodLabel[method]}`, tone: 'money' })
          onClose()
        },
      },
    )
  return (
    <Sheet open={open} onClose={onClose} title={`Cobrar ${displayPlate(job.plate)}`}>
      <p className="text-center font-display text-5xl font-bold tracking-tight tabular-nums">{formatMoney(job.total)}</p>
      <p className="mt-1 mb-6 text-center text-sm text-muted">{job.services.map(s => s.name).join(' + ')}</p>
      <div className="grid grid-cols-2 gap-3">
        {(['cash', 'transfer'] as PayMethod[]).map(m => (
          <button
            key={m}
            type="button"
            disabled={action.isPending}
            aria-busy={action.isPending && action.variables?.kind === 'collect' && action.variables.method === m}
            onClick={() => collect(m)}
            className="relative flex h-28 flex-col items-center justify-center gap-2 rounded-2xl bg-surface font-bold ring-1 ring-line transition active:scale-[0.97] disabled:opacity-60"
          >
            <span className={cx('flex flex-col items-center gap-2', action.isPending && action.variables?.kind === 'collect' && action.variables.method === m && 'invisible')}>
              <span className="grid size-11 place-items-center rounded-full bg-money-soft text-money">{m === 'cash' ? <Banknote className="size-6" /> : <span className="text-lg">↔</span>}</span>
              {methodLabel[m]}
            </span>
            {action.isPending && action.variables?.kind === 'collect' && action.variables.method === m && (
              <span className="absolute inset-0 grid place-items-center">
                <span className="size-5 rounded-full border-2 border-deep border-r-transparent motion-safe:animate-spin" />
              </span>
            )}
          </button>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-muted">Al cobrar, el vehículo queda como entregado.</p>
    </Sheet>
  )
}

function CancelSheet({ open, onClose, onConfirm, loading }: { open: boolean; onClose: () => void; onConfirm: (reason: string) => void; loading: boolean }) {
  const [reason, setReason] = useState('')
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Anular servicio"
      footer={
        <Button block variant="danger" loading={loading} onClick={() => onConfirm(reason)}>
          Sí, anular
        </Button>
      }
    >
      <p className="mb-4 text-muted">El servicio deja de contar en el día y en lo de cada lavador. Queda en el historial como anulado.</p>
      <Field label="¿Por qué? (opcional)" htmlFor="reason">
        <TextInput id="reason" value={reason} onChange={e => setReason(e.target.value)} placeholder="Ej: se registró dos veces" />
      </Field>
    </Sheet>
  )
}

function Photos({ job }: { job: Job }) {
  const me = useAuth().data!.user!
  const isOwner = me.role === 'owner'
  const upload = usePhotoUpload(job.id)
  const updated = useJobUpdated()
  const toast = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const [stage, setStage] = useState<'arrival' | 'departure'>('arrival')
  const [viewer, setViewer] = useState<string | null>(null)
  const del = useMutation({
    mutationFn: (id: string) => api<Job>(`app/photos/${id}`, { method: 'DELETE' }),
    onSuccess: j => updated(j),
    onError: e => toast(errorMessage(e), 'error'),
  })
  const keep = useMutation({
    mutationFn: ({ id, keep }: { id: string; keep: boolean }) => api<Job>(`app/photos/${id}/keep`, { body: { keep } }),
    onSuccess: j => updated(j),
    onError: e => toast(errorMessage(e), 'error'),
  })
  const participant = isOwner || job.createdBy === me.id || job.workers.some(w => w.userId === me.id)
  const groups: { stage: 'arrival' | 'departure'; label: string }[] = [
    { stage: 'arrival', label: 'Llegada' },
    { stage: 'departure', label: 'Salida' },
  ]
  const current = job.photos.find(p => p.id === viewer)
  return (
    <section className="flex flex-col gap-3">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="sr-only"
        onChange={e => {
          const files = Array.from(e.target.files ?? []).slice(0, 6)
          if (files.length) upload.mutate({ files, stage })
          e.target.value = ''
        }}
      />
      {groups.map(g => {
        const list = job.photos.filter(p => p.stage === g.stage)
        if (!list.length && !participant) return null
        return (
          <div key={g.stage}>
            <p className="mb-2 text-sm font-bold">Fotos de {g.label.toLowerCase()}</p>
            <div className="flex flex-wrap gap-2">
              <AnimatePresence initial={false}>
                {list.map(p => (
                  <motion.button
                    layout
                    key={p.id}
                    type="button"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    onClick={() => setViewer(p.id)}
                    className="relative size-20 overflow-hidden rounded-2xl ring-1 ring-line"
                    aria-label={`Ver foto de ${g.label.toLowerCase()}`}
                  >
                    <img src={photoUrl(p.key, 'thumb')} alt="" loading="lazy" className="size-full object-cover" />
                    {p.keep && (
                      <span className="absolute top-1 left-1 grid size-5 place-items-center rounded-full bg-deep text-white">
                        <Shield className="size-3" />
                      </span>
                    )}
                  </motion.button>
                ))}
              </AnimatePresence>
              {participant && job.status !== 'cancelled' && (
                <button
                  type="button"
                  disabled={upload.isPending}
                  onClick={() => {
                    setStage(g.stage)
                    inputRef.current?.click()
                  }}
                  aria-busy={upload.isPending && upload.variables?.stage === g.stage}
                  className="grid size-20 place-items-center rounded-2xl border-[1.5px] border-dashed border-muted/50 text-muted transition hover:bg-surface disabled:opacity-60"
                  aria-label={`Agregar foto de ${g.label.toLowerCase()}`}
                >
                  {upload.isPending && upload.variables?.stage === g.stage ? <span className="size-5 rounded-full border-2 border-deep border-r-transparent motion-safe:animate-spin" /> : <Camera className="size-6" />}
                </button>
              )}
            </div>
          </div>
        )
      })}
      <Sheet open={!!current} onClose={() => setViewer(null)} title="Foto" wide>
        {current && (
          <div className="flex flex-col gap-3">
            <img src={photoUrl(current.key, 'full')} alt="Foto del vehículo" className="w-full rounded-2xl bg-chip object-contain" />
            <p className="text-sm text-muted">
              {current.stage === 'arrival' ? 'Llegada' : 'Salida'} · {formatShortDate(current.createdAt)}, {formatTime(current.createdAt)}
              {current.keep ? ' · Protegida de la limpieza automática' : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              {isOwner && (
                <Button variant="secondary" size="sm" icon={<Shield className="size-4" />} loading={keep.isPending} onClick={() => keep.mutate({ id: current.id, keep: !current.keep })}>
                  {current.keep ? 'Quitar protección' : 'Proteger (reclamo)'}
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                icon={<Trash2 className="size-4" />}
                loading={del.isPending}
                onClick={() =>
                  del.mutate(current.id, {
                    onSuccess: () => setViewer(null),
                  })
                }
              >
                Borrar
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  )
}
