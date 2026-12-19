import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { dayToIso, formatMoney, formatShortDate, methodLabel } from '@shared/format'
import { todayLocal } from '@shared/time'
import type { Advance, Job, Payout, WasherSummary } from '@shared/types'
import { AnimatedMoney, HeroCard, PageHeader } from '@/components/brand'
import { ease, Page } from '@/components/motion'
import { cx, EmptyState, ErrorBox, Skeleton, SkeletonList } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys, useAuth } from '@/lib/queries'
import { SectionHead } from './Home'
import { JobCard } from './JobCard'

const weekday = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', weekday: 'short' })

/** Washer: today's money, what the owner owes them, the week, and their payments. */
export function MyDay() {
  const me = useAuth().data!.user!
  const day = todayLocal()
  const summary = useQuery({ queryKey: keys.me(), queryFn: () => api<WasherSummary>('app/me/summary') })
  const jobs = useQuery({ queryKey: keys.jobs(day), queryFn: () => api<Job[]>(`app/jobs?day=${day}`) })
  const payments = useQuery({ queryKey: keys.myPayments(), queryFn: () => api<{ payouts: Payout[]; advances: Advance[] }>('app/me/payments') })
  const s = summary.data
  const max = Math.max(1, ...(s?.week.map(w => w.earned) ?? [1]))

  return (
    <Page>
      <PageHeader title="Mi día" subtitle={`${me.name} · ${me.commissionPct}% de cada servicio`} />
      {summary.isError && <ErrorBox message={errorMessage(summary.error)} onRetry={() => summary.refetch()} />}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
        <div className="flex flex-col gap-5">
          {!s ? (
            <Skeleton className="h-56 rounded-[1.6rem]" />
          ) : (
            <HeroCard>
              <p className="text-sm font-semibold text-hero-text">Tu parte de hoy</p>
              <AnimatedMoney value={s.today.earned} className="block font-display text-[46px] leading-[1.05] font-bold tracking-tight" />
              <div className="mt-4 grid grid-cols-3 gap-2">
                <div>
                  <p className="text-lg font-bold">{s.today.jobs}</p>
                  <p className="text-xs text-hero-text">{s.today.jobs === 1 ? 'carro' : 'carros'}</p>
                </div>
                <div>
                  <p className="text-lg font-bold">{formatMoney(s.today.produced)}</p>
                  <p className="text-xs text-hero-text">producido</p>
                </div>
                <div>
                  <p className="text-lg font-bold">{me.commissionPct}%</p>
                  <p className="text-xs text-hero-text">tu porcentaje</p>
                </div>
              </div>
              <div className="mt-4 rounded-2xl bg-white/10 px-4 py-3">
                <p className="text-xs text-hero-text">Te deben en total (sin pagar)</p>
                <p className="text-2xl font-bold">{formatMoney(s.pending.balance)}</p>
                <p className="text-xs text-hero-text">
                  {s.pending.jobs} {s.pending.jobs === 1 ? 'servicio' : 'servicios'}
                  {s.pending.advances ? ` · menos ${formatMoney(s.pending.advances)} de adelantos` : ''}
                </p>
              </div>
            </HeroCard>
          )}

          <section className="rounded-[1.25rem] bg-surface p-4 ring-1 ring-line">
            <h2 className="mb-4 font-bold">Últimos 7 días</h2>
            {!s ? (
              <Skeleton className="h-32" />
            ) : (
              <div className="flex h-36 items-end gap-2" role="img" aria-label={`Ganancia de los últimos 7 días: ${s.week.map(w => `${weekday.format(new Date(dayToIso(w.day)))} ${formatMoney(w.earned)}`).join(', ')}`}>
                {s.week.map((w, i) => (
                  <div key={w.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                    <span className="text-[10px] font-semibold text-muted tabular-nums">{w.earned ? `${Math.round(w.earned / 1000)}k` : ''}</span>
                    <motion.div
                      className={cx('w-full max-w-9 rounded-t-lg', w.day === s.today.day ? 'bg-deep' : 'bg-soft')}
                      initial={{ height: 0 }}
                      animate={{ height: `${Math.max(3, (w.earned / max) * 100)}%` }}
                      transition={{ duration: 0.6, ease, delay: i * 0.05 }}
                    />
                    <span className={cx('text-[11px] font-semibold capitalize', w.day === s.today.day ? 'text-deep' : 'text-muted')}>{weekday.format(new Date(dayToIso(w.day))).replace('.', '')}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-5">
          <section>
            <SectionHead title="Mis carros de hoy" count={jobs.data?.filter(j => j.status !== 'cancelled').length} />
            {jobs.isPending ? (
              <SkeletonList rows={3} />
            ) : jobs.data?.length ? (
              <div className="flex flex-col gap-2">
                {jobs.data.map(j => (
                  <JobCard key={j.id} job={j} showMoney="mine" actions={false} />
                ))}
              </div>
            ) : (
              <EmptyState title="Aún no has lavado hoy">Los carros que registres aparecen aquí con lo que te toca de cada uno.</EmptyState>
            )}
          </section>

          <section>
            <SectionHead title="Mis pagos" />
            {payments.isPending ? (
              <SkeletonList rows={2} />
            ) : (
              <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
                {[...(payments.data?.payouts ?? []).map(p => ({ kind: 'payout' as const, at: p.createdAt, p })), ...(payments.data?.advances ?? []).map(a => ({ kind: 'advance' as const, at: a.createdAt, a }))]
                  .sort((x, y) => (x.at < y.at ? 1 : -1))
                  .slice(0, 20)
                  .map((it, i) => (
                    <li key={it.kind === 'payout' ? it.p.id : it.a.id} className={cx('flex items-center justify-between gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
                      {it.kind === 'payout' ? (
                        <>
                          <div>
                            <p className="font-semibold">Te pagaron</p>
                            <p className="text-xs text-muted">
                              {formatShortDate(it.p.createdAt)} · {it.p.jobsCount} servicios · {methodLabel[it.p.method]}
                            </p>
                          </div>
                          <span className="font-bold text-money tabular-nums">{formatMoney(it.p.amount)}</span>
                        </>
                      ) : (
                        <>
                          <div>
                            <p className="font-semibold">Adelanto{it.a.settled ? ' (descontado)' : ''}</p>
                            <p className="text-xs text-muted">
                              {formatShortDate(it.a.createdAt)}
                              {it.a.note ? ` · ${it.a.note}` : ''}
                            </p>
                          </div>
                          <span className="font-bold tabular-nums">{formatMoney(it.a.amount)}</span>
                        </>
                      )}
                    </li>
                  ))}
                {!payments.data?.payouts.length && !payments.data?.advances.length && <li className="px-4 py-4 text-sm text-muted">Aquí vas a ver cada pago que te haga el dueño.</li>}
              </ul>
            )}
          </section>
        </div>
      </div>
    </Page>
  )
}
