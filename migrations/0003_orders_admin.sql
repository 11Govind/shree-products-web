-- Placing orders from the site and managing them in the admin.

-- Sent by the browser with each order so a double tap or retry never creates
-- a second order.
ALTER TABLE orders ADD COLUMN client_key TEXT;
CREATE UNIQUE INDEX orders_client_key ON orders(client_key);
CREATE INDEX orders_created ON orders(created_at);

-- Private note, only shown in the admin.
ALTER TABLE orders ADD COLUMN admin_note TEXT NOT NULL DEFAULT '';

-- Only a hash of the session token is stored.
CREATE TABLE admin_sessions (
  token_sha256 TEXT PRIMARY KEY,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at   INTEGER NOT NULL
);

-- Counts per hashed visitor address and time window. No raw IP is stored.
CREATE TABLE rate_limits (
  bucket     TEXT PRIMARY KEY,
  hits       INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
