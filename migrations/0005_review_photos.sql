-- One optional photo per review, as base64 text of a small JPEG (at most 300 KB).
CREATE TABLE review_photos (
  review_id TEXT PRIMARY KEY REFERENCES reviews(id),
  jpeg      TEXT NOT NULL
);
