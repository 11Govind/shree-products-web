-- "Placed" and "confirmed by us" become separate steps. status stays 'pending'
-- until payment; confirmed_at says whether the owner has accepted the order.
ALTER TABLE orders ADD COLUMN confirmed_at TEXT;
UPDATE orders SET confirmed_at = updated_at WHERE status IN ('paid', 'processing', 'shipped', 'delivered', 'refunded');

-- Set when the owner removes a customer's name, phone and address.
ALTER TABLE orders ADD COLUMN details_removed_at TEXT;

-- Anonymous totals per day. No visitor, cookie or address is stored.
CREATE TABLE daily_counts (
  day   TEXT NOT NULL,
  event TEXT NOT NULL,
  hits  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
);

-- Text the owner fills in from the admin. Empty means "not shown as fact".
INSERT OR IGNORE INTO settings (key, value) VALUES
  ('delivery_time_text', ''),
  ('returns_policy_text', ''),
  ('grievance_name', ''),
  ('grievance_contact', '');
