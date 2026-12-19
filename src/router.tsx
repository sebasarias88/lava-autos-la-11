import type { QueryClient } from '@tanstack/react-query'
import { createRootRouteWithContext, createRoute, createRouter, lazyRouteComponent, Link } from '@tanstack/react-router'
import { Shell } from './app/Shell'

function NotFound() {
  return (
    <main className="mx-auto flex min-h-[60dvh] max-w-md flex-col justify-center gap-4 px-6 text-center">
      <h1 className="font-display text-4xl font-bold">Página no encontrada</h1>
      <p className="text-muted">El link puede estar incompleto.</p>
      <Link to="/" className="mx-auto inline-flex h-12 items-center rounded-2xl bg-deep px-6 font-semibold text-white">
        Ir al inicio
      </Link>
    </main>
  )
}

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({ component: Shell, notFoundComponent: NotFound })
const r0 = createRoute({ getParentRoute: () => rootRoute, path: '/', component: lazyRouteComponent(() => import('./app/Home'), 'Home') })
const r1 = createRoute({ getParentRoute: () => rootRoute, path: '/servicios', component: lazyRouteComponent(() => import('./app/JobsPage'), 'JobsPage') })
const r2 = createRoute({ getParentRoute: () => rootRoute, path: '/servicios/$id', component: lazyRouteComponent(() => import('./app/JobsPage'), 'JobPage') })
const r3 = createRoute({ getParentRoute: () => rootRoute, path: '/pagos', component: lazyRouteComponent(() => import('./app/PayoutsPage'), 'PayoutsPage') })
const r4 = createRoute({ getParentRoute: () => rootRoute, path: '/mi-dia', component: lazyRouteComponent(() => import('./app/MyDay'), 'MyDay') })
const r5 = createRoute({ getParentRoute: () => rootRoute, path: '/mas', component: lazyRouteComponent(() => import('./app/More'), 'More') })
const r6 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/clientes', component: lazyRouteComponent(() => import('./app/Customers'), 'Customers') })
const r7 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/clientes/$id', component: lazyRouteComponent(() => import('./app/Customers'), 'CustomerPage') })
const r8 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/recordatorios', component: lazyRouteComponent(() => import('./app/Customers'), 'Reminders') })
const r9 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/reportes', component: lazyRouteComponent(() => import('./app/Reports'), 'Reports') })
const r10 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/gastos', component: lazyRouteComponent(() => import('./app/Expenses'), 'Expenses') })
const r11 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/inventario', component: lazyRouteComponent(() => import('./app/Inventory'), 'Inventory') })
const r12 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/servicios', component: lazyRouteComponent(() => import('./app/Catalog'), 'Catalog') })
const r13 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/lavadores', component: lazyRouteComponent(() => import('./app/Workers'), 'Workers') })
const r14 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/ajustes', component: lazyRouteComponent(() => import('./app/Settings'), 'SettingsPage') })
const r15 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/notificaciones', component: lazyRouteComponent(() => import('./app/Settings'), 'NotificationsPage') })
const r16 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/almacenamiento', component: lazyRouteComponent(() => import('./app/Settings'), 'StoragePage') })
const r17 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/actividad', component: lazyRouteComponent(() => import('./app/Settings'), 'ActivityPage') })
const r18 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/instalar', component: lazyRouteComponent(() => import('./app/Settings'), 'InstallPage') })
const r19 = createRoute({ getParentRoute: () => rootRoute, path: '/mas/cuenta', component: lazyRouteComponent(() => import('./app/Settings'), 'AccountPage') })

export const router = createRouter({ routeTree: rootRoute.addChildren([r0, r1, r2, r3, r4, r5, r6, r7, r8, r9, r10, r11, r12, r13, r14, r15, r16, r17, r18, r19]), scrollRestoration: true, context: { queryClient: undefined! } })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
