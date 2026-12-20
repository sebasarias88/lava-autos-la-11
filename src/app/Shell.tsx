import { useQueryClient } from '@tanstack/react-query'
import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { CloudUpload, House, ListChecks, Menu, Plus, Timer, Wallet, WifiOff } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { Logo } from '@/components/brand'
import { ease } from '@/components/motion'
import { useToast } from '@/components/toast'
import { cx, Spinner } from '@/components/ui'
import { flushOutbox, useOutbox } from '@/lib/outbox'
import { setBadge } from '@/lib/push'
import { useAuth, useBootstrap } from '@/lib/queries'
import { JobSheet } from './JobSheet'
import { Login } from './Login'
import { ownerGroups } from './menu'
import { NewJobSheet } from './NewJobSheet'

/** Lets any screen open the new-job form or a job's detail sheet. */
const ShellCtx = createContext<{ newJob: () => void; openJob: (id: string) => void }>({ newJob: () => {}, openJob: () => {} })
export const useShell = () => useContext(ShellCtx)

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    addEventListener('online', on)
    addEventListener('offline', off)
    return () => {
      removeEventListener('online', on)
      removeEventListener('offline', off)
    }
  }, [])
  return online
}

export function Shell() {
  const auth = useAuth()
  if (auth.isPending)
    return (
      <div role="status" className="grid min-h-dvh place-items-center text-deep">
        <Logo className="size-14 motion-safe:animate-pulse" />
        <span className="sr-only">Cargando…</span>
      </div>
    )
  if (!auth.data?.user) return <Login setupNeeded={!!auth.data?.setupNeeded} />
  return <SignedIn />
}

const ownerNav = [
  { to: '/', label: 'Hoy', icon: House, exact: true },
  { to: '/servicios', label: 'Servicios', icon: ListChecks },
  { to: '/pagos', label: 'Pagos', icon: Wallet },
  { to: '/mas', label: 'Más', icon: Menu },
] as const

const washerNav = [
  { to: '/', label: 'Patio', icon: House, exact: true },
  { to: '/servicios', label: 'Mis carros', icon: ListChecks },
  { to: '/mi-dia', label: 'Mi día', icon: Timer },
  { to: '/mas', label: 'Más', icon: Menu },
] as const

function SignedIn() {
  const qc = useQueryClient()
  const toast = useToast()
  const auth = useAuth()
  const user = auth.data!.user!
  const isOwner = user.role === 'owner'
  const pathname = useRouterState({ select: s => s.location.pathname })
  const online = useOnline()
  const outbox = useOutbox()
  const bootstrap = useBootstrap()
  const [newOpen, setNewOpen] = useState(false)
  const [jobId, setJobId] = useState<string | null>(null)
  const nav = isOwner ? ownerNav : washerNav
  const isActive = (to: string, exact?: boolean) => (exact ? pathname === to : pathname === to || pathname.startsWith(`${to}/`))

  useEffect(() => {
    document.title = `${bootstrap.data?.settings.businessName ?? 'Lava Autos La 11'}`
  }, [bootstrap.data])

  // Upload jobs saved without signal as soon as it comes back.
  useEffect(() => {
    const run = () =>
      flushOutbox(qc).then(n => {
        if (n) toast(n === 1 ? 'Se subió el servicio que estaba sin internet ✅' : `Se subieron ${n} servicios que estaban sin internet ✅`)
      })
    run()
    addEventListener('online', run)
    const t = setInterval(run, 30_000)
    return () => {
      removeEventListener('online', run)
      clearInterval(t)
    }
  }, [qc, toast])

  // Keep the patio fresh while the app is open (other washers register cars too).
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') qc.invalidateQueries({ queryKey: ['jobs', 'active'] })
    }, 45_000)
    return () => clearInterval(t)
  }, [qc])

  useEffect(() => () => setBadge(0), [])

  const openJob = useCallback((id: string) => setJobId(id), [])
  const newJob = useCallback(() => setNewOpen(true), [])
  const pending = outbox.length

  return (
    <ShellCtx.Provider value={{ newJob, openJob }}>
      <div className="min-h-dvh md:pl-64">
        <AnimatePresence>
          {(!online || pending > 0) && (
            <motion.div
              role="status"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25, ease }}
              className={cx('sticky top-0 z-40 overflow-hidden text-sm font-medium text-white', online ? 'bg-deep' : 'bg-ink')}
            >
              <div className="flex items-center justify-center gap-2 px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2">
                {online ? <CloudUpload className="size-4" /> : <WifiOff className="size-4" />}
                {online
                  ? `Subiendo ${pending} ${pending === 1 ? 'servicio guardado' : 'servicios guardados'} sin internet…`
                  : pending
                    ? `Sin internet · ${pending} ${pending === 1 ? 'servicio guardado' : 'servicios guardados'} en el celular`
                    : 'Sin internet. Puedes registrar carros: se suben solos cuando vuelva la señal.'}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-line bg-surface md:flex">
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 [scrollbar-width:thin]">
            <div className="mb-6 flex items-center gap-3 px-2">
              <Logo />
              <div className="min-w-0">
                <p className="truncate font-display text-lg leading-tight font-bold">{bootstrap.data?.settings.businessName ?? 'Lava Autos La 11'}</p>
                <p className="truncate text-xs text-muted">{user.name}</p>
              </div>
            </div>
            <button type="button" onClick={newJob} className="mb-5 flex h-12 shrink-0 items-center justify-center gap-2 rounded-2xl bg-deep font-semibold text-white transition hover:bg-deep-dark active:scale-[0.98]">
              <Plus className="size-5" /> Nuevo servicio
            </button>
            <nav aria-label="Principal" className="flex flex-col gap-0.5">
              {nav
                .filter(n => n.to !== '/mas' || !isOwner)
                .map(n => (
                  <Link key={n.to} to={n.to} className={cx('relative flex h-11 items-center gap-3 rounded-xl px-3 font-semibold transition-colors', isActive(n.to, 'exact' in n) ? 'text-deep' : 'text-ink/80 hover:bg-foam')}>
                    {isActive(n.to, 'exact' in n) && <motion.span layoutId="side-active" className="absolute inset-0 -z-0 rounded-xl bg-soft" transition={{ duration: 0.3, ease }} />}
                    <n.icon className="relative size-5" /> <span className="relative">{n.label}</span>
                  </Link>
                ))}
            </nav>
            {isOwner &&
              ownerGroups.map(g => (
                <nav key={g.label} aria-label={g.label} className="mt-5 flex flex-col gap-0.5">
                  <p className="px-3 pb-1 text-[11px] font-bold tracking-[0.12em] text-muted uppercase">{g.label}</p>
                  {g.items.map(i => (
                    <Link key={i.to} to={i.to} className={cx('flex h-9 items-center gap-3 rounded-xl px-3 text-sm transition-colors', isActive(i.to) ? 'bg-soft font-semibold text-deep' : 'text-ink/80 hover:bg-foam')}>
                      <i.icon className="size-4 shrink-0" /> <span className="truncate">{i.label}</span>
                    </Link>
                  ))}
                </nav>
              ))}
          </div>
        </aside>

        <main className="mx-auto w-full max-w-3xl px-4 pt-[max(1.25rem,env(safe-area-inset-top))] pb-36 md:px-8 md:pt-8 md:pb-12 lg:max-w-5xl lg:px-10 lg:pt-10">
          <Outlet />
        </main>

        {/* Phone: bottom navigation with the big + in the middle */}
        <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          <ul className="mx-auto grid max-w-md grid-cols-5 items-center">
            {nav.slice(0, 2).map(n => (
              <NavItem key={n.to} to={n.to} label={n.label} Icon={n.icon} active={isActive(n.to, 'exact' in n)} />
            ))}
            <li className="flex justify-center">
              <motion.button
                type="button"
                onClick={newJob}
                aria-label="Nuevo servicio"
                disabled={!bootstrap.data}
                whileTap={{ scale: 0.9, rotate: 90 }}
                transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                className="-mt-6 grid size-15 place-items-center rounded-[1.3rem] bg-hero text-white shadow-[0_12px_24px_-10px_rgba(37,99,235,0.8)] ring-4 ring-foam disabled:opacity-60"
              >
                {bootstrap.data ? <Plus className="size-7" strokeWidth={2.4} /> : <Spinner className="size-5" />}
              </motion.button>
            </li>
            {nav.slice(2).map(n => (
              <NavItem key={n.to} to={n.to} label={n.label} Icon={n.icon} active={isActive(n.to, 'exact' in n)} />
            ))}
          </ul>
        </nav>
      </div>
      {bootstrap.data && <NewJobSheet open={newOpen} onClose={() => setNewOpen(false)} onCreated={id => setJobId(id)} />}
      {bootstrap.data && <JobSheet id={jobId} onClose={() => setJobId(null)} />}
    </ShellCtx.Provider>
  )
}

function NavItem({ to, label, Icon, active }: { to: string; label: string; Icon: typeof House; active: boolean }) {
  return (
    <li>
      <Link to={to} aria-current={active ? 'page' : undefined} className={cx('relative flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors', active ? 'text-deep' : 'text-muted')}>
        {active && <motion.span layoutId="tab-active" className="absolute top-0 h-[3px] w-8 rounded-b-full bg-deep" transition={{ duration: 0.3, ease }} />}
        <Icon className={cx('size-[22px]', active && 'stroke-[2.4]')} />
        {label}
      </Link>
    </li>
  )
}
