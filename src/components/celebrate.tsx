import { Check } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react'
import { ease } from './motion'

/*
 * A short "¡Listo!" moment for the actions that matter (registering a car, collecting, paying a washer):
 * a check draws itself while bubbles burst out. 1.4 s, tap to skip. With "reduce motion" it only fades.
 */

interface Celebration {
  id: number
  title: string
  subtitle?: string
  tone: 'blue' | 'money'
}

const Ctx = createContext<(c: Omit<Celebration, 'id'>) => void>(() => {})
export const useCelebrate = () => useContext(Ctx)

export function CelebrateProvider({ children }: { children: ReactNode }) {
  const [current, setCurrent] = useState<Celebration | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const celebrate = useCallback((c: Omit<Celebration, 'id'>) => {
    clearTimeout(timer.current)
    setCurrent({ ...c, id: Date.now() })
    timer.current = setTimeout(() => setCurrent(null), 1500)
  }, [])
  return (
    <Ctx.Provider value={celebrate}>
      {children}
      <AnimatePresence>
        {current && (
          <motion.div
            key={current.id}
            role="status"
            aria-live="polite"
            onClick={() => setCurrent(null)}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            className="fixed inset-0 z-[120] grid place-items-center bg-foam/70 backdrop-blur-[3px]"
          >
            <Burst c={current} />
          </motion.div>
        )}
      </AnimatePresence>
    </Ctx.Provider>
  )
}

function Burst({ c }: { c: Celebration }) {
  const color = c.tone === 'money' ? 'var(--color-money)' : 'var(--color-deep)'
  const bubbles = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.4
        const dist = 90 + Math.random() * 70
        return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, size: 8 + Math.random() * 14, delay: Math.random() * 0.08 }
      }),
    [],
  )
  return (
    <div className="flex flex-col items-center gap-5 px-8 text-center">
      <div className="relative grid size-28 place-items-center">
        {bubbles.map((b, i) => (
          <motion.span
            key={i}
            aria-hidden
            className="absolute rounded-full border-2"
            style={{ width: b.size, height: b.size, borderColor: i % 3 === 0 ? 'var(--color-aqua)' : color, background: i % 4 === 0 ? 'var(--color-aqua-soft)' : 'transparent' }}
            initial={{ x: 0, y: 0, scale: 0.2, opacity: 0 }}
            animate={{ x: b.x, y: b.y, scale: 1, opacity: [0, 1, 0] }}
            transition={{ duration: 0.9, ease, delay: 0.12 + b.delay }}
          />
        ))}
        <motion.span
          className="grid size-24 place-items-center rounded-full text-white shadow-[0_18px_40px_-12px_rgba(37,99,235,0.7)]"
          style={{ background: color }}
          initial={{ scale: 0 }}
          animate={{ scale: [0, 1.15, 1] }}
          transition={{ duration: 0.5, ease, times: [0, 0.7, 1] }}
        >
          <svg viewBox="0 0 24 24" className="size-12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <motion.path d="M5 12.5l4.5 4.5L19 7.5" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.4, delay: 0.25, ease }} />
          </svg>
          <Check className="sr-only" />
        </motion.span>
      </div>
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, delay: 0.3, ease }}>
        <p className="font-display text-2xl font-bold">{c.title}</p>
        {c.subtitle && <p className="mt-1 text-lg font-semibold text-muted">{c.subtitle}</p>}
      </motion.div>
    </div>
  )
}
