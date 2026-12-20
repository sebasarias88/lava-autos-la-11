import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { ChevronRight, MessageCircle, Pencil, Phone, Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { dayToIso, displayPlate, formatDayMonth, formatMoney, vehicleLabel } from '@shared/format'
import { formatPhone } from '@shared/phone'
import { daysBetween, todayLocal } from '@shared/time'
import type { CustomerDetail, CustomerSummary } from '@shared/types'
import { Avatar, BackLink, PageHeader, VehicleIcon } from '@/components/brand'
import { Page, Stagger, StaggerItem } from '@/components/motion'
import { useToast } from '@/components/toast'
import { Button, cx, EmptyState, ErrorBox, Field, Sheet, SkeletonList, TextArea, TextInput } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys, useBootstrap } from '@/lib/queries'
import { logMessage, reminderMessage, waLink } from '@/lib/whatsapp'
import { SectionHead } from './Home'
import { JobCard } from './JobCard'

function useDebounced(v: string, ms = 250) {
  const [d, setD] = useState(v)
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms)
    return () => clearTimeout(t)
  }, [v, ms])
  return d
}

export function Customers() {
  const [q, setQ] = useState('')
  const dq = useDebounced(q.trim())
  const list = useQuery({ queryKey: keys.customers(dq, false), queryFn: () => api<CustomerSummary[]>(`app/customers?q=${encodeURIComponent(dq)}`), placeholderData: p => p })
  return (
    <Page>
      <BackLink />
      <PageHeader title="Clientes" subtitle="Busca por nombre, celular o placa" />
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
        <TextInput value={q} onChange={e => setQ(e.target.value)} placeholder="Pachito, 312…, JJR881" className="pl-10" aria-label="Buscar cliente" />
      </div>
      {list.isPending ? (
        <SkeletonList rows={5} />
      ) : list.isError ? (
        <ErrorBox message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : list.data.length ? (
        <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line" aria-busy={list.isFetching}>
          {list.data.map((c, i) => (
            <li key={c.id} className={i ? 'border-t border-line' : ''}>
              <Link to="/mas/clientes/$id" params={{ id: c.id }} className="flex items-center gap-3 px-4 py-3 hover:bg-foam">
                <Avatar name={c.name} className="size-10" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {c.plates.map(displayPlate).join(', ') || 'Sin placa'} · {c.visits} {c.visits === 1 ? 'visita' : 'visitas'}
                  </span>
                </span>
                <span className="text-right">
                  <span className="block text-sm font-bold tabular-nums">{formatMoney(c.spent)}</span>
                  {c.lastVisit && <span className="block text-xs text-muted">{formatDayMonth(dayToIso(c.lastVisit))}</span>}
                </span>
                <ChevronRight className="size-4 text-muted" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title={dq ? 'Sin resultados' : 'Aún no hay clientes'}>{dq ? 'Prueba con otra parte del nombre o de la placa.' : 'Se crean solos cuando registras un vehículo con nombre o celular.'}</EmptyState>
      )}
    </Page>
  )
}

export function CustomerPage() {
  const { id } = useParams({ strict: false }) as { id: string }
  const { data: boot } = useBootstrap()
  const detail = useQuery({ queryKey: keys.customer(id), queryFn: () => api<CustomerDetail>(`app/customers/${id}`) })
  const [edit, setEdit] = useState(false)
  const d = detail.data
  return (
    <Page>
      <BackLink to="/mas/clientes" label="Clientes" />
      {detail.isPending ? (
        <SkeletonList rows={4} />
      ) : detail.isError ? (
        <ErrorBox message={errorMessage(detail.error)} onRetry={() => detail.refetch()} />
      ) : (
        <>
          <PageHeader
            title={d!.customer.name}
            subtitle={d!.customer.phone ? formatPhone(d!.customer.phone) : 'Sin celular'}
            action={
              <Button size="sm" variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEdit(true)}>
                Editar
              </Button>
            }
          />
          <div className="mb-5 grid grid-cols-2 gap-3">
            <div className="rounded-[1.25rem] bg-surface p-4 ring-1 ring-line">
              <p className="font-display text-2xl font-bold">{d!.visits}</p>
              <p className="text-xs text-muted">visitas</p>
            </div>
            <div className="rounded-[1.25rem] bg-surface p-4 ring-1 ring-line">
              <p className="font-display text-2xl font-bold">{formatMoney(d!.spent)}</p>
              <p className="text-xs text-muted">ha gastado</p>
            </div>
          </div>
          {d!.customer.phone && (
            <div className="mb-5 grid grid-cols-2 gap-2">
              <a href={`tel:+${d!.customer.phone}`} className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-surface font-semibold ring-1 ring-line">
                <Phone className="size-5" /> Llamar
              </a>
              <a
                href={waLink(d!.customer.phone, reminderMessage(boot!.settings, { name: d!.customer.name, lastVisit: d!.jobs[0]?.day ?? null, plate: d!.vehicles[0]?.plate, vehicleType: d!.vehicles[0]?.vehicleType }))}
                target="_blank"
                rel="noopener"
                onClick={() => logMessage('reminder', d!.customer.id, null)}
                className="flex h-12 items-center justify-center gap-2 rounded-2xl bg-whatsapp font-semibold text-white"
              >
                <MessageCircle className="size-5" /> WhatsApp
              </a>
            </div>
          )}
          {d!.customer.notes && <p className="mb-5 rounded-2xl bg-amber-soft px-4 py-3 text-sm">📝 {d!.customer.notes}</p>}
          <SectionHead title="Vehículos" />
          <div className="mb-6 flex flex-wrap gap-2">
            {d!.vehicles.map(v => (
              <span key={v.id} className="flex items-center gap-2 rounded-2xl bg-surface px-3 py-2 ring-1 ring-line">
                <VehicleIcon type={v.vehicleType} className="size-5 text-deep" />
                <span className="font-display font-bold tracking-wider">{displayPlate(v.plate)}</span>
                <span className="text-sm text-muted">
                  {vehicleLabel[v.vehicleType]}
                  {v.brand ? ` · ${v.brand}` : ''}
                </span>
              </span>
            ))}
          </div>
          <SectionHead title="Historial" count={d!.jobs.length} />
          <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
            {d!.jobs.map(j => (
              <JobCard key={j.id} job={j} actions={false} />
            ))}
          </div>
          {edit && <CustomerSheet detail={d!} onClose={() => setEdit(false)} />}
        </>
      )}
    </Page>
  )
}

function CustomerSheet({ detail, onClose }: { detail: CustomerDetail; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState(detail.customer.name)
  const [phone, setPhone] = useState(detail.customer.phone ? formatPhone(detail.customer.phone) : '')
  const [notes, setNotes] = useState(detail.customer.notes ?? '')
  const save = useMutation({
    mutationFn: () => api(`app/customers/${detail.customer.id}`, { method: 'PUT', body: { name, phone, notes } }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['customer'] })
      await qc.invalidateQueries({ queryKey: ['customers'] })
      toast('Cliente actualizado')
      onClose()
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title="Editar cliente"
      footer={
        <Button block loading={save.isPending} onClick={() => save.mutate()}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="cn">
          <TextInput id="cn" value={name} onChange={e => setName(e.target.value)} />
        </Field>
        <Field label="Celular" htmlFor="cp">
          <TextInput id="cp" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} />
        </Field>
        <Field label="Notas" htmlFor="cnotes" hint="Ej: prefiere que no le echen silicona.">
          <TextArea id="cnotes" value={notes} onChange={e => setNotes(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  )
}

/** Customers who haven't come back in a while: one tap opens WhatsApp with the reminder written. */
export function Reminders() {
  const { data: boot } = useBootstrap()
  const qc = useQueryClient()
  const list = useQuery({ queryKey: keys.customers('', true), queryFn: () => api<CustomerSummary[]>('app/customers?due=1') })
  const [sent, setSent] = useState<string[]>([])
  const days = boot?.settings.reminderDays ?? 20
  return (
    <Page>
      <BackLink />
      <PageHeader title="Recordatorios" subtitle={`Clientes que no vienen hace ${days} días o más`} />
      <p className="mb-4 rounded-2xl bg-soft px-4 py-3 text-sm text-deep">
        Toca <strong>Recordar</strong>: se abre WhatsApp con el mensaje listo y tú lo envías. Cambia el texto o los días en Ajustes.
      </p>
      {list.isPending ? (
        <SkeletonList rows={4} />
      ) : list.isError ? (
        <ErrorBox message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : list.data.length ? (
        <Stagger className="flex flex-col gap-2">
          {list.data.map(c => {
            const done = sent.includes(c.id)
            return (
              <StaggerItem key={c.id} className={cx('flex items-center gap-3 rounded-[1.25rem] bg-surface px-4 py-3 ring-1 ring-line transition-opacity', done && 'opacity-55')}>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.name}</p>
                  <p className="truncate text-sm text-muted">
                    {c.plates.map(displayPlate).join(', ')} · hace {daysBetween(c.lastVisit!, todayLocal())} días · {c.visits} visitas
                  </p>
                </div>
                <a
                  href={waLink(c.phone!, reminderMessage(boot!.settings, { name: c.name, lastVisit: c.lastVisit, plate: c.plates[0] }))}
                  target="_blank"
                  rel="noopener"
                  onClick={() => {
                    logMessage('reminder', c.id, null)
                    setSent(s => [...s, c.id])
                    setTimeout(() => qc.invalidateQueries({ queryKey: ['customers'] }), 60_000)
                  }}
                  className={cx('flex h-11 shrink-0 items-center gap-2 rounded-2xl px-4 text-sm font-bold', done ? 'bg-chip text-muted' : 'bg-whatsapp text-white')}
                >
                  <MessageCircle className="size-4" /> {done ? 'Enviado' : 'Recordar'}
                </a>
              </StaggerItem>
            )
          })}
        </Stagger>
      ) : (
        <EmptyState title="Nadie por recordar 🎉">Todos tus clientes con celular han venido en los últimos {days} días, o ya les recordaste.</EmptyState>
      )}
    </Page>
  )
}
