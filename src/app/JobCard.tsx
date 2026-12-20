import { AnimatePresence, motion } from 'motion/react'
import { formatMoney, formatTime } from '@shared/format'
import type { Job } from '@shared/types'
import { Avatar, Plate, StatusChip, VehicleIcon } from '@/components/brand'
import { listItem } from '@/components/motion'
import { Button, cx } from '@/components/ui'
import { nextStep, useJobAction } from '@/lib/jobs'
import { useAuth, useBootstrap } from '@/lib/queries'
import { useShell } from './Shell'

/**
 * One vehicle in a list. Tapping opens its detail; the big button moves it to the next step
 * (washers: start / ready; owner: also collect the money).
 */
export function JobCard({ job, showMoney = 'total', actions = true, onCollect }: { job: Job; showMoney?: 'total' | 'mine' | 'none'; actions?: boolean; onCollect?: (job: Job) => void }) {
  const { openJob } = useShell()
  const me = useAuth().data!.user!
  const colors = useBootstrap().data?.workers
  const action = useJobAction(job.id)
  const step = nextStep[job.status]
  const mine = job.workers.find(w => w.userId === me.id)
  const canCollect = me.role === 'owner' && !job.paid && job.status !== 'cancelled'
  const cancelled = job.status === 'cancelled'
  return (
    <motion.article layout {...listItem} className={cx('overflow-hidden rounded-[1.25rem] bg-surface shadow-[0_1px_2px_rgba(11,23,54,0.04),0_8px_24px_-18px_rgba(29,78,216,0.35)] ring-1 ring-line', cancelled && 'opacity-60')}>
      <motion.button type="button" whileTap={{ scale: 0.985 }} transition={{ type: 'spring', stiffness: 500, damping: 30 }} onClick={() => openJob(job.id)} className="flex w-full items-start gap-3 px-4 pt-3.5 pb-3 text-left">
        <span className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-2xl bg-soft text-deep">
          <VehicleIcon type={job.vehicleType} className="size-6" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex items-baseline gap-2">
            <Plate plate={job.plate} className={cx('shrink-0 text-[17px]', cancelled && 'line-through')} />
            <span className="min-w-0 flex-1 truncate text-sm text-muted">{job.customerName ?? ''}</span>
            {showMoney === 'total' && <span className="shrink-0 font-bold whitespace-nowrap tabular-nums">{formatMoney(job.total)}</span>}
            {showMoney === 'mine' && mine?.earning != null && <span className="shrink-0 font-bold whitespace-nowrap text-money tabular-nums">+{formatMoney(mine.earning)}</span>}
          </span>
          <span className="truncate text-[13px] text-muted">
            {formatTime(job.createdAt)} · {job.services.map(s => s.name).join(' + ') || 'Servicio'}
          </span>
          <span className="flex flex-wrap gap-1.5">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={`${job.status}-${job.paid}`} initial={{ opacity: 0, y: 6, scale: 0.9 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.9 }} transition={{ duration: 0.25 }}>
                <StatusChip status={job.status} unpaid={me.role === 'owner' && !job.paid} />
              </motion.span>
            </AnimatePresence>
          </span>
        </span>
      </motion.button>
      {(job.workers.length > 0 || (actions && (step || canCollect))) && (
        <div className="flex items-center gap-2 border-t border-line/70 px-4 py-2.5">
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <span className="flex -space-x-2">
              {job.workers.map(w => (
                <Avatar key={w.userId} name={w.name} color={colors?.find(x => x.id === w.userId)?.color} className="size-7 text-xs ring-2 ring-surface" />
              ))}
            </span>
            <span className="truncate text-[13px] font-medium text-muted">{job.workers.map(w => w.name).join(' y ')}</span>
          </span>
          {actions && step && !cancelled && (
            <Button size="sm" variant={job.status === 'washing' ? 'primary' : 'soft'} loading={action.isPending && action.variables?.kind === 'status'} disabled={action.isPending} onClick={() => action.mutate({ kind: 'status', status: step.status })}>
              {step.label}
            </Button>
          )}
          {actions && canCollect && (job.status === 'ready' || job.status === 'delivered') && onCollect && (
            <Button size="sm" variant="money" onClick={() => onCollect(job)}>
              Cobrar
            </Button>
          )}
        </div>
      )}
    </motion.article>
  )
}
