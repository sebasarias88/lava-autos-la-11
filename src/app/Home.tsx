import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, Bell, CloudOff, Package, Plus, Sparkles, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { capitalize, dayToIso, displayPlate, firstName, formatLongDate, formatMoney, formatTime } from '@shared/format'
import { todayLocal } from '@shared/time'
import type { Job, OwnerDashboard, WasherSummary } from '@shared/types'
import { AnimatedMoney, Avatar, HeroCard, Logo } from '@/components/brand'
import { ease, Page, Stagger, StaggerItem } from '@/components/motion'
import { Button, cx, EmptyState, ErrorBox, Skeleton } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { useActiveJobs } from '@/lib/jobs'
import { discard, useOutbox } from '@/lib/outbox'
import { keys, useAuth } from '@/lib/queries'
import { JobCard } from './JobCard'
import { CollectSheet } from './JobSheet'
import { PayWorkerSheet } from './PayoutsPage'
import { useShell } from './Shell'

export function Home() {
  const me = useAuth().data!.user!
  return me.role === 'owner' ? <OwnerHome /> : <WasherHome />
}

// ---------------------------------------------------------------- owner

function OwnerHome() {
  const me = useAuth().data!.user!
  const day = todayLocal()
  const dash = useQuery({ queryKey: keys.dashboard(day), queryFn: () => api<OwnerDashboard>(`app/dashboard?day=${day}`), refetchInterval: 60_000 })
  const [collect, setCollect] = useState<Job | null>(null)
  const [pay, setPay] = useState<string | null>(null)
  const { newJob } = useShell()
  const d = dash.data
  const diff = d && d.compare.income ? Math.round(((d.income - d.compare.income) / d.compare.income) * 100) : null
  const cashPct = d && d.income ? Math.round((d.collected.cash / Math.max(1, d.collected.cash + d.collected.transfer)) * 100) : 0

  return (
    <Page>
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Logo className="md:hidden" />
          <div className="min-w-0">
            <h1 className="truncate font-display text-xl leading-tight font-bold md:text-3xl">Hola, {firstName(me.name)}</h1>
            <p className="text-[13px] text-muted">{capitalize(formatLongDate(dayToIso(day)))}</p>
          </div>
        </div>
        <Link to="/mas/notificaciones" aria-label="Notificaciones" className="grid size-11 place-items-center rounded-2xl bg-surface text-ink ring-1 ring-line">
          <Bell className="size-5" />
        </Link>
      </header>

      {dash.isError && <ErrorBox message={errorMessage(dash.error)} onRetry={() => dash.refetch()} />}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col gap-5">
          {/* Hero */}
          {!d ? (
            <Skeleton className="h-52 rounded-[1.6rem]" />
          ) : (
            <HeroCard>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-hero-text">Entró hoy</p>
                  <AnimatedMoney value={d.income} className="block font-display text-[44px] leading-[1.05] font-bold tracking-tight" />
                </div>
                {diff != null && (
                  <span className="mt-1 inline-flex items-center gap-0.5 rounded-full bg-white/12 px-2.5 py-1 text-xs font-bold">
                    {diff >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
                    {Math.abs(diff)}%
                  </span>
                )}
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3">
                <div>
                  <AnimatedMoney value={d.profit} className="block text-lg font-bold" />
                  <p className="text-xs text-hero-text">tu ganancia</p>
                </div>
                <div>
                  <p className="text-lg font-bold">{d.jobs}</p>
                  <p className="text-xs text-hero-text">{d.jobs === 1 ? 'vehículo' : 'vehículos'}</p>
                </div>
                <div>
                  <AnimatedMoney value={d.workersCost} className="block text-lg font-bold" />
                  <p className="text-xs text-hero-text">lavadores</p>
                </div>
              </div>
              <div className="mt-4">
                <div className="flex h-2 overflow-hidden rounded-full bg-white/15">
                  <motion.div className="h-full rounded-full bg-white" initial={{ width: 0 }} animate={{ width: `${cashPct}%` }} transition={{ duration: 0.9, ease, delay: 0.2 }} />
                </div>
                <div className="mt-1.5 flex justify-between gap-2 text-xs text-hero-text">
                  <span>Efectivo {formatMoney(d.collected.cash)}</span>
                  <span>Transferencia {formatMoney(d.collected.transfer)}</span>
                </div>
              </div>
              {d.pendingCollection > 0 && <p className="mt-3 rounded-xl bg-white/10 px-3 py-2 text-sm">Falta cobrar {formatMoney(d.pendingCollection)}</p>}
            </HeroCard>
          )}

          {/* To collect */}
          {d && d.toCollect.length > 0 && (
            <section>
              <SectionHead title="Por cobrar" count={d.toCollect.length} />
              <div className="flex flex-col gap-2">
                <AnimatePresence initial={false}>
                  {d.toCollect.map(j => (
                    <JobCard key={j.id} job={j} onCollect={setCollect} />
                  ))}
                </AnimatePresence>
              </div>
            </section>
          )}

          {/* Patio */}
          <section>
            <SectionHead title="En el patio" count={d?.active.length} />
            {!d ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-28" />
                <Skeleton className="h-28" />
              </div>
            ) : d.active.length ? (
              <div className="flex flex-col gap-2">
                <AnimatePresence initial={false}>
                  {d.active.map(j => (
                    <JobCard key={j.id} job={j} onCollect={setCollect} />
                  ))}
                </AnimatePresence>
              </div>
            ) : (
              <EmptyState title="El patio está vacío" action={<Button icon={<Plus className="size-5" />} onClick={newJob}>Registrar vehículo</Button>}>
                Cuando un lavador registre un carro, aparece aquí al instante.
              </EmptyState>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-5">
          {/* Pay washers */}
          <section>
            <SectionHead title="Lavadores" action={<Link to="/pagos" className="text-sm font-bold text-deep">Ver pagos</Link>} />
            {!d ? (
              <Skeleton className="h-48" />
            ) : d.balances.length ? (
              <Stagger className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
                {d.balances.map((b, i) => (
                  <StaggerItem key={b.user.id} className={cx('flex items-center gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
                    <Avatar name={b.user.name} color={b.user.color} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 font-bold">
                        {b.user.name}
                        {b.due && b.balance > 0 && <span className="rounded-full bg-amber-soft px-2 py-0.5 text-[10px] font-bold text-amber uppercase">Toca pagar</span>}
                      </p>
                      <p className="text-xs text-muted">
                        Hoy {b.todayJobs} {b.todayJobs === 1 ? 'carro' : 'carros'}
                        {b.advances ? ` · adelantos ${formatMoney(b.advances)}` : ''}
                      </p>
                    </div>
                    <span className={cx('font-bold tabular-nums', b.balance > 0 ? 'text-money' : 'text-muted')}>{formatMoney(b.balance)}</span>
                    <Button size="sm" variant="soft" disabled={b.balance <= 0 && b.earnings <= 0} onClick={() => setPay(b.user.id)}>
                      Pagar
                    </Button>
                  </StaggerItem>
                ))}
              </Stagger>
            ) : (
              <EmptyState title="Aún no hay lavadores" action={<Link to="/mas/lavadores" className="inline-flex h-11 items-center rounded-2xl bg-deep px-4 font-semibold text-white">Agregar lavadores</Link>}>
                Crea a Harry, Pablo y Maicol con su PIN para que registren sus carros.
              </EmptyState>
            )}
          </section>

          {d && d.lowStock.length > 0 && (
            <Link to="/mas/inventario" className="flex items-center gap-3 rounded-[1.25rem] bg-amber-soft px-4 py-3 text-amber">
              <Package className="size-5 shrink-0" />
              <span className="text-sm font-semibold">Se está acabando: {d.lowStock.map(s => s.name).join(', ')}</span>
            </Link>
          )}
          {d && (d.expenses > 0 || d.cancelled > 0) && (
            <div className="grid grid-cols-2 gap-3">
              <MiniStat label="Gastos de hoy" value={formatMoney(d.expenses)} />
              <MiniStat label="Anulados" value={String(d.cancelled)} />
            </div>
          )}
        </div>
      </div>

      {collect && <CollectSheet job={collect} open onClose={() => setCollect(null)} />}
      {pay && <PayWorkerSheet userId={pay} onClose={() => setPay(null)} />}
    </Page>
  )
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[1.25rem] bg-surface px-4 py-3 ring-1 ring-line">
      <p className="text-xs text-muted">{label}</p>
      <p className="font-bold tabular-nums">{value}</p>
    </div>
  )
}

export function SectionHead({ title, count, action }: { title: string; count?: number; action?: React.ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2 px-1">
      <h2 className="flex items-center gap-2 text-[17px] font-bold">
        {title}
        {count != null && count > 0 && <span className="grid h-6 min-w-6 place-items-center rounded-full bg-soft px-1.5 text-xs font-bold text-deep">{count}</span>}
      </h2>
      {action}
    </div>
  )
}

// ---------------------------------------------------------------- washer

function WasherHome() {
  const me = useAuth().data!.user!
  const active = useActiveJobs()
  const summary = useQuery({ queryKey: keys.me(), queryFn: () => api<WasherSummary>('app/me/summary') })
  const outbox = useOutbox()
  const { newJob } = useShell()
  const mine = (active.data ?? []).filter(j => j.workers.some(w => w.userId === me.id))
  const others = (active.data ?? []).filter(j => !j.workers.some(w => w.userId === me.id) && j.status !== 'delivered')
  const s = summary.data
  return (
    <Page>
      <header className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Logo className="md:hidden" />
          <div>
            <p className="text-[13px] text-muted">{capitalize(formatLongDate(dayToIso(todayLocal())))}</p>
            <h1 className="font-display text-[26px] leading-tight font-bold">Hola, {firstName(me.name)} 👋</h1>
          </div>
        </div>
      </header>

      <Link to="/mi-dia" className="block">
        {!s ? (
          <Skeleton className="h-36 rounded-[1.6rem]" />
        ) : (
          <HeroCard className="transition active:scale-[0.99]">
            <p className="text-sm font-semibold text-hero-text">Llevas ganado hoy</p>
            <AnimatedMoney value={s.today.earned} className="block font-display text-[44px] leading-[1.05] font-bold tracking-tight" />
            <p className="mt-2 text-sm text-hero-text">
              {s.today.jobs} {s.today.jobs === 1 ? 'carro' : 'carros'} · {me.commissionPct}% · Pendiente por cobrarle al dueño: <strong className="text-white">{formatMoney(s.pending.balance)}</strong>
            </p>
          </HeroCard>
        )}
      </Link>

      {outbox.length > 0 && (
        <section className="mt-5">
          <SectionHead title="Guardados sin internet" count={outbox.length} />
          <div className="flex flex-col gap-2">
            {outbox.map(o => (
              <div key={o.input.id} className="flex items-center gap-3 rounded-[1.25rem] bg-surface px-4 py-3 ring-1 ring-line">
                <CloudOff className="size-5 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-bold tracking-wider">{displayPlate(o.input.plate)}</p>
                  <p className={cx('text-xs', o.error ? 'text-danger' : 'text-muted')}>{o.error ? `No se pudo subir: ${o.error}` : `Guardado a las ${formatTime(o.queuedAt)} · se sube solo`}</p>
                </div>
                {o.error && (
                  <button type="button" aria-label="Descartar" onClick={() => discard(o.input.id)} className="grid size-10 place-items-center rounded-full text-danger hover:bg-danger/8">
                    <Trash2 className="size-5" />
                  </button>
                )}
                {!o.error && <AlertTriangle className="size-4 text-amber" aria-hidden />}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-6">
        <SectionHead title="Mis carros en el patio" count={mine.length} />
        {active.isPending ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
          </div>
        ) : active.isError ? (
          <ErrorBox message={errorMessage(active.error)} onRetry={() => active.refetch()} />
        ) : mine.length ? (
          <div className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {mine.map(j => (
                <JobCard key={j.id} job={j} showMoney="mine" />
              ))}
            </AnimatePresence>
          </div>
        ) : (
          <EmptyState
            title="No tienes carros pendientes"
            action={
              <Button icon={<Sparkles className="size-5" />} onClick={newJob}>
                Registrar un carro
              </Button>
            }
          >
            Cuando llegue un vehículo, toca el botón + y regístralo en segundos.
          </EmptyState>
        )}
      </section>

      {others.length > 0 && (
        <section className="mt-6">
          <SectionHead title="De los compañeros" count={others.length} />
          <div className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {others.map(j => (
                <JobCard key={j.id} job={j} showMoney="none" />
              ))}
            </AnimatePresence>
          </div>
        </section>
      )}
    </Page>
  )
}
