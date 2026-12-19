/** Types shared by the Worker (API) and the React app. Money is integer pesos. */

export type Role = 'owner' | 'washer'
export type VehicleType = 'car' | 'suv' | 'moto'
export type ServiceVehicleType = VehicleType | 'any'
export type JobStatus = 'waiting' | 'washing' | 'ready' | 'delivered' | 'cancelled'
export type PayMethod = 'cash' | 'transfer'

export interface SessionUser {
  id: string
  name: string
  username: string
  role: Role
  commissionPct: number
}

export interface Worker {
  id: string
  name: string
  username: string
  role: Role
  phone: string | null
  commissionPct: number
  payEveryDays: number
  color: string
  active: boolean
  createdAt: string
}

export interface Service {
  id: string
  name: string
  vehicleType: ServiceVehicleType
  price: number
  active: boolean
  sort: number
}

export interface Customer {
  id: string
  name: string
  phone: string | null
  notes: string | null
  createdAt: string
}

export interface Vehicle {
  id: string
  plate: string
  vehicleType: VehicleType
  brand: string | null
  keyCode: string | null
  customerId: string | null
}

/** Result of typing a plate in the new-job form. */
export interface PlateLookup {
  vehicle: Vehicle | null
  customer: Customer | null
  visits: number
  lastVisit: string | null
  /** Next wash number for the loyalty program (null when the program is off). */
  loyaltyNext: number | null
  loyaltyFree: boolean
}

export interface JobWorker {
  userId: string
  name: string
  share: number
  pct: number
  /** Washer's money for this job. Hidden (null) for other washers. */
  earning: number | null
  paidOut: boolean
}

export interface JobPhoto {
  id: string
  stage: 'arrival' | 'departure'
  key: string
  bytes: number
  keep: boolean
  createdAt: string
}

export interface Job {
  id: string
  day: string
  plate: string
  vehicleType: VehicleType
  vehicleId: string
  brand: string | null
  keyCode: string | null
  customerId: string | null
  customerName: string | null
  customerPhone: string | null
  status: JobStatus
  total: number
  paid: boolean
  paymentMethod: PayMethod | null
  paidAt: string | null
  notes: string | null
  services: { serviceId: string | null; name: string; price: number }[]
  workers: JobWorker[]
  photos: JobPhoto[]
  createdBy: string
  createdByName: string
  createdAt: string
  updatedAt: string
  readyAt: string | null
  deliveredAt: string | null
  cancelReason: string | null
  /** Whether the current user may still edit or cancel it. */
  canEdit: boolean
  messages: string[]
}

export interface NewJobInput {
  id: string
  plate: string
  vehicleType: VehicleType
  brand?: string | null
  keyCode?: string | null
  customerName?: string | null
  customerPhone?: string | null
  serviceIds: string[]
  /** Optional manual total (owner, or a washer with an agreed price). Defaults to the sum of the services. */
  total?: number | null
  workerIds: string[]
  /** Optional custom split (pesos per washer). Must add up to the total. */
  shares?: Record<string, number> | null
  notes?: string | null
  status?: JobStatus
  createdAt?: string
}

export interface WasherDay {
  day: string
  jobs: number
  produced: number
  earned: number
}

/** Home screen of a washer. */
export interface WasherSummary {
  today: WasherDay
  /** Earned and not paid yet (all days), minus pending advances. */
  pending: { earnings: number; advances: number; balance: number; jobs: number; since: string | null }
  lastPayout: Payout | null
  week: WasherDay[]
}

export interface WorkerBalance {
  user: Worker
  earnings: number
  advances: number
  balance: number
  jobs: number
  produced: number
  since: string | null
  lastPayoutAt: string | null
  /** Pay schedule says it's time (pay_every_days elapsed since the last payout). */
  due: boolean
  todayJobs: number
}

export interface Payout {
  id: string
  userId: string
  userName: string
  earnings: number
  advances: number
  amount: number
  jobsCount: number
  fromDay: string | null
  toDay: string | null
  method: PayMethod
  note: string | null
  createdAt: string
}

export interface Advance {
  id: string
  userId: string
  userName: string
  amount: number
  note: string | null
  day: string
  settled: boolean
  createdAt: string
}

export interface Expense {
  id: string
  day: string
  category: string
  description: string | null
  amount: number
  method: PayMethod
  createdAt: string
}

export interface Supply {
  id: string
  name: string
  unit: string
  stock: number
  minStock: number
  unitCost: number | null
  active: boolean
}

export interface SupplyMovement {
  id: string
  supplyId: string
  supplyName: string
  kind: 'purchase' | 'give' | 'use' | 'adjust'
  qty: number
  userId: string | null
  userName: string | null
  costTotal: number | null
  charged: boolean
  note: string | null
  createdAt: string
}

export interface OwnerDashboard {
  day: string
  income: number
  collected: { cash: number; transfer: number }
  pendingCollection: number
  workersCost: number
  profit: number
  expenses: number
  jobs: number
  cancelled: number
  compare: { day: string; income: number; jobs: number }
  balances: WorkerBalance[]
  active: Job[]
  toCollect: Job[]
  lowStock: Supply[]
}

export interface ReportRow {
  key: string
  label: string
  jobs: number
  income: number
  extra?: number
}

export interface Report {
  from: string
  to: string
  income: number
  collected: { cash: number; transfer: number }
  workersCost: number
  expenses: number
  net: number
  jobs: number
  avgTicket: number
  byDay: ReportRow[]
  byWorker: ReportRow[]
  byService: ReportRow[]
  byHour: ReportRow[]
  byExpense: ReportRow[]
}

export interface CustomerSummary extends Customer {
  plates: string[]
  visits: number
  spent: number
  lastVisit: string | null
  lastReminder: string | null
}

export interface CustomerDetail {
  customer: Customer
  vehicles: Vehicle[]
  jobs: Job[]
  visits: number
  spent: number
}

export interface Activity {
  id: string
  userName: string | null
  action: string
  entity: string
  entityId: string | null
  detail: string | null
  createdAt: string
}

export interface StorageSummary {
  database: { bytes: number; limit: number }
  photos: { bytes: number; limit: number; files: number; oldest: string | null; kept: number }
  counts: { jobs: number; customers: number; vehicles: number; activity: number; messages: number }
  retentionDays: number
}

export interface NotificationSettings {
  newJob: boolean
  jobReady: boolean
  daySummary: boolean
  lowStock: boolean
  payday: boolean
}

export interface Settings {
  businessName: string
  businessPhone: string
  address: string
  defaultPct: number
  /** Minutes a washer can still edit or cancel a job they created. */
  editWindowMin: number
  photoRetentionDays: number
  reminderDays: number
  /** Every N washes the customer gets one free (0 = off). */
  loyaltyEvery: number
  messages: { ready: string; reminder: string; thanks: string }
  notifications: NotificationSettings
}

export interface Bootstrap {
  user: SessionUser
  settings: Settings
  services: Service[]
  workers: Pick<Worker, 'id' | 'name' | 'color' | 'active' | 'role'>[]
}
