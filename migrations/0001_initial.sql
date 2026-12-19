-- Lava Autos La 11 — initial schema (Cloudflare D1 / SQLite).
-- Money is stored as integer pesos. Instants are ISO UTC strings; `day` columns are local dates (America/Bogota) YYYY-MM-DD.

-- ------------------------------------------------------------------ people & access

-- Owner (role 'owner', signs in with a password) and washers (role 'washer', sign in with a 4–6 digit PIN).
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,         -- lowercase login handle, e.g. "harry"
  role TEXT NOT NULL CHECK (role IN ('owner', 'washer')),
  secret_hash TEXT NOT NULL,             -- PBKDF2 of the password (owner) or PIN (washer)
  phone TEXT,
  commission_pct INTEGER NOT NULL DEFAULT 50 CHECK (commission_pct BETWEEN 0 AND 100),
  pay_every_days INTEGER NOT NULL DEFAULT 1, -- 1 = daily, 2, 3, 7…; 0 = accumulate until the owner decides
  color TEXT NOT NULL DEFAULT '#0A4D7A',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  user_agent TEXT
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE login_attempts (
  ip TEXT PRIMARY KEY,
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ------------------------------------------------------------------ catalog

CREATE TABLE services (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('car', 'suv', 'moto', 'any')),
  price INTEGER NOT NULL CHECK (price >= 0),
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- ------------------------------------------------------------------ customers & vehicles

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,                            -- digits with country code (57…), as wa.me expects
  notes TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX customers_phone ON customers (phone);

CREATE TABLE vehicles (
  id TEXT PRIMARY KEY,
  plate TEXT NOT NULL UNIQUE,            -- normalized: uppercase letters and digits only ("JJR881")
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('car', 'suv', 'moto')),
  brand TEXT,
  key_code TEXT,                         -- code typed on the remote to start the car ("clave")
  customer_id TEXT REFERENCES customers (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX vehicles_customer ON vehicles (customer_id);

-- ------------------------------------------------------------------ jobs (one vehicle washed)

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,                   -- generated on the phone, so an offline retry never duplicates it
  day TEXT NOT NULL,
  vehicle_id TEXT NOT NULL REFERENCES vehicles (id),
  customer_id TEXT REFERENCES customers (id) ON DELETE SET NULL,
  plate TEXT NOT NULL,
  vehicle_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'washing', 'ready', 'delivered', 'cancelled')),
  total INTEGER NOT NULL CHECK (total >= 0),
  paid INTEGER NOT NULL DEFAULT 0,
  payment_method TEXT CHECK (payment_method IN ('cash', 'transfer')),
  paid_at TEXT,
  notes TEXT,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  ready_at TEXT,
  delivered_at TEXT,
  cancel_reason TEXT
);
CREATE INDEX jobs_day ON jobs (day, status);
CREATE INDEX jobs_vehicle ON jobs (vehicle_id, created_at);
CREATE INDEX jobs_customer ON jobs (customer_id, created_at);

CREATE TABLE job_services (
  job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  service_id TEXT REFERENCES services (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  price INTEGER NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX job_services_job ON job_services (job_id);

-- Who washed it. `share` = part of the job total that counts for this washer (equal split by default);
-- `pct` is copied from the washer when the job is created, so changing a percentage never rewrites history.
CREATE TABLE job_workers (
  job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users (id),
  share INTEGER NOT NULL,
  pct INTEGER NOT NULL,
  earning INTEGER NOT NULL,
  payout_id TEXT REFERENCES payouts (id) ON DELETE SET NULL,
  PRIMARY KEY (job_id, user_id)
);
CREATE INDEX job_workers_user ON job_workers (user_id, payout_id);

-- ------------------------------------------------------------------ paying the washers

CREATE TABLE payouts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  earnings INTEGER NOT NULL,             -- sum of the job earnings included
  advances INTEGER NOT NULL,             -- sum of advances discounted
  amount INTEGER NOT NULL,               -- what was handed over = earnings - advances
  jobs_count INTEGER NOT NULL,
  from_day TEXT,
  to_day TEXT,
  method TEXT NOT NULL CHECK (method IN ('cash', 'transfer')),
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX payouts_user ON payouts (user_id, created_at);

-- Money (or products) given to a washer before payday; discounted in the next payout.
CREATE TABLE advances (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id),
  amount INTEGER NOT NULL CHECK (amount > 0),
  note TEXT,
  day TEXT NOT NULL,
  payout_id TEXT REFERENCES payouts (id) ON DELETE SET NULL,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX advances_user ON advances (user_id, payout_id);

-- ------------------------------------------------------------------ expenses & inventory

CREATE TABLE expenses (
  id TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  category TEXT NOT NULL,                -- insumos, agua, luz, arriendo, otros…
  description TEXT,
  amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL CHECK (method IN ('cash', 'transfer')),
  supply_movement_id TEXT,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX expenses_day ON expenses (day);

CREATE TABLE supplies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'unidad',   -- galón, litro, unidad, paquete…
  stock REAL NOT NULL DEFAULT 0,
  min_stock REAL NOT NULL DEFAULT 0,
  unit_cost INTEGER,                     -- last purchase price per unit
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

-- purchase: +stock (optionally recorded as an expense) · give: -stock to a washer (optionally charged as an advance)
-- use: -stock used in the car wash · adjust: manual correction (+/-)
CREATE TABLE supply_movements (
  id TEXT PRIMARY KEY,
  supply_id TEXT NOT NULL REFERENCES supplies (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('purchase', 'give', 'use', 'adjust')),
  qty REAL NOT NULL,
  user_id TEXT REFERENCES users (id),
  cost_total INTEGER,
  advance_id TEXT,
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX supply_movements_supply ON supply_movements (supply_id, created_at);

-- ------------------------------------------------------------------ photos, push, log

CREATE TABLE job_photos (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  stage TEXT NOT NULL CHECK (stage IN ('arrival', 'departure')),
  media_key TEXT NOT NULL,
  bytes INTEGER NOT NULL DEFAULT 0,
  keep INTEGER NOT NULL DEFAULT 0,       -- 1 = protected from the automatic cleanup (a claim, a dent…)
  created_by TEXT NOT NULL REFERENCES users (id),
  created_at TEXT NOT NULL
);
CREATE INDEX job_photos_job ON job_photos (job_id);
CREATE INDEX job_photos_created ON job_photos (created_at);

CREATE TABLE push_subscriptions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device TEXT,
  created_at TEXT NOT NULL
);

-- WhatsApp messages opened for a customer (ready, reminder), so the app knows who was already contacted.
CREATE TABLE message_log (
  id TEXT PRIMARY KEY,
  customer_id TEXT REFERENCES customers (id) ON DELETE CASCADE,
  job_id TEXT REFERENCES jobs (id) ON DELETE SET NULL,
  template TEXT NOT NULL,
  sent_by TEXT REFERENCES users (id),
  sent_at TEXT NOT NULL
);
CREATE INDEX message_log_customer ON message_log (customer_id, sent_at);

-- Who changed what (edits, cancellations, payouts…). Lets the owner trust the numbers.
CREATE TABLE activity (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users (id),
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX activity_created ON activity (created_at);

-- ------------------------------------------------------------------ starting data

INSERT INTO services (id, name, vehicle_type, price, sort, created_at) VALUES
  ('svc-wash-car', 'Lavada sencilla', 'car', 20000, 1, '2026-12-19T00:00:00.000Z'),
  ('svc-wash-suv', 'Lavada sencilla camioneta', 'suv', 30000, 2, '2026-12-19T00:00:00.000Z'),
  ('svc-engine-car', 'Lavada de motor', 'car', 18000, 3, '2026-12-19T00:00:00.000Z'),
  ('svc-engine-suv', 'Lavada de motor camioneta', 'suv', 23000, 4, '2026-12-19T00:00:00.000Z'),
  ('svc-chassis-car', 'Lavada de chasís', 'car', 18000, 5, '2026-12-19T00:00:00.000Z'),
  ('svc-chassis-suv', 'Lavada de chasís camioneta', 'suv', 23000, 6, '2026-12-19T00:00:00.000Z'),
  ('svc-shine-car', 'Desmanchado y brillada', 'car', 65000, 7, '2026-12-19T00:00:00.000Z'),
  ('svc-shine-suv', 'Desmanchado y brillada camioneta', 'suv', 75000, 8, '2026-12-19T00:00:00.000Z'),
  ('svc-polish-car', 'Polichada', 'car', 250000, 9, '2026-12-19T00:00:00.000Z'),
  ('svc-polish-suv', 'Polichada camioneta', 'suv', 300000, 10, '2026-12-19T00:00:00.000Z'),
  ('svc-wash-moto', 'Lavada de moto', 'moto', 20000, 11, '2026-12-19T00:00:00.000Z'),
  ('svc-wash-moto-big', 'Lavada de moto grande', 'moto', 30000, 12, '2026-12-19T00:00:00.000Z');
