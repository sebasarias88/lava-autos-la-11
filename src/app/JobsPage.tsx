import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import { capitalize, dayToIso, formatLongDate, formatMoney } from '@shared/format'
import { addDays, todayLocal } from '@shared/time'
import type { Job } from '@shared/types'
import { PageHeader } from '@/components/brand'
import { Page } from '@/components/motion'
import { cx, EmptyState, ErrorBox, IconButton, Skeleton, SkeletonList } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { useJob } from '@/lib/jobs'
import { keys, useAuth, useBootstrap } from '@/lib/queries'
import { JobCard } from './JobCard'
import { CollectSheet, JobDetail } from './JobSheet'

/** Every vehicle of a day (owner: all, with filters; washer: only theirs). */
export function JobsPage() {
  const me = useAuth().data!.user!
  const { data: boot } = useBootstrap()
  const isOwner = me.role === 'owner'
  const [day, setDay] = useState(todayLocal())
  const [worker, setWorker] = useState<string | null>(null)
  const [collect, setCollect] = useState<Job | null>(null)
  const jobs = useQuery({ queryKey: keys.jobs(day, worker), queryFn: () => api<Job[]>(`app/jobs?day=${day}${worker ? `&worker=${worker}` : ''}`) })
  const valid = (jobs.data ?? []).filter(j => j.status !== 'cancelled')
  const income = valid.reduce((a, j) => a + j.total, 0)
  const mine = valid.reduce((a, j) => a + (j.workers.find(w => w.userId === (worker ?? me.id))?.earning ?? 0), 0)
  const today = todayLocal()

  return (
    <Page>
      <PageHeader title={isOwner ? 'Servicios' : 'Mis carros'} subtitle={day === today ? 'Hoy' : day === addDays(today, -1) ? 'Ayer' : capitalize(formatLongDate(dayToIso(day)))} />
      <div className="mb-4 flex items-center gap-2">
        <IconButton label="Día anterior" onClick={() => setDay(d => addDays(d, -1))} className="bg-surface ring-1 ring-line">
          <ChevronLeft className="size-5" />
        </IconButton>
        <input
          type="date"
          aria-label="Elegir día"
          value={day}
          max={today}
          onChange={e => e.target.value && setDay(e.target.value)}
          className="h-10 min-w-0 flex-1 rounded-2xl bg-surface px-3 text-center font-semibold ring-1 ring-line outline-none focus:ring-2 focus:ring-deep"
        />
        <IconButton label="Día siguiente" disabled={day >= today} onClick={() => setDay(d => addDays(d, 1))} className="bg-surface ring-1 ring-line">
          <ChevronRight className="size-5" />
        </IconButton>
        {day !== today && (
          <button type="button" onClick={() => setDay(today)} className="h-10 rounded-2xl bg-soft px-3 text-sm font-bold text-deep">
            Hoy
          </button>
        )}
      </div>

      {isOwner && boot && boot.workers.length > 0 && (
        <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
          {[{ id: null as string | null, name: 'Todos' }, ...boot.workers].map(w => (
            <button
              key={w.id ?? 'all'}
              type="button"
              aria-pressed={worker === w.id}
              onClick={() => setWorker(w.id)}
              className={cx('h-10 shrink-0 rounded-full px-4 text-sm font-bold transition-colors', worker === w.id ? 'bg-deep text-white' : 'bg-surface text-ink ring-1 ring-line')}
            >
              {w.name}
            </button>
          ))}
        </div>
      )}

      {jobs.isPending ? (
        <Skeleton className="mb-4 h-20" />
      ) : (
        <div className="mb-4 grid grid-cols-3 gap-2 rounded-[1.25rem] bg-surface p-4 ring-1 ring-line">
          <Stat label={valid.length === 1 ? 'vehículo' : 'vehículos'} value={String(valid.length)} />
          {isOwner && !worker ? <Stat label="entró" value={formatMoney(income)} /> : <Stat label="producido" value={formatMoney(valid.reduce((a, j) => a + (j.workers.find(w => w.userId === (worker ?? me.id))?.share ?? 0), 0))} />}
          {isOwner && !worker ? (
            <Stat label="por cobrar" value={formatMoney(valid.filter(j => !j.paid).reduce((a, j) => a + j.total, 0))} />
          ) : (
            <Stat label={isOwner ? 'le toca' : 'te toca'} value={formatMoney(mine)} tone="money" />
          )}
        </div>
      )}

      {jobs.isError ? (
        <ErrorBox message={errorMessage(jobs.error)} onRetry={() => jobs.refetch()} />
      ) : jobs.isPending ? (
        <SkeletonList rows={4} />
      ) : jobs.data.length ? (
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          <AnimatePresence initial={false}>
            {jobs.data.map(j => (
              <JobCard key={j.id} job={j} showMoney={isOwner && !worker ? 'total' : 'mine'} onCollect={setCollect} />
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <EmptyState title="No hay servicios este día">{day === today ? 'Los vehículos que se registren hoy aparecen aquí.' : 'Prueba con otro día.'}</EmptyState>
      )}
      {collect && <CollectSheet job={collect} open onClose={() => setCollect(null)} />}
    </Page>
  )
}

const Stat = ({ label, value, tone }: { label: string; value: string; tone?: 'money' }) => (
  <div className="min-w-0">
    <p className={cx('truncate text-lg font-bold tabular-nums', tone === 'money' && 'text-money')}>{value}</p>
    <p className="text-xs text-muted">{label}</p>
  </div>
)

/** /servicios/$id — opened from a notification. */
export function JobPage() {
  const { id } = useParams({ strict: false }) as { id: string }
  const job = useJob(id)
  return (
    <Page className="mx-auto max-w-xl">
      <Link to="/servicios" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-deep">
        <ChevronLeft className="size-4" /> Servicios
      </Link>
      {job.isPending ? <SkeletonList rows={3} /> : job.isError ? <ErrorBox message={errorMessage(job.error)} onRetry={() => job.refetch()} /> : <JobDetail job={job.data} />}
    </Page>
  )
}
