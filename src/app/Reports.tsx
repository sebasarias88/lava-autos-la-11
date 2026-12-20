import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { dayToIso, formatDayMonth, formatMoney } from '@shared/format'
import { addDays, todayLocal } from '@shared/time'
import type { Report, ReportRow } from '@shared/types'
import { AnimatedMoney, BackLink, HeroCard, PageHeader } from '@/components/brand'
import { ease, Page } from '@/components/motion'
import { cx, ErrorBox, Skeleton } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys } from '@/lib/queries'

type Preset = 'today' | 'week' | 'month' | 'last-month' | 'custom'

function rangeFor(p: Preset): { from: string; to: string } {
  const t = todayLocal()
  if (p === 'today') return { from: t, to: t }
  if (p === 'week') return { from: addDays(t, -6), to: t }
  const [y, m] = t.split('-').map(Number)
  if (p === 'month') return { from: `${y}-${String(m).padStart(2, '0')}-01`, to: t }
  const py = m === 1 ? y - 1 : y
  const pm = m === 1 ? 12 : m - 1
  const first = `${py}-${String(pm).padStart(2, '0')}-01`
  return { from: first, to: addDays(`${y}-${String(m).padStart(2, '0')}-01`, -1) }
}

const presets: { v: Preset; label: string }[] = [
  { v: 'today', label: 'Hoy' },
  { v: 'week', label: '7 días' },
  { v: 'month', label: 'Este mes' },
  { v: 'last-month', label: 'Mes pasado' },
  { v: 'custom', label: 'Fechas' },
]

export function Reports() {
  const [preset, setPreset] = useState<Preset>('week')
  const [custom, setCustom] = useState(rangeFor('month'))
  const { from, to } = preset === 'custom' ? custom : rangeFor(preset)
  const report = useQuery({ queryKey: keys.report(from, to), queryFn: () => api<Report>(`app/reports?from=${from}&to=${to}`), placeholderData: p => p })
  const r = report.data
  return (
    <Page>
      <BackLink />
      <PageHeader
        title="Reportes"
        subtitle={from === to ? formatDayMonth(dayToIso(from)) : `${formatDayMonth(dayToIso(from))} – ${formatDayMonth(dayToIso(to))}`}
        action={
          <a href={`/api/app/export/jobs?from=${from}&to=${to}`} download className="flex h-10 items-center gap-2 rounded-2xl bg-surface px-3.5 text-sm font-semibold ring-1 ring-line">
            <Download className="size-4" /> Excel
          </a>
        }
      />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
        {presets.map(p => (
          <button key={p.v} type="button" aria-pressed={preset === p.v} onClick={() => setPreset(p.v)} className={cx('h-10 shrink-0 rounded-full px-4 text-sm font-bold', preset === p.v ? 'bg-deep text-white' : 'bg-surface ring-1 ring-line')}>
            {p.label}
          </button>
        ))}
      </div>
      {preset === 'custom' && (
        <div className="mb-4 grid grid-cols-2 gap-2">
          <label className="text-sm font-semibold text-muted">
            Desde
            <input type="date" value={custom.from} max={custom.to} onChange={e => e.target.value && setCustom(c => ({ ...c, from: e.target.value }))} className="mt-1 h-12 w-full rounded-2xl bg-surface px-3 text-ink ring-1 ring-line" />
          </label>
          <label className="text-sm font-semibold text-muted">
            Hasta
            <input type="date" value={custom.to} min={custom.from} max={todayLocal()} onChange={e => e.target.value && setCustom(c => ({ ...c, to: e.target.value }))} className="mt-1 h-12 w-full rounded-2xl bg-surface px-3 text-ink ring-1 ring-line" />
          </label>
        </div>
      )}
      {report.isError && <ErrorBox message={errorMessage(report.error)} onRetry={() => report.refetch()} />}
      {!r ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-44 rounded-[1.6rem]" />
          <Skeleton className="h-56" />
        </div>
      ) : (
        <div className={cx('grid grid-cols-1 gap-5 transition-opacity lg:grid-cols-2', report.isFetching && 'opacity-60')} aria-busy={report.isFetching}>
          <HeroCard className="lg:col-span-2">
            <p className="text-sm font-semibold text-hero-text">Ganancia neta del periodo</p>
            <AnimatedMoney value={r.net} className="block font-display text-[clamp(2.1rem,11.5vw,2.85rem)] leading-[1.05] font-bold tracking-tight" />
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <Kpi label="Ingresos" value={formatMoney(r.income)} />
              <Kpi label="Pago a lavadores" value={`−${formatMoney(r.workersCost)}`} />
              <Kpi label="Gastos" value={`−${formatMoney(r.expenses)}`} />
              <Kpi label={`${r.jobs} vehículos · promedio`} value={formatMoney(r.avgTicket)} />
            </div>
            <p className="mt-3 text-xs text-hero-text">
              Cobrado: efectivo {formatMoney(r.collected.cash)} · transferencia {formatMoney(r.collected.transfer)}
            </p>
          </HeroCard>

          {r.byDay.length > 1 && (
            <Panel title="Ingresos por día" className="lg:col-span-2">
              <Columns rows={r.byDay} />
            </Panel>
          )}
          <Panel title="Por lavador">
            <Bars rows={r.byWorker} extraLabel="le tocó" />
          </Panel>
          <Panel title="Servicios que más venden">
            <Bars rows={r.byService} />
          </Panel>
          <Panel title="Horas con más trabajo">
            <Bars rows={r.byHour} by="jobs" />
          </Panel>
          <Panel title="Gastos por categoría">
            <Bars rows={r.byExpense} empty="Sin gastos en este periodo" />
          </Panel>
        </div>
      )}
    </Page>
  )
}

const Kpi = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0">
    <p className="truncate text-lg font-bold tabular-nums">{value}</p>
    <p className="truncate text-xs text-hero-text">{label}</p>
  </div>
)

function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cx('rounded-[1.25rem] bg-surface p-4 ring-1 ring-line', className)}>
      <h2 className="mb-4 font-bold">{title}</h2>
      {children}
    </section>
  )
}

/** Horizontal bars, one hue, value written at the end of each bar. */
function Bars({ rows, by = 'income', extraLabel, empty = 'Sin datos en este periodo' }: { rows: ReportRow[]; by?: 'income' | 'jobs'; extraLabel?: string; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-muted">{empty}</p>
  const max = Math.max(1, ...rows.map(r => r[by]))
  return (
    <ul className="flex flex-col gap-3">
      {rows.slice(0, 10).map((r, i) => (
        <li key={r.key}>
          <div className="mb-1 flex justify-between gap-3 text-sm">
            <span className="truncate font-medium">{r.label}</span>
            <span className="shrink-0 font-bold tabular-nums">{by === 'jobs' ? `${r.jobs} vehículos` : formatMoney(r.income)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-chip">
            <motion.div className="h-full rounded-full bg-deep" initial={{ width: 0 }} animate={{ width: `${(r[by] / max) * 100}%` }} transition={{ duration: 0.6, ease, delay: i * 0.04 }} />
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {by === 'income' && `${r.jobs} ${r.jobs === 1 ? 'vez' : 'veces'}`}
            {by === 'jobs' && formatMoney(r.income)}
            {extraLabel && r.extra != null ? ` · ${extraLabel} ${formatMoney(r.extra)}` : ''}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** Vertical columns for income per day. */
function Columns({ rows }: { rows: ReportRow[] }) {
  const max = Math.max(1, ...rows.map(r => r.income))
  const best = rows.reduce((a, r) => (r.income > a.income ? r : a), rows[0])
  const every = Math.ceil(rows.length / 10)
  return (
    <div>
      <p className="mb-3 text-sm text-muted">
        Mejor día: <strong className="text-ink">{formatDayMonth(dayToIso(best.key))}</strong> con {formatMoney(best.income)}
      </p>
      <div className="flex h-40 items-end gap-1" role="img" aria-label={`Ingresos por día. Mejor día ${formatDayMonth(dayToIso(best.key))}: ${formatMoney(best.income)}`}>
        {rows.map((r, i) => (
          <div key={r.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${formatDayMonth(dayToIso(r.key))}: ${formatMoney(r.income)} · ${r.jobs} vehículos`}>
            <motion.div className={cx('w-full max-w-8 rounded-t-md', r.key === best.key ? 'bg-deep' : 'bg-soft')} initial={{ height: 0 }} animate={{ height: `${Math.max(2, (r.income / max) * 100)}%` }} transition={{ duration: 0.6, ease, delay: i * 0.015 }} />
            <span className="h-4 text-[10px] text-muted tabular-nums">{i % every === 0 ? r.key.slice(8) : ''}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
