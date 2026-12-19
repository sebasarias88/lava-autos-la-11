import { Link } from '@tanstack/react-router'
import { ChevronRight, LogOut } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Avatar, PageHeader } from '@/components/brand'
import { Page, Stagger, StaggerItem } from '@/components/motion'
import { Button } from '@/components/ui'
import { api } from '@/lib/api'
import { keys, useAuth } from '@/lib/queries'
import { ownerGroups, washerItems, type MenuItem } from './menu'

export function More() {
  const me = useAuth().data!.user!
  const groups = me.role === 'owner' ? ownerGroups : [{ label: 'Tu cuenta', items: washerItems }]
  return (
    <Page>
      <PageHeader title="Más" />
      <div className="mb-6 flex items-center gap-3 rounded-[1.25rem] bg-surface p-4 ring-1 ring-line">
        <Avatar name={me.name} className="size-12 text-base" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">{me.name}</p>
          <p className="text-sm text-muted">{me.role === 'owner' ? 'Dueño · acceso a todo' : `Lavador · ${me.commissionPct}%`}</p>
        </div>
      </div>
      <Stagger className="flex flex-col gap-6">
        {groups.map(g => (
          <StaggerItem key={g.label}>
            <h2 className="mb-2 px-1 text-xs font-bold tracking-[0.12em] text-muted uppercase">{g.label}</h2>
            <ul className="overflow-hidden rounded-[1.25rem] bg-surface ring-1 ring-line">
              {g.items.map((i, n) => (
                <MenuRow key={i.to} item={i} first={n === 0} />
              ))}
            </ul>
          </StaggerItem>
        ))}
      </Stagger>
      <LogoutButton />
    </Page>
  )
}

function MenuRow({ item, first }: { item: MenuItem; first: boolean }) {
  return (
    <li className={first ? '' : 'border-t border-line'}>
      <Link to={item.to} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-foam">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-soft text-deep">
          <item.icon className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{item.label}</span>
          <span className="block truncate text-sm text-muted">{item.hint}</span>
        </span>
        <ChevronRight className="size-4 text-muted" />
      </Link>
    </li>
  )
}

export function LogoutButton() {
  const qc = useQueryClient()
  const [loading, setLoading] = useState(false)
  return (
    <Button
      variant="danger"
      block
      className="mt-8"
      icon={<LogOut className="size-5" />}
      loading={loading}
      onClick={async () => {
        setLoading(true)
        await api('auth/logout', { body: {} }).catch(() => {})
        qc.removeQueries({ predicate: q => q.queryKey[0] !== 'auth' })
        qc.setQueryData(keys.auth, { user: null, setupNeeded: false })
      }}
    >
      Cerrar sesión
    </Button>
  )
}
