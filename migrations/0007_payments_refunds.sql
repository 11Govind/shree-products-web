-- When the money arrived, and what was sent back. The order's own prices never change.
ALTER TABLE orders ADD COLUMN paid_at TEXT;
ALTER TABLE orders ADD COLUMN refunded_at TEXT;
ALTER TABLE orders ADD COLUMN refund_paise INTEGER CHECK (refund_paise > 0);
ALTER TABLE orders ADD COLUMN refund_reason TEXT;
ALTER TABLE orders ADD COLUMN refund_reference TEXT;

-- Orders from before this change: the times come from their history, and every refund was for the whole amount.
UPDATE orders SET paid_at = COALESCE(
    (SELECT MAX(at) FROM order_status_history WHERE order_id = orders.id AND from_status = 'pending' AND to_status = 'paid'), updated_at)
  WHERE status IN ('paid', 'processing', 'shipped', 'delivered', 'refunded');
UPDATE orders SET refund_paise = total_paise, refunded_at = COALESCE(
    (SELECT MAX(at) FROM order_status_history WHERE order_id = orders.id AND to_status = 'refunded'), updated_at)
  WHERE status = 'refunded';

-- Finds a UPI reference that was typed on two orders.
CREATE INDEX orders_payment_reference ON orders(payment_reference) WHERE payment_reference > '';

-- What the owner did with each review, and when.
CREATE TABLE review_changes (
  id        TEXT PRIMARY KEY,
  review_id TEXT NOT NULL REFERENCES reviews(id) ON DELETE CASCADE,
  change    TEXT NOT NULL,
  actor     TEXT NOT NULL,
  at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX review_changes_at ON review_changes(at);
