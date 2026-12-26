ALTER TABLE files ADD COLUMN storage_kind TEXT NOT NULL DEFAULT 'single';
--> statement-breakpoint
ALTER TABLE files ADD COLUMN chunk_size INTEGER;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN chunk_count INTEGER;
--> statement-breakpoint
CREATE TABLE upload_tasks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  mime_type TEXT NOT NULL,
  total_size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  chunk_size INTEGER NOT NULL,
  chunk_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE chunks (
  owner_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  blob_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, idx)
);
