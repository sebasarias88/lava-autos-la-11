import { CalendarDays } from 'lucide-react'
import { capitalize, dayToIso, formatShortDate } from '@shared/format'
import { cx } from './ui'

/**
 * Date field with the app's look ("Sáb 19 dic") that still opens the phone's own calendar:
 * the real <input type="date"> sits invisible on top, so every phone shows its native picker.
 */
export function DateField({ value, onChange, min, max, label, className, display }: { value: string; onChange: (day: string) => void; min?: string; max?: string; label: string; className?: string; display?: string }) {
  return (
    <label className={cx('relative flex h-12 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-2xl bg-surface px-4 font-semibold ring-1 ring-line focus-within:ring-2 focus-within:ring-deep', className)}>
      <CalendarDays className="size-4 shrink-0 text-deep" aria-hidden />
      <span className="truncate">{display ?? capitalize(formatShortDate(dayToIso(value)))}</span>
      <input
        type="date"
        aria-label={label}
        value={value}
        min={min}
        max={max}
        onChange={e => e.target.value && onChange(e.target.value)}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </label>
  )
}
