import { motion, type HTMLMotionProps } from 'motion/react'
import type { ReactNode } from 'react'

/*
 * Shared Motion presets so everything enters and leaves the same way: a short rise + fade.
 * <MotionConfig reducedMotion="user"> (in main.tsx) turns movement off for people who ask their phone for less motion.
 */

export const ease = [0.16, 1, 0.3, 1] as const

export const listItem = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, transition: { duration: 0.16 } },
  transition: { duration: 0.36, ease },
}

/** A page's content: rises in when the route changes. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }} className={className}>
      {children}
    </motion.div>
  )
}

/** Children appear one after another. */
export function Stagger({ children, className, delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div className={className} initial="hidden" animate="show" variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06, delayChildren: delay } } }}>
      {children}
    </motion.div>
  )
}

export function StaggerItem({ children, className, ...rest }: HTMLMotionProps<'div'>) {
  return (
    <motion.div className={className} variants={{ hidden: { opacity: 0, y: 14 }, show: { opacity: 1, y: 0, transition: { duration: 0.4, ease } } }} {...rest}>
      {children}
    </motion.div>
  )
}
