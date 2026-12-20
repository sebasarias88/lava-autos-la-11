import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Check, Gift, KeyRound, Pencil, Plus, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { displayPlate, formatMoney, normalizePlate, vehicleLabel } from '@shared/format'
import { formatPhone } from '@shared/phone'
import { equalShares, sumValues } from '@shared/split'
import type { Job, NewJobInput, PlateLookup, VehicleType } from '@shared/types'
import { Avatar, VehicleIcon } from '@/components/brand'
import { ease } from '@/components/motion'
import { useCelebrate } from '@/components/celebrate'
import { useToast } from '@/components/toast'
import { Button, cx, Field, MoneyInput, Sheet, Spinner, TextArea, TextInput } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { useJobUpdated } from '@/lib/jobs'
import { enqueue, isNetworkError } from '@/lib/outbox'
import { useAuth, useBootstrap } from '@/lib/queries'
import { uploadPhoto } from '@/lib/upload'

const TYPES: VehicleType[] = ['car', 'suv', 'moto']

/** New job (or edit an existing one). Built for one thumb: plate → type → service → who → register. */
export function NewJobSheet({ open, onClose, edit, onCreated }: { open: boolean; onClose: () => void; edit?: Job; onCreated?: (id: string) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={edit ? `Editar ${displayPlate(edit.plate)}` : 'Nuevo servicio'} wide>
      {open && <JobForm key={edit?.id ?? 'new'} edit={edit} onDone={onClose} onCreated={onCreated} />}
    </Sheet>
  )
}

function JobForm({ edit, onDone }: { edit?: Job; onDone: () => void; onCreated?: (id: string) => void }) {
  const { data: boot } = useBootstrap()
  const me = useAuth().data!.user!
  const isOwner = me.role === 'owner'
  const toast = useToast()
  const celebrate = useCelebrate()
  const qc = useQueryClient()
  const updated = useJobUpdated()
  const activeWorkers = boot!.workers.filter(w => w.active)

  const [plate, setPlate] = useState(edit ? displayPlate(edit.plate) : '')
  const [type, setType] = useState<VehicleType>(edit?.vehicleType ?? 'car')
  const [serviceIds, setServiceIds] = useState<string[]>(edit ? edit.services.map(s => s.serviceId).filter((s): s is string => !!s) : [])
  const [workerIds, setWorkerIds] = useState<string[]>(edit ? edit.workers.map(w => w.userId) : me.role === 'washer' ? [me.id] : activeWorkers.length === 1 ? [activeWorkers[0].id] : [])
  const [customTotal, setCustomTotal] = useState<number | null>(edit && edit.total !== edit.services.reduce((a, s) => a + s.price, 0) ? edit.total : null)
  const [showTotal, setShowTotal] = useState(customTotal != null)
  const [customSplit, setCustomSplit] = useState<Record<string, number> | null>(() => {
    if (!edit || edit.workers.length < 2) return null
    const eq = equalShares(edit.total, edit.workers.map(w => w.userId))
    return edit.workers.some(w => w.share !== eq[w.userId]) ? Object.fromEntries(edit.workers.map(w => [w.userId, w.share])) : null
  })
  const [name, setName] = useState(edit?.customerName ?? '')
  const [phone, setPhone] = useState(edit?.customerPhone ? formatPhone(edit.customerPhone) : '')
  const [brand, setBrand] = useState(edit?.brand ?? '')
  const [keyCode, setKeyCode] = useState(edit?.keyCode ?? '')
  const [notes, setNotes] = useState(edit?.notes ?? '')
  const [showNotes, setShowNotes] = useState(!!edit?.notes)
  const [startWashing, setStartWashing] = useState(false)
  const [photos, setPhotos] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const touched = useRef({ type: !!edit, name: !!edit, phone: !!edit, brand: !!edit, key: !!edit })
  const fileRef = useRef<HTMLInputElement>(null)

  const normalized = normalizePlate(plate)
  const [lookupPlate, setLookupPlate] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setLookupPlate(normalized.length >= 5 ? normalized : ''), 300)
    return () => clearTimeout(t)
  }, [normalized])
  const lookup = useQuery({ queryKey: ['plate', lookupPlate], queryFn: () => api<PlateLookup>(`app/plate/${lookupPlate}`), enabled: !!lookupPlate && navigator.onLine, staleTime: 60_000 })

  // Fill in what we know about this plate (without overwriting what the user already typed).
  useEffect(() => {
    const d = lookup.data
    if (!d?.vehicle || edit) return
    if (!touched.current.type) setType(d.vehicle.vehicleType)
    if (!touched.current.brand && d.vehicle.brand) setBrand(d.vehicle.brand)
    if (!touched.current.key && d.vehicle.keyCode) setKeyCode(d.vehicle.keyCode)
    if (!touched.current.name && d.customer?.name) setName(d.customer.name)
    if (!touched.current.phone && d.customer?.phone) setPhone(formatPhone(d.customer.phone))
  }, [lookup.data, edit])

  const services = useMemo(() => boot!.services.filter(s => s.vehicleType === type || s.vehicleType === 'any'), [boot, type])
  // Changing the vehicle type drops services that don't apply to it.
  useEffect(() => {
    setServiceIds(ids => ids.filter(id => services.some(s => s.id === id) || !boot!.services.some(s => s.id === id)))
  }, [services, boot])

  const sum = serviceIds.reduce((a, id) => a + (boot!.services.find(s => s.id === id)?.price ?? edit?.services.find(s => s.serviceId === id)?.price ?? 0), 0)
  const total = customTotal ?? sum
  const shares = customSplit && workerIds.length > 1 ? customSplit : equalShares(total, workerIds)
  const splitOk = !customSplit || workerIds.length < 2 || sumValues(customSplit) === total
  const paidOut = edit?.workers.some(w => w.paidOut)

  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter(x => x !== id) : [...list, id])

  async function submit() {
    setError(null)
    if (normalized.length < 4) return setError('Escribe la placa completa')
    if (!serviceIds.length && customTotal == null) return setError('Elige al menos un servicio')
    if (!workerIds.length) return setError('Elige quién lo lava')
    if (!splitOk) return setError(`El reparto debe sumar ${formatMoney(total)}`)
    const input: NewJobInput = {
      id: edit?.id ?? crypto.randomUUID(),
      plate: normalized,
      vehicleType: type,
      brand: brand || null,
      keyCode: keyCode || null,
      customerName: name || null,
      customerPhone: phone || null,
      serviceIds,
      total: customTotal,
      workerIds,
      shares: customSplit && workerIds.length > 1 ? customSplit : null,
      notes: notes || null,
      status: startWashing ? 'washing' : 'waiting',
      createdAt: new Date().toISOString(),
    }
    setSaving(true)
    try {
      const job = edit ? await api<Job>(`app/jobs/${edit.id}`, { method: 'PUT', body: input }) : await api<Job>('app/jobs', { body: input })
      let last = job
      if (photos.length) {
        try {
          for (const f of photos) last = await uploadPhoto<Job>(`app/jobs/${job.id}/photos?stage=arrival`, f)
        } catch (e) {
          toast(`El servicio quedó guardado, pero una foto no se subió: ${errorMessage(e)}`, 'error')
        }
      }
      await updated(last)
      qc.invalidateQueries({ queryKey: ['plate'] })
      if (edit) toast('Cambios guardados')
      else celebrate({ title: `${displayPlate(normalized)} registrado`, subtitle: formatMoney(total), tone: 'blue' })
      onDone()
    } catch (e) {
      if (!edit && isNetworkError(e)) {
        enqueue(input)
        toast(`Sin internet: ${displayPlate(normalized)} quedó guardado en el celular y se sube solo.`)
        onDone()
        return
      }
      setError(errorMessage(e))
      setSaving(false)
    }
  }

  const found = lookup.data?.vehicle
  return (
    <div className="flex flex-col gap-5 pb-2">
      {/* Plate */}
      <div className="flex flex-col gap-2">
        <label htmlFor="plate" className="text-sm font-semibold text-muted">
          Placa
        </label>
        <div className={cx('flex items-center gap-3 rounded-2xl bg-surface px-4 ring-2 transition-colors', normalized.length >= 5 ? 'ring-deep' : 'ring-line focus-within:ring-deep')}>
          <input
            id="plate"
            value={plate}
            onChange={e => setPlate(e.target.value.toUpperCase().slice(0, 9))}
            placeholder="ABC 123"
            autoCapitalize="characters"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            autoFocus={!edit}
            className="h-16 min-w-0 flex-1 bg-transparent font-display text-[32px] font-bold tracking-[0.1em] uppercase outline-none placeholder:text-line"
          />
          {lookup.isFetching && <Spinner className="text-muted" />}
          <AnimatePresence>
            {found && !lookup.isFetching && (
              <motion.span initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="shrink-0 rounded-full bg-soft px-3 py-1.5 text-xs font-bold text-deep">
                {lookup.data!.visits > 1 ? `${lookup.data!.visits} visitas` : lookup.data!.visits === 1 ? '1 visita' : 'Ya registrado'}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <AnimatePresence>
          {lookup.data?.loyaltyFree && !edit && (
            <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="flex items-center gap-2 overflow-hidden rounded-2xl bg-money-soft px-4 py-3 text-sm font-semibold text-money">
              <Gift className="size-5 shrink-0" /> ¡Esta es su lavada #{lookup.data.loyaltyNext}! Según la fidelidad, le toca gratis o con descuento.
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* Vehicle type */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-muted">Tipo de vehículo</legend>
        <div className="grid grid-cols-3 gap-2">
          {TYPES.map(t => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              onClick={() => {
                touched.current.type = true
                setType(t)
              }}
              className={cx('flex h-[4.5rem] flex-col items-center justify-center gap-1 rounded-2xl text-sm font-bold transition-all active:scale-[0.97]', type === t ? 'bg-deep text-white shadow-[0_8px_18px_-10px_rgba(37,99,235,0.8)]' : 'bg-surface text-ink ring-1 ring-line')}
            >
              <VehicleIcon type={t} className="size-6" />
              {vehicleLabel[t]}
            </button>
          ))}
        </div>
      </fieldset>

      {/* Services */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-muted">Servicio · puedes elegir varios</legend>
        <motion.div layout className="flex flex-col gap-2">
          <AnimatePresence initial={false} mode="popLayout">
            {services.map(s => {
              const on = serviceIds.includes(s.id)
              return (
                <motion.button
                  layout
                  key={s.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.97 }}
                  transition={{ duration: 0.25, ease }}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setServiceIds(ids => toggle(ids, s.id))}
                  className={cx('flex min-h-14 items-center gap-3 rounded-2xl px-4 text-left text-[15px] transition-colors', on ? 'bg-soft font-bold text-ink ring-2 ring-deep' : 'bg-surface font-semibold ring-1 ring-line')}
                >
                  <span className={cx('grid size-6 shrink-0 place-items-center rounded-lg transition-colors', on ? 'bg-deep text-white' : 'ring-1 ring-line')}>{on && <Check className="size-4" strokeWidth={3} />}</span>
                  <span className="flex-1">{s.name}</span>
                  <span className="tabular-nums">{formatMoney(s.price)}</span>
                </motion.button>
              )
            })}
          </AnimatePresence>
          {!services.length && <p className="rounded-2xl bg-chip px-4 py-3 text-sm text-muted">No hay servicios para {vehicleLabel[type].toLowerCase()}. {isOwner ? 'Agrégalos en Más → Servicios y precios.' : 'Pídele al dueño que los agregue.'}</p>}
        </motion.div>
      </fieldset>

      {/* Washers */}
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-muted">¿Quién lo lava?</legend>
        <div className="flex flex-wrap gap-2">
          {activeWorkers.map(w => {
            const on = workerIds.includes(w.id)
            return (
              <button
                key={w.id}
                type="button"
                aria-pressed={on}
                disabled={paidOut}
                onClick={() => {
                  setWorkerIds(ids => toggle(ids, w.id))
                  setCustomSplit(null)
                }}
                className={cx('flex h-12 items-center gap-2 rounded-full pr-4 pl-1.5 text-[15px] font-bold transition-all active:scale-[0.97] disabled:opacity-50', on ? 'bg-deep text-white' : 'bg-surface text-ink ring-1 ring-line')}
              >
                <Avatar name={w.name} color={on ? 'rgba(255,255,255,0.18)' : w.color} className="size-9" />
                {w.name}
                {w.id === me.id && <span className={cx('text-xs font-semibold', on ? 'text-hero-text' : 'text-muted')}>(yo)</span>}
              </button>
            )
          })}
          {!activeWorkers.length && <p className="text-sm text-muted">Primero crea a los lavadores en Más → Lavadores.</p>}
        </div>
        <AnimatePresence initial={false}>
          {workerIds.length > 1 && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
              <div className="mt-1 rounded-2xl bg-chip p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{customSplit ? 'Reparto personalizado' : 'Se reparte en partes iguales'}</p>
                  {isOwner && !paidOut && (
                    <button type="button" onClick={() => setCustomSplit(customSplit ? null : equalShares(total, workerIds))} className="text-sm font-bold text-deep underline-offset-2 hover:underline">
                      {customSplit ? 'Partes iguales' : 'Repartir distinto'}
                    </button>
                  )}
                </div>
                <ul className="mt-2 flex flex-col gap-2">
                  {workerIds.map(id => {
                    const w = activeWorkers.find(x => x.id === id)
                    return (
                      <li key={id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium">{w?.name}</span>
                        {customSplit ? (
                          <div className="w-36">
                            <MoneyInput value={customSplit[id] ?? 0} onChange={v => setCustomSplit({ ...customSplit, [id]: v ?? 0 })} />
                          </div>
                        ) : (
                          <span className="font-semibold tabular-nums">{formatMoney(shares[id])}</span>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {!splitOk && <p className="mt-2 text-sm font-semibold text-danger">Faltan {formatMoney(total - sumValues(customSplit!))} por repartir</p>}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </fieldset>

      {/* Customer & vehicle */}
      <fieldset className="flex flex-col gap-3 rounded-2xl bg-surface p-4 ring-1 ring-line">
        <legend className="sr-only">Cliente y vehículo</legend>
        <p className="text-sm font-bold">Cliente {found ? '' : '· opcional'}</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nombre" htmlFor="cname">
            <TextInput
              id="cname"
              value={name}
              onChange={e => {
                touched.current.name = true
                setName(e.target.value)
              }}
              autoComplete="off"
              placeholder="Pachito"
            />
          </Field>
          <Field label="Celular" htmlFor="cphone">
            <TextInput
              id="cphone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={e => {
                touched.current.phone = true
                setPhone(e.target.value)
              }}
              autoComplete="off"
              placeholder="312 000 0000"
            />
          </Field>
          <Field label="Marca" htmlFor="brand">
            <TextInput
              id="brand"
              value={brand}
              onChange={e => {
                touched.current.brand = true
                setBrand(e.target.value)
              }}
              placeholder="Mazda"
            />
          </Field>
          <Field label="Clave del control" htmlFor="key">
            <div className="relative">
              <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
              <TextInput
                id="key"
                inputMode="numeric"
                value={keyCode}
                onChange={e => {
                  touched.current.key = true
                  setKeyCode(e.target.value)
                }}
                className="pl-10"
                placeholder="Si tiene"
              />
            </div>
          </Field>
        </div>
      </fieldset>

      {/* Photos & extras */}
      {!edit && (
        <div className="flex flex-col gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            multiple
            className="sr-only"
            onChange={e => {
              const files = Array.from(e.target.files ?? []).slice(0, 6 - photos.length)
              setPhotos(p => [...p, ...files])
              e.target.value = ''
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            {photos.map((f, i) => (
              <PhotoThumb key={i} file={f} onRemove={() => setPhotos(p => p.filter((_, j) => j !== i))} />
            ))}
            {photos.length < 6 && (
              <button type="button" onClick={() => fileRef.current?.click()} className="flex h-16 items-center gap-2 rounded-2xl border-[1.5px] border-dashed border-muted/60 px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface">
                <Camera className="size-5" /> {photos.length ? 'Otra foto' : 'Fotos de llegada'} <span className="font-medium text-muted">· opcional</span>
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {!edit && (
          <button type="button" aria-pressed={startWashing} onClick={() => setStartWashing(v => !v)} className={cx('flex h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors', startWashing ? 'bg-aqua-soft text-aqua-ink ring-1 ring-aqua' : 'bg-surface ring-1 ring-line')}>
            <span className={cx('size-2 rounded-full', startWashing ? 'bg-aqua' : 'bg-line')} /> Ya lo estamos lavando
          </button>
        )}
        {!showTotal && !paidOut && (
          <button type="button" onClick={() => setShowTotal(true)} className="flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold ring-1 ring-line">
            <Pencil className="size-4" /> Cambiar valor
          </button>
        )}
        {!showNotes && (
          <button type="button" onClick={() => setShowNotes(true)} className="flex h-11 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold ring-1 ring-line">
            <Plus className="size-4" /> Nota
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {showTotal && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <Field label="Valor acordado" htmlFor="total" hint={`Precio de lista: ${formatMoney(sum)}. Queda registrado en la actividad.`}>
              <MoneyInput id="total" value={customTotal} onChange={v => setCustomTotal(v)} placeholder={formatMoney(sum)} />
            </Field>
          </motion.div>
        )}
        {showNotes && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} className="overflow-hidden">
            <Field label="Nota" htmlFor="notes">
              <TextArea id="notes" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Ej: rayón en la puerta trasera" />
            </Field>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <p role="alert" className="rounded-xl bg-danger/8 px-3 py-2 text-sm font-semibold text-danger">
          {error}
        </p>
      )}

      <div className="sticky -bottom-5 -mx-5 -mb-7 mt-1 border-t border-line bg-foam/95 px-5 pt-3 pb-[calc(max(0.75rem,env(safe-area-inset-bottom))+1.25rem)] backdrop-blur">
        <Button size="lg" block loading={saving} onClick={submit}>
          {edit ? 'Guardar cambios' : 'Registrar'} · {formatMoney(total)}
        </Button>
      </div>
    </div>
  )
}

function PhotoThumb({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  useEffect(() => () => URL.revokeObjectURL(url), [url])
  return (
    <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="relative size-16 overflow-hidden rounded-2xl ring-1 ring-line">
      <img src={url} alt="" className="size-full object-cover" />
      <button type="button" aria-label="Quitar foto" onClick={onRemove} className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-ink/70 text-white">
        <X className="size-3.5" />
      </button>
    </motion.div>
  )
}
