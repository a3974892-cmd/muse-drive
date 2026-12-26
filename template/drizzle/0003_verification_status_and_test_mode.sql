ALTER TABLE files ADD COLUMN verify_status TEXT NOT NULL DEFAULT 'unverified';
--> statement-breakpoint
ALTER TABLE files ADD COLUMN verify_error_code TEXT;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN verify_checked_at INTEGER;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN verified_at INTEGER;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN browser_status TEXT NOT NULL DEFAULT 'unchecked';
--> statement-breakpoint
ALTER TABLE files ADD COLUMN browser_error_code TEXT;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN browser_checked_at INTEGER;
--> statement-breakpoint
ALTER TABLE files ADD COLUMN browser_verified_at INTEGER;
--> statement-breakpoint
UPDATE files SET verify_status = 'verified' WHERE verified = 1;
--> statement-breakpoint
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
