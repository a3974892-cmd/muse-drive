ALTER TABLE files ADD COLUMN captured_at INTEGER;
--> statement-breakpoint
ALTER TABLE upload_tasks ADD COLUMN captured_at INTEGER;
--> statement-breakpoint
CREATE TABLE albums (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  cover_file_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE album_items (
  album_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  added_at INTEGER NOT NULL,
  PRIMARY KEY (album_id, file_id)
);
--> statement-breakpoint
CREATE INDEX album_items_file_id_idx ON album_items (file_id);
--> statement-breakpoint
CREATE INDEX album_items_album_position_idx ON album_items (album_id, position);
--> statement-breakpoint
CREATE INDEX files_sha256_size_idx ON files (sha256, size);
