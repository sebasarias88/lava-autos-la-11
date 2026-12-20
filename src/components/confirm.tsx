import { AlertTriangle } from 'lucide-react'
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Button, Sheet } from './ui'

/*
 * App-styled confirmation (replaces the browser's confirm()): `if (await confirm({...})) doIt()`.
 */

interface Ask {
  title: string
  message: ReactNode
  confirmLabel: string
  danger?: boolean
}

const Ctx = createContext<(a: Ask) => Promise<boolean>>(async () => false)
export const useConfirm = () => useContext(Ctx)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null)
  const resolver = useRef<(v: boolean) => void>(undefined)
  const confirm = useCallback(
    (a: Ask) =>
      new Promise<boolean>(resolve => {
        resolver.current?.(false)
        resolver.current = resolve
        setAsk(a)
      }),
    [],
  )
  const close = (v: boolean) => {
    resolver.current?.(v)
    resolver.current = undefined
    setAsk(null)
  }
  return (
    <Ctx.Provider value={confirm}>
      {children}
      <Sheet
        open={!!ask}
        onClose={() => close(false)}
        title={ask?.title ?? ''}
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => close(false)}>
              Cancelar
            </Button>
            <Button variant={ask?.danger ? 'destructive' : 'primary'} onClick={() => close(true)}>
              {ask?.confirmLabel}
            </Button>
          </div>
        }
      >
        <div className="flex items-start gap-3">
          {ask?.danger && (
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-danger/10 text-danger">
              <AlertTriangle className="size-5" />
            </span>
          )}
          <p className="pt-1 text-[15px] text-muted">{ask?.message}</p>
        </div>
      </Sheet>
    </Ctx.Provider>
  )
}
