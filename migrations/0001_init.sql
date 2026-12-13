-- Initial schema for the Shree Products store (Cloudflare D1 / SQLite).
-- Money is whole paise (INTEGER). Times are ISO-8601 UTC text.
-- Orders keep a copy of the names and prices they were sold at.


CREATE TABLE products (
  id                TEXT PRIMARY KEY,
  slug              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  short_name        TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  description       TEXT NOT NULL DEFAULT '',
  ingredients       TEXT NOT NULL DEFAULT '',
  nothing_added     INTEGER NOT NULL DEFAULT 0 CHECK (nothing_added IN (0, 1)),
  how_to_enjoy      TEXT NOT NULL DEFAULT '',
  storage_note      TEXT NOT NULL DEFAULT '',
  status            TEXT NOT NULL DEFAULT 'hidden' CHECK (status IN ('active', 'coming_soon', 'hidden')),
  sort_order        INTEGER NOT NULL DEFAULT 0,
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE variants (
  id          TEXT PRIMARY KEY,
  product_id  TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku         TEXT NOT NULL UNIQUE,
  pack_label  TEXT NOT NULL,
  weight_g    INTEGER NOT NULL CHECK (weight_g > 0),
  price_paise INTEGER NOT NULL CHECK (price_paise > 0),
  active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1))
);
CREATE INDEX variants_product ON variants(product_id);

-- track_stock = 0 means "in stock while active" (how the current site works);
-- the owner can switch on counted stock per pack from the admin.
CREATE TABLE inventory (
  variant_id   TEXT PRIMARY KEY REFERENCES variants(id) ON DELETE CASCADE,
  track_stock  INTEGER NOT NULL DEFAULT 0 CHECK (track_stock IN (0, 1)),
  on_hand      INTEGER NOT NULL DEFAULT 0,
  reserved     INTEGER NOT NULL DEFAULT 0,
  low_stock_at INTEGER NOT NULL DEFAULT 0,
  CHECK (reserved >= 0 AND on_hand >= reserved)
);

CREATE TABLE inventory_movements (
  id         TEXT PRIMARY KEY,
  variant_id TEXT NOT NULL REFERENCES variants(id),
  change     INTEGER NOT NULL,
  reason     TEXT NOT NULL CHECK (reason IN ('restock', 'reserve', 'release', 'sale', 'adjust')),
  order_id   TEXT,
  actor      TEXT NOT NULL,
  at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX inventory_movements_variant ON inventory_movements(variant_id, at);

CREATE TABLE product_images (
  id         TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  r2_key     TEXT NOT NULL,
  alt_text   TEXT NOT NULL CHECK (length(alt_text) > 0),
  width      INTEGER,
  height     INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX product_images_product ON product_images(product_id, sort_order);

CREATE TABLE orders (
  id             TEXT PRIMARY KEY,
  code           TEXT NOT NULL UNIQUE,
  customer_name  TEXT NOT NULL,
  phone          TEXT NOT NULL,
  email          TEXT,
  address_line1  TEXT NOT NULL,
  address_line2  TEXT NOT NULL DEFAULT '',
  city           TEXT NOT NULL,
  state          TEXT NOT NULL,
  pincode        TEXT NOT NULL CHECK (length(pincode) = 6),
  subtotal_paise INTEGER NOT NULL CHECK (subtotal_paise >= 0),
  delivery_paise INTEGER NOT NULL CHECK (delivery_paise >= 0),
  total_paise    INTEGER NOT NULL CHECK (total_paise = subtotal_paise + delivery_paise),
  payment_mode   TEXT NOT NULL DEFAULT 'manual_upi' CHECK (payment_mode IN ('manual_upi', 'gateway', 'whatsapp')),
  status         TEXT NOT NULL DEFAULT 'pending'
                 CHECK (status IN ('pending', 'paid', 'processing', 'shipped', 'delivered', 'cancelled', 'refunded')),
  payment_reference TEXT,
  source_ref     TEXT,
  tracking_number TEXT,
  shipped_at     TEXT,
  delivered_at   TEXT,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX orders_phone ON orders(phone);
CREATE INDEX orders_status ON orders(status, created_at);

CREATE TABLE order_items (
  order_id         TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  variant_id       TEXT NOT NULL REFERENCES variants(id),
  product_name     TEXT NOT NULL,
  pack_label       TEXT NOT NULL,
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise > 0),
  quantity         INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  PRIMARY KEY (order_id, variant_id)
);

-- Used only once a payment gateway is added (scenario B). Kept now so the
-- schema does not have to change shape later.
CREATE TABLE payments (
  id                 TEXT PRIMARY KEY,
  order_id           TEXT NOT NULL REFERENCES orders(id),
  gateway            TEXT NOT NULL,
  gateway_order_id   TEXT UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  amount_paise       INTEGER NOT NULL CHECK (amount_paise > 0),
  status             TEXT NOT NULL,
  method             TEXT,
  updated_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX payments_order ON payments(order_id);

CREATE TABLE payment_events (
  event_id       TEXT PRIMARY KEY,
  order_id       TEXT,
  type           TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  received_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  processed_at   TEXT
);

CREATE TABLE order_status_history (
  id          TEXT PRIMARY KEY,
  order_id    TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  note        TEXT NOT NULL DEFAULT '',
  actor       TEXT NOT NULL,
  at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX order_status_history_order ON order_status_history(order_id, at);

CREATE TABLE reviews (
  id           TEXT PRIMARY KEY,
  order_id     TEXT NOT NULL REFERENCES orders(id),
  product_id   TEXT NOT NULL REFERENCES products(id),
  rating       INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body         TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 2000),
  first_name   TEXT NOT NULL CHECK (length(first_name) BETWEEN 1 AND 40),
  photo_r2_key TEXT,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  admin_reply  TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  moderated_at TEXT,
  UNIQUE (order_id, product_id)
);
CREATE INDEX reviews_product_status ON reviews(product_id, status, created_at);

CREATE TABLE review_tokens (
  token_sha256 TEXT PRIMARY KEY,
  order_id     TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  expires_at   TEXT NOT NULL,
  used_at      TEXT
);

CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
