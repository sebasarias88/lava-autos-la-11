import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, Package, Plus, SlidersHorizontal, UserRound } from 'lucide-react'
import { useState } from 'react'
import { formatMoney, formatShortDate } from '@shared/format'
import type { Supply, SupplyMovement } from '@shared/types'
import { BackLink, PageHeader } from '@/components/brand'
import { Page, Stagger, StaggerItem } from '@/components/motion'
import { useToast } from '@/components/toast'
import { Button, cx, EmptyState, ErrorBox, Field, MoneyInput, Picker, Segmented, Sheet, SkeletonList, TextInput, Toggle } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys, useBootstrap } from '@/lib/queries'
import { SectionHead } from './Home'

const kindLabel: Record<SupplyMovement['kind'], string> = { purchase: 'Compra', give: 'Entregado', use: 'Uso', adjust: 'Ajuste' }
const qtyFmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','))

/** Products of the car wash and what is handed to each washer. */
export function Inventory() {
  const supplies = useQuery({ queryKey: keys.supplies, queryFn: () => api<Supply[]>('app/supplies') })
  const movements = useQuery({ queryKey: keys.movements(), queryFn: () => api<SupplyMovement[]>('app/supply-movements') })
  const [edit, setEdit] = useState<Supply | 'new' | null>(null)
  const [move, setMove] = useState<Supply | null>(null)
  return (
    <Page>
      <BackLink />
      <PageHeader
        title="Inventario"
        subtitle="Productos, compras y entregas a lavadores"
        action={
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>
            Producto
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
        <section>
          {supplies.isPending ? (
            <SkeletonList rows={4} />
          ) : supplies.isError ? (
            <ErrorBox message={errorMessage(supplies.error)} onRetry={() => supplies.refetch()} />
          ) : supplies.data.length ? (
            <Stagger className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {supplies.data.map(s => {
                const low = s.minStock > 0 && s.stock <= s.minStock
                return (
                  <StaggerItem key={s.id} className={cx('rounded-[1.25rem] bg-surface p-4 ring-1', low ? 'ring-amber/50' : 'ring-line', !s.active && 'opacity-55')}>
                    <button type="button" onClick={() => setEdit(s)} className="flex w-full items-start gap-3 text-left">
                      <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl', low ? 'bg-amber-soft text-amber' : 'bg-soft text-deep')}>
                        <Package className="size-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{s.name}</span>
                        <span className="block text-sm text-muted">
                          {low ? 'Se está acabando · ' : ''}mínimo {qtyFmt(s.minStock)}
                          {s.unitCost ? ` · ${formatMoney(s.unitCost)} c/u` : ''}
                        </span>
                      </span>
                      <span className="text-right">
                        <span className={cx('block font-display text-2xl leading-none font-bold', low && 'text-amber')}>{qtyFmt(s.stock)}</span>
                        <span className="text-xs text-muted">{s.unit}</span>
                      </span>
                    </button>
                    <Button size="sm" variant="soft" block className="mt-3" onClick={() => setMove(s)}>
                      Compra, entrega o uso
                    </Button>
                  </StaggerItem>
                )
              })}
            </Stagger>
          ) : (
            <EmptyState title="Agrega tus productos" action={<Button icon={<Plus className="size-5" />} onClick={() => setEdit('new')}>Agregar producto</Button>}>
              Shampoo, cera, silicona, desengrasante, toallas… Así sabes cuándo comprar y qué se le entregó a cada lavador.
            </EmptyState>
          )}
        </section>
        <section>
          <SectionHead title="Últimos movimientos" />
          {movements.isPending ? (
            <SkeletonList rows={3} />
          ) : movements.data?.length ? (
            <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
              {movements.data.slice(0, 40).map((m, i) => (
                <li key={m.id} className={cx('flex items-center gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
                  <span className={cx('grid size-9 shrink-0 place-items-center rounded-full', m.qty > 0 ? 'bg-money-soft text-money' : 'bg-chip text-muted')}>
                    {m.kind === 'give' ? <UserRound className="size-4" /> : m.qty > 0 ? <ArrowDownLeft className="size-4" /> : m.kind === 'adjust' ? <SlidersHorizontal className="size-4" /> : <ArrowUpRight className="size-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{m.supplyName}</p>
                    <p className="truncate text-xs text-muted">
                      {kindLabel[m.kind]}
                      {m.userName ? ` a ${m.userName}` : ''}
                      {m.charged ? ' · se le descuenta' : ''} · {formatShortDate(m.createdAt)}
                    </p>
                  </div>
                  <span className="font-bold tabular-nums">
                    {m.qty > 0 ? '+' : ''}
                    {qtyFmt(m.qty)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-1 text-sm text-muted">Aquí verás cada compra y lo que se le entrega a cada lavador.</p>
          )}
        </section>
      </div>
      {edit && <SupplySheet supply={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
      {move && <MovementSheet supply={move} onClose={() => setMove(null)} />}
    </Page>
  )
}

function useRefresh() {
  const qc = useQueryClient()
  return () => Promise.all(['supplies', 'movements', 'dashboard', 'expenses', 'advances', 'balances'].map(k => qc.invalidateQueries({ queryKey: [k] })))
}

function SupplySheet({ supply, onClose }: { supply: Supply | null; onClose: () => void }) {
  const refresh = useRefresh()
  const toast = useToast()
  const [name, setName] = useState(supply?.name ?? '')
  const [unit, setUnit] = useState(supply?.unit ?? 'unidad')
  const [stock, setStock] = useState(supply ? '' : '0')
  const [minStock, setMinStock] = useState(String(supply?.minStock ?? 1))
  const [unitCost, setUnitCost] = useState<number | null>(supply?.unitCost ?? null)
  const [active, setActive] = useState(supply?.active ?? true)
  const save = useMutation({
    mutationFn: () =>
      supply
        ? api(`app/supplies/${supply.id}`, { method: 'PUT', body: { name, unit, minStock: Number(minStock.replace(',', '.')) || 0, unitCost, active } })
        : api('app/supplies', { body: { name, unit, stock: Number(stock.replace(',', '.')) || 0, minStock: Number(minStock.replace(',', '.')) || 0, unitCost } }),
    onSuccess: async () => {
      await refresh()
      toast(supply ? 'Producto actualizado' : 'Producto agregado')
      onClose()
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={supply ? supply.name : 'Nuevo producto'}
      footer={
        <Button block loading={save.isPending} disabled={!name} onClick={() => save.mutate()}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="sn">
          <TextInput id="sn" value={name} onChange={e => setName(e.target.value)} placeholder="Ej: Shampoo para carros" />
        </Field>
        <Field label="Se cuenta por">
          <Picker label="Unidad" value={unit} onChange={setUnit} columns={2} options={['unidad', 'galón', 'litro', 'botella', 'paquete', 'caneca', 'kilo', 'caja'].map(u => ({ value: u, label: u }))} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          {!supply && (
            <Field label="Hay ahora" htmlFor="ss">
              <TextInput id="ss" inputMode="decimal" value={stock} onChange={e => setStock(e.target.value)} />
            </Field>
          )}
          <Field label="Avisar cuando queden" htmlFor="sm">
            <TextInput id="sm" inputMode="decimal" value={minStock} onChange={e => setMinStock(e.target.value)} />
          </Field>
        </div>
        <Field label="Precio por unidad (opcional)" htmlFor="sc" hint="Sirve para descontarle a un lavador lo que se le entrega.">
          <MoneyInput id="sc" value={unitCost} onChange={setUnitCost} />
        </Field>
        {supply && <Toggle label="Activo" description="Ocúltalo si ya no lo usan." checked={active} onChange={setActive} />}
      </div>
    </Sheet>
  )
}

function MovementSheet({ supply, onClose }: { supply: Supply; onClose: () => void }) {
  const { data: boot } = useBootstrap()
  const refresh = useRefresh()
  const toast = useToast()
  const [kind, setKind] = useState<SupplyMovement['kind']>('purchase')
  const [qty, setQty] = useState('1')
  const [cost, setCost] = useState<number | null>(null)
  const [asExpense, setAsExpense] = useState(true)
  const [method, setMethod] = useState<'cash' | 'transfer'>('cash')
  const [userId, setUserId] = useState<string | null>(null)
  const [charge, setCharge] = useState(false)
  const [chargeAmount, setChargeAmount] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const n = Number(qty.replace(',', '.')) || 0
  const save = useMutation({
    mutationFn: () => api(`app/supplies/${supply.id}/movements`, { body: { kind, qty: n, costTotal: cost, asExpense, method, userId, charge, chargeAmount: chargeAmount ?? (supply.unitCost ? Math.round(supply.unitCost * n) : null), note } }),
    onSuccess: async () => {
      await refresh()
      toast('Movimiento guardado')
      onClose()
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={supply.name}
      footer={
        <Button block loading={save.isPending} disabled={!n || (kind === 'give' && !userId)} onClick={() => save.mutate()}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted">
          Hay {qtyFmt(supply.stock)} {supply.unit}
        </p>
        <Segmented
          label="Tipo de movimiento"
          value={kind}
          onChange={setKind}
          options={[
            { value: 'purchase', label: 'Compra' },
            { value: 'give', label: 'Entregar' },
            { value: 'use', label: 'Uso' },
            { value: 'adjust', label: 'Ajuste' },
          ]}
        />
        <Field label={kind === 'adjust' ? 'Cantidad (+ o −)' : 'Cantidad'} htmlFor="mq" hint={kind === 'adjust' ? 'Ej: -2 si se perdieron dos' : undefined}>
          <TextInput id="mq" inputMode="decimal" value={qty} onChange={e => setQty(e.target.value)} />
        </Field>
        {kind === 'purchase' && (
          <>
            <Field label="Cuánto costó en total (opcional)" htmlFor="mc">
              <MoneyInput id="mc" value={cost} onChange={setCost} />
            </Field>
            {cost ? (
              <>
                <Toggle label="Anotarlo como gasto" description="Así aparece en Gastos y en la ganancia real." checked={asExpense} onChange={setAsExpense} />
                {asExpense && (
                  <Segmented
                    label="Medio de pago"
                    value={method}
                    onChange={setMethod}
                    options={[
                      { value: 'cash', label: 'Efectivo' },
                      { value: 'transfer', label: 'Transferencia' },
                    ]}
                  />
                )}
              </>
            ) : null}
          </>
        )}
        {kind === 'give' && (
          <>
            <Field label="¿A quién?">
              <Picker label="Lavador" value={userId} onChange={setUserId} options={(boot?.workers ?? []).filter(w => w.active).map(w => ({ value: w.id, label: w.name }))} />
            </Field>
            <Toggle label="Descontárselo de su pago" description="Se anota como adelanto y se resta en su próximo pago." checked={charge} onChange={setCharge} />
            {charge && (
              <Field label="Valor a descontar" htmlFor="mca" hint={supply.unitCost ? `Sugerido: ${formatMoney(Math.round(supply.unitCost * n))}` : undefined}>
                <MoneyInput id="mca" value={chargeAmount ?? (supply.unitCost ? Math.round(supply.unitCost * n) : null)} onChange={setChargeAmount} />
              </Field>
            )}
          </>
        )}
        <Field label="Nota (opcional)" htmlFor="mn">
          <TextInput id="mn" value={note} onChange={e => setNote(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  )
}
