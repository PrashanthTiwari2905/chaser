-- Chaser schema. Money in integer paise, dates YYYY-MM-DD (Asia/Kolkata), timestamps ISO UTC.
CREATE TABLE IF NOT EXISTS workspaces (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,                -- 32+ char random, used in MCP URL and dashboard login
  sender_name TEXT NOT NULL,                 -- shown on emails and pay page
  upi_id TEXT,                               -- e.g. name@okhdfc
  next_invoice_seq INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_id INTEGER NOT NULL REFERENCES workspaces(id),
  number TEXT NOT NULL,                      -- INV-0001, unique per workspace
  public_id TEXT NOT NULL UNIQUE,            -- 12 random chars, used in /i/:public_id
  client_name TEXT NOT NULL,
  client_email TEXT,
  title TEXT NOT NULL,
  notes TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  issue_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft',      -- draft|sent|paid|cancelled (overdue/viewed are DERIVED)
  total_paise INTEGER NOT NULL,
  view_count INTEGER NOT NULL DEFAULT 0,
  first_viewed_at TEXT,
  sent_at TEXT,
  paid_at TEXT,
  client_claimed_paid_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (workspace_id, number)
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  description TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1,
  unit_price_paise INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  days_from_due INTEGER NOT NULL,            -- -2 = two days before due, 7 = a week after
  tone TEXT NOT NULL DEFAULT 'polite',       -- friendly|polite|firm|final
  subject TEXT NOT NULL,
  body TEXT NOT NULL,                        -- supports {{client_name}} {{amount}} {{due_date}} {{invoice_number}} {{pay_link}}
  send_on TEXT NOT NULL,                     -- YYYY-MM-DD (IST) computed from due_date + days_from_due
  status TEXT NOT NULL DEFAULT 'pending',    -- pending|sent|skipped|failed
  sent_at TEXT
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                        -- created|edited|sent|reminder_sent|viewed|claimed_paid|paid|cancelled|email_failed
  detail TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inv_ws ON invoices(workspace_id, status);
CREATE INDEX IF NOT EXISTS idx_rem_due ON reminders(status, send_on);
CREATE INDEX IF NOT EXISTS idx_rem_inv ON reminders(invoice_id, position);
CREATE INDEX IF NOT EXISTS idx_items_inv ON invoice_items(invoice_id, position);
CREATE INDEX IF NOT EXISTS idx_events_inv ON events(invoice_id, id);
