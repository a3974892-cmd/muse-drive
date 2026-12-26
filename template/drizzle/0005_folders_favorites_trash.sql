ALTER TABLE files ADD COLUMN folder_id TEXT;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN favorite INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN deleted_at INTEGER;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN trash_root_id TEXT;
--> statement-breakpoint
ALTER TABLE upload_tasks ADD COLUMN folder_id TEXT;
--> statement-breakpoint
CREATE TABLE folders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  parent_id TEXT,
  deleted_at INTEGER,
  trash_root_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
