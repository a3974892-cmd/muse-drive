CREATE TABLE sprite_sheets (
  id TEXT PRIMARY KEY,
  batch_slot INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  blob_key TEXT NOT NULL UNIQUE,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  format TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  cell_size INTEGER NOT NULL,
  columns INTEGER NOT NULL,
  rows INTEGER NOT NULL,
  item_count INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE sprite_items (
  sheet_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  x INTEGER NOT NULL,
  y INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  aspect_milli INTEGER NOT NULL,
  file_sha256 TEXT NOT NULL,
  thumb_sha256 TEXT NOT NULL,
  PRIMARY KEY (sheet_id, file_id)
);
--> statement-breakpoint
CREATE INDEX sprite_items_file_id_idx ON sprite_items (file_id);
