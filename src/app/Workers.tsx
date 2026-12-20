import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, UserRound } from 'lucide-react'
import { useState } from 'react'
import { formatPhone } from '@shared/phone'
import { payEveryLabel } from '@shared/format'
import type { Worker } from '@shared/types'
import { Avatar, BackLink, PageHeader } from '@/components/brand'
import { Page, Stagger, StaggerItem } from '@/components/motion'
import { useToast } from '@/components/toast'
import { Button, cx, EmptyState, ErrorBox, Field, Picker, Sheet, SkeletonList, TextInput, Toggle } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys, useBootstrap } from '@/lib/queries'

const frequencies = [
  { value: '1', label: 'Diario', hint: 'Se le paga al cerrar cada día' },
  { value: '2', label: 'Cada 2 días' },
  { value: '3', label: 'Cada 3 días' },
  { value: '7', label: 'Semanal' },
  { value: '15', label: 'Quincenal' },
  { value: '0', label: 'Acumulado', hint: 'Se le paga cuando el dueño decida' },
]

export function Workers() {
  const workers = useQuery({ queryKey: keys.workers, queryFn: () => api<Worker[]>('app/workers') })
  const [edit, setEdit] = useState<Worker | 'new' | null>(null)
  return (
    <Page>
      <BackLink />
      <PageHeader
        title="Lavadores"
        subtitle="Cada uno entra con su usuario y PIN"
        action={
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>
            Agregar
          </Button>
        }
      />
      {workers.isPending ? (
        <SkeletonList rows={3} />
      ) : workers.isError ? (
        <ErrorBox message={errorMessage(workers.error)} onRetry={() => workers.refetch()} />
      ) : workers.data.length ? (
        <Stagger className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {workers.data.map(w => (
            <StaggerItem key={w.id}>
              <button type="button" onClick={() => setEdit(w)} className={cx('flex w-full items-center gap-3 rounded-[1.25rem] bg-surface p-4 text-left ring-1 ring-line transition hover:ring-deep/40', !w.active && 'opacity-60')}>
                <Avatar name={w.name} color={w.color} className="size-12 text-base" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-bold">
                    {w.name}
                    {!w.active && <span className="rounded-full bg-chip px-2 py-0.5 text-[10px] font-bold text-muted uppercase">Inactivo</span>}
                  </span>
                  <span className="block text-sm text-muted">
                    Usuario: {w.username} · {payEveryLabel(w.payEveryDays)}
                  </span>
                </span>
                <span className="font-display text-2xl font-bold text-deep">{w.commissionPct}%</span>
              </button>
            </StaggerItem>
          ))}
        </Stagger>
      ) : (
        <EmptyState title="Agrega a tus lavadores" action={<Button icon={<UserRound className="size-5" />} onClick={() => setEdit('new')}>Agregar lavador</Button>}>
          Por ejemplo Harry, Pablo y Maicol. Cada uno tendrá su PIN para registrar sus carros.
        </EmptyState>
      )}
      <p className="mt-6 px-1 text-sm text-muted">Si cambias el porcentaje, aplica desde el próximo servicio: lo ya trabajado conserva el porcentaje con el que se hizo.</p>
      {edit && <WorkerSheet worker={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function WorkerSheet({ worker, onClose }: { worker: Worker | null; onClose: () => void }) {
  const { data: boot } = useBootstrap()
  const qc = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState(worker?.name ?? '')
  const [username, setUsername] = useState(worker?.username ?? '')
  const [phone, setPhone] = useState(worker?.phone ? formatPhone(worker.phone) : '')
  const [pct, setPct] = useState(worker?.commissionPct ?? boot?.settings.defaultPct ?? 50)
  const [every, setEvery] = useState(String(worker?.payEveryDays ?? 1))
  const [active, setActive] = useState(worker?.active ?? true)
  const [pin, setPin] = useState('')
  const autoUser = (n: string) =>
    n
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/\s+/)[0]
      ?.replace(/[^a-z0-9]/g, '') ?? ''
  const save = useMutation({
    mutationFn: () =>
      worker
        ? api(`app/workers/${worker.id}`, { method: 'PUT', body: { name, phone, commissionPct: pct, payEveryDays: Number(every), active, pin: pin || undefined } })
        : api('app/workers', { body: { name, username: username || autoUser(name), phone, commissionPct: pct, payEveryDays: Number(every), pin } }),
    onSuccess: async () => {
      await Promise.all(['workers', 'bootstrap', 'balances', 'dashboard'].map(k => qc.invalidateQueries({ queryKey: [k] })))
      toast(worker ? 'Cambios guardados' : `${name} ya puede entrar con usuario "${username || autoUser(name)}" y su PIN`)
      onClose()
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={worker ? worker.name : 'Nuevo lavador'}
      footer={
        <Button block size="lg" loading={save.isPending} onClick={() => save.mutate()}>
          {worker ? 'Guardar' : 'Crear lavador'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="wname">
          <TextInput id="wname" value={name} onChange={e => setName(e.target.value)} autoComplete="off" />
        </Field>
        {!worker && (
          <Field label="Usuario para entrar" htmlFor="wuser" hint="Una palabra en minúscula. Se arma solo con el nombre.">
            <TextInput id="wuser" value={username || autoUser(name)} onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9]/g, ''))} autoCapitalize="none" />
          </Field>
        )}
        <Field label={worker ? 'Nuevo PIN (opcional)' : 'PIN'} htmlFor="wpin" hint={worker ? 'Escríbelo solo si lo quieres cambiar. Se le cierra la sesión en su celular.' : '4 a 6 números. Díselo a él en persona.'}>
          <TextInput id="wpin" inputMode="numeric" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="off" />
        </Field>
        <Field label="Celular (opcional)" htmlFor="wphone">
          <TextInput id="wphone" type="tel" inputMode="tel" value={phone} onChange={e => setPhone(e.target.value)} />
        </Field>
        <Field label={`Porcentaje: ${pct}%`} hint="Lo que le toca de cada servicio que lave.">
          <div className="flex flex-col gap-3">
            <input type="range" min={0} max={100} step={5} value={pct} onChange={e => setPct(Number(e.target.value))} aria-label="Porcentaje" className="w-full accent-deep" />
            <div className="flex gap-2">
              {[40, 45, 50, 55, 60].map(v => (
                <button key={v} type="button" aria-pressed={pct === v} onClick={() => setPct(v)} className={cx('h-10 flex-1 rounded-xl text-sm font-bold', pct === v ? 'bg-deep text-white' : 'bg-chip')}>
                  {v}%
                </button>
              ))}
            </div>
          </div>
        </Field>
        <Field label="¿Cada cuánto se le paga?">
          <Picker label="Frecuencia de pago" value={every} onChange={setEvery} options={frequencies} />
        </Field>
        {worker && <Toggle label="Activo" description="Si lo desactivas, no puede entrar ni aparece para registrar carros. Su historial se conserva." checked={active} onChange={setActive} />}
      </div>
    </Sheet>
  )
}
