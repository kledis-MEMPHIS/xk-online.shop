CREATE TABLE IF NOT EXISTS review_requests (
  request_id TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('pending', 'delivered')),
  created_at INTEGER NOT NULL
);
