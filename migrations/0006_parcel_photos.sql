-- One optional photo of a packed parcel. The token is the secret part of the
-- link sent to the customer; a new photo gets a new one.
CREATE TABLE parcel_photos (
  order_id   TEXT PRIMARY KEY REFERENCES orders(id),
  token      TEXT NOT NULL UNIQUE,
  jpeg       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
