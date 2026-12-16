import pg from "pg";
const { Pool, types } = pg;
types.setTypeParser(1082, (v) => v); // DATE as plain "YYYY-MM-DD"
types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v))); // NUMERIC as number

let pool;
function getPool() {
  if (!pool) {
    const cs = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!cs) throw new Error("DATABASE_URL is not set");
    const local = /localhost|127\.0\.0\.1/.test(cs);
    pool = new Pool({ connectionString: cs, ssl: local ? false : { rejectUnauthorized: false }, max: 5 });
  }
  return pool;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS households (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  invite_code TEXT UNIQUE NOT NULL,
  budget_style TEXT NOT NULL DEFAULT 'zero',
  setup_done BOOLEAN NOT NULL DEFAULT false,
  ai_key TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT 'coral',
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  grp TEXT NOT NULL DEFAULT 'Everyday',
  kind TEXT NOT NULL DEFAULT 'expense',
  sort INT NOT NULL DEFAULT 0,
  archived BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS months (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  ym TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  started_at TIMESTAMPTZ DEFAULT now(),
  closed_at TIMESTAMPTZ,
  summary JSONB,
  UNIQUE (household_id, ym)
);
CREATE TABLE IF NOT EXISTS budgets (
  month_id INT REFERENCES months(id) ON DELETE CASCADE,
  category_id INT REFERENCES categories(id) ON DELETE CASCADE,
  planned NUMERIC(12,2) NOT NULL DEFAULT 0,
  PRIMARY KEY (month_id, category_id)
);
CREATE TABLE IF NOT EXISTS bank_links (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  enrollment_id TEXT,
  access_token TEXT NOT NULL,
  institution TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS accounts (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  link_id INT REFERENCES bank_links(id) ON DELETE CASCADE,
  external_id TEXT UNIQUE,
  name TEXT NOT NULL,
  type TEXT,
  last4 TEXT,
  balance NUMERIC(12,2),
  synced_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS transactions (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  account_id INT REFERENCES accounts(id) ON DELETE SET NULL,
  external_id TEXT,
  date DATE NOT NULL,
  ym TEXT,
  description TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL,
  category_id INT REFERENCES categories(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  needs_review BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (household_id, external_id)
);
ALTER TABLE bank_links ADD COLUMN IF NOT EXISTS cursor TEXT;
ALTER TABLE bank_links ADD COLUMN IF NOT EXISTS from_ym TEXT;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS category_id INT;
ALTER TABLE goals ADD COLUMN IF NOT EXISTS link_from DATE;
ALTER TABLE budgets ADD COLUMN IF NOT EXISTS parts JSONB;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS transfer_ok BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS sched JSONB;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS grp_sort INT NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS excluded BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS note TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS prefs JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE households ADD COLUMN IF NOT EXISTS month_start INT NOT NULL DEFAULT 1;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS cat_auto BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS category_rules (
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  category_id INT REFERENCES categories(id) ON DELETE CASCADE,
  hits INT NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (household_id, key)
);
CREATE TABLE IF NOT EXISTS drafts (
  household_id INT PRIMARY KEY REFERENCES households(id) ON DELETE CASCADE,
  rows JSONB NOT NULL,
  history BOOLEAN NOT NULL DEFAULT false,
  user_id INT,
  updated_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS support_requests (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  user_id INT,
  kind TEXT, section TEXT, message TEXT NOT NULL,
  emailed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE TABLE IF NOT EXISTS start_drafts (
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  ym TEXT NOT NULL,
  data JSONB NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (household_id, ym)
);
CREATE INDEX IF NOT EXISTS tx_hh_ym ON transactions(household_id, ym);
CREATE TABLE IF NOT EXISTS goals (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  target NUMERIC(12,2) NOT NULL DEFAULT 0,
  saved NUMERIC(12,2) NOT NULL DEFAULT 0,
  due DATE
);
CREATE TABLE IF NOT EXISTS bills (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  due_day INT NOT NULL DEFAULT 1,
  autopay BOOLEAN NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS debts (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  start_balance NUMERIC(12,2) NOT NULL DEFAULT 0,
  rate NUMERIC(6,3) NOT NULL DEFAULT 0,
  min_payment NUMERIC(12,2) NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  household_id INT REFERENCES households(id) ON DELETE CASCADE,
  user_id INT,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
`;

let ready;
export function ensureSchema() {
  if (!ready) ready = getPool().query(SCHEMA).catch((e) => { ready = null; throw e; });
  return ready;
}

export async function q(text, params) {
  await ensureSchema();
  const r = await getPool().query(text, params);
  return r.rows;
}

export async function one(text, params) {
  const rows = await q(text, params);
  return rows[0] || null;
}
