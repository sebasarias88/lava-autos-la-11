import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { formatMoney, serviceVehicleLabel } from '@shared/format'
import type { Service, ServiceVehicleType } from '@shared/types'
import { BackLink, PageHeader } from '@/components/brand'
import { Page, Stagger, StaggerItem } from '@/components/motion'
import { useConfirm } from '@/components/confirm'
import { useToast } from '@/components/toast'
import { Button, cx, ErrorBox, Field, MoneyInput, Segmented, Sheet, SkeletonList, TextInput, Toggle } from '@/components/ui'
import { api, errorMessage } from '@/lib/api'
import { keys } from '@/lib/queries'

const order: ServiceVehicleType[] = ['car', 'suv', 'moto', 'any']

/** Services and prices (the owner edits, adds and deletes). */
export function Catalog() {
  const services = useQuery({ queryKey: keys.services, queryFn: () => api<Service[]>('app/services') })
  const [edit, setEdit] = useState<Service | 'new' | null>(null)
  return (
    <Page>
      <BackLink />
      <PageHeader
        title="Servicios y precios"
        action={
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setEdit('new')}>
            Agregar
          </Button>
        }
      />
      {services.isPending ? (
        <SkeletonList rows={6} />
      ) : services.isError ? (
        <ErrorBox message={errorMessage(services.error)} onRetry={() => services.refetch()} />
      ) : (
        <Stagger className="flex flex-col gap-6">
          {order
            .map(t => ({ t, list: services.data.filter(s => s.vehicleType === t) }))
            .filter(g => g.list.length)
            .map(g => (
              <StaggerItem key={g.t}>
                <h2 className="mb-2 px-1 text-xs font-bold tracking-[0.12em] text-muted uppercase">{g.t === 'any' ? 'Para todos' : serviceVehicleLabel[g.t]}</h2>
                <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
                  {g.list.map((s, i) => (
                    <li key={s.id} className={i ? 'border-t border-line' : ''}>
                      <button type="button" onClick={() => setEdit(s)} className={cx('flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-foam', !s.active && 'opacity-50')}>
                        <span className="font-semibold">
                          {s.name}
                          {!s.active && <span className="ml-2 text-xs font-bold text-muted uppercase">Oculto</span>}
                        </span>
                        <span className="font-bold tabular-nums">{formatMoney(s.price)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </StaggerItem>
            ))}
        </Stagger>
      )}
      <p className="mt-6 px-1 text-sm text-muted">Cambiar un precio no altera los servicios ya registrados: cada uno guarda el precio con el que se hizo.</p>
      {edit && <ServiceSheet service={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </Page>
  )
}

function ServiceSheet({ service, onClose }: { service: Service | null; onClose: () => void }) {
  const qc = useQueryClient()
  const toast = useToast()
  const [name, setName] = useState(service?.name ?? '')
  const [price, setPrice] = useState<number | null>(service?.price ?? null)
  const [type, setType] = useState<ServiceVehicleType>(service?.vehicleType ?? 'car')
  const [active, setActive] = useState(service?.active ?? true)
  const ask = useConfirm()
  const done = async (msg: string) => {
    await Promise.all([qc.invalidateQueries({ queryKey: keys.services }), qc.invalidateQueries({ queryKey: keys.bootstrap })])
    toast(msg)
    onClose()
  }
  const save = useMutation({
    mutationFn: () => (service ? api(`app/services/${service.id}`, { method: 'PUT', body: { name, price, vehicleType: type, active } }) : api('app/services', { body: { name, price, vehicleType: type } })),
    onSuccess: () => done(service ? 'Servicio actualizado' : 'Servicio agregado'),
    onError: e => toast(errorMessage(e), 'error'),
  })
  const del = useMutation({
    mutationFn: () => api(`app/services/${service!.id}`, { method: 'DELETE' }),
    onSuccess: () => done('Servicio eliminado'),
    onError: e => toast(errorMessage(e), 'error'),
  })
  return (
    <Sheet
      open
      onClose={onClose}
      title={service ? 'Editar servicio' : 'Nuevo servicio'}
      footer={
        <Button block size="lg" loading={save.isPending} disabled={!name || price == null} onClick={() => save.mutate()}>
          Guardar
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nombre" htmlFor="sname">
          <TextInput id="sname" value={name} onChange={e => setName(e.target.value)} placeholder="Ej: Lavada de tapicería" />
        </Field>
        <Field label="Precio" htmlFor="sprice">
          <MoneyInput id="sprice" value={price} onChange={setPrice} />
        </Field>
        <Field label="Para">
          <Segmented label="Tipo de vehículo" value={type} onChange={setType} options={order.map(t => ({ value: t, label: serviceVehicleLabel[t] }))} />
        </Field>
        {service && <Toggle label="Visible" description="Si lo ocultas, no aparece al registrar, pero no se borra." checked={active} onChange={setActive} />}
        {service && (
          <Button
            variant="danger"
            icon={<Trash2 className="size-4" />}
            loading={del.isPending}
            onClick={async () => {
              if (await ask({ title: 'Eliminar servicio', message: `¿Eliminar "${service.name}"? Los servicios ya registrados no cambian.`, confirmLabel: 'Eliminar', danger: true })) del.mutate()
            }}
          >
            Eliminar servicio
          </Button>
        )}
      </div>
    </Sheet>
  )
}
