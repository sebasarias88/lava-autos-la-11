import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { searchKey } from '@shared/phone'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
export { cx }

// ---------------------------------------------------------------- spinner & button

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cx('inline-block size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin', className)} />
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'whatsapp' | 'soft' | 'money' | 'destructive'
const variants: Record<Variant, string> = {
  primary: 'bg-deep text-white shadow-[0_8px_18px_-10px_rgba(29,78,216,0.8)] hover:bg-deep-dark active:bg-deep-dark',
  secondary: 'bg-surface text-ink ring-1 ring-line hover:bg-soft/60',
  soft: 'bg-soft text-deep hover:bg-line/70',
  ghost: 'text-ink hover:bg-soft/70',
  danger: 'bg-surface text-danger ring-1 ring-danger/30 hover:bg-danger/5',
  whatsapp: 'bg-whatsapp text-white hover:brightness-95',
  money: 'bg-money text-on-money hover:brightness-95',
  destructive: 'bg-danger text-white hover:brightness-95',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  loading?: boolean
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  block?: boolean
}

/** Loading keeps the size (spinner on top of the invisible label) and blocks double taps. */
export function Button({ variant = 'primary', loading, size = 'md', icon, block, className, children, disabled, ...rest }: ButtonProps) {
  const sizes = { sm: 'h-10 px-3.5 text-sm gap-1.5', md: 'h-12 px-4 text-[15px] gap-2', lg: 'h-14 px-5 text-[17px] gap-2' }
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        'relative inline-flex shrink-0 items-center justify-center rounded-2xl font-semibold transition-[color,background-color,transform] select-none active:scale-[0.98]',
        sizes[size],
        variants[variant],
        block && 'w-full',
        disabled && !loading && 'opacity-45',
        loading && 'cursor-wait',
        className,
      )}
    >
      <span className={cx('inline-flex items-center gap-[inherit]', loading && 'invisible')}>
        {icon}
        {children}
      </span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center">
          <Spinner />
          <span className="sr-only">Cargando…</span>
        </span>
      )}
    </button>
  )
}

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} {...rest} className={cx('grid size-10 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-soft/70 disabled:opacity-40', className)}>
      {children}
    </button>
  )
}

// ---------------------------------------------------------------- form fields

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {error ? <p className="text-sm text-danger">{error}</p> : hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </div>
  )
}

const inputBase = 'w-full rounded-2xl bg-surface px-4 text-base text-ink ring-1 ring-line outline-none placeholder:text-muted/70 focus:ring-2 focus:ring-deep disabled:opacity-60'

export function TextInput({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cx(inputBase, 'h-12', className)} />
}

export function TextArea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cx(inputBase, 'min-h-24 py-3 leading-relaxed', className)} />
}

/** Money input: shows thousands separators while typing, emits an integer or null. */
export function MoneyInput({ value, onChange, id, placeholder = '$ 0', ...rest }: { value: number | null; onChange: (v: number | null) => void; id?: string; placeholder?: string; autoFocus?: boolean }) {
  const text = value == null ? '' : `$ ${value.toLocaleString('es-CO')}`
  return (
    <input
      {...rest}
      id={id}
      inputMode="numeric"
      className={cx(inputBase, 'h-12 tabular-nums')}
      placeholder={placeholder}
      value={text}
      onChange={e => {
        const digits = e.target.value.replace(/\D/g, '').slice(0, 9)
        onChange(digits ? Number(digits) : null)
      }}
    />
  )
}

// ---------------------------------------------------------------- toggle & segmented

export function Toggle({ checked, onChange, label, description, loading, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: ReactNode; loading?: boolean; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <div className="min-w-0">
        <label htmlFor={id} className="font-medium text-ink">
          {label}
        </label>
        {description && <p className="text-sm text-muted">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-busy={loading || undefined}
        disabled={disabled || loading}
        onClick={() => onChange(!checked)}
        className={cx('relative h-8 w-13 shrink-0 rounded-full transition-colors', checked ? 'bg-deep' : 'bg-line', disabled && !loading && 'opacity-50')}
      >
        <span className={cx('absolute top-1 grid size-6 place-items-center rounded-full bg-white shadow transition-[left]', checked ? 'left-6' : 'left-1')}>
          {loading && <Spinner className="size-3.5 text-deep" />}
        </span>
      </button>
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-2xl bg-chip p-1">
      {options.map(o => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx('h-10 flex-1 rounded-xl px-3 text-sm font-semibold transition-colors', value === o.value ? 'bg-surface text-deep shadow-sm' : 'text-muted')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------- sheet (bottom sheet on phone, side panel on desktop)

export function Sheet({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={e => {
        e.preventDefault()
        onClose()
      }}
      onClick={e => {
        if (e.target === ref.current) onClose()
      }}
      className={cx(
        'sheet m-0 mt-auto max-h-[92dvh] w-full max-w-none bg-transparent p-0 backdrop:bg-ink/35 md:mt-0 md:mr-0 md:ml-auto md:h-dvh md:max-h-none',
        wide ? 'md:w-[34rem]' : 'md:w-[28rem]',
      )}
    >
      {open && (
        <div className="flex max-h-[92dvh] flex-col rounded-t-[1.75rem] bg-foam md:h-dvh md:max-h-none md:rounded-none md:rounded-l-[1.75rem]">
          <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-line md:hidden" aria-hidden />
          <header className="flex items-center justify-between gap-3 px-5 pt-3 pb-2">
            <h2 className="font-display text-[22px] leading-tight font-bold tracking-tight">{title}</h2>
            <IconButton label="Cerrar" onClick={onClose}>
              <X className="size-5" />
            </IconButton>
          </header>
          <div className="flex-1 overflow-y-auto overscroll-contain px-5 pb-5">{children}</div>
          {footer && <footer className="border-t border-line/70 bg-foam px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

// ---------------------------------------------------------------- picker (custom select)

export interface PickerOption<T extends string> {
  value: T
  label: string
  hint?: string
  disabled?: boolean
}

/** Replaces <select>: opens a sheet with the options (and a search box when there are more than 8). */
export function Picker<T extends string>({
  value,
  onChange,
  options,
  placeholder = 'Elegir…',
  label,
  id,
  loading,
  columns,
  searchable = true,
}: {
  value: T | null
  onChange: (v: T) => void
  options: PickerOption<T>[]
  placeholder?: string
  label: string
  id?: string
  loading?: boolean
  /** Show options as a grid of buttons (days, months) instead of a list. */
  columns?: number
  searchable?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const current = options.find(o => o.value === value)
  const filtered = useMemo(() => (q ? options.filter(o => searchKey(o.label).includes(searchKey(q))) : options), [q, options])
  return (
    <>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-busy={loading || undefined}
        disabled={loading}
        onClick={() => {
          setQ('')
          setOpen(true)
        }}
        className={cx(inputBase, 'flex h-12 items-center justify-between gap-2 text-left')}
      >
        <span className={cx('truncate', !current && 'text-muted/80')}>{loading ? 'Cargando…' : (current?.label ?? placeholder)}</span>
        {loading ? <Spinner className="text-muted" /> : <ChevronDown className="size-4 shrink-0 text-muted" />}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        {searchable && !columns && options.length > 8 && (
          <div className="sticky top-0 z-10 bg-foam pb-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted" />
              <TextInput autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar…" className="pl-10" aria-label="Buscar" />
            </div>
          </div>
        )}
        {columns ? (
          <ul role="listbox" aria-label={label} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {options.map(o => (
              <li key={o.value}>
                <button
                  type="button"
                  role="option"
                  aria-selected={o.value === value}
                  disabled={o.disabled}
                  onClick={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                  className={cx('h-12 w-full rounded-2xl text-[15px] font-semibold ring-1 transition-colors', o.value === value ? 'bg-deep text-white ring-deep' : 'bg-surface ring-line hover:bg-soft/60', o.disabled && 'opacity-40')}
                >
                  {o.label}
                </button>
              </li>
            ))}
          </ul>
        ) : (
        <ul role="listbox" aria-label={label} className="flex flex-col gap-1">
          {filtered.map(o => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                disabled={o.disabled}
                onClick={() => {
                  onChange(o.value)
                  setOpen(false)
                }}
                className={cx('flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left', o.value === value ? 'bg-soft text-deep' : 'hover:bg-soft/60', o.disabled && 'opacity-45')}
              >
                <span className="flex-1">
                  <span className="block font-medium">{o.label}</span>
                  {o.hint && <span className="block text-sm text-muted">{o.hint}</span>}
                </span>
                {o.value === value && <Check className="size-5" />}
              </button>
            </li>
          ))}
          {!filtered.length && <li className="px-4 py-6 text-center text-muted">Sin resultados</li>}
        </ul>
        )}
      </Sheet>
    </>
  )
}

// ---------------------------------------------------------------- loading & empty

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('shimmer rounded-2xl bg-line/70', className)} />
}

export function SkeletonList({ rows = 4, className }: { rows?: number; className?: string }) {
  return (
    <div role="status" aria-busy className={cx('flex flex-col gap-3', className)}>
      <span className="sr-only">Cargando…</span>
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-20" />
      ))}
    </div>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-card border border-dashed border-line px-6 py-10 text-center">
      <p className="font-display text-lg font-bold">{title}</p>
      {children && <p className="max-w-xs text-sm text-muted">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-card bg-danger/8 px-5 py-4 text-danger">
      <p>{message}</p>
      {onRetry && (
        <Button size="sm" variant="danger" onClick={onRetry}>
          Reintentar
        </Button>
      )}
    </div>
  )
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cx('rounded-card bg-surface p-4 shadow-[0_1px_2px_rgba(11,34,51,0.04)] ring-1 ring-line', className)}>{children}</section>
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-center justify-between gap-2 px-1">
      <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">{children}</h2>
      {action}
    </div>
  )
}
