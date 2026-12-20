import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { capitalize, dayToIso, formatDayMonth, formatMoney, methodLabel } from '@shared/format'
import { addDays, todayLocal } from '@shared/time'
import type { Expense, PayMethod } from '@shared/types'
import { BackLink, PageHeader } from '@/components/brand'
import { DateField } from '@/components/date'
import { listItem, Page } from '@/components/motion'
import { useConfirm } from '@/components/confirm'
import { useToast } from '@/components/toast'
import { Button, cx, EmptyState, ErrorBox, Field, IconButton, MoneyInput, Picker, Segmented, Sheet, SkeletonList, TextInput } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys } from '@/lib/queries'

const categories = ['Insumos', 'Agua', 'Luz', 'Arriendo', 'Internet', 'Mantenimiento', 'Comida', 'Otros']
const monthFmt = new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', month: 'long', year: 'numeric' })

function monthRange(offset: number) {
  const [y, m] = todayLocal().split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + offset, 1))
  const from = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-01`
  const nd = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))
  const to = addDays(`${nd.getUTCFullYear()}-${String(nd.getUTCMonth() + 1).padStart(2, '0')}-01`, -1)
  return { from, to }
}

export function Expenses() {
  const [offset, setOffset] = useState(0)
  const { from, to } = monthRange(offset)
  const list = useQuery({ queryKey: keys.expenses(from, to), queryFn: () => api<Expense[]>(`app/expenses?from=${from}&to=${to}`) })
  const [open, setOpen] = useState(false)
  const qc = useQueryClient()
  const toast = useToast()
  const ask = useConfirm()
  const del = useMutation({
    mutationFn: (id: string) => api(`app/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['expenses'] }), qc.invalidateQueries({ queryKey: ['dashboard'] }), qc.invalidateQueries({ queryKey: ['report'] })]),
    onError: e => toast(errorMessage(e), 'error'),
  })
  const total = (list.data ?? []).reduce((a, e) => a + e.amount, 0)
  return (
    <Page>
      <BackLink />
      <PageHeader
        title="Gastos"
        action={
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>
            Gasto
          </Button>
        }
      />
      <div className="mb-4 flex items-center gap-2">
        <IconButton label="Mes anterior" onClick={() => setOffset(o => o - 1)} className="bg-surface ring-1 ring-line">
          <ChevronLeft className="size-5" />
        </IconButton>
        <p className="flex-1 text-center font-bold">{capitalize(monthFmt.format(new Date(dayToIso(from))))}</p>
        <IconButton label="Mes siguiente" disabled={offset >= 0} onClick={() => setOffset(o => o + 1)} className="bg-surface ring-1 ring-line">
          <ChevronRight className="size-5" />
        </IconButton>
      </div>
      <div className="mb-4 rounded-[1.25rem] bg-surface p-4 ring-1 ring-line">
        <p className="text-xs text-muted">Total del mes</p>
        <p className="font-display text-3xl font-bold tabular-nums">{formatMoney(total)}</p>
      </div>
      {list.isPending ? (
        <SkeletonList rows={4} />
      ) : list.isError ? (
        <ErrorBox message={errorMessage(list.error)} onRetry={() => list.refetch()} />
      ) : list.data.length ? (
        <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
          <AnimatePresence initial={false}>
            {list.data.map((e, i) => (
              <motion.li layout {...listItem} key={e.id} className={cx('flex items-center gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{e.category}</p>
                  <p className="truncate text-xs text-muted">
                    {formatDayMonth(dayToIso(e.day))} · {methodLabel[e.method]}
                    {e.description ? ` · ${e.description}` : ''}
                  </p>
                </div>
                <span className="font-bold tabular-nums">{formatMoney(e.amount)}</span>
                <button
                  type="button"
                  aria-label="Borrar gasto"
                  disabled={del.isPending}
                  onClick={async () => (await ask({ title: 'Borrar gasto', message: `¿Borrar el gasto de ${formatMoney(e.amount)} (${e.category})?`, confirmLabel: 'Borrar', danger: true })) && del.mutate(e.id)}
                  className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger/8 hover:text-danger"
                >
                  {del.isPending && del.variables === e.id ? <span className="size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" /> : <Trash2 className="size-4" />}
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <EmptyState title="Sin gastos este mes">Anota agua, luz, arriendo o insumos para ver la ganancia real en Reportes.</EmptyState>
      )}
      <ExpenseSheet open={open} onClose={() => setOpen(false)} />
    </Page>
  )
}

function ExpenseSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [category, setCategory] = useState<string | null>('Insumos')
  const [amount, setAmount] = useState<number | null>(null)
  const [description, setDescription] = useState('')
  const [method, setMethod] = useState<PayMethod>('cash')
  const [day, setDay] = useState(todayLocal())
  const save = useMutation({
    mutationFn: () => api('app/expenses', { body: { category, amount, description, method, day } }),
    onSuccess: async () => {
      await Promise.all([qc.invalidateQueries({ queryKey: ['expenses'] }), qc.invalidateQueries({ queryKey: ['dashboard'] }), qc.invalidateQueries({ queryKey: ['report'] })])
      toast('Gasto anotado')
      setAmount(null)
      setDescription('')
      onClose()
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Nuevo gasto"
      footer={
        <Button block loading={save.isPending} disabled={!amount || !category} onClick={() => save.mutate()}>
          Guardar gasto
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Valor" htmlFor="eamount">
          <MoneyInput id="eamount" value={amount} onChange={setAmount} autoFocus />
        </Field>
        <Field label="Categoría">
          <Picker label="Categoría" value={category} onChange={setCategory} columns={2} options={categories.map(c => ({ value: c, label: c }))} />
        </Field>
        <Field label="Detalle (opcional)" htmlFor="edesc">
          <TextInput id="edesc" value={description} onChange={e => setDescription(e.target.value)} placeholder="Ej: recibo de agua de noviembre" />
        </Field>
        <Field label="Se pagó en">
          <Segmented
            label="Medio de pago"
            value={method}
            onChange={setMethod}
            options={[
              { value: 'cash', label: 'Efectivo' },
              { value: 'transfer', label: 'Transferencia' },
            ]}
          />
        </Field>
        <Field label="Fecha">
          <DateField label="Fecha" value={day} max={todayLocal()} onChange={setDay} className="justify-start" />
        </Field>
      </div>
    </Sheet>
  )
}
