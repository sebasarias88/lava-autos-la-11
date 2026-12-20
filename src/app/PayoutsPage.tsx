import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, HandCoins, Trash2, Undo2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { dayToIso, formatDayMonth, formatMoney, formatShortDate, methodLabel, payEveryLabel } from '@shared/format'
import type { Advance, PayMethod, Payout, WorkerBalance } from '@shared/types'
import { AnimatedMoney, Avatar, DotList, PageHeader } from '@/components/brand'
import { listItem, Page, Stagger, StaggerItem } from '@/components/motion'
import { useCelebrate } from '@/components/celebrate'
import { useConfirm } from '@/components/confirm'
import { useToast } from '@/components/toast'
import { Button, cx, EmptyState, ErrorBox, Field, MoneyInput, Picker, Segmented, Sheet, Skeleton, SkeletonList, TextInput } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys } from '@/lib/queries'
import { SectionHead } from './Home'

const useBalances = () => useQuery({ queryKey: keys.balances, queryFn: () => api<WorkerBalance[]>('app/balances') })

/** Owner: what each washer is owed, pay them, advances and history. */
export function PayoutsPage() {
  const balances = useBalances()
  const payouts = useQuery({ queryKey: keys.payouts, queryFn: () => api<Payout[]>('app/payouts') })
  const advances = useQuery({ queryKey: keys.advances, queryFn: () => api<Advance[]>('app/advances') })
  const [pay, setPay] = useState<string | null>(null)
  const [advanceOpen, setAdvanceOpen] = useState(false)
  const ask = useConfirm()
  const qc = useQueryClient()
  const toast = useToast()
  const refresh = () => Promise.all(['balances', 'payouts', 'advances', 'dashboard', 'me'].map(k => qc.invalidateQueries({ queryKey: [k] })))
  const undo = useMutation({
    mutationFn: (id: string) => api(`app/payouts/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      await refresh()
      toast('Pago deshecho: lo de ese lavador volvió a quedar pendiente')
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  const delAdvance = useMutation({
    mutationFn: (id: string) => api(`app/advances/${id}`, { method: 'DELETE' }),
    onSuccess: refresh,
    onError: e => toast(errorMessage(e), 'error'),
  })
  const totalOwed = (balances.data ?? []).reduce((a, b) => a + Math.max(0, b.balance), 0)

  return (
    <Page>
      <PageHeader
        title="Pagos"
        subtitle="Lo que se le debe a cada lavador"
        action={
          <Button variant="soft" size="sm" icon={<HandCoins className="size-4" />} onClick={() => setAdvanceOpen(true)}>
            Adelanto
          </Button>
        }
      />
      {balances.isError && <ErrorBox message={errorMessage(balances.error)} onRetry={() => balances.refetch()} />}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
        <section>
          {balances.isPending ? (
            <SkeletonList rows={3} />
          ) : balances.data?.length ? (
            <>
              <p className="mb-3 px-1 text-sm text-muted">
                Total pendiente: <strong className="text-ink">{formatMoney(totalOwed)}</strong>
              </p>
              <Stagger className="flex flex-col gap-3">
                {balances.data.map(b => (
                  <StaggerItem key={b.user.id}>
                    <BalanceCard b={b} onPay={() => setPay(b.user.id)} />
                  </StaggerItem>
                ))}
              </Stagger>
            </>
          ) : (
            <EmptyState title="Aún no hay lavadores">Créalos en Más → Lavadores.</EmptyState>
          )}
        </section>
        <div className="flex flex-col gap-6">
          <section>
            <SectionHead title="Adelantos sin descontar" count={advances.data?.filter(a => !a.settled).length} />
            {advances.isPending ? (
              <Skeleton className="h-20" />
            ) : advances.data?.filter(a => !a.settled).length ? (
              <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
                <AnimatePresence initial={false}>
                  {advances.data
                    .filter(a => !a.settled)
                    .map((a, i) => (
                      <motion.li layout {...listItem} key={a.id} className={cx('flex items-center gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold">{a.userName}</p>
                          <p className="truncate text-xs text-muted">
                            {formatDayMonth(dayToIso(a.day))}
                            {a.note ? ` · ${a.note}` : ''}
                          </p>
                        </div>
                        <span className="font-bold tabular-nums">−{formatMoney(a.amount)}</span>
                        <button
                          type="button"
                          aria-label="Borrar adelanto"
                          disabled={delAdvance.isPending}
                          aria-busy={delAdvance.isPending && delAdvance.variables === a.id}
                          onClick={() => delAdvance.mutate(a.id)}
                          className="grid size-10 place-items-center rounded-full text-muted hover:bg-danger/8 hover:text-danger disabled:opacity-50"
                        >
                          {delAdvance.isPending && delAdvance.variables === a.id ? <span className="size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" /> : <Trash2 className="size-4" />}
                        </button>
                      </motion.li>
                    ))}
                </AnimatePresence>
              </ul>
            ) : (
              <p className="rounded-[1.25rem] bg-surface px-4 py-3 text-sm text-muted ring-1 ring-line">Ninguno. Si le das plata a un lavador antes del pago, anótala aquí y se descuenta sola.</p>
            )}
          </section>
          <section>
            <SectionHead title="Últimos pagos" />
            {payouts.isPending ? (
              <SkeletonList rows={3} />
            ) : payouts.data?.length ? (
              <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
                {payouts.data.slice(0, 30).map((p, i) => (
                  <li key={p.id} className={cx('flex items-center gap-3 px-4 py-3', i > 0 && 'border-t border-line')}>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">{p.userName}</p>
                      <DotList className="block text-xs text-muted" parts={[formatShortDate(p.createdAt), `${p.jobsCount} servicios`, methodLabel[p.method], p.advances > 0 && `−${formatMoney(p.advances)} adelantos`]} />
                    </div>
                    <span className="font-bold text-money tabular-nums">{formatMoney(p.amount)}</span>
                    {i < 10 && (
                      <button
                        type="button"
                        aria-label="Deshacer este pago"
                        title="Deshacer este pago"
                        disabled={undo.isPending}
                        onClick={async () => {
                          if (await ask({ title: 'Deshacer pago', message: `¿Deshacer el pago de ${formatMoney(p.amount)} a ${p.userName}? Sus servicios vuelven a quedar pendientes.`, confirmLabel: 'Deshacer', danger: true })) undo.mutate(p.id)
                        }}
                        className="grid size-10 place-items-center rounded-full text-muted hover:bg-chip disabled:opacity-50"
                      >
                        {undo.isPending && undo.variables === p.id ? <span className="size-4 rounded-full border-2 border-current border-r-transparent motion-safe:animate-spin" /> : <Undo2 className="size-4" />}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-1 text-sm text-muted">Todavía no se ha registrado ningún pago.</p>
            )}
          </section>
        </div>
      </div>
      {pay && <PayWorkerSheet userId={pay} onClose={() => setPay(null)} />}
      <AdvanceSheet open={advanceOpen} onClose={() => setAdvanceOpen(false)} />
    </Page>
  )
}

function BalanceCard({ b, onPay }: { b: WorkerBalance; onPay: () => void }) {
  return (
    <article className="rounded-[1.25rem] bg-surface p-4 ring-1 ring-line">
      <div className="flex items-center gap-3">
        <Avatar name={b.user.name} color={b.user.color} className="size-12 text-base" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-lg font-bold">
            {b.user.name}
            {!b.user.active && <span className="rounded-full bg-chip px-2 py-0.5 text-[10px] font-bold text-muted uppercase">Inactivo</span>}
          </p>
          <p className="text-xs text-muted">
            {payEveryLabel(b.user.payEveryDays)} · {b.user.commissionPct}%
          </p>
        </div>
        {b.due && b.balance > 0 && <span className="rounded-full bg-amber-soft px-2.5 py-1 text-[11px] font-bold text-amber">Toca pagar</span>}
      </div>
      <div className="mt-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <AnimatedMoney value={b.balance} className={cx('block font-display text-3xl font-bold tracking-tight whitespace-nowrap', b.balance > 0 ? 'text-money' : 'text-muted')} />
          <DotList
            className="block text-xs text-muted"
            parts={[`${b.jobs} ${b.jobs === 1 ? 'servicio' : 'servicios'}`, `produjo ${formatMoney(b.produced)}`, b.advances > 0 && `−${formatMoney(b.advances)} adelantos`, b.since && `desde ${formatDayMonth(dayToIso(b.since))}`]}
          />
        </div>
        <Button size="md" variant={b.balance > 0 ? 'primary' : 'secondary'} disabled={b.earnings <= 0} onClick={onPay}>
          Pagar
        </Button>
      </div>
    </article>
  )
}

/** Confirms and records paying a washer everything pending. */
export function PayWorkerSheet({ userId, onClose }: { userId: string; onClose: () => void }) {
  const balances = useBalances()
  const b = balances.data?.find(x => x.user.id === userId)
  const [method, setMethod] = useState<PayMethod>('cash')
  const [note, setNote] = useState('')
  const qc = useQueryClient()
  const toast = useToast()
  const celebrate = useCelebrate()
  const pay = useMutation({
    mutationFn: () => api<Payout>('app/payouts', { body: { userId, method, note } }),
    onSuccess: async p => {
      await Promise.all(['balances', 'payouts', 'advances', 'dashboard', 'me', 'jobs'].map(k => qc.invalidateQueries({ queryKey: [k] })))
      celebrate({ title: `Le pagaste a ${p.userName}`, subtitle: formatMoney(p.amount), tone: 'money' })
      onClose()
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={b ? `Pagarle a ${b.user.name}` : 'Pagar'}
      footer={
        <Button size="lg" block variant="money" icon={<Banknote className="size-5" />} loading={pay.isPending} disabled={!b || b.balance < 0} onClick={() => pay.mutate()}>
          Registrar pago {b ? formatMoney(Math.max(0, b.balance)) : ''}
        </Button>
      }
    >
      {!b ? (
        <SkeletonList rows={2} />
      ) : (
        <div className="flex flex-col gap-5">
          <div className="rounded-2xl bg-surface p-4 ring-1 ring-line">
            <Row label={`${b.jobs} ${b.jobs === 1 ? 'servicio' : 'servicios'} (produjo ${formatMoney(b.produced)})`} value={formatMoney(b.earnings)} />
            {b.advances > 0 && <Row label="Menos adelantos" value={`−${formatMoney(b.advances)}`} />}
            <div className="mt-3 flex items-baseline justify-between border-t border-line pt-3">
              <span className="font-semibold">A entregarle</span>
              <span className="font-display text-3xl font-bold text-money tabular-nums">{formatMoney(b.balance)}</span>
            </div>
            {b.balance < 0 && <p className="mt-2 text-sm text-danger">Los adelantos superan lo ganado. Espera a que trabaje más.</p>}
          </div>
          <Field label="¿Cómo le pagas?">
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
          <Field label="Nota (opcional)" htmlFor="pnote">
            <TextInput id="pnote" value={note} onChange={e => setNote(e.target.value)} placeholder="Ej: pago del fin de semana" />
          </Field>
          <p className="text-sm text-muted">Al registrarlo, sus servicios quedan como pagados y él lo ve en su celular.</p>
        </div>
      )}
    </Sheet>
  )
}

const Row = ({ label, value }: { label: string; value: string }) => (
  <div className="flex justify-between gap-3 py-1 text-[15px]">
    <span className="text-muted">{label}</span>
    <span className="font-semibold tabular-nums">{value}</span>
  </div>
)

export function AdvanceSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const balances = useBalances()
  const [userId, setUserId] = useState<string | null>(null)
  const [amount, setAmount] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const qc = useQueryClient()
  const toast = useToast()
  const save = useMutation({
    mutationFn: () => api('app/advances', { body: { userId, amount, note } }),
    onSuccess: async () => {
      await Promise.all(['balances', 'advances', 'dashboard'].map(k => qc.invalidateQueries({ queryKey: [k] })))
      toast('Adelanto anotado: se descuenta en el próximo pago')
      setAmount(null)
      setNote('')
      onClose()
    },
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Adelanto a un lavador"
      footer={
        <Button block loading={save.isPending} disabled={!userId || !amount} onClick={() => save.mutate()}>
          Anotar adelanto
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Lavador">
          <Picker label="Lavador" value={userId} onChange={setUserId} loading={balances.isPending} options={(balances.data ?? []).filter(b => b.user.active).map(b => ({ value: b.user.id, label: b.user.name, hint: `Pendiente ${formatMoney(b.balance)}` }))} />
        </Field>
        <Field label="Valor" htmlFor="amount">
          <MoneyInput id="amount" value={amount} onChange={setAmount} />
        </Field>
        <Field label="Nota (opcional)" htmlFor="anote">
          <TextInput id="anote" value={note} onChange={e => setNote(e.target.value)} placeholder="Ej: para el almuerzo" />
        </Field>
      </div>
    </Sheet>
  )
}
