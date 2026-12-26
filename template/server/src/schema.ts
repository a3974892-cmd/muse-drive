// Drizzle schema for 我的云盘.
//
// File bytes live in the Space's official private blob storage
// (ctx.blobs, never public); this table holds only metadata. The blob
// key is server-generated from the file id — user filenames are never
// used as storage paths.
//
// Verification state is split in two on purpose:
// - verifyStatus: server-side re-read of the saved original. The
//   platform BlobClient has no byte-read method (put/head/list/getUrl/
//   delete only) and getUrl returns a document-relative URL meant for
//   the browser, so on current runtimes this is "unsupported", never
//   faked as verified.
// - browserStatus: the owner's browser fetched the original through
//   the private URL, recomputed size + SHA-256, and the backend
//   compared them with the upload-time baseline recorded here.

import { integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const files = sqliteTable("files", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  // single: blobKey is the one private object. chunked: blobKey is the
  // server-generated prefix; the actual part objects are listed in the
  // chunks table under owner_id = this file's id (which equals the
  // upload task id it was committed from).
  blobKey: text("blob_key").notNull().unique(),
  storageKind: text("storage_kind", { enum: ["single", "chunked"] })
    .notNull()
    .default("single"),
  chunkSize: integer("chunk_size"),
  chunkCount: integer("chunk_count"),
  size: integer("size").notNull(),
  mimeType: text("mime_type").notNull(),
  sha256: text("sha256").notNull(),
  // Legacy boolean, kept in sync with verifyStatus === "verified".
  verified: integer("verified", { mode: "boolean" }).notNull().default(false),
  verifyStatus: text("verify_status", {
    enum: ["unverified", "verified", "read_failed", "unsupported", "mismatch"],
  })
    .notNull()
    .default("unverified"),
  verifyErrorCode: text("verify_error_code"),
  verifyCheckedAt: integer("verify_checked_at", { mode: "timestamp_ms" }),
  verifiedAt: integer("verified_at", { mode: "timestamp_ms" }),
  browserStatus: text("browser_status", {
    enum: ["unchecked", "matched", "mismatch", "read_failed"],
  })
    .notNull()
    .default("unchecked"),
  browserErrorCode: text("browser_error_code"),
  browserCheckedAt: integer("browser_checked_at", { mode: "timestamp_ms" }),
  browserVerifiedAt: integer("browser_verified_at", { mode: "timestamp_ms" }),
  // v6 formal file management (additive only; old rows default to
  // root folder, not favorited, not trashed). The legacy global
  // UNIQUE(name) index is intentionally kept — no table rebuild, no
  // index overwrite — so "keep both" uploads/renames get a suffixed
  // name instead of silently overwriting.
  folderId: text("folder_id"),
  favorite: integer("favorite", { mode: "boolean" }).notNull().default(false),
  // EXIF capture time read locally in the owner's browser at
  // upload (or supplemented when the owner views the original).
  // Only the timestamp is stored — never GPS or other EXIF.
  // Null falls back to upload time for sorting/grouping.
  capturedAt: integer("captured_at", { mode: "timestamp_ms" }),
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  // Set when trashed together with a folder subtree, so restoring
  // that folder restores exactly what it took down. Null for files
  // trashed individually.
  trashRootId: text("trash_root_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Incomplete chunked-upload tasks (v3 large-file test). A task row
// exists only while the upload is uncommitted; committing deletes the
// task row and creates the files row reusing the task id, so chunk
// ownership transfers without rewriting part objects. Cancelling
// deletes only this task's part objects and rows.
export const uploadTasks = sqliteTable("upload_tasks", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  mimeType: text("mime_type").notNull(),
  totalSize: integer("total_size").notNull(),
  sha256: text("sha256").notNull(),
  chunkSize: integer("chunk_size").notNull(),
  chunkCount: integer("chunk_count").notNull(),
  // Target logical folder chosen at task creation (null = root);
  // carried onto the file row at commit. Additive, nullable.
  folderId: text("folder_id"),
  // EXIF capture time carried from task creation to the file row
  // at commit, so chunked photo uploads keep it too.
  capturedAt: integer("captured_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Logical folders (v6). Pure metadata: moving/renaming/trashing a
// folder never touches blob objects. parent_id null = root.
export const folders = sqliteTable("folders", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  parentId: text("parent_id"),
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  trashRootId: text("trash_root_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One row per stored part of a chunked logical file. owner_id is the
// upload task id before commit and the file id after (same value).
// The manifest (idx, size, sha256) lives here; part bytes live in
// private blob storage under server-generated keys.
export const chunks = sqliteTable("chunks", {
  ownerId: text("owner_id").notNull(),
  idx: integer("idx").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  blobKey: text("blob_key").notNull().unique(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [primaryKey({ columns: [t.ownerId, t.idx] })]);

// Browser-generated 320px JPEG thumbnails for newly uploaded
// images (v7). Derived data only: generated on the owner's device
// from the local file (canvas re-encode, so no original EXIF),
// stored as its own private blob object under the same owner-only
// actions as the original, counted separately in usage, kept with
// the file through trash/restore, and deleted with it on purge.
// Files uploaded before v7 have no row here; their thumbnails are
// generated in the browser from the verified original on demand
// and kept only in a capped in-memory cache.
export const thumbnails = sqliteTable("thumbnails", {
  fileId: text("file_id").primaryKey(),
  blobKey: text("blob_key").notNull().unique(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Cloud thumbnail sprite sheets (v12, small-scope validation):
// the owner's browser composes up to 25 existing 320px thumbnails
// into one WebP/JPEG atlas (288px cells) and stores it as its own
// private blob object under the same owner-only actions as the
// originals. Derived data only — originals and per-photo
// thumbnails are never modified, and every tile keeps the
// individual-thumbnail fallback. Only batch_slot 0 (the first
// ~24 photos) is built in this validation round. A sheet is
// invalidated immediately (status stale, blob deleted, rows
// removed) when any member is trashed/purged or its thumbnail is
// replaced, so a sheet containing a photo the owner can no longer
// view is never issued again. A replacement sheet is confirmed
// first and only then replaces the previous active version.
export const spriteSheets = sqliteTable("sprite_sheets", {
  id: text("id").primaryKey(),
  batchSlot: integer("batch_slot").notNull().default(0),
  version: integer("version").notNull(),
  status: text("status", { enum: ["active", "stale"] })
    .notNull()
    .default("active"),
  blobKey: text("blob_key").notNull().unique(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  format: text("format", { enum: ["webp", "jpeg"] }).notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  cellSize: integer("cell_size").notNull(),
  columns: integer("columns").notNull(),
  rows: integer("rows").notNull(),
  itemCount: integer("item_count").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// One row per photo placed in a sprite sheet: cell coordinates of
// the aspect-preserved thumbnail inside the atlas, the original
// aspect ratio (×1000), and the content versions it was built
// from, so any later change is detectable before issuance.
export const spriteItems = sqliteTable("sprite_items", {
  sheetId: text("sheet_id").notNull(),
  fileId: text("file_id").notNull(),
  position: integer("position").notNull(),
  x: integer("x").notNull(),
  y: integer("y").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  aspectMilli: integer("aspect_milli").notNull(),
  fileSha256: text("file_sha256").notNull(),
  thumbSha256: text("thumb_sha256").notNull(),
}, (t) => [primaryKey({ columns: [t.sheetId, t.fileId] })]);

// Owner-only settings, e.g. the temporary upload-size test mode.
// The formal per-file limit stays in code as the fallback value;
// a test tier here only raises the effective limit while enabled.
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Custom photo albums (V6 formal upgrade). Pure logical links:
// one photo can join many albums, originals are never copied and
// album storage is never double-counted. Deleting an album or
// removing a photo only deletes link rows; trashing a photo hides
// it from albums (links stay, restore brings it back), and
// permanently deleting a photo cleans its links. cover_file_id is
// the owner's chosen cover; when it is missing/trashed/removed
// the first valid member by position is used instead.
export const albums = sqliteTable("albums", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  coverFileId: text("cover_file_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const albumItems = sqliteTable("album_items", {
  albumId: text("album_id").notNull(),
  fileId: text("file_id").notNull(),
  position: integer("position").notNull(),
  addedAt: integer("added_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [primaryKey({ columns: [t.albumId, t.fileId] })]);

// Backup restore tasks (additive; the previous code version ignores
// these tables, which is the rollback path). One row per isolated
// restore of a backup package, keyed by a client-derived idempotency
// key (hash of backup id + canonical manifest). The validated
// manifest JSON is kept so album links/covers can be rebuilt at
// finalize and an interrupted restore can be reconciled after
// reopening. Restore only ever creates new folders/albums/files
// recorded in restore_items; cleanup deletes exactly those objects.
export const restoreTasks = sqliteTable("restore_tasks", {
  id: text("id").primaryKey(),
  restoreKey: text("restore_key").notNull().unique(),
  backupId: text("backup_id").notNull(),
  manifestHash: text("manifest_hash").notNull(),
  manifestJson: text("manifest_json").notNull(),
  rootFolderId: text("root_folder_id").notNull(),
  rootName: text("root_name").notNull(),
  status: text("status", { enum: ["in_progress", "complete"] })
    .notNull()
    .default("in_progress"),
  totalFiles: integer("total_files").notNull(),
  totalBytes: integer("total_bytes").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
});

// One row per object a restore creates (folder/album/file), with the
// package-local id from the manifest and the freshly allocated real
// id reserved up front, so retrying an interrupted restore reuses
// the same objects instead of creating duplicates. For chunked
// files upload_task_id is the reserved chunked-upload task id (the
// committed file reuses it, matching the existing upload design).
export const restoreItems = sqliteTable("restore_items", {
  taskId: text("task_id").notNull(),
  pkgId: text("pkg_id").notNull(),
  kind: text("kind", { enum: ["folder", "album", "file"] }).notNull(),
  newId: text("new_id").notNull(),
  uploadTaskId: text("upload_task_id"),
  status: text("status", { enum: ["pending", "done"] })
    .notNull()
    .default("pending"),
  finalName: text("final_name").notNull(),
  size: integer("size").notNull().default(0),
  sha256: text("sha256"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (t) => [primaryKey({ columns: [t.taskId, t.pkgId] })]);
