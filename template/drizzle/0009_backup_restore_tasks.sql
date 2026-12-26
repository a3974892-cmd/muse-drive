CREATE TABLE restore_tasks (
  id TEXT PRIMARY KEY,
  restore_key TEXT NOT NULL UNIQUE,
  backup_id TEXT NOT NULL,
  manifest_hash TEXT NOT NULL,
  manifest_json TEXT NOT NULL,
  root_folder_id TEXT NOT NULL,
  root_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  total_files INTEGER NOT NULL,
  total_bytes INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER
);
--> statement-breakpoint
CREATE TABLE restore_items (
  task_id TEXT NOT NULL,
  pkg_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  new_id TEXT NOT NULL,
  upload_task_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  final_name TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (task_id, pkg_id)
);
--> statement-breakpoint
CREATE INDEX restore_items_task_status_idx ON restore_items (task_id, status);
