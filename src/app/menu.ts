import { Activity, Bell, CarFront, ChartColumn, HardDrive, KeyRound, MessageCircle, Package, Receipt, Settings, Smartphone, Tag, Users, type LucideIcon } from 'lucide-react'

export interface MenuItem {
  to: string
  label: string
  hint: string
  icon: LucideIcon
}

/** Owner's "Más" sections (also the desktop sidebar). */
export const ownerGroups: { label: string; items: MenuItem[] }[] = [
  {
    label: 'Negocio',
    items: [
      { to: '/mas/reportes', label: 'Reportes', hint: 'Ingresos, ganancia y lo que más se vende', icon: ChartColumn },
      { to: '/mas/gastos', label: 'Gastos', hint: 'Agua, luz, arriendo, insumos…', icon: Receipt },
      { to: '/mas/inventario', label: 'Inventario', hint: 'Productos y lo que se entrega a cada lavador', icon: Package },
    ],
  },
  {
    label: 'Clientes',
    items: [
      { to: '/mas/clientes', label: 'Clientes y vehículos', hint: 'Historial por placa y por cliente', icon: CarFront },
      { to: '/mas/recordatorios', label: 'Recordatorios', hint: 'Clientes que hace rato no vienen', icon: MessageCircle },
    ],
  },
  {
    label: 'Configuración',
    items: [
      { to: '/mas/lavadores', label: 'Lavadores', hint: 'Agregar, porcentaje y cada cuánto se paga', icon: Users },
      { to: '/mas/servicios', label: 'Servicios y precios', hint: 'Lo que ofrece el lavadero', icon: Tag },
      { to: '/mas/ajustes', label: 'Ajustes', hint: 'Negocio, mensajes de WhatsApp, fidelidad', icon: Settings },
      { to: '/mas/notificaciones', label: 'Notificaciones', hint: 'Avisos en este celular', icon: Bell },
      { to: '/mas/almacenamiento', label: 'Almacenamiento', hint: 'Espacio usado y limpieza', icon: HardDrive },
      { to: '/mas/actividad', label: 'Actividad', hint: 'Quién cambió qué', icon: Activity },
      { to: '/mas/instalar', label: 'Instalar en el celular', hint: 'Como una app, con su icono', icon: Smartphone },
      { to: '/mas/cuenta', label: 'Mi cuenta', hint: 'Contraseña y cerrar sesión', icon: KeyRound },
    ],
  },
]

export const washerItems: MenuItem[] = [
  { to: '/mas/notificaciones', label: 'Notificaciones', hint: 'Aviso cuando te paguen', icon: Bell },
  { to: '/mas/instalar', label: 'Instalar en el celular', hint: 'Como una app, con su icono', icon: Smartphone },
  { to: '/mas/cuenta', label: 'Mi cuenta', hint: 'Cambiar PIN y cerrar sesión', icon: KeyRound },
]
