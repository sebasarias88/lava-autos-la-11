import { Link } from '@tanstack/react-router'
import { Bike, Car, ChevronLeft, Truck } from 'lucide-react'
import { animate, useInView, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { displayPlate, formatMoney, statusLabel } from '@shared/format'
import type { JobStatus, VehicleType } from '@shared/types'
import { cx } from './ui'

/** Brand mark: a drop of water in a deep-blue tile. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl bg-hero shadow-[0_6px_14px_-6px_rgba(37,99,235,0.7)]', className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="size-[55%]">
        <path d="M12 3c3.5 4.2 6 7.4 6 10.5a6 6 0 0 1-12 0C6 10.4 8.5 7.2 12 3z" fill="#fff" />
        <path d="M9.5 14.5a2.6 2.6 0 0 0 2.5 2" fill="none" stroke="var(--color-deep)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  )
}

export const VehicleIcon = ({ type, className }: { type: VehicleType; className?: string }) => {
  const Icon = type === 'moto' ? Bike : type === 'suv' ? Truck : Car
  return <Icon className={className} aria-hidden />
}

const statusStyles: Record<JobStatus, string> = {
  waiting: 'bg-chip text-muted',
  washing: 'bg-aqua-soft text-aqua-ink',
  ready: 'bg-soft text-deep',
  delivered: 'bg-chip text-muted',
  cancelled: 'bg-danger/10 text-danger',
}

export function StatusChip({ status, unpaid, className }: { status: JobStatus; unpaid?: boolean; className?: string }) {
  if (unpaid && (status === 'delivered' || status === 'ready'))
    return (
      <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold', status === 'ready' ? 'bg-soft text-deep' : 'bg-amber-soft text-amber', className)}>
        {status === 'ready' ? 'Listo · por cobrar' : 'Por cobrar'}
      </span>
    )
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold', statusStyles[status], className)}>
      {status === 'washing' && <span className="size-1.5 rounded-full bg-aqua motion-safe:animate-pulse" aria-hidden />}
      {statusLabel[status]}
    </span>
  )
}

export function Plate({ plate, className }: { plate: string; className?: string }) {
  return <span className={cx('font-display font-bold tracking-[0.06em] whitespace-nowrap', className)}>{displayPlate(plate)}</span>
}

export function Avatar({ name, color, className }: { name: string; color?: string; className?: string }) {
  return (
    <span className={cx('grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold text-white', className)} style={{ background: color ?? '#1D4ED8' }} aria-hidden>
      {name.trim().charAt(0).toUpperCase()}
    </span>
  )
}

/** Money that counts up when it appears (or changes). Instant with "reduce motion". */
export function AnimatedMoney({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  const reduce = useReducedMotion()
  const [shown, setShown] = useState(reduce ? value : 0)
  const last = useRef(0)
  useEffect(() => {
    if (!inView) return
    if (reduce) {
      setShown(value)
      return
    }
    const controls = animate(last.current, value, { duration: 0.9, ease: [0.16, 1, 0.3, 1], onUpdate: v => setShown(Math.round(v)) })
    last.current = value
    return () => controls.stop()
  }, [value, inView, reduce])
  return (
    <span ref={ref} className={className}>
      <span aria-hidden>{formatMoney(shown)}</span>
      <span className="sr-only">{formatMoney(value)}</span>
    </span>
  )
}

/** Hero card: blue with a cyan shine, bubbles rising and a light sweep now and then (all off with "reduce motion"). */
export function HeroCard({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx('hero-card relative isolate overflow-hidden rounded-[1.6rem] bg-hero p-5 text-on-hero shadow-hero', className)}>
      <svg aria-hidden className="pointer-events-none absolute -top-10 -right-10 -z-10 size-48 opacity-30" viewBox="0 0 140 140" fill="none" stroke="#fff" strokeWidth="1.4">
        <circle className="bubble" cx="70" cy="70" r="44" />
        <circle className="bubble [animation-delay:-3s]" cx="114" cy="118" r="14" />
      </svg>
      <span aria-hidden className="pointer-events-none absolute inset-0 -z-10">
        {[12, 28, 46, 63, 80, 92].map((left, i) => (
          <span key={left} className="rise absolute bottom-0 rounded-full border border-white/40 bg-white/10" style={{ left: `${left}%`, width: 6 + (i % 3) * 5, height: 6 + (i % 3) * 5, animationDelay: `${i * 1.3}s`, animationDuration: `${6 + (i % 3) * 2}s` }} />
        ))}
      </span>
      {children}
    </section>
  )
}

export function PageHeader({ title, subtitle, action, back }: { title: string; subtitle?: ReactNode; action?: ReactNode; back?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {back}
        {subtitle && <p className="text-[13px] font-medium text-muted">{subtitle}</p>}
        <h1 className="font-display text-[28px] leading-tight font-bold tracking-tight md:text-[34px]">{title}</h1>
      </div>
      {action}
    </header>
  )
}

export function BackLink({ to = '/mas', label = 'Más' }: { to?: string; label?: string }) {
  return (
    <Link to={to} className="mb-2 inline-flex h-8 items-center gap-1 text-sm font-semibold text-deep md:hidden">
      <ChevronLeft className="size-4" /> {label}
    </Link>
  )
}

/** Small figures under a hero number. Wraps to a new line instead of colliding on narrow phones. */
export function HeroStats({ items, className }: { items: { value: ReactNode; label: string }[]; className?: string }) {
  return (
    <div className={cx('mt-4 flex flex-wrap justify-between gap-x-5 gap-y-3', className)}>
      {items.map((it, i) => (
        <div key={i} className="min-w-0">
          <div className="text-[17px] leading-tight font-bold whitespace-nowrap tabular-nums">{it.value}</div>
          <p className="text-xs text-hero-text">{it.label}</p>
        </div>
      ))}
    </div>
  )
}

/** "a · b · c" where each part never breaks inside (e.g. "−$10.000 adelantos"). */
export function DotList({ parts, className }: { parts: (string | false | null | undefined)[]; className?: string }) {
  const list = parts.filter((p): p is string => !!p)
  return (
    <span className={className}>
      {list.map((p, i) => (
        <span key={i}>
          {i > 0 && ' · '}
          <span className="whitespace-nowrap">{p}</span>
        </span>
      ))}
    </span>
  )
}
