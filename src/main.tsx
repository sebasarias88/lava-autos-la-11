import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { MotionConfig } from 'motion/react'
import '@fontsource-variable/outfit'
import './styles.css'
import { ApiError } from './lib/api'
import { CelebrateProvider } from './components/celebrate'
import { ConfirmProvider } from './components/confirm'
import { ToastProvider } from './components/toast'
import { router } from './router'

/** A 401 anywhere means the session ended: re-check auth so the login screen shows. */
const onError = (e: unknown) => {
  if (e instanceof ApiError && e.status === 401) queryClient.invalidateQueries({ queryKey: ['auth'] })
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError }),
  mutationCache: new MutationCache({ onError }),
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: true, retry: (n, e) => !(e instanceof ApiError && e.status < 500 && e.status > 0) && n < 2 } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <CelebrateProvider>
            <ConfirmProvider>
              <RouterProvider router={router} context={{ queryClient }} />
            </ConfirmProvider>
          </CelebrateProvider>
        </ToastProvider>
      </MotionConfig>
    </QueryClientProvider>
  </StrictMode>,
)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}))
}
