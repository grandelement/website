-- Store only merchant order data; do NOT store seeds, wallet keys, or payment tokens here.
CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('initializing','awaiting_payment','processing','paid_unfulfilled','fulfilled','invalid','expired','setup_error')),
  currency TEXT NOT NULL DEFAULT 'USD',
  total_cents INTEGER NOT NULL,
  email TEXT NOT NULL,
  items_json TEXT NOT NULL,
  access_hash TEXT NOT NULL,
  invoice_id TEXT UNIQUE,
  checkout_url TEXT,
  fulfilled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_orders_status_created ON orders(status,created_at);
CREATE INDEX IF NOT EXISTS idx_orders_invoice_id ON orders(invoice_id);

-- Financial journal: immutable through normal app operations; no customer
-- identifiers, wallet credentials, or raw payment tokens in event payloads.
CREATE TABLE IF NOT EXISTS financial_events (
  event_id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  event_type TEXT NOT NULL,
  invoice_id TEXT,
  observed_at TEXT NOT NULL,
  data_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_financial_events_order ON financial_events(order_id,observed_at);
CREATE TRIGGER IF NOT EXISTS financial_events_no_update
BEFORE UPDATE ON financial_events BEGIN SELECT RAISE(ABORT,'Financial events are append-only'); END;
CREATE TRIGGER IF NOT EXISTS financial_events_no_delete
BEFORE DELETE ON financial_events BEGIN SELECT RAISE(ABORT,'Financial events are append-only'); END;
