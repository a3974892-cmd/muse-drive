// Actions for 我的云盘 — a private, owner-only cloud drive.
//
// Storage route (measured, not assumed): the Space backend has no
// official interface to the cloud computer's disk — PortableCtx offers
// only ctx.db, ctx.blobs and the verified ctx.viewer. Reaching
// ~/workspace/... through node:fs would bypass platform isolation, so
// originals live in the Space's official private blob storage
// (ctx.blobs, public: false) and metadata in ctx.db. The UI labels this
// "Space 独立存储，配额未知" and never counts the VM disk capacity.
//
// v5 (2026-12-26): the owner reported the 32 MiB file reopened with
// parts 1-3 server-confirmed, resumed sending only parts 4-8 with no
// retries, and matched the browser per-part re-read/merge check.
// Review of the preset pause-after-part-4 versus 3 confirmed parts:
// the old auto-pause branch only ran after uploadChunk returned with
// part 4 server-confirmed, so that run never reached it; the page was
// closed/interrupted before part 4 was confirmed, or the option was
// not armed. The old version recorded no exit reason, so manual close
// versus system reclaim cannot be distinguished retrospectively and
// this is not treated as a fault. The client now records auto pause,
// manual pause and page-close/hide separately, with server-confirmed
// parts as the only progress truth. This version adds the 64 MiB
// owner test tier (16 parts) and a 100 MiB tier (25 parts) that stays
// locked until the owner manually confirms the 64 MiB file was
// reopened, downloaded and locally compared, then unlocks it; the
// tier is never auto-enabled, no file is auto-uploaded or deleted,
// and the formal limit is unchanged. Storage quota remains unknown:
// a capacity/permission blob failure stops the run at the first failed
// part and keeps the task.
//
// Capability check for v3 large-file test (2026-12-26, from the SDK
// types shipped with this artifact): BlobClient exposes exactly
// put / getUrl / delete / head / list. There is NO owner-authenticated
// private binary direct upload, NO native multipart/resumable upload,
// and NO server-side byte read. No documented limits were found for
// action request body (unpublished Space), single blob object, object
// count, or total storage — all unknown; the published-version 12 MiB
// action-body figure is not assumed to apply here. Empirically the
// owner uploaded 5 and 8 MiB whole-file Base64 actions successfully,
// while a 16 MiB whole-file Base64 action failed three times with a
// generic TRANSPORT_ERROR (no HTTP status evidence, so no 413 claim).
// Therefore v3 uses application-layer chunking over the official
// action + private blob APIs: a >8 MiB, ≤16 MiB test file is split
// into 4 MiB parts, sent serially (only the current part is
// Base64-encoded), each part stored as its own private blob object,
// with the manifest/status in ctx.db. Nothing here bypasses a quota:
// no public links, no third-party relay, no undocumented endpoints.
// The ≤8 MiB whole-package path from v2 is preserved unchanged as the
// fallback; chunking only activates in the 16 MiB test tier.
//
// Original re-verification, honestly split:
// - The platform BlobClient exposes put/head/list/getUrl/delete only —
//   there is NO server-side byte-read method. getUrl returns a
//   document-relative URL ("./blobs/<token>") meant for the browser;
//   a backend fetch() of it throws "URL is invalid". That is exactly
//   why uploads used to land as 未从原件复核: the upload-time re-read
//   was attempted, failed at the fetch stage, and the error was
//   swallowed into verified=false. It never meant the file was damaged.
// - So server verification reports "unsupported"
//   (PLATFORM_NO_SERVER_BLOB_READ) instead of faking a pass, and the
//   real byte check runs as 浏览器下载校验: the owner's browser fetches
//   the original through the private URL (each read is authenticated
//   by the Muse ingress locally; if this Space were ever published,
//   the private URL becomes a short-lived HMAC bearer token), the
//   browser recomputes size + SHA-256 over the full bytes, and the
//   backend compares them with the upload-time baseline. For chunked
//   files the browser reads each part in order, verifies each part,
//   merges the raw bytes (never Base64 text), and verifies the whole.
//   A head()-derived guard over every part ensures a result is never
//   written against a changed object. Mismatches alert and never
//   auto-overwrite or auto-delete the original or its baseline.
// - Chunk receive-time checks (actual byte count + part SHA-256
//   computed by the backend on the received bytes) are reported
//   separately from the post-storage browser re-read.
//
// Access control: every action first checks the server-verified
// ctx.viewer.isOwner. Blob URLs are issued only after that check, on
// demand, with the shortest practical TTL (locally the URL is a
// relative path behind ingress auth and the TTL is ignored by the
// runtime; published, it is an HMAC bearer token expiring in
// BLOB_URL_TTL_SECONDS). URLs, tokens and blob keys are never logged,
// stored in the DB, or shown as UI text. Error messages are sanitized
// (platform errors can embed the blob key) and carry a stage + code.
//
// v6 formal file-manager upgrade (2026-12-26): logical folders,
// favorites, trash/restore/purge, rename/move, batch operations —
// metadata only, storage layer untouched. The owner confirmed
// "reopened from sidebar, downloaded the 100 MiB file locally and
// byte-compared it identical", so the formal app limit is now
// 100 MiB (104,857,600 bytes, boundary included), test mode is
// closed and the tier selector removed. The legacy global
// UNIQUE(files.name) index is kept (no table rebuild / index
// overwrite): duplicate names are never silently overwritten —
// "keep both" stores a suffixed name. Migration 0005 is additive
// (folders table + nullable/defaulted columns), so the previous
// code version still runs against the new schema (rollback path).
//
// Upload limits: FORMAL_MAX_BYTES (100 MiB, boundary included) is
// this app's own limit, not a platform limit; test mode is retired.
// The backend independently checks the actual decoded byte count on
// every upload/chunk. Whole-package Base64 actions are hard-capped
// at 8 MiB (the verified path); larger files use chunking.
// Transport is base64 inside the
// action JSON body (~4/3 overhead): no official binary/direct-upload
// channel exists for actions, and no chat-attachment limit is treated
// as a Space limit.
//
// v7 photo thumbnails + viewer (2026-12-26): originals, indexes,
// chunk manifests and the verified 100 MiB transfer path are
// untouched. Thumbnails are generated in the owner's browser from
// the authenticated private read path (single object fetched and
// size/SHA-256/content-sniff checked; chunked parts verified and
// merged in order first), rendered via Blob + temporary Object URL,
// and kept in a capped in-memory cache. New image uploads also save
// a browser-generated 320px JPEG thumbnail (canvas re-encode, no
// original EXIF) as a separate private object under the same
// owner-only actions, counted separately, following the file
// through trash/restore and deleted on purge. SVG/HTML/disguised
// content is never issued or rendered as an image: the server only
// classifies known raster types and the browser sniffs actual bytes
// before decoding. No third-party image service, no public link.
//
// v8 category navigation （文件/照片/文档/最近/收藏/回收站）: categories
// are a pure filter over the same file index — nothing is copied,
// moved, re-uploaded or double-counted in usage. Classification
// trusts a specific recorded MIME type first (case-insensitive,
// parameters stripped); only generic/missing MIME types (old
// records, application/octet-stream) fall back to the filename
// extension, so a PDF named .png is never a photo and a PNG named
// .txt is never a document. SVG/HTML are never photos. The
// listCategoryFiles action checks ownership, filters the whole
// active index by category + search on the server, sorts, and only
// then paginates — the client never filters just the current page.
//
// v12 cloud thumbnail sprite sheet, small-scope validation
// (2026-12-26): the owner's third reopen test proved this client
// resets IndexedDB/localStorage on Space close (startup cache 0,
// probes absent), so cross-session on-device caching is paused and
// the session memory cache stays. Instead, the owner's browser
// composes ONE batch (newest ~24 photos with stored thumbnails,
// 288px cells, WebP preferred, JPEG fallback) into a single atlas
// stored as a private blob object under the same owner-only
// actions; the DB records sheet version, per-file coordinates,
// aspect ratio and content versions. The album reads the atlas in
// one private request and crops tiles from the decoded bitmap in
// memory; any failure falls back to the existing per-photo
// thumbnail path, and originals/thumbnails are never modified.
// Trashing, purging or replacing a member's thumbnail invalidates
// the sheet immediately (stale + blob deleted) so it is never
// issued again; a rebuilt sheet is confirmed before it replaces
// the previous version. Platform check: BlobClient exposes only
// put/head/list/getUrl/delete and BlobUrlOptions only
// expiresInSeconds/public — there is no official private HTTP
// cache control, conditional-request or stable-URL option, and
// each issuance is a fresh short-lived URL, so browser HTTP
// caching cannot be relied on for private thumbnails; the atlas
// is the batch-read route within official capabilities. Atlas
// storage is counted separately in listFiles.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

const MIB = 1024 * 1024;
// This app's own single-file limit (not a platform limit): 100 MiB,
// boundary included. The owner confirmed on 2026-12-26 that the
// 100 MiB file was reopened from the sidebar, downloaded locally and
// byte-compared identical, so the former test tiers are retired.
const FORMAL_MAX_BYTES = 100 * MIB; // 104,857,600 bytes
const WHOLE_PACKAGE_MAX_BYTES = 8 * MIB;
const CHUNK_SIZE_BYTES = 4 * MIB;
const CHUNKED_MAX_BYTES = FORMAL_MAX_BYTES; // 25 parts at the limit
const ABS_MAX_BYTES = 100 * MIB;
const MAX_BASE64_CHARS = Math.ceil(WHOLE_PACKAGE_MAX_BYTES / 3) * 4;
const MAX_CHUNK_BASE64_CHARS = Math.ceil(CHUNK_SIZE_BYTES / 3) * 4;
const BLOB_URL_TTL_SECONDS = 60;
const FORBIDDEN = "无权访问：此云盘仅限所有者本人使用。";

type FileRow = typeof schema.files.$inferSelect;
type TaskRow = typeof schema.uploadTasks.$inferSelect;
type ChunkRow = typeof schema.chunks.$inferSelect;
type FolderRow = typeof schema.folders.$inferSelect;
type SpriteSheetRow = typeof schema.spriteSheets.$inferSelect;
type SpriteItemRow = typeof schema.spriteItems.$inferSelect;
type AlbumRow = typeof schema.albums.$inferSelect;
type VerifyStatus = FileRow["verifyStatus"];
type Stage = "backend" | "blob";

const fileInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  size: z.number(),
  mimeType: z.string(),
  sha256: z.string(),
  storageKind: z.enum(["single", "chunked"]),
  chunkCount: z.number().nullable(),
  verified: z.boolean(),
  verifyStatus: z.enum(["unverified", "verified", "read_failed", "unsupported", "mismatch"]),
  verifyErrorCode: z.string().nullable(),
  verifyCheckedAt: z.string().nullable(),
  verifiedAt: z.string().nullable(),
  browserStatus: z.enum(["unchecked", "matched", "mismatch", "read_failed"]),
  browserErrorCode: z.string().nullable(),
  browserCheckedAt: z.string().nullable(),
  browserVerifiedAt: z.string().nullable(),
  folderId: z.string().nullable(),
  favorite: z.boolean(),
  capturedAt: z.string().nullable(),
  category: z.enum(["photo", "document", "other"]),
  hasThumbnail: z.boolean(),
  thumbnailSize: z.number().nullable(),
  thumbnailWidth: z.number().nullable(),
  thumbnailHeight: z.number().nullable(),
  deletedAt: z.string().nullable(),
  trashRootId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type FileInfo = z.infer<typeof fileInfoSchema>;

type ThumbnailRow = typeof schema.thumbnails.$inferSelect;

function toFileInfo(row: FileRow, thumbnail?: ThumbnailRow | null): FileInfo {
  return {
    id: row.id,
    name: row.name,
    size: row.size,
    mimeType: row.mimeType,
    sha256: row.sha256,
    storageKind: row.storageKind,
    chunkCount: row.chunkCount,
    verified: row.verified,
    verifyStatus: row.verifyStatus,
    verifyErrorCode: row.verifyErrorCode,
    verifyCheckedAt: row.verifyCheckedAt?.toISOString() ?? null,
    verifiedAt: row.verifiedAt?.toISOString() ?? null,
    browserStatus: row.browserStatus,
    browserErrorCode: row.browserErrorCode,
    browserCheckedAt: row.browserCheckedAt?.toISOString() ?? null,
    browserVerifiedAt: row.browserVerifiedAt?.toISOString() ?? null,
    folderId: row.folderId,
    favorite: row.favorite,
    capturedAt: row.capturedAt?.toISOString() ?? null,
    category: fileCategory(row),
    hasThumbnail: thumbnail != null,
    thumbnailSize: thumbnail?.size ?? null,
    thumbnailWidth: thumbnail?.width ?? null,
    thumbnailHeight: thumbnail?.height ?? null,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    trashRootId: row.trashRootId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const folderInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  parentId: z.string().nullable(),
  deletedAt: z.string().nullable(),
  trashRootId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type FolderInfo = z.infer<typeof folderInfoSchema>;

function toFolderInfo(row: FolderRow): FolderInfo {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parentId,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    trashRootId: row.trashRootId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const receivedChunkSchema = z.object({
  idx: z.number(),
  size: z.number(),
  sha256: z.string(),
});

const taskInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  mimeType: z.string(),
  totalSize: z.number(),
  sha256: z.string(),
  chunkSize: z.number(),
  chunkCount: z.number(),
  received: z.array(receivedChunkSchema),
  receivedBytes: z.number(),
  folderId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

type TaskInfo = z.infer<typeof taskInfoSchema>;

function toTaskInfo(row: TaskRow, chunkRows: ChunkRow[]): TaskInfo {
  const received = chunkRows
    .slice()
    .sort((a, b) => a.idx - b.idx)
    .map((chunk) => ({ idx: chunk.idx, size: chunk.size, sha256: chunk.sha256 }));
  return {
    id: row.id,
    name: row.name,
    mimeType: row.mimeType,
    totalSize: row.totalSize,
    sha256: row.sha256,
    chunkSize: row.chunkSize,
    chunkCount: row.chunkCount,
    received,
    receivedBytes: received.reduce((sum, chunk) => sum + chunk.size, 0),
    folderId: row.folderId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

const partSchema = z.object({
  idx: z.number(),
  url: z.string(),
  size: z.number(),
  sha256: z.string(),
});

type Part = z.infer<typeof partSchema>;

function isOwner(ctx: Ctx): boolean {
  return ctx.viewer?.isOwner === true;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function base64ToBytes(dataBase64: string): Uint8Array | null {
  if (dataBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(dataBase64)) {
    return null;
  }
  const binary = atob(dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function validFileName(name: string): boolean {
  return (
    name !== "." &&
    name !== ".." &&
    !/[/\\\u0000-\u001f\u007f]/.test(name) &&
    new TextEncoder().encode(name).length <= 255
  );
}

async function getFileRow(ctx: Ctx, id: string): Promise<FileRow | null> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.files)
    .where(eq(schema.files.id, id))
    .limit(1);
  return row ?? null;
}

async function getTaskRow(ctx: Ctx, id: string): Promise<TaskRow | null> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.uploadTasks)
    .where(eq(schema.uploadTasks.id, id))
    .limit(1);
  return row ?? null;
}

async function getChunkRows(ctx: Ctx, ownerId: string): Promise<ChunkRow[]> {
  return ctx
    .db<typeof schema>()
    .select()
    .from(schema.chunks)
    .where(eq(schema.chunks.ownerId, ownerId))
    .orderBy(asc(schema.chunks.idx));
}

async function getFolderRow(ctx: Ctx, id: string): Promise<FolderRow | null> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.folders)
    .where(eq(schema.folders.id, id))
    .limit(1);
  return row ?? null;
}

async function getThumbnailRow(ctx: Ctx, fileId: string): Promise<ThumbnailRow | null> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.thumbnails)
    .where(eq(schema.thumbnails.fileId, fileId))
    .limit(1);
  return row ?? null;
}

/* ---------- sprite sheet helpers (v12) ---------- */

// Atlas limits (v14: whole-album coverage): batches of at most
// 25 photos in numbered slots (slot 0 = newest batch, slot 1 =
// next, …), 240–320px cells, each atlas at most 2 MiB (a 5×5
// sheet of 288px cells is 1440×1440; WebP lands far below).
// The client auto-builds batches for uncovered photos in the
// background and preloads every atlas after the first screen,
// so a ~38-photo album opens with 2 image requests total
// instead of one atlas plus ~14 individual thumbnails.
const SPRITE_MAX_SLOT = 63;
const SPRITE_MAX_ITEMS = 25;
const SPRITE_MAX_BYTES = 2 * MIB;

async function activeSpriteSheet(
  ctx: Ctx,
  batchSlot = 0,
): Promise<SpriteSheetRow | null> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.spriteSheets)
    .where(
      and(
        eq(schema.spriteSheets.batchSlot, batchSlot),
        eq(schema.spriteSheets.status, "active"),
      ),
    )
    .orderBy(desc(schema.spriteSheets.version))
    .limit(1);
  return row ?? null;
}

// Every active sheet, one per batch slot (highest version wins),
// ordered by slot so slot 0 (newest photos) issues first.
async function activeSpriteSheets(ctx: Ctx): Promise<SpriteSheetRow[]> {
  const rows = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.spriteSheets)
    .where(eq(schema.spriteSheets.status, "active"))
    .orderBy(
      asc(schema.spriteSheets.batchSlot),
      desc(schema.spriteSheets.version),
    )
    .limit(100);
  const bySlot = new Map<number, SpriteSheetRow>();
  for (const row of rows) {
    if (!bySlot.has(row.batchSlot)) bySlot.set(row.batchSlot, row);
  }
  return [...bySlot.values()].sort((a, b) => a.batchSlot - b.batchSlot);
}

async function spriteItemRows(
  ctx: Ctx,
  sheetId: string,
): Promise<SpriteItemRow[]> {
  return ctx
    .db<typeof schema>()
    .select()
    .from(schema.spriteItems)
    .where(eq(schema.spriteItems.sheetId, sheetId))
    .orderBy(asc(schema.spriteItems.position));
}

// Retire one sheet: mark stale first so no new URL is ever issued
// for it, then delete the private object (which also kills any
// already-issued short-lived URL) and its rows. If the object
// delete fails, the stale row stays for a later retry and its
// bytes keep counting in usage — never silently dropped.
async function retireSpriteSheet(
  ctx: Ctx,
  sheet: SpriteSheetRow,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  if (sheet.status !== "stale") {
    await db
      .update(schema.spriteSheets)
      .set({ status: "stale", updatedAt: new Date() })
      .where(eq(schema.spriteSheets.id, sheet.id));
  }
  const head = await ctx.blobs.head(sheet.blobKey).catch(() => null);
  if (head) {
    try {
      await ctx.blobs.delete(sheet.blobKey);
    } catch {
      return false;
    }
  }
  await db
    .delete(schema.spriteItems)
    .where(eq(schema.spriteItems.sheetId, sheet.id));
  await db
    .delete(schema.spriteSheets)
    .where(eq(schema.spriteSheets.id, sheet.id));
  return true;
}

// Immediately invalidate every sheet containing any of these
// files (trash / purge / thumbnail replacement). Called before
// the triggering mutation completes its response, so the next
// issuance can never include a photo that left the active set.
async function invalidateSpriteSheetsForFiles(
  ctx: Ctx,
  fileIds: string[],
): Promise<number> {
  if (fileIds.length === 0) return 0;
  const db = ctx.db<typeof schema>();
  const items = await db
    .select({ sheetId: schema.spriteItems.sheetId })
    .from(schema.spriteItems)
    .where(inArray(schema.spriteItems.fileId, fileIds));
  const sheetIds = [...new Set(items.map((item) => item.sheetId))];
  let retired = 0;
  for (const sheetId of sheetIds) {
    const [sheet] = await db
      .select()
      .from(schema.spriteSheets)
      .where(eq(schema.spriteSheets.id, sheetId))
      .limit(1);
    if (sheet && (await retireSpriteSheet(ctx, sheet))) retired++;
  }
  return retired;
}

async function allFolderRows(ctx: Ctx): Promise<FolderRow[]> {
  return ctx.db<typeof schema>().select().from(schema.folders).limit(1000);
}

// Folder id plus every descendant folder id (metadata walk only).
function subtreeFolderIds(folders: FolderRow[], rootId: string): string[] {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    for (const folder of folders) {
      if (folder.parentId === ids[i] && !ids.includes(folder.id)) ids.push(folder.id);
    }
  }
  return ids;
}

function folderDepth(folders: FolderRow[], folderId: string | null): number {
  let depth = 0;
  let current = folderId;
  while (current && depth < 50) {
    depth++;
    current = folders.find((folder) => folder.id === current)?.parentId ?? null;
  }
  return depth;
}

// "name.ext" -> "name (1).ext", "name (2).ext", ... against a taken
// set. Used for keep-both duplicates; never overwrites.
function suffixedName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  for (let n = 1; n < 10000; n++) {
    const candidate = `${base} (${n})${ext}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base} (${Date.now()})${ext}`;
}

async function takenFileNames(ctx: Ctx, exceptId?: string): Promise<Set<string>> {
  const rows = await ctx
    .db<typeof schema>()
    .select({ id: schema.files.id, name: schema.files.name })
    .from(schema.files)
    .limit(2000);
  const taskRows = await ctx
    .db<typeof schema>()
    .select({ name: schema.uploadTasks.name })
    .from(schema.uploadTasks)
    .limit(200);
  const taken = new Set<string>();
  for (const row of rows) if (row.id !== exceptId) taken.add(row.name);
  for (const row of taskRows) taken.add(row.name);
  return taken;
}

// Permanently delete one file's stored objects + manifest + row.
// Callers must have verified owner, trash state and no other
// references. Returns an error string or null on success.
async function purgeFileRecord(ctx: Ctx, row: FileRow): Promise<string | null> {
  const task = await getTaskRow(ctx, row.id);
  if (task) return `「${row.name}」仍有未完成分片任务引用，未永久删除。`;
  // A sprite sheet containing this photo is invalidated before
  // anything is deleted; even if the purge then fails, the atlas
  // is derived data and can be rebuilt, while issuing a sheet
  // with a purged photo must never happen.
  await invalidateSpriteSheetsForFiles(ctx, [row.id]);
  if (row.storageKind === "chunked") {
    const chunkRows = await getChunkRows(ctx, row.id);
    for (const chunk of chunkRows) {
      const head = await ctx.blobs.head(chunk.blobKey).catch(() => null);
      if (head) {
        try {
          await ctx.blobs.delete(chunk.blobKey);
        } catch {
          return `删除第 ${chunk.idx + 1} 片原件失败，「${row.name}」仍保留，未产生假删除记录。`;
        }
      }
    }
    await ctx.db<typeof schema>().delete(schema.chunks).where(eq(schema.chunks.ownerId, row.id));
  } else {
    const head = await ctx.blobs.head(row.blobKey).catch(() => null);
    if (head) {
      try {
        await ctx.blobs.delete(row.blobKey);
      } catch {
        return `删除原件失败，「${row.name}」仍保留，未产生假删除记录。`;
      }
    }
  }
  // The derived thumbnail follows the original's cleanup rule: its
  // private object and index row are deleted with the file, and a
  // failure keeps the file rather than orphaning the thumbnail.
  const thumbnail = await getThumbnailRow(ctx, row.id);
  if (thumbnail) {
    const head = await ctx.blobs.head(thumbnail.blobKey).catch(() => null);
    if (head) {
      try {
        await ctx.blobs.delete(thumbnail.blobKey);
      } catch {
        return `删除缩略图失败，「${row.name}」仍保留，未产生假删除记录。`;
      }
    }
    await ctx
      .db<typeof schema>()
      .delete(schema.thumbnails)
      .where(eq(schema.thumbnails.fileId, row.id));
  }
  // Album links are logical only; permanent deletion cleans them
  // (trash/restore never touches them, so restore re-links).
  await ctx
    .db<typeof schema>()
    .delete(schema.albumItems)
    .where(eq(schema.albumItems.fileId, row.id));
  await ctx.db<typeof schema>().delete(schema.files).where(eq(schema.files.id, row.id));
  return null;
}

// Classify a blob write failure without exposing the raw platform
// error (which can embed the blob key). Capacity/permission failures
// must stop the run; the client never retries a StageError from the
// backend, and the task is kept.
function classifyBlobPutError(error: unknown): { code: string; label: string } {
  const text = `${error instanceof Error ? error.name : ""} ${
    error instanceof Error ? error.message : String(error)
  }`.toLowerCase();
  if (/quota|capacity|storage full|insufficient|no space|too large|exceeds/.test(text)) {
    return { code: "BLOB_CAPACITY_LIMIT", label: "存储容量受限" };
  }
  if (/permission|forbidden|unauthor|access denied|not allowed/.test(text)) {
    return { code: "BLOB_PERMISSION_DENIED", label: "存储权限受限" };
  }
  return { code: "BLOB_PUT_FAILED", label: "blob 存储写入失败" };
}

function expectedChunkSize(
  task: Pick<TaskRow, "totalSize" | "chunkSize" | "chunkCount">,
  idx: number,
): number {
  if (idx < task.chunkCount - 1) return task.chunkSize;
  return task.totalSize - task.chunkSize * (task.chunkCount - 1);
}

// Opaque change-guard over every stored part (etag + updatedAt + size
// from head()). The browser echoes it back with its check result; the
// backend recomputes it from current heads and refuses to write a
// result against changed objects. Contains no key, URL or token.
async function guardForHeads(
  heads: { idx: number; etag: string; updatedAtMs: number; sizeBytes: number }[],
): Promise<string> {
  const canonical = heads
    .slice()
    .sort((a, b) => a.idx - b.idx)
    .map((head) => `${head.idx}:${head.etag}:${head.updatedAtMs}:${head.sizeBytes}`)
    .join("|");
  return sha256Hex(new TextEncoder().encode(canonical));
}

type PartsResult =
  | { ok: true; parts: Part[]; guard: string }
  | { ok: false; error: string; code: string; stage: Stage };

// Issue short-lived private URLs for every part of a file (one part
// for single-object files), after head()-checking each part's size
// against the manifest. Only server-recorded objects are ever used.
async function partsForFile(ctx: Ctx, row: FileRow): Promise<PartsResult> {
  if (row.storageKind === "single") {
    const head = await ctx.blobs.head(row.blobKey).catch(() => null);
    if (!head) {
      return {
        ok: false,
        error: `原件不存在（可能已被删除），「${row.name}」无法读取。`,
        code: "ORIGINAL_MISSING",
        stage: "blob",
      };
    }
    if (head.sizeBytes !== row.size) {
      return {
        ok: false,
        error: `校验不一致：存储中原件为 ${head.sizeBytes} 字节，基准为 ${row.size} 字节，已停止读取，未自动覆盖或清理。`,
        code: "SIZE_MISMATCH",
        stage: "blob",
      };
    }
    try {
      const url = await ctx.blobs.getUrl(row.blobKey, {
        expiresInSeconds: BLOB_URL_TTL_SECONDS,
      });
      const guard = await guardForHeads([
        { idx: 0, etag: head.etag, updatedAtMs: head.updatedAtMs, sizeBytes: head.sizeBytes },
      ]);
      return { ok: true, parts: [{ idx: 0, url, size: row.size, sha256: row.sha256 }], guard };
    } catch {
      return {
        ok: false,
        error: "签发私有读取链接失败（blob 存储）。",
        code: "GET_URL_FAILED",
        stage: "blob",
      };
    }
  }
  const chunkRows = await getChunkRows(ctx, row.id);
  if (chunkRows.length !== (row.chunkCount ?? 0)) {
    return {
      ok: false,
      error: `分片清单不完整：应有 ${row.chunkCount ?? 0} 片，清单中只有 ${chunkRows.length} 片，已停止读取，未自动清理。`,
      code: "CHUNK_MANIFEST_INCOMPLETE",
      stage: "backend",
    };
  }
  const parts: Part[] = [];
  const heads: { idx: number; etag: string; updatedAtMs: number; sizeBytes: number }[] = [];
  for (const chunk of chunkRows) {
    const head = await ctx.blobs.head(chunk.blobKey).catch(() => null);
    if (!head) {
      return {
        ok: false,
        error: `第 ${chunk.idx + 1} 片原件不存在（可能已被删除），「${row.name}」无法完整读取，未自动清理其余分片。`,
        code: "CHUNK_MISSING",
        stage: "blob",
      };
    }
    if (head.sizeBytes !== chunk.size) {
      return {
        ok: false,
        error: `校验不一致：第 ${chunk.idx + 1} 片存储中为 ${head.sizeBytes} 字节，清单基准为 ${chunk.size} 字节，已停止读取，未自动覆盖或清理。`,
        code: "CHUNK_SIZE_MISMATCH",
        stage: "blob",
      };
    }
    heads.push({
      idx: chunk.idx,
      etag: head.etag,
      updatedAtMs: head.updatedAtMs,
      sizeBytes: head.sizeBytes,
    });
    try {
      const url = await ctx.blobs.getUrl(chunk.blobKey, {
        expiresInSeconds: BLOB_URL_TTL_SECONDS,
      });
      parts.push({ idx: chunk.idx, url, size: chunk.size, sha256: chunk.sha256 });
    } catch {
      return {
        ok: false,
        error: `签发第 ${chunk.idx + 1} 片私有读取链接失败（blob 存储）。`,
        code: "GET_URL_FAILED",
        stage: "blob",
      };
    }
  }
  return { ok: true, parts, guard: await guardForHeads(heads) };
}

// Recompute the current guard for a file without issuing URLs; null
// when any part object is missing.
async function currentGuard(ctx: Ctx, row: FileRow): Promise<string | null> {
  if (row.storageKind === "single") {
    const head = await ctx.blobs.head(row.blobKey).catch(() => null);
    if (!head) return null;
    return guardForHeads([
      { idx: 0, etag: head.etag, updatedAtMs: head.updatedAtMs, sizeBytes: head.sizeBytes },
    ]);
  }
  const chunkRows = await getChunkRows(ctx, row.id);
  const heads: { idx: number; etag: string; updatedAtMs: number; sizeBytes: number }[] = [];
  for (const chunk of chunkRows) {
    const head = await ctx.blobs.head(chunk.blobKey).catch(() => null);
    if (!head) return null;
    heads.push({
      idx: chunk.idx,
      etag: head.etag,
      updatedAtMs: head.updatedAtMs,
      sizeBytes: head.sizeBytes,
    });
  }
  return guardForHeads(heads);
}

type ServerVerifyResult = {
  status: VerifyStatus;
  code: string | null;
  stage: Stage;
  message: string;
  canBrowserCheck: boolean;
};

// Attempt a genuine server-side re-read of the saved original through
// the official blob API. Only server-recorded objects are used; no
// external URL is ever accepted. On current runtimes getUrl returns a
// document-relative browser URL and there is no byte-read method, so
// this reports "unsupported" rather than pretending. For chunked
// files it additionally head()-checks every part against the
// manifest (sizes only — the backend still cannot read part bytes).
async function attemptServerVerify(ctx: Ctx, row: FileRow): Promise<ServerVerifyResult> {
  if (row.storageKind === "chunked") {
    const chunkRows = await getChunkRows(ctx, row.id);
    if (chunkRows.length !== (row.chunkCount ?? 0)) {
      return {
        status: "read_failed",
        code: "CHUNK_MANIFEST_INCOMPLETE",
        stage: "backend",
        message: `分片清单不完整：应有 ${row.chunkCount ?? 0} 片，清单中只有 ${chunkRows.length} 片。已保留全部记录，未自动清理。`,
        canBrowserCheck: false,
      };
    }
    const manifestBytes = chunkRows.reduce((sum, chunk) => sum + chunk.size, 0);
    if (manifestBytes !== row.size) {
      return {
        status: "mismatch",
        code: "SIZE_MISMATCH",
        stage: "backend",
        message: `校验不一致：分片清单总字节 ${manifestBytes} 与文件基准 ${row.size} 不符。已保留原件和基准，未自动覆盖或清理。`,
        canBrowserCheck: false,
      };
    }
    for (const chunk of chunkRows) {
      const head = await ctx.blobs.head(chunk.blobKey).catch(() => null);
      if (!head) {
        return {
          status: "read_failed",
          code: "CHUNK_MISSING",
          stage: "blob",
          message: `第 ${chunk.idx + 1} 片原件不存在（可能已被删除）。已保留其余分片和基准，未自动清理。`,
          canBrowserCheck: false,
        };
      }
      if (head.sizeBytes !== chunk.size) {
        return {
          status: "mismatch",
          code: "CHUNK_SIZE_MISMATCH",
          stage: "blob",
          message: `校验不一致：第 ${chunk.idx + 1} 片存储中为 ${head.sizeBytes} 字节，清单基准为 ${chunk.size} 字节。已保留原件和基准，未自动覆盖或清理。`,
          canBrowserCheck: false,
        };
      }
    }
    return {
      status: "unsupported",
      code: "PLATFORM_NO_SERVER_BLOB_READ",
      stage: "backend",
      message:
        "平台不支持服务端读取原件字节（blob 接口只有写入/元数据/签发浏览器链接，无读字节方法）；已核对每片存储字节数与清单一致，服务端保持未复核，请用浏览器下载校验逐片读回合并比对。",
      canBrowserCheck: true,
    };
  }
  let head: Awaited<ReturnType<Ctx["blobs"]["head"]>>;
  try {
    head = await ctx.blobs.head(row.blobKey);
  } catch {
    return {
      status: "read_failed",
      code: "HEAD_FAILED",
      stage: "blob",
      message: "读取原件元数据失败（blob 存储）。",
      canBrowserCheck: false,
    };
  }
  if (!head) {
    return {
      status: "read_failed",
      code: "ORIGINAL_MISSING",
      stage: "blob",
      message: "原件不存在（可能已被删除）。",
      canBrowserCheck: false,
    };
  }
  if (head.sizeBytes !== row.size) {
    return {
      status: "mismatch",
      code: "SIZE_MISMATCH",
      stage: "blob",
      message: `校验不一致：存储中原件为 ${head.sizeBytes} 字节，上传基准为 ${row.size} 字节。已保留原件和基准，未自动覆盖或清理。`,
      canBrowserCheck: false,
    };
  }
  let url: string;
  try {
    url = await ctx.blobs.getUrl(row.blobKey, { expiresInSeconds: BLOB_URL_TTL_SECONDS });
  } catch {
    return {
      status: "read_failed",
      code: "GET_URL_FAILED",
      stage: "blob",
      message: "签发私有读取链接失败（blob 存储）。",
      canBrowserCheck: false,
    };
  }
  if (!/^https?:\/\//i.test(url)) {
    return {
      status: "unsupported",
      code: "PLATFORM_NO_SERVER_BLOB_READ",
      stage: "backend",
      message:
        "平台不支持服务端读取原件字节（blob 接口只有写入/元数据/签发浏览器链接，无读字节方法）；服务端保持未复核，请用浏览器下载校验。",
      canBrowserCheck: true,
    };
  }
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    return {
      status: "read_failed",
      code: "REREAD_NETWORK",
      stage: "backend",
      message: "后端重读原件失败（网络错误）。",
      canBrowserCheck: true,
    };
  }
  if (!response.ok) {
    return {
      status: "read_failed",
      code: `REREAD_HTTP_${response.status}`,
      stage: "backend",
      message: `后端重读原件失败（HTTP ${response.status}）。`,
      canBrowserCheck: true,
    };
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const sha256 = await sha256Hex(bytes);
  if (bytes.length !== row.size || sha256 !== row.sha256) {
    return {
      status: "mismatch",
      code: bytes.length !== row.size ? "SIZE_MISMATCH" : "HASH_MISMATCH",
      stage: "backend",
      message:
        "校验不一致：重读原件的字节数或 SHA-256 与上传基准不符。已保留原件和基准，未自动覆盖或清理。",
      canBrowserCheck: false,
    };
  }
  return {
    status: "verified",
    code: null,
    stage: "backend",
    message: "已从原件复核：字节数与 SHA-256 均与上传基准一致。",
    canBrowserCheck: true,
  };
}

// Persist a server-verify attempt. A previously verified result is
// never downgraded by a weaker attempt (unsupported / read_failed);
// a real mismatch always overwrites and alerts.
async function persistServerVerify(
  ctx: Ctx,
  row: FileRow,
  result: ServerVerifyResult,
): Promise<FileRow> {
  const now = new Date();
  const keepVerified =
    row.verifyStatus === "verified" &&
    result.status !== "verified" &&
    result.status !== "mismatch";
  const next: FileRow = keepVerified
    ? { ...row, verifyCheckedAt: now }
    : {
        ...row,
        verifyStatus: result.status,
        verifyErrorCode: result.code,
        verifyCheckedAt: now,
        verified: result.status === "verified",
        verifiedAt: result.status === "verified" ? now : row.verifiedAt,
      };
  await ctx
    .db<typeof schema>()
    .update(schema.files)
    .set({
      verifyStatus: next.verifyStatus,
      verifyErrorCode: next.verifyErrorCode,
      verifyCheckedAt: next.verifyCheckedAt,
      verified: next.verified,
      verifiedAt: next.verifiedAt,
    })
    .where(eq(schema.files.id, row.id));
  return next;
}

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "log", "csv", "tsv", "json", "xml", "yaml", "yml",
  "ini", "cfg", "conf", "toml", "sh", "js", "ts", "tsx", "jsx", "py",
  "css", "sql", "text",
]);

// Only known raster photo types are ever classified as images.
// SVG (scriptable XML) and other image/* types are unsupported for
// preview and offered as downloads instead; the browser additionally
// sniffs the actual bytes before decoding, so a disguised file is
// rejected even if its declared type or name looks like a photo.
const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/pjpeg",
  "image/png",
  "image/x-png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
  "image/bmp",
  "image/x-ms-bmp",
  "image/tiff",
]);
const IMAGE_EXTENSIONS = new Set([
  "jpg", "jpeg", "jfif", "png", "webp", "gif", "avif", "heic", "heif",
  "bmp", "tif", "tiff",
]);

const DOCUMENT_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/rtf",
  "text/rtf",
  "application/vnd.oasis.opendocument.text",
  "application/vnd.oasis.opendocument.spreadsheet",
  "application/vnd.oasis.opendocument.presentation",
  "application/epub+zip",
  "application/json",
]);
const DOCUMENT_EXTENSIONS = new Set([
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "md",
  "markdown", "csv", "tsv", "rtf", "odt", "ods", "odp", "epub", "log",
  "text",
]);

// Recorded types that carry no information (old records may have an
// empty or generic type): only then does the filename extension
// decide the category. A specific recorded type always wins over
// the name, in both directions.
const GENERIC_MIME_TYPES = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
  "application/x-unknown",
  "application/unknown",
]);

function normalizedMime(mimeType: string): string {
  return (mimeType.split(";")[0] ?? "").trim().toLowerCase();
}

function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

type FileCategory = "photo" | "document" | "other";

function fileCategory(row: Pick<FileRow, "name" | "mimeType">): FileCategory {
  const mime = normalizedMime(row.mimeType);
  if (IMAGE_MIME_TYPES.has(mime)) return "photo";
  if (DOCUMENT_MIME_TYPES.has(mime) || mime.startsWith("text/")) {
    return "document";
  }
  if (!GENERIC_MIME_TYPES.has(mime)) return "other";
  const ext = fileExtension(row.name);
  if (IMAGE_EXTENSIONS.has(ext)) return "photo";
  if (DOCUMENT_EXTENSIONS.has(ext)) return "document";
  return "other";
}

const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "m4v", "mkv", "avi"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "m4a", "ogg", "oga", "flac", "aac"]);

type PreviewKind = "text" | "image" | "pdf" | "video" | "audio" | "unsupported";

// Local-only preview classification. HTML/SVG/scriptable content
// is never rendered (unsupported -> details + download); Office
// formats have no safe local renderer in this runtime either.
// Video/audio play only through the browser's own decoders over
// the authenticated private read; no external preview service.
function previewKind(row: FileRow): PreviewKind {
  const mime = normalizedMime(row.mimeType);
  const ext = fileExtension(row.name);
  const generic = GENERIC_MIME_TYPES.has(mime);
  if (mime === "application/pdf" || (generic && ext === "pdf")) return "pdf";
  if (fileCategory(row) === "photo") return "image";
  if (mime === "text/html" || mime === "image/svg+xml" || ext === "html" || ext === "htm" || ext === "svg") {
    return "unsupported";
  }
  if (mime.startsWith("video/") || (generic && VIDEO_EXTENSIONS.has(ext))) return "video";
  if (mime.startsWith("audio/") || (generic && AUDIO_EXTENSIONS.has(ext))) return "audio";
  if (mime.startsWith("text/") || mime === "application/json") return "text";
  if (generic && TEXT_EXTENSIONS.has(ext)) return "text";
  return "unsupported";
}

// Storage-center classification: photo/document keep the existing
// category rules; video/audio split out of "other" by specific
// MIME first, filename extension only for generic recorded types.
type StorageCategory = "photo" | "document" | "video" | "audio" | "other";
function storageCategory(row: Pick<FileRow, "name" | "mimeType">): StorageCategory {
  const category = fileCategory(row);
  if (category !== "other") return category;
  const mime = normalizedMime(row.mimeType);
  const ext = fileExtension(row.name);
  const generic = GENERIC_MIME_TYPES.has(mime);
  if (mime.startsWith("video/") || (generic && VIDEO_EXTENSIONS.has(ext))) return "video";
  if (mime.startsWith("audio/") || (generic && AUDIO_EXTENSIONS.has(ext))) return "audio";
  return "other";
}

// A stored SHA-256 is only trusted for duplicate detection when
// the server computed it (single-object uploads) or the browser
// re-read matched it (chunked). An unverified chunked baseline is
// client-declared, so it never proves two files identical.
function hasTrustedHash(row: FileRow): boolean {
  return (
    /^[0-9a-f]{64}$/.test(row.sha256) &&
    (row.storageKind === "single" ||
      row.browserStatus === "matched" ||
      row.verifyStatus === "verified")
  );
}

function parseCapturedAt(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const year = date.getFullYear();
  if (year < 1970 || year > 2100) return null;
  return date;
}

function folderPathOf(folders: FolderRow[], folderId: string | null): string {
  if (!folderId) return "全部文件";
  const parts: string[] = [];
  let cursor = folders.find((folder) => folder.id === folderId) ?? null;
  while (cursor) {
    parts.unshift(cursor.name);
    cursor = cursor.parentId
      ? folders.find((folder) => folder.id === cursor?.parentId) ?? null
      : null;
  }
  return parts.join(" / ") || "全部文件";
}

async function getAlbumRow(ctx: Ctx, id: string): Promise<AlbumRow | null> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.albums)
    .where(eq(schema.albums.id, id))
    .limit(1);
  return row ?? null;
}

const errorShape = {
  ok: z.literal(false),
  error: z.string(),
  code: z.string(),
  stage: z.enum(["backend", "blob"]),
};

const listResponse = z.union([
  z.object({
    ok: z.literal(true),
    files: z.array(fileInfoSchema),
    folders: z.array(folderInfoSchema),
    tasks: z.array(taskInfoSchema),
    totalBytes: z.number(),
    trashBytes: z.number(),
    pendingBytes: z.number(),
    thumbnailBytes: z.number(),
    thumbnailCount: z.number(),
    // Sprite-sheet atlas storage, counted separately like
    // thumbnails (active + not-yet-cleaned stale sheets).
    spriteBytes: z.number(),
    spriteCount: z.number(),
    spriteItemCount: z.number(),
    count: z.number(),
    photoCount: z.number(),
    documentCount: z.number(),
    trashCount: z.number(),
    formalMaxBytes: z.number(),
    effectiveMaxBytes: z.number(),
    wholePackageMaxBytes: z.number(),
    chunkSizeBytes: z.number(),
    chunkedMaxBytes: z.number(),
    // Opaque per-Space, per-owner scope for the opt-in on-device
    // thumbnail cache key (hash only; no identity is exposed).
    cacheScope: z.string(),
    // Which verified viewer path issued the scope (diagnostics
    // only; switching paths between opens changes the scope).
    cacheScopeSource: z.enum(["local", "cloudflare", "peer", "unknown"]),
    // Owner's saved on-device thumbnail-cache switch, or null when
    // never saved. Stored server-side because this client's
    // localStorage does not survive closing the Space; the switch
    // itself must not silently turn back off on reopen.
    thumbCacheEnabled: z.boolean().nullable(),
  }),
  z.object({ ...errorShape, forbidden: z.boolean() }),
]);

const categoryResponse = z.union([
  z.object({
    ok: z.literal(true),
    category: z.enum(["photo", "document", "file"]),
    files: z.array(fileInfoSchema),
    total: z.number(),
    offset: z.number(),
    limit: z.number(),
    hasMore: z.boolean(),
  }),
  z.object({ ...errorShape, forbidden: z.boolean() }),
]);

const uploadResponse = z.union([
  z.object({ ok: z.literal(true), file: fileInfoSchema, message: z.string() }),
  z.object(errorShape),
]);

const previewResponse = z.union([
  z.object({
    ok: z.literal(true),
    kind: z.enum(["text", "image", "pdf", "video", "audio", "unsupported"]),
    file: fileInfoSchema,
    url: z.string().nullable(),
    parts: z.array(partSchema).nullable(),
  }),
  z.object({ ...errorShape, file: fileInfoSchema.nullable() }),
]);

// v9 appearance preference （模板/模式/照片布局）: stored in this
// Space's own settings table under one key, owner-only like every
// other action, so the choice follows the owner across devices and
// stays isolated per Space. It never touches files or usage.
const APPEARANCE_SETTING_KEY = "appearance-v1";
const appearanceSchema = z.object({
  template: z.enum(["sky", "gallery", "mist", "pro"]),
  mode: z.enum(["light", "dark", "system"]),
  album: z.enum(["large", "small"]),
});
const appearanceResponse = z.union([
  z.object({
    ok: z.literal(true),
    appearance: appearanceSchema.nullable(),
  }),
  z.object({ ...errorShape, forbidden: z.boolean() }),
]);

// On-device thumbnail cache switch: same owner-only settings table
// as appearance, so reopening the Space restores the owner's choice
// even when the client's local storage was cleared. Only the
// boolean lives here; thumbnail bytes stay on the device.
const THUMB_CACHE_SETTING_KEY = "thumb-cache-enabled-v1";
const thumbCacheResponse = z.union([
  z.object({ ok: z.literal(true), enabled: z.boolean() }),
  z.object({ ...errorShape, forbidden: z.boolean() }),
]);

const thumbnailInfoSchema = z.object({
  url: z.string(),
  size: z.number(),
  sha256: z.string(),
  width: z.number(),
  height: z.number(),
});

const thumbnailResponse = z.union([
  z.object({
    ok: z.literal(true),
    thumbnail: thumbnailInfoSchema.nullable(),
  }),
  z.object(errorShape),
]);

const thumbnailFilesResponse = z.union([
  z.object({
    ok: z.literal(true),
    items: z.array(
      z.object({ id: z.string(), thumbnail: thumbnailInfoSchema.nullable() }),
    ),
  }),
  z.object(errorShape),
]);

const saveThumbnailResponse = z.union([
  z.object({
    ok: z.literal(true),
    thumbnailSize: z.number(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const spriteItemSchema = z.object({
  fileId: z.string(),
  position: z.number(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  aspect: z.number(),
  fileSha256: z.string(),
  thumbSha256: z.string(),
});

const spriteSheetInfoSchema = z.object({
  id: z.string(),
  batchSlot: z.number(),
  version: z.number(),
  format: z.enum(["webp", "jpeg"]),
  size: z.number(),
  sha256: z.string(),
  width: z.number(),
  height: z.number(),
  cellSize: z.number(),
  columns: z.number(),
  rows: z.number(),
  itemCount: z.number(),
  createdAt: z.string(),
  url: z.string(),
  items: z.array(spriteItemSchema),
});

const spriteAtlasResponse = z.union([
  z.object({
    ok: z.literal(true),
    // sheet = slot 0 (newest batch) for compatibility; sheets =
    // every active batch in slot order (whole-album coverage).
    sheet: spriteSheetInfoSchema.nullable(),
    sheets: z.array(spriteSheetInfoSchema),
    spriteBytes: z.number(),
    staleCount: z.number(),
  }),
  z.object({ ...errorShape, forbidden: z.boolean() }),
]);

const saveSpriteResponse = z.union([
  z.object({
    ok: z.literal(true),
    version: z.number(),
    size: z.number(),
    itemCount: z.number(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const downloadResponse = z.union([
  z.object({
    ok: z.literal(true),
    file: fileInfoSchema,
    parts: z.array(partSchema),
    guard: z.string(),
    sha256: z.string(),
    size: z.number(),
  }),
  z.object({ ...errorShape, file: fileInfoSchema.nullable() }),
]);

const browserCheckSchema = z.object({
  parts: z.array(partSchema),
  guard: z.string(),
});

const verifyResponse = z.union([
  z.object({
    ok: z.literal(true),
    file: fileInfoSchema,
    serverStatus: z.enum(["unverified", "verified", "read_failed", "unsupported", "mismatch"]),
    code: z.string().nullable(),
    stage: z.enum(["backend", "blob"]),
    message: z.string(),
    browserCheck: browserCheckSchema.nullable(),
  }),
  z.object({ ...errorShape, file: fileInfoSchema.nullable() }),
]);

const recordBrowserResponse = z.union([
  z.object({
    ok: z.literal(true),
    file: fileInfoSchema,
    matched: z.boolean(),
    message: z.string(),
  }),
  z.object({ ...errorShape, file: fileInfoSchema.nullable() }),
]);

const deleteResponse = z.union([
  z.object({ ok: z.literal(true), name: z.string() }),
  z.object(errorShape),
]);

const createTaskResponse = z.union([
  z.object({
    ok: z.literal(true),
    task: taskInfoSchema,
    resumed: z.boolean(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const getTaskResponse = z.union([
  z.object({ ok: z.literal(true), task: taskInfoSchema }),
  z.object(errorShape),
]);

const uploadChunkResponse = z.union([
  z.object({
    ok: z.literal(true),
    task: taskInfoSchema,
    idx: z.number(),
    alreadyReceived: z.boolean(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const commitTaskResponse = z.union([
  z.object({ ok: z.literal(true), file: fileInfoSchema, message: z.string() }),
  z.object(errorShape),
]);

const cancelTaskResponse = z.union([
  z.object({ ok: z.literal(true), name: z.string(), freedBytes: z.number() }),
  z.object(errorShape),
]);


const folderResponse = z.union([
  z.object({ ok: z.literal(true), folder: folderInfoSchema, message: z.string() }),
  z.object(errorShape),
]);

const batchResponse = z.union([
  z.object({ ok: z.literal(true), affected: z.number(), message: z.string() }),
  z.object(errorShape),
]);

const detailsResponse = z.union([
  z.object({
    ok: z.literal(true),
    file: fileInfoSchema,
    chunks: z.array(receivedChunkSchema),
  }),
  z.object(errorShape),
]);

/* ---------- V6 formal upgrade responses ---------- */

const locatedFileSchema = z.object({
  file: fileInfoSchema,
  folderPath: z.string(),
});

const duplicateCheckResponse = z.union([
  z.object({
    ok: z.literal(true),
    matches: z.array(locatedFileSchema),
  }),
  z.object(errorShape),
]);

const duplicateGroupsResponse = z.union([
  z.object({
    ok: z.literal(true),
    groups: z.array(
      z.object({
        sha256: z.string(),
        size: z.number(),
        files: z.array(locatedFileSchema),
      }),
    ),
    groupCount: z.number(),
    reclaimableBytes: z.number(),
  }),
  z.object(errorShape),
]);

const albumInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  coverFileId: z.string().nullable(),
  effectiveCoverFileId: z.string().nullable(),
  cover: fileInfoSchema.nullable(),
  photoCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const albumsResponse = z.union([
  z.object({ ok: z.literal(true), albums: z.array(albumInfoSchema) }),
  z.object(errorShape),
]);

const albumResponse = z.union([
  z.object({ ok: z.literal(true), album: albumInfoSchema, message: z.string() }),
  z.object(errorShape),
]);

const storageStatsResponse = z.union([
  z.object({
    ok: z.literal(true),
    totalCount: z.number(),
    totalBytes: z.number(),
    categories: z.array(
      z.object({
        key: z.enum(["photo", "document", "video", "audio", "other"]),
        count: z.number(),
        bytes: z.number(),
      }),
    ),
    trashCount: z.number(),
    trashBytes: z.number(),
    thumbnailCount: z.number(),
    thumbnailBytes: z.number(),
    spriteCount: z.number(),
    spriteBytes: z.number(),
    spriteItemCount: z.number(),
    pendingTaskCount: z.number(),
    pendingBytes: z.number(),
    duplicateGroupCount: z.number(),
    duplicateReclaimableBytes: z.number(),
    largest: z.array(locatedFileSchema),
  }),
  z.object(errorShape),
]);

const downloadManifestResponse = z.union([
  z.object({
    ok: z.literal(true),
    entries: z.array(
      z.object({ file: fileInfoSchema, path: z.string() }),
    ),
    totalBytes: z.number(),
    label: z.string(),
  }),
  z.object(errorShape),
]);

/* ---------- backup & restore (additive, owner-only) ---------- */

// Backup package v1: versioned manifest.json + originals stored by
// package-local id (files/f000001). The manifest carries relative
// folders, names, sizes, SHA-256, favorites, capture times and
// album members/covers — never tokens, private URLs, real storage
// keys or real record ids. Export reads originals through the
// existing authenticated per-file path in the owner's browser
// (the platform blob API has no server-side byte read and no quota
// query; both limits are surfaced in the UI, never papered over).
// Restore is isolated and idempotent: a restore task keyed by the
// package hash creates one new root folder, new subfolders/albums
// and new file ids reserved up front; existing records are never
// overwritten, deleted or re-linked, and cleanup deletes exactly
// the objects that restore created.
const BACKUP_MAX_FILES = 5000;
const BACKUP_MAX_FOLDERS = 1000;
const BACKUP_MAX_ALBUMS = 500;
const BACKUP_MAX_TOTAL_BYTES = 64 * 1024 * 1024 * 1024;
// First-round acceptance gate: whole-drive backup stays locked
// until a folder-scope backup has been isolated-restored to
// completion once (recorded server-side at finalize). A checkbox
// alone never unlocks it.
const BACKUP_ACCEPTANCE_SETTING_KEY = "backup-acceptance-v1";

async function backupAcceptanceDone(ctx: Ctx): Promise<boolean> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, BACKUP_ACCEPTANCE_SETTING_KEY))
    .limit(1);
  return row?.value === "1";
}

const backupFolderSchema = z.object({
  id: z.string().regex(/^d[0-9]{6}$/),
  name: z.string().min(1).max(255),
  parentId: z.string().regex(/^d[0-9]{6}$/).nullable(),
  path: z.string().min(1).max(1024),
});

const backupFileSchema = z.object({
  id: z.string().regex(/^f[0-9]{6}$/),
  entry: z.string().max(64),
  name: z.string().min(1).max(255),
  mimeType: z.string().min(1).max(255),
  size: z.number().int().min(0).max(FORMAL_MAX_BYTES),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  folderId: z.string().regex(/^d[0-9]{6}$/).nullable(),
  relativeDir: z.string().max(1024),
  favorite: z.boolean(),
  capturedAt: z.string().max(64).nullable(),
  createdAt: z.string().max(64),
  updatedAt: z.string().max(64),
  verification: z.enum(["original_baseline", "export_only"]),
  volume: z.number().int().min(1).max(100),
});

const backupAlbumSchema = z.object({
  id: z.string().regex(/^a[0-9]{6}$/),
  name: z.string().min(1).max(120),
  coverFileId: z.string().regex(/^f[0-9]{6}$/).nullable(),
  members: z
    .array(
      z.object({
        fileId: z.string().regex(/^f[0-9]{6}$/),
        position: z.number().int().min(0).max(100000),
      }),
    )
    .max(BACKUP_MAX_FILES),
  missingMemberCount: z.number().int().min(0).max(100000),
  coverMissing: z.boolean(),
});

const backupManifestSchema = z.object({
  format: z.literal("muse-drive-backup"),
  version: z.literal(1),
  backupId: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i),
  createdAt: z.string().max(64),
  scope: z.object({
    kind: z.enum(["folder", "all"]),
    label: z.string().max(255),
  }),
  volume: z.object({
    index: z.number().int().min(1).max(100),
    count: z.number().int().min(1).max(100),
  }),
  totals: z.object({
    files: z.number().int().min(0).max(BACKUP_MAX_FILES),
    folders: z.number().int().min(0).max(BACKUP_MAX_FOLDERS),
    albums: z.number().int().min(0).max(BACKUP_MAX_ALBUMS),
    bytes: z.number().int().min(0).max(BACKUP_MAX_TOTAL_BYTES),
  }),
  folders: z.array(backupFolderSchema).max(BACKUP_MAX_FOLDERS),
  files: z.array(backupFileSchema).max(BACKUP_MAX_FILES),
  albums: z.array(backupAlbumSchema).max(BACKUP_MAX_ALBUMS),
  exclusions: z.object({
    trashFiles: z.number().int().min(0).max(100000),
    pendingTasks: z.number().int().min(0).max(100000),
    thumbnails: z.number().int().min(0).max(100000),
    sprites: z.number().int().min(0).max(100000),
    excludedAlbums: z.number().int().min(0).max(100000),
  }),
  warnings: z.array(z.string().max(500)).max(50),
});

type BackupManifest = z.infer<typeof backupManifestSchema>;
type RestoreTaskRow = typeof schema.restoreTasks.$inferSelect;
type RestoreItemRow = typeof schema.restoreItems.$inferSelect;

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(",")}}`;
}

function validRelativeDir(dir: string): boolean {
  if (dir === "") return true;
  return dir
    .split("/")
    .every((segment) => validFileName(segment.normalize("NFC")));
}

function validManifestDate(value: string): boolean {
  return !Number.isNaN(new Date(value).getTime());
}

// Semantic validation of an untrusted manifest, mirroring the
// client precheck. Returns the first problem or null. The backend
// never trusts the client's precheck result.
function validateBackupManifest(manifest: BackupManifest): string | null {
  if (manifest.volume.index > manifest.volume.count) {
    return "manifest 分卷编号不合法。";
  }
  if (!validManifestDate(manifest.createdAt)) return "manifest 备份时间不合法。";
  const folderById = new Map<string, BackupManifest["folders"][number]>();
  for (const folder of manifest.folders) {
    if (folderById.has(folder.id)) return `目录包内 ID 重复：「${folder.id}」。`;
    if (!validFileName(folder.name.normalize("NFC"))) {
      return `目录名不合法：「${folder.name}」。`;
    }
    if (!validRelativeDir(folder.path) || folder.path === "") {
      return `目录「${folder.name}」的相对路径不合法。`;
    }
    folderById.set(folder.id, folder);
  }
  const siblingKeys = new Set<string>();
  for (const folder of manifest.folders) {
    if (folder.parentId !== null && !folderById.has(folder.parentId)) {
      return `目录「${folder.name}」引用了不存在的上级目录（越界引用）。`;
    }
    const siblingKey = `${folder.parentId ?? ""}\u0000${folder.name}`;
    if (siblingKeys.has(siblingKey)) {
      return `同级目录重名：「${folder.name}」，无法无歧义恢复。`;
    }
    siblingKeys.add(siblingKey);
    const chain: string[] = [folder.name];
    const seen = new Set<string>([folder.id]);
    let cursor =
      folder.parentId !== null ? folderById.get(folder.parentId) : undefined;
    while (cursor) {
      if (seen.has(cursor.id)) return `目录「${folder.name}」存在循环引用。`;
      seen.add(cursor.id);
      chain.unshift(cursor.name);
      cursor =
        cursor.parentId !== null ? folderById.get(cursor.parentId) : undefined;
    }
    if (seen.size > 20) return `目录「${folder.name}」层级超过 20 层。`;
    if (folder.path !== chain.join("/")) {
      return `目录「${folder.name}」的相对路径与目录结构不一致。`;
    }
  }
  const fileIds = new Set<string>();
  let totalBytes = 0;
  for (const file of manifest.files) {
    if (fileIds.has(file.id)) return `文件包内 ID 重复：「${file.id}」。`;
    fileIds.add(file.id);
    if (file.entry !== `files/${file.id}`) {
      return `文件「${file.name}」的包内条目路径不合法。`;
    }
    if (!validFileName(file.name.normalize("NFC"))) {
      return `文件名不合法：「${file.name}」。`;
    }
    if (/[\u0000-\u001f\u007f]/.test(file.mimeType)) {
      return `文件「${file.name}」的类型记录不合法。`;
    }
    totalBytes += file.size;
    if (file.folderId !== null && !folderById.has(file.folderId)) {
      return `文件「${file.name}」引用了不存在的目录（越界引用）。`;
    }
    const expectedDir =
      file.folderId !== null
        ? (folderById.get(file.folderId)?.path ?? "?")
        : "";
    if (!validRelativeDir(file.relativeDir) || file.relativeDir !== expectedDir) {
      return `文件「${file.name}」的相对目录与目录结构不一致。`;
    }
    if (file.capturedAt !== null && !parseCapturedAt(file.capturedAt)) {
      return `文件「${file.name}」的拍摄时间不合法。`;
    }
    if (!validManifestDate(file.createdAt) || !validManifestDate(file.updatedAt)) {
      return `文件「${file.name}」的时间记录不合法。`;
    }
    if (file.volume > manifest.volume.count) {
      return `文件「${file.name}」的分卷编号不合法。`;
    }
  }
  if (totalBytes > BACKUP_MAX_TOTAL_BYTES) return "备份总大小超过上限 64 GiB。";
  const albumIds = new Set<string>();
  for (const album of manifest.albums) {
    if (albumIds.has(album.id)) return `相册包内 ID 重复：「${album.id}」。`;
    albumIds.add(album.id);
    if (!validFileName(album.name.normalize("NFC"))) {
      return `相册名不合法：「${album.name}」。`;
    }
    const memberIds = new Set<string>();
    for (const member of album.members) {
      if (!fileIds.has(member.fileId)) {
        return `相册「${album.name}」引用了备份外的文件（越界引用）。`;
      }
      if (memberIds.has(member.fileId)) return `相册「${album.name}」成员重复。`;
      memberIds.add(member.fileId);
    }
    if (album.coverFileId !== null && !memberIds.has(album.coverFileId)) {
      return `相册「${album.name}」的封面不在成员中（越界引用）。`;
    }
  }
  if (
    manifest.totals.files !== manifest.files.length ||
    manifest.totals.folders !== manifest.folders.length ||
    manifest.totals.albums !== manifest.albums.length ||
    manifest.totals.bytes !== totalBytes
  ) {
    return "manifest 汇总数量/字节数与清单不一致，备份可能已被改动。";
  }
  return null;
}

async function getRestoreTaskRow(
  ctx: Ctx,
  restoreKey: string,
): Promise<RestoreTaskRow | null> {
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.restoreTasks)
    .where(eq(schema.restoreTasks.restoreKey, restoreKey))
    .limit(1);
  return row ?? null;
}

async function restoreItemRows(
  ctx: Ctx,
  taskId: string,
): Promise<RestoreItemRow[]> {
  return ctx
    .db<typeof schema>()
    .select()
    .from(schema.restoreItems)
    .where(eq(schema.restoreItems.taskId, taskId))
    .limit(BACKUP_MAX_FILES + BACKUP_MAX_FOLDERS + BACKUP_MAX_ALBUMS + 10);
}

const restoreItemInfoSchema = z.object({
  pkgId: z.string(),
  kind: z.enum(["folder", "album", "file"]),
  status: z.enum(["pending", "done"]),
  newId: z.string(),
  uploadTaskId: z.string().nullable(),
  finalName: z.string(),
  size: z.number(),
  sha256: z.string().nullable(),
});

const restoreTaskInfoSchema = z.object({
  restoreKey: z.string(),
  status: z.enum(["in_progress", "complete"]),
  rootFolderId: z.string(),
  rootName: z.string(),
  totalFiles: z.number(),
  totalBytes: z.number(),
  doneFiles: z.number(),
  items: z.array(restoreItemInfoSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
});

type RestoreTaskInfo = z.infer<typeof restoreTaskInfoSchema>;

function toRestoreTaskInfo(
  task: RestoreTaskRow,
  items: RestoreItemRow[],
): RestoreTaskInfo {
  return {
    restoreKey: task.restoreKey,
    status: task.status,
    rootFolderId: task.rootFolderId,
    rootName: task.rootName,
    totalFiles: task.totalFiles,
    totalBytes: task.totalBytes,
    doneFiles: items.filter(
      (item) => item.kind === "file" && item.status === "done",
    ).length,
    items: items.map((item) => ({
      pkgId: item.pkgId,
      kind: item.kind,
      status: item.status,
      newId: item.newId,
      uploadTaskId: item.uploadTaskId,
      finalName: item.finalName,
      size: item.size,
      sha256: item.sha256,
    })),
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
    completedAt: task.completedAt?.toISOString() ?? null,
  };
}

function parseStoredManifest(task: RestoreTaskRow): BackupManifest | null {
  try {
    const parsed = backupManifestSchema.safeParse(
      JSON.parse(task.manifestJson) as unknown,
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

// All currently taken file/task names (global UNIQUE(name) rule),
// queried without the small limits the older helpers use.
async function allTakenFileNames(ctx: Ctx): Promise<Set<string>> {
  const db = ctx.db<typeof schema>();
  const fileRows = await db
    .select({ name: schema.files.name })
    .from(schema.files)
    .limit(20000);
  const taskRows = await db
    .select({ name: schema.uploadTasks.name })
    .from(schema.uploadTasks)
    .limit(2000);
  const taken = new Set<string>();
  for (const row of fileRows) taken.add(row.name);
  for (const row of taskRows) taken.add(row.name);
  return taken;
}

const backupPlanResponse = z.union([
  z.object({
    ok: z.literal(true),
    scope: z.enum(["folder", "all"]),
    label: z.string(),
    folders: z.array(backupFolderSchema),
    files: z.array(backupFileSchema),
    albums: z.array(backupAlbumSchema),
    exclusions: backupManifestSchema.shape.exclusions,
    warnings: z.array(z.string()),
    totals: backupManifestSchema.shape.totals,
    // Client-only mapping from package id to the real file id, used
    // to read each original through downloadFile. Never written
    // into the backup ZIP.
    fileIds: z.array(z.object({ pkgId: z.string(), fileId: z.string() })),
    emptyFolderCount: z.number(),
    favoriteCount: z.number(),
    exportOnlyCount: z.number(),
    backupAcceptanceDone: z.boolean(),
  }),
  z.object(errorShape),
]);

const restoreConflictsResponse = z.union([
  z.object({
    ok: z.literal(true),
    conflictingNames: z.array(z.string()),
    conflictingCount: z.number(),
    rootTaken: z.boolean(),
    albumConflicts: z.array(z.string()),
  }),
  z.object(errorShape),
]);

const restoreTaskResponse = z.union([
  z.object({
    ok: z.literal(true),
    task: restoreTaskInfoSchema,
    resumed: z.boolean(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const restoreFileResponse = z.union([
  z.object({
    ok: z.literal(true),
    pkgId: z.string(),
    fileId: z.string(),
    finalName: z.string(),
    alreadyDone: z.boolean(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const restoreChunkedResponse = z.union([
  z.object({
    ok: z.literal(true),
    pkgId: z.string(),
    uploadTaskId: z.string(),
    finalName: z.string(),
    chunkCount: z.number(),
    received: z.array(z.number()),
    alreadyDone: z.boolean(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const restoreFinalizeResponse = z.union([
  z.object({
    ok: z.literal(true),
    doneFiles: z.number(),
    albums: z.number(),
    linksAdded: z.number(),
    coversSet: z.number(),
    rootName: z.string(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

const restoreCleanupResponse = z.union([
  z.object({
    ok: z.literal(true),
    removedFiles: z.number(),
    removedFolders: z.number(),
    removedAlbums: z.number(),
    message: z.string(),
  }),
  z.object(errorShape),
]);

export const Actions = {
  listFiles: defineAction({
    description:
      "Lists the owner's files and incomplete chunked-upload tasks with sizes, SHA-256 baselines, verification states, measured usage (including pending task bytes) and current upload limits. Owner only.",
    request: z.object({}),
    response: listResponse,
    async handler(ctx): Promise<z.infer<typeof listResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", forbidden: true };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.files)
        .orderBy(desc(schema.files.createdAt))
        .limit(1000);
      const taskRows = await db
        .select()
        .from(schema.uploadTasks)
        .orderBy(desc(schema.uploadTasks.createdAt))
        .limit(100);
      const tasks: TaskInfo[] = [];
      let pendingBytes = 0;
      for (const task of taskRows) {
        const info = toTaskInfo(task, await getChunkRows(ctx, task.id));
        pendingBytes += info.receivedBytes;
        tasks.push(info);
      }
      const folderRows = await db
        .select()
        .from(schema.folders)
        .orderBy(asc(schema.folders.name))
        .limit(1000);
      const thumbnailRows = await db
        .select()
        .from(schema.thumbnails)
        .limit(2000);
      const thumbnailByFileId = new Map(
        thumbnailRows.map((row) => [row.fileId, row]),
      );
      const spriteRows = await db
        .select()
        .from(schema.spriteSheets)
        .limit(100);
      const activeRows = rows.filter((row) => row.deletedAt === null);
      const trashRows = rows.filter((row) => row.deletedAt !== null);
      const viewer = ctx.viewer;
      // Cache scope identity must be stable across closing and
      // reopening the Space, or every on-device thumbnail misses.
      // Only stable Space/owner identifiers are used — never the
      // share id or token id, which may rotate per session. This
      // handler already passed the owner check, so the scope only
      // needs to isolate this Space's owner cache on the device.
      const cacheScopeSource = viewer?.source ?? "unknown";
      const identity =
        viewer?.source === "local"
          ? `v2:local:${viewer.spaceSlug}:${viewer.ownerUserId}`
          : viewer?.source === "cloudflare"
            ? `v2:cloudflare:${viewer.spaceId ?? viewer.spaceSlug}`
            : viewer?.source === "peer"
              ? `v2:peer:${viewer.spaceSlug}:${viewer.museId}`
              : "v2:unknown";
      const cacheScope = (await sha256Hex(new TextEncoder().encode(identity))).slice(0, 32);
      const [thumbCacheRow] = await db
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.key, THUMB_CACHE_SETTING_KEY))
        .limit(1);
      const thumbCacheEnabled =
        thumbCacheRow?.value === "1"
          ? true
          : thumbCacheRow?.value === "0"
            ? false
            : null;
      return {
        ok: true,
        files: rows.map((row) => toFileInfo(row, thumbnailByFileId.get(row.id) ?? null)),
        folders: folderRows.map(toFolderInfo),
        tasks,
        totalBytes: activeRows.reduce((sum, row) => sum + row.size, 0),
        trashBytes: trashRows.reduce((sum, row) => sum + row.size, 0),
        pendingBytes,
        thumbnailBytes: thumbnailRows.reduce((sum, row) => sum + row.size, 0),
        thumbnailCount: thumbnailRows.length,
        spriteBytes: spriteRows.reduce((sum, row) => sum + row.size, 0),
        spriteCount: spriteRows.filter((row) => row.status === "active").length,
        spriteItemCount: spriteRows
          .filter((row) => row.status === "active")
          .reduce((sum, row) => sum + row.itemCount, 0),
        count: activeRows.length,
        photoCount: activeRows.filter((row) => fileCategory(row) === "photo").length,
        documentCount: activeRows.filter((row) => fileCategory(row) === "document")
          .length,
        trashCount: trashRows.length,
        formalMaxBytes: FORMAL_MAX_BYTES,
        effectiveMaxBytes: FORMAL_MAX_BYTES,
        wholePackageMaxBytes: WHOLE_PACKAGE_MAX_BYTES,
        chunkSizeBytes: CHUNK_SIZE_BYTES,
        chunkedMaxBytes: CHUNKED_MAX_BYTES,
        cacheScope,
        cacheScopeSource,
        thumbCacheEnabled,
      };
    },
  }),

  listCategoryFiles: defineAction({
    description:
      "Lists one category across the index: 照片 photo / 文档 document across all folders, or 文件 file = folders' non-photo files only (documents, BIN and other non-photos; photos never appear on the 文件 page). Owner-checked, trashed files and incomplete tasks excluded, category/folder/search filtered over the whole index on the server, sorted (photos by upload date, newest first), and only then paginated with offset/limit. Categories are a filter over the same index — no copies, moves or extra usage. Owner only.",
    request: z.object({
      category: z.enum(["photo", "document", "file"]),
      folderId: z.string().max(64).nullable().default(null),
      search: z.string().max(255).default(""),
      offset: z.number().int().min(0).max(100000).default(0),
      limit: z.number().int().min(1).max(200).default(120),
      sortKey: z.enum(["name", "size", "modified"]).default("modified"),
      sortDir: z.union([z.literal(1), z.literal(-1)]).default(-1),
      // Photo sub-views + sorting (V6): 全部照片 / 收藏照片 /
      // one custom album, by upload time (default), EXIF capture
      // time (fallback upload), or name, either direction.
      favoritesOnly: z.boolean().default(false),
      albumId: z.string().min(1).max(64).nullable().default(null),
      photoSort: z.enum(["upload", "captured", "name"]).default("upload"),
    }),
    response: categoryResponse,
    async handler(ctx, args): Promise<z.infer<typeof categoryResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", forbidden: true };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.files)
        .where(isNull(schema.files.deletedAt))
        .orderBy(desc(schema.files.createdAt))
        .limit(5000);
      const keyword = args.search.trim().toLowerCase();
      let albumFileIds: Set<string> | null = null;
      let albumPositions = new Map<string, number>();
      if (args.category === "photo" && args.albumId) {
        const album = await getAlbumRow(ctx, args.albumId);
        if (!album) {
          return {
            ok: false,
            error: "相册不存在（可能已删除）。",
            code: "ALBUM_NOT_FOUND",
            stage: "backend",
            forbidden: false,
          };
        }
        const items = await db
          .select()
          .from(schema.albumItems)
          .where(eq(schema.albumItems.albumId, album.id))
          .orderBy(asc(schema.albumItems.position));
        albumFileIds = new Set(items.map((item) => item.fileId));
        albumPositions = new Map(items.map((item) => [item.fileId, item.position]));
      }
      const filtered = rows.filter((row) => {
        if (args.category === "photo") {
          if (args.favoritesOnly && !row.favorite) return false;
          if (albumFileIds && !albumFileIds.has(row.id)) return false;
        }
        // 文件 page: non-photo files only, scoped to the current
        // folder unless searching (search spans all folders, still
        // non-photos only). Photos live only on the 照片 page.
        if (args.category === "file") {
          if (fileCategory(row) === "photo") return false;
          if (keyword.length === 0 && row.folderId !== args.folderId) {
            return false;
          }
        } else if (fileCategory(row) !== args.category) {
          return false;
        }
        return keyword.length === 0 || row.name.toLowerCase().includes(keyword);
      });
      if (args.category === "photo") {
        const dir = args.sortDir;
        if (args.photoSort === "name") {
          filtered.sort(
            (a, b) =>
              a.name.localeCompare(b.name, "zh-CN") * dir ||
              (b.createdAt.getTime() - a.createdAt.getTime()),
          );
        } else if (args.photoSort === "captured") {
          const capturedOf = (row: FileRow) =>
            (row.capturedAt ?? row.createdAt).getTime();
          filtered.sort(
            (a, b) =>
              (capturedOf(a) - capturedOf(b)) * dir ||
              (a.createdAt.getTime() - b.createdAt.getTime()) * dir ||
              a.name.localeCompare(b.name, "zh-CN"),
          );
        } else {
          // Default album order: upload time, direction applied;
          // local date grouping happens in the client. Inside a
          // custom album with default sort, album position breaks
          // ties so the owner's arrangement stays stable.
          filtered.sort(
            (a, b) =>
              (a.createdAt.getTime() - b.createdAt.getTime()) * dir ||
              (a.updatedAt.getTime() - b.updatedAt.getTime()) * dir ||
              ((albumPositions.get(a.id) ?? 0) - (albumPositions.get(b.id) ?? 0)) ||
              a.name.localeCompare(b.name, "zh-CN"),
          );
        }
      } else if (args.sortKey === "name") {
        filtered.sort(
          (a, b) => a.name.localeCompare(b.name, "zh-CN") * args.sortDir,
        );
      } else if (args.sortKey === "size") {
        filtered.sort((a, b) => (a.size - b.size) * args.sortDir);
      } else {
        filtered.sort(
          (a, b) =>
            (a.updatedAt.getTime() - b.updatedAt.getTime()) * args.sortDir,
        );
      }
      const total = filtered.length;
      const page = filtered.slice(args.offset, args.offset + args.limit);
      const thumbnailRows =
        page.length > 0
          ? await db
              .select()
              .from(schema.thumbnails)
              .where(
                inArray(
                  schema.thumbnails.fileId,
                  page.map((row) => row.id),
                ),
              )
          : [];
      const thumbnailByFileId = new Map(
        thumbnailRows.map((row) => [row.fileId, row]),
      );
      return {
        ok: true,
        category: args.category,
        files: page.map((row) =>
          toFileInfo(row, thumbnailByFileId.get(row.id) ?? null),
        ),
        total,
        offset: args.offset,
        limit: args.limit,
        hasMore: args.offset + page.length < total,
      };
    },
  }),

  uploadFile: defineAction({
    description:
      "Uploads one file up to 8 MiB as a whole-package Base64 action into private Space blob storage (app single-file limit 100 MiB; anything over 8 MiB must use chunked upload), with optional target folder and keep-both duplicate handling. Owner only.",
    request: z.object({
      name: z.string().trim().min(1).max(255),
      mimeType: z.string().max(255).default("application/octet-stream"),
      size: z.number().int().min(0).max(ABS_MAX_BYTES),
      dataBase64: z.string().max(MAX_BASE64_CHARS),
      folderId: z.string().min(1).max(64).nullable().default(null),
      onDuplicate: z.enum(["fail", "keep_both"]).default("fail"),
      capturedAt: z.string().max(64).nullable().default(null),
    }),
    response: uploadResponse,
    async handler(ctx, args): Promise<z.infer<typeof uploadResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const name = args.name.normalize("NFC");
      if (!validFileName(name)) {
        return {
          ok: false,
          error: `文件名不合法：「${args.name}」，文件未保存。`,
          code: "BAD_NAME",
          stage: "backend",
        };
      }
      const bytes = base64ToBytes(args.dataBase64);
      if (!bytes) {
        return {
          ok: false,
          error: "上传数据损坏（Base64 校验失败），文件未保存。",
          code: "BAD_BASE64",
          stage: "backend",
        };
      }
      if (bytes.length > WHOLE_PACKAGE_MAX_BYTES) {
        return {
          ok: false,
          error: `文件 ${(bytes.length / MIB).toFixed(2)} MiB 超过整包路径上限 8 MiB，未保存。超过 8 MiB 的文件必须走分片上传，不再整包重试。`,
          code: "USE_CHUNKED_UPLOAD",
          stage: "backend",
        };
      }
      if (bytes.length !== args.size) {
        return {
          ok: false,
          error: `上传数据不完整：声明 ${args.size} 字节，实际收到 ${bytes.length} 字节，未保存。`,
          code: "SIZE_MISMATCH",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      if (args.folderId) {
        const folder = await getFolderRow(ctx, args.folderId);
        if (!folder || folder.deletedAt !== null) {
          return {
            ok: false,
            error: "目标文件夹不存在或已在回收站，文件未保存。",
            code: "FOLDER_NOT_FOUND",
            stage: "backend",
          };
        }
      }
      const taken = await takenFileNames(ctx);
      let finalName = name;
      if (taken.has(name)) {
        if (args.onDuplicate !== "keep_both") {
          return {
            ok: false,
            error: `已存在同名文件「${name}」，未覆盖。可选择保留两份（自动加后缀）或取消。`,
            code: "DUPLICATE_NAME",
            stage: "backend",
          };
        }
        finalName = suffixedName(name, taken);
      }

      const mimeType = args.mimeType.trim().toLowerCase() || "application/octet-stream";
      const id = crypto.randomUUID();
      const blobKey = `files/${id}`;
      const sha256 = await sha256Hex(bytes);

      try {
        await ctx.blobs.put(blobKey, bytes, { contentType: mimeType, public: false });
      } catch (error) {
        const failure = classifyBlobPutError(error);
        return {
          ok: false,
          error: `写入存储失败：「${finalName}」未保存（${failure.label}）。`,
          code: failure.code,
          stage: "blob",
        };
      }

      const head = await ctx.blobs.head(blobKey).catch(() => null);
      if (!head) {
        return {
          ok: false,
          error: "保存后无法确认原件（blob 存储无此对象），未产生文件记录。",
          code: "BLOB_PUT_UNCONFIRMED",
          stage: "blob",
        };
      }

      const now = new Date();
      const draft: FileRow = {
        id,
        name: finalName,
        blobKey,
        storageKind: "single",
        chunkSize: null,
        chunkCount: null,
        size: bytes.length,
        mimeType,
        sha256,
        verified: false,
        verifyStatus: "unverified",
        verifyErrorCode: null,
        verifyCheckedAt: null,
        verifiedAt: null,
        browserStatus: "unchecked",
        browserErrorCode: null,
        browserCheckedAt: null,
        browserVerifiedAt: null,
        folderId: args.folderId,
        favorite: false,
        capturedAt:
          fileCategory({ name: finalName, mimeType }) === "photo"
            ? parseCapturedAt(args.capturedAt)
            : null,
        deletedAt: null,
        trashRootId: null,
        createdAt: now,
        updatedAt: now,
      };

      // Attempt the server-side re-read immediately and record the
      // honest outcome (unsupported / read_failed / mismatch /
      // verified). A mismatch keeps the original and baseline and
      // alerts; nothing is auto-deleted or overwritten.
      const attempt = await attemptServerVerify(ctx, draft);
      draft.verifyStatus = attempt.status;
      draft.verifyErrorCode = attempt.code;
      draft.verifyCheckedAt = now;
      draft.verified = attempt.status === "verified";
      draft.verifiedAt = attempt.status === "verified" ? now : null;

      try {
        await db.insert(schema.files).values(draft);
      } catch {
        return {
          ok: false,
          error: `保存记录失败（可能与同名文件冲突），「${finalName}」未产生文件记录。`,
          code: "RECORD_INSERT_FAILED",
          stage: "backend",
        };
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        file: toFileInfo(draft),
        message:
          attempt.status === "verified"
            ? "已保存，并已从原件复核一致。"
            : attempt.status === "mismatch"
              ? `已保存，但${attempt.message}`
              : "已保存。服务端无法复核原件字节，请点该文件的「复核原件」做浏览器下载校验。",
      };
    },
  }),

  createUploadTask: defineAction({
    description:
      "Creates (or resumes) an owner-only chunked-upload task for a >8 MiB file up to the app limit of 100 MiB (104,857,600 bytes, 25 parts), binding name, total bytes, whole-file SHA-256, 4 MiB part count and target folder; same name with different content is rejected unless keep-both is chosen, and an existing task is resumed, never rebuilt. Owner only.",
    request: z.object({
      name: z.string().trim().min(1).max(255),
      mimeType: z.string().max(255).default("application/octet-stream"),
      size: z.number().int().min(1).max(CHUNKED_MAX_BYTES),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      folderId: z.string().min(1).max(64).nullable().default(null),
      onDuplicate: z.enum(["fail", "keep_both"]).default("fail"),
      taskId: z.string().min(1).max(64).optional(),
      capturedAt: z.string().max(64).nullable().default(null),
    }),
    response: createTaskResponse,
    async handler(ctx, args): Promise<z.infer<typeof createTaskResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const name = args.name.normalize("NFC");
      if (!validFileName(name)) {
        return {
          ok: false,
          error: `文件名不合法：「${args.name}」，任务未创建。`,
          code: "BAD_NAME",
          stage: "backend",
        };
      }
      if (args.size > FORMAL_MAX_BYTES) {
        return {
          ok: false,
          error: `文件 ${args.size.toLocaleString("en-US")} 字节超过本应用单文件上限 100 MiB（104,857,600 字节，含边界），任务未创建。`,
          code: "TOO_LARGE",
          stage: "backend",
        };
      }
      if (args.size <= WHOLE_PACKAGE_MAX_BYTES) {
        return {
          ok: false,
          error: `文件 ${(args.size / MIB).toFixed(2)} MiB 不超过 8 MiB，应走已验证的整包路径，不创建分片任务。`,
          code: "USE_WHOLE_PACKAGE",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      // Resume by explicit task id (the task name may carry a
      // keep-both suffix, so name lookup alone is not enough). Size
      // and whole-file SHA-256 must match exactly — same name with
      // different content is rejected, never merged.
      if (args.taskId) {
        const existingTask = await getTaskRow(ctx, args.taskId);
        if (!existingTask) {
          return {
            ok: false,
            error: "分片任务不存在（可能已提交或已取消），未创建新任务。",
            code: "TASK_NOT_FOUND",
            stage: "backend",
          };
        }
        if (existingTask.totalSize !== args.size || existingTask.sha256 !== args.sha256) {
          return {
            ok: false,
            error: `所选文件大小或 SHA-256 与未完成任务「${existingTask.name}」不一致，拒绝续传以免串片。请选择同一个本地文件，或先取消该任务。`,
            code: "TASK_CONTENT_MISMATCH",
            stage: "backend",
          };
        }
        if (!existingTask.capturedAt && args.capturedAt) {
          const capturedAt = parseCapturedAt(args.capturedAt);
          if (capturedAt) {
            await db
              .update(schema.uploadTasks)
              .set({ capturedAt })
              .where(eq(schema.uploadTasks.id, existingTask.id));
            existingTask.capturedAt = capturedAt;
          }
        }
        const info = toTaskInfo(existingTask, await getChunkRows(ctx, existingTask.id));
        return {
          ok: true,
          task: info,
          resumed: true,
          message: `已恢复未完成任务「${existingTask.name}」：已收 ${info.received.length}/${info.chunkCount} 片，只补缺片。`,
        };
      }
      if (args.folderId) {
        const folder = await getFolderRow(ctx, args.folderId);
        if (!folder || folder.deletedAt !== null) {
          return {
            ok: false,
            error: "目标文件夹不存在或已在回收站，任务未创建。",
            code: "FOLDER_NOT_FOUND",
            stage: "backend",
          };
        }
      }
      const [existingTask] = await db
        .select()
        .from(schema.uploadTasks)
        .where(eq(schema.uploadTasks.name, name))
        .limit(1);
      if (existingTask && existingTask.totalSize === args.size && existingTask.sha256 === args.sha256) {
        const info = toTaskInfo(existingTask, await getChunkRows(ctx, existingTask.id));
        return {
          ok: true,
          task: info,
          resumed: true,
          message: `已恢复未完成任务「${name}」：已收 ${info.received.length}/${info.chunkCount} 片，只补缺片。`,
        };
      }
      const taken = await takenFileNames(ctx);
      let finalName = name;
      if (taken.has(name)) {
        if (args.onDuplicate !== "keep_both") {
          return {
            ok: false,
            error: existingTask
              ? `已有同名未完成任务「${name}」，但所选文件大小或 SHA-256 与任务不一致，拒绝续传以免串片。可选择保留两份（自动加后缀）、取消，或先取消该任务。`
              : `已存在同名文件「${name}」，未覆盖。可选择保留两份（自动加后缀）或取消。`,
            code: existingTask ? "TASK_CONTENT_MISMATCH" : "DUPLICATE_NAME",
            stage: "backend",
          };
        }
        finalName = suffixedName(name, taken);
      }
      const now = new Date();
      const task: TaskRow = {
        id: crypto.randomUUID(),
        name: finalName,
        mimeType: args.mimeType.trim().toLowerCase() || "application/octet-stream",
        totalSize: args.size,
        sha256: args.sha256,
        chunkSize: CHUNK_SIZE_BYTES,
        chunkCount: Math.ceil(args.size / CHUNK_SIZE_BYTES),
        folderId: args.folderId,
        capturedAt:
          fileCategory({ name: finalName, mimeType: args.mimeType.trim().toLowerCase() || "application/octet-stream" }) === "photo"
            ? parseCapturedAt(args.capturedAt)
            : null,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await db.insert(schema.uploadTasks).values(task);
      } catch {
        return {
          ok: false,
          error: `创建分片任务失败（可能与同名任务冲突），「${finalName}」未开始上传。`,
          code: "TASK_CREATE_FAILED",
          stage: "backend",
        };
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        task: toTaskInfo(task, []),
        resumed: false,
        message: `分片任务已创建：「${finalName}」共 ${task.chunkCount} 片（4 MiB/片，串行发送）。`,
      };
    },
  }),

  getUploadTask: defineAction({
    description:
      "Returns one incomplete chunked-upload task with its received-part manifest, for reconciling after a transport error or reopening the Space. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: getTaskResponse,
    async handler(ctx, args): Promise<z.infer<typeof getTaskResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getTaskRow(ctx, args.id);
      if (!task) {
        return {
          ok: false,
          error: "分片任务不存在（可能已提交或已取消）。",
          code: "TASK_NOT_FOUND",
          stage: "backend",
        };
      }
      return { ok: true, task: toTaskInfo(task, await getChunkRows(ctx, task.id)) };
    },
  }),

  uploadChunk: defineAction({
    description:
      "Receives one 4 MiB part of a chunked-upload task: re-checks owner, task, part index, exact byte count and part SHA-256 on the received bytes, stores it as a private blob object, and is idempotent for retries of an already-received part. Owner only.",
    request: z.object({
      taskId: z.string().min(1).max(64),
      idx: z.number().int().min(0).max(24),
      size: z.number().int().min(1).max(CHUNK_SIZE_BYTES),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      dataBase64: z.string().max(MAX_CHUNK_BASE64_CHARS),
    }),
    response: uploadChunkResponse,
    async handler(ctx, args): Promise<z.infer<typeof uploadChunkResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getTaskRow(ctx, args.taskId);
      if (!task) {
        return {
          ok: false,
          error: "分片任务不存在（可能已提交或已取消），该片未保存。",
          code: "TASK_NOT_FOUND",
          stage: "backend",
        };
      }
      if (task.totalSize > FORMAL_MAX_BYTES) {
        return {
          ok: false,
          error: `该任务（${(task.totalSize / MIB).toFixed(2)} MiB）超过本应用单文件上限 100 MiB，分片未保存；已收分片保留。`,
          code: "TOO_LARGE",
          stage: "backend",
        };
      }
      if (args.idx >= task.chunkCount) {
        return {
          ok: false,
          error: `片序号 ${args.idx + 1} 超出任务总片数 ${task.chunkCount}，拒绝接收以免串片。`,
          code: "CHUNK_INDEX_OUT_OF_RANGE",
          stage: "backend",
        };
      }
      const expected = expectedChunkSize(task, args.idx);
      if (args.size !== expected) {
        return {
          ok: false,
          error: `第 ${args.idx + 1} 片声明 ${args.size} 字节，应为 ${expected} 字节，拒绝接收。`,
          code: "CHUNK_SIZE_MISMATCH",
          stage: "backend",
        };
      }
      const bytes = base64ToBytes(args.dataBase64);
      if (!bytes) {
        return {
          ok: false,
          error: `第 ${args.idx + 1} 片数据损坏（Base64 校验失败），未保存。`,
          code: "BAD_BASE64",
          stage: "backend",
        };
      }
      if (bytes.length !== expected) {
        return {
          ok: false,
          error: `第 ${args.idx + 1} 片实际收到 ${bytes.length} 字节，应为 ${expected} 字节，未保存。`,
          code: "CHUNK_SIZE_MISMATCH",
          stage: "backend",
        };
      }
      // Receive-time check on the actual received bytes (separate
      // from the post-storage browser re-read).
      const receivedSha = await sha256Hex(bytes);
      if (receivedSha !== args.sha256) {
        return {
          ok: false,
          error: `第 ${args.idx + 1} 片接收时校验不一致：后端对收到字节计算的 SHA-256 与声明不符，未保存。`,
          code: "CHUNK_HASH_MISMATCH",
          stage: "backend",
        };
      }

      const db = ctx.db<typeof schema>();
      const existingChunks = await getChunkRows(ctx, task.id);
      const existing = existingChunks.find((chunk) => chunk.idx === args.idx);
      if (existing) {
        if (existing.sha256 !== args.sha256 || existing.size !== args.size) {
          return {
            ok: false,
            error: `第 ${args.idx + 1} 片已收到且内容与本次不同，拒绝覆盖以免串片。任务与已收分片均保留。`,
            code: "CHUNK_CONFLICT",
            stage: "backend",
          };
        }
        const head = await ctx.blobs.head(existing.blobKey).catch(() => null);
        if (head && head.sizeBytes === existing.size) {
          // Idempotent retry: already stored, do not write again.
          return {
            ok: true,
            task: toTaskInfo(task, existingChunks),
            idx: args.idx,
            alreadyReceived: true,
            message: `第 ${args.idx + 1} 片此前已收到（接收时校验一致），未重复写入。`,
          };
        }
        // Manifest row exists but the object is missing/wrong size:
        // repair by writing the same verified bytes to the same key.
        try {
          await ctx.blobs.put(existing.blobKey, bytes, {
            contentType: "application/octet-stream",
            public: false,
          });
        } catch (error) {
          const failure = classifyBlobPutError(error);
          return {
            ok: false,
            error: `第 ${args.idx + 1} 片修复写入失败（${failure.label}），已停止发送，任务与已收分片保留，未自动删除或扩大上限。`,
            code: failure.code,
            stage: "blob",
          };
        }
        const repairedHead = await ctx.blobs.head(existing.blobKey).catch(() => null);
        if (!repairedHead || repairedHead.sizeBytes !== existing.size) {
          return {
            ok: false,
            error: `第 ${args.idx + 1} 片写入后无法确认原件（blob 存储），任务保留，可重试。`,
            code: "BLOB_PUT_UNCONFIRMED",
            stage: "blob",
          };
        }
        ctx.invalidateQueries();
        return {
          ok: true,
          task: toTaskInfo(task, existingChunks),
          idx: args.idx,
          alreadyReceived: true,
          message: `第 ${args.idx + 1} 片清单已存在但原件缺失，已用同一校验字节补写并确认。`,
        };
      }

      const blobKey = `chunks/${task.id}/${args.idx}`;
      try {
        await ctx.blobs.put(blobKey, bytes, {
          contentType: "application/octet-stream",
          public: false,
        });
      } catch (error) {
        const failure = classifyBlobPutError(error);
        return {
          ok: false,
          error: `第 ${args.idx + 1} 片写入存储失败（${failure.label}），未记为已收，已停止发送；任务与已收分片保留，未自动删除或扩大上限。容量或权限受限时不要反复重试，先确认空间/权限后再续传。`,
          code: failure.code,
          stage: "blob",
        };
      }
      const head = await ctx.blobs.head(blobKey).catch(() => null);
      if (!head || head.sizeBytes !== bytes.length) {
        return {
          ok: false,
          error: `第 ${args.idx + 1} 片写入后无法确认原件（blob 存储），未记为已收，可重试。`,
          code: "BLOB_PUT_UNCONFIRMED",
          stage: "blob",
        };
      }
      const now = new Date();
      try {
        await db.insert(schema.chunks).values({
          ownerId: task.id,
          idx: args.idx,
          size: bytes.length,
          sha256: args.sha256,
          blobKey,
          createdAt: now,
        });
      } catch {
        // A concurrent identical retry may have recorded it first.
        const after = await getChunkRows(ctx, task.id);
        const recorded = after.find((chunk) => chunk.idx === args.idx);
        if (recorded && recorded.sha256 === args.sha256 && recorded.size === args.size) {
          return {
            ok: true,
            task: toTaskInfo(task, after),
            idx: args.idx,
            alreadyReceived: true,
            message: `第 ${args.idx + 1} 片已收到（接收时校验一致）。`,
          };
        }
        return {
          ok: false,
          error: `第 ${args.idx + 1} 片保存清单失败，任务保留，可先核对已收分片再重试。`,
          code: "CHUNK_RECORD_FAILED",
          stage: "backend",
        };
      }
      await db
        .update(schema.uploadTasks)
        .set({ updatedAt: now })
        .where(eq(schema.uploadTasks.id, task.id));
      ctx.invalidateQueries();
      const info = toTaskInfo({ ...task, updatedAt: now }, await getChunkRows(ctx, task.id));
      return {
        ok: true,
        task: info,
        idx: args.idx,
        alreadyReceived: false,
        message: `第 ${args.idx + 1}/${task.chunkCount} 片已接收并通过接收时校验（字节数与 SHA-256 一致）。`,
      };
    },
  }),

  commitUploadTask: defineAction({
    description:
      "Commits a chunked-upload task as one file only when every part is present, part sizes sum to the bound total, and each stored part's size matches the manifest; the file reuses the task id so part ownership transfers. Owner only.",
    request: z.object({ taskId: z.string().min(1).max(64) }),
    response: commitTaskResponse,
    async handler(ctx, args): Promise<z.infer<typeof commitTaskResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getTaskRow(ctx, args.taskId);
      if (!task) {
        return {
          ok: false,
          error: "分片任务不存在（可能已提交或已取消）。",
          code: "TASK_NOT_FOUND",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      const [existingFile] = await db
        .select({ id: schema.files.id })
        .from(schema.files)
        .where(eq(schema.files.name, task.name))
        .limit(1);
      if (existingFile) {
        return {
          ok: false,
          error: `已存在同名文件「${task.name}」，未覆盖，任务与分片保留。如需替换，请先删除旧文件再提交。`,
          code: "DUPLICATE_NAME",
          stage: "backend",
        };
      }
      const chunkRows = await getChunkRows(ctx, task.id);
      const receivedIdx = new Set(chunkRows.map((chunk) => chunk.idx));
      const missing: number[] = [];
      for (let idx = 0; idx < task.chunkCount; idx++) {
        if (!receivedIdx.has(idx)) missing.push(idx + 1);
      }
      if (missing.length > 0) {
        return {
          ok: false,
          error: `分片不齐全：还缺第 ${missing.join("、")} 片，未提交为文件，任务保留可续传。`,
          code: "CHUNKS_INCOMPLETE",
          stage: "backend",
        };
      }
      const manifestBytes = chunkRows.reduce((sum, chunk) => sum + chunk.size, 0);
      if (manifestBytes !== task.totalSize) {
        return {
          ok: false,
          error: `分片总字节 ${manifestBytes} 与任务绑定总字节 ${task.totalSize} 不符，未提交，任务与分片保留。`,
          code: "SIZE_MISMATCH",
          stage: "backend",
        };
      }
      for (const chunk of chunkRows) {
        if (chunk.size !== expectedChunkSize(task, chunk.idx)) {
          return {
            ok: false,
            error: `第 ${chunk.idx + 1} 片清单字节数与任务边界不符，未提交，任务与分片保留。`,
            code: "CHUNK_SIZE_MISMATCH",
            stage: "backend",
          };
        }
        const head = await ctx.blobs.head(chunk.blobKey).catch(() => null);
        if (!head) {
          return {
            ok: false,
            error: `第 ${chunk.idx + 1} 片原件不存在，未提交，任务保留；重新选择同一文件续传可补写该片。`,
            code: "CHUNK_MISSING",
            stage: "blob",
          };
        }
        if (head.sizeBytes !== chunk.size) {
          return {
            ok: false,
            error: `第 ${chunk.idx + 1} 片存储中为 ${head.sizeBytes} 字节，清单基准为 ${chunk.size} 字节，未提交，未自动覆盖或清理。`,
            code: "CHUNK_SIZE_MISMATCH",
            stage: "blob",
          };
        }
      }
      const now = new Date();
      const file: FileRow = {
        id: task.id,
        name: task.name,
        blobKey: `chunks/${task.id}`,
        storageKind: "chunked",
        chunkSize: task.chunkSize,
        chunkCount: task.chunkCount,
        size: task.totalSize,
        mimeType: task.mimeType,
        sha256: task.sha256,
        verified: false,
        // The backend cannot read part bytes back; that is recorded
        // honestly, separately from the browser re-read to come.
        verifyStatus: "unsupported",
        verifyErrorCode: "PLATFORM_NO_SERVER_BLOB_READ",
        verifyCheckedAt: now,
        verifiedAt: null,
        browserStatus: "unchecked",
        browserErrorCode: null,
        browserCheckedAt: null,
        browserVerifiedAt: null,
        folderId: task.folderId,
        favorite: false,
        capturedAt: task.capturedAt,
        deletedAt: null,
        trashRootId: null,
        createdAt: now,
        updatedAt: now,
      };
      const statements: BatchItem<"sqlite">[] = [
        db.insert(schema.files).values(file),
        db.delete(schema.uploadTasks).where(eq(schema.uploadTasks.id, task.id)),
      ];
      const [first, ...rest] = statements;
      if (!first) {
        return { ok: false, error: "提交失败，任务保留。", code: "COMMIT_FAILED", stage: "backend" };
      }
      try {
        if (typeof db.batch === "function") {
          await db.batch([first, ...rest]);
        } else {
          // Fallback if the runtime db lacks batch: insert first, then
          // remove the task row. cancelUploadTask refuses to touch
          // chunks once a file with the task id exists, so a failure
          // between the two writes cannot delete committed parts.
          await db.insert(schema.files).values(file);
          await db.delete(schema.uploadTasks).where(eq(schema.uploadTasks.id, task.id));
        }
      } catch {
        return {
          ok: false,
          error: `提交为文件失败（可能与同名文件冲突），「${task.name}」任务与分片保留。`,
          code: "COMMIT_FAILED",
          stage: "backend",
        };
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        file: toFileInfo(file),
        message: `已提交为一条文件记录（${task.chunkCount} 片齐全，总字节正确）。服务端无法读回分片字节；浏览器校验状态以随后的逐片重读结果为准。`,
      };
    },
  }),

  cancelUploadTask: defineAction({
    description:
      "Cancels one incomplete chunked-upload task, deleting only that task's uncommitted part objects and manifest rows; committed files and other tasks are untouched. Owner only.",
    request: z.object({ taskId: z.string().min(1).max(64) }),
    response: cancelTaskResponse,
    async handler(ctx, args): Promise<z.infer<typeof cancelTaskResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getTaskRow(ctx, args.taskId);
      if (!task) {
        return {
          ok: false,
          error: "分片任务不存在（可能已提交或已取消），未删除任何文件。",
          code: "TASK_NOT_FOUND",
          stage: "backend",
        };
      }
      // If a file already exists under the task id, the task was
      // committed; its chunks belong to that file and must not be
      // cleaned up as temporary parts.
      const committedFile = await getFileRow(ctx, task.id);
      if (committedFile) {
        await ctx
          .db<typeof schema>()
          .delete(schema.uploadTasks)
          .where(eq(schema.uploadTasks.id, task.id));
        ctx.invalidateQueries();
        return {
          ok: false,
          error: `任务「${task.name}」已提交为文件，分片属于该文件，未删除任何原件。`,
          code: "TASK_ALREADY_COMMITTED",
          stage: "backend",
        };
      }
      const chunkRows = await getChunkRows(ctx, task.id);
      let freedBytes = 0;
      for (const chunk of chunkRows) {
        const head = await ctx.blobs.head(chunk.blobKey).catch(() => null);
        if (head) {
          try {
            await ctx.blobs.delete(chunk.blobKey);
          } catch {
            return {
              ok: false,
              error: `删除第 ${chunk.idx + 1} 片临时原件失败，任务「${task.name}」仍保留，未产生假取消记录。`,
              code: "BLOB_DELETE_FAILED",
              stage: "blob",
            };
          }
          freedBytes += chunk.size;
        }
      }
      const db = ctx.db<typeof schema>();
      await db.delete(schema.chunks).where(eq(schema.chunks.ownerId, task.id));
      await db.delete(schema.uploadTasks).where(eq(schema.uploadTasks.id, task.id));
      ctx.invalidateQueries();
      return { ok: true, name: task.name, freedBytes };
    },
  }),

  verifyOriginal: defineAction({
    description:
      "Re-verifies one saved original: owner and record checks, a server-side re-read attempt through the official private blob API (only server-recorded objects, never an external URL), and issuance of short-lived private part URLs plus a change-guard for the browser download check. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: verifyResponse,
    async handler(ctx, args): Promise<z.infer<typeof verifyResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", file: null };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return {
          ok: false,
          error: "文件不存在或已被删除。",
          code: "NOT_FOUND",
          stage: "backend",
          file: null,
        };
      }
      const attempt = await attemptServerVerify(ctx, row);
      const updated = await persistServerVerify(ctx, row, attempt);
      ctx.invalidateQueries();

      let browserCheck: z.infer<typeof browserCheckSchema> | null = null;
      if (attempt.canBrowserCheck && attempt.status !== "mismatch") {
        const parts = await partsForFile(ctx, updated);
        if (parts.ok) browserCheck = { parts: parts.parts, guard: parts.guard };
      }
      return {
        ok: true,
        file: toFileInfo(updated),
        serverStatus: updated.verifyStatus,
        code: attempt.code,
        stage: attempt.stage,
        message: attempt.message,
        browserCheck,
      };
    },
  }),

  recordBrowserVerification: defineAction({
    description:
      "Records the owner's browser download check for one file: compares the browser-recomputed size and SHA-256 with the upload baseline, refusing to write the result if any stored part changed during the check. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      size: z.number().int().min(0).max(ABS_MAX_BYTES),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      guard: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    response: recordBrowserResponse,
    async handler(ctx, args): Promise<z.infer<typeof recordBrowserResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", file: null };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return {
          ok: false,
          error: "文件不存在或已被删除。",
          code: "NOT_FOUND",
          stage: "backend",
          file: null,
        };
      }
      const guard = await currentGuard(ctx, row);
      if (guard === null) {
        return {
          ok: false,
          error: "原件不存在，浏览器校验结果未写入。",
          code: "ORIGINAL_MISSING",
          stage: "blob",
          file: toFileInfo(row),
        };
      }
      if (guard !== args.guard) {
        return {
          ok: false,
          error: "校验期间原件已变更，旧校验结果未写入新版本。请重新点「复核原件」。",
          code: "OBJECT_CHANGED",
          stage: "blob",
          file: toFileInfo(row),
        };
      }
      const matched = args.size === row.size && args.sha256 === row.sha256;
      const now = new Date();
      const next: FileRow = {
        ...row,
        browserStatus: matched ? "matched" : "mismatch",
        browserErrorCode: matched
          ? null
          : args.size !== row.size
            ? "BROWSER_SIZE_MISMATCH"
            : "BROWSER_HASH_MISMATCH",
        browserCheckedAt: now,
        browserVerifiedAt: matched ? now : row.browserVerifiedAt,
      };
      await ctx
        .db<typeof schema>()
        .update(schema.files)
        .set({
          browserStatus: next.browserStatus,
          browserErrorCode: next.browserErrorCode,
          browserCheckedAt: next.browserCheckedAt,
          browserVerifiedAt: next.browserVerifiedAt,
        })
        .where(eq(schema.files.id, row.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        file: toFileInfo(next),
        matched,
        message: matched
          ? row.storageKind === "chunked"
            ? "浏览器下载校验一致：逐片全新读回、按原始字节合并后，整文件字节数与 SHA-256 均与上传基准相同（服务端复核状态不变）。"
            : "浏览器下载校验一致：完整原件的字节数与 SHA-256 均与上传基准相同（服务端复核状态不变）。"
          : `浏览器下载校验不一致：浏览器读到 ${args.size} 字节，基准为 ${row.size} 字节${args.size === row.size ? "，SHA-256 不同" : ""}。已保留原件和基准，未自动覆盖或清理，请勿继续上传更大档位。`,
      };
    },
  }),

  recordBrowserFailure: defineAction({
    description:
      "Records a failed browser download check (fetch or hashing failure) for one file without touching the original or its baseline. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      code: z.string().regex(/^[A-Z0-9_]{1,64}$/),
      guard: z.string().regex(/^[0-9a-f]{64}$/),
    }),
    response: recordBrowserResponse,
    async handler(ctx, args): Promise<z.infer<typeof recordBrowserResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", file: null };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return {
          ok: false,
          error: "文件不存在或已被删除。",
          code: "NOT_FOUND",
          stage: "backend",
          file: null,
        };
      }
      const guard = await currentGuard(ctx, row);
      if (guard !== null && guard !== args.guard) {
        return {
          ok: false,
          error: "校验期间原件已变更，旧结果未写入。请重新点「复核原件」。",
          code: "OBJECT_CHANGED",
          stage: "blob",
          file: toFileInfo(row),
        };
      }
      const now = new Date();
      const next: FileRow = {
        ...row,
        browserStatus: "read_failed",
        browserErrorCode: args.code,
        browserCheckedAt: now,
      };
      await ctx
        .db<typeof schema>()
        .update(schema.files)
        .set({
          browserStatus: next.browserStatus,
          browserErrorCode: next.browserErrorCode,
          browserCheckedAt: next.browserCheckedAt,
        })
        .where(eq(schema.files.id, row.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        file: toFileInfo(next),
        matched: false,
        message: `浏览器读取原件失败（${args.code}），原件和基准已保留，可重试。`,
      };
    },
  }),

  previewFile: defineAction({
    description:
      "Issues short-lived private part URLs for previewing one file in the owner's browser (plain text rendered as inert text, image, or PDF via PdfViewer; chunked files are merged from raw part bytes in the browser). Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: previewResponse,
    async handler(ctx, args): Promise<z.infer<typeof previewResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", file: null };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return {
          ok: false,
          error: "文件不存在或已被删除。",
          code: "NOT_FOUND",
          stage: "backend",
          file: null,
        };
      }
      const kind = previewKind(row);
      const file = toFileInfo(row);
      if (kind === "unsupported") {
        return { ok: true, kind, file, url: null, parts: null };
      }
      const parts = await partsForFile(ctx, row);
      if (!parts.ok) {
        return { ok: false, error: parts.error, code: parts.code, stage: parts.stage, file };
      }
      if (row.storageKind === "single") {
        return { ok: true, kind, file, url: parts.parts[0]?.url ?? null, parts: null };
      }
      return { ok: true, kind, file, url: null, parts: parts.parts };
    },
  }),

  thumbnailFile: defineAction({
    description:
      "Issues a short-lived private URL for one file's stored 320px JPEG thumbnail (browser-generated at upload, no original EXIF), or null when the file has no stored thumbnail and the browser should generate one from the verified original. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: thumbnailResponse,
    async handler(ctx, args): Promise<z.infer<typeof thumbnailResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return {
          ok: false,
          error: "文件不存在或已被删除。",
          code: "NOT_FOUND",
          stage: "backend",
        };
      }
      const thumbnail = await getThumbnailRow(ctx, row.id);
      if (!thumbnail) return { ok: true, thumbnail: null };
      const head = await ctx.blobs.head(thumbnail.blobKey).catch(() => null);
      if (!head || head.sizeBytes !== thumbnail.size) {
        // Derived data only: a missing/mismatched thumbnail falls
        // back to browser generation from the original, never an
        // error against the original itself.
        return { ok: true, thumbnail: null };
      }
      try {
        const url = await ctx.blobs.getUrl(thumbnail.blobKey, {
          expiresInSeconds: BLOB_URL_TTL_SECONDS,
        });
        return {
          ok: true,
          thumbnail: {
            url,
            size: thumbnail.size,
            sha256: thumbnail.sha256,
            width: thumbnail.width,
            height: thumbnail.height,
          },
        };
      } catch {
        return { ok: true, thumbnail: null };
      }
    },
  }),

  thumbnailFiles: defineAction({
    description:
      "Batch version of thumbnailFile: issues short-lived private URLs for up to 60 files' stored 320px JPEG thumbnails in one request (null per file when it has no stored thumbnail), so opening the photo wall does not need one action call per photo. Owner only.",
    request: z.object({
      ids: z.array(z.string().min(1).max(64)).min(1).max(60),
    }),
    response: thumbnailFilesResponse,
    async handler(ctx, args): Promise<z.infer<typeof thumbnailFilesResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const uniqueIds = [...new Set(args.ids)];
      const items: { id: string; thumbnail: z.infer<typeof thumbnailInfoSchema> | null }[] =
        [];
      // Bounded parallelism: head + URL issuance per file, in
      // chunks so a full first screen stays one round trip without
      // stampeding blob storage.
      for (let start = 0; start < uniqueIds.length; start += 10) {
        const chunk = uniqueIds.slice(start, start + 10);
        const resolved = await Promise.all(
          chunk.map(async (id) => {
            const row = await getFileRow(ctx, id);
            if (!row) return { id, thumbnail: null };
            const thumbnail = await getThumbnailRow(ctx, row.id);
            if (!thumbnail) return { id, thumbnail: null };
            const head = await ctx.blobs.head(thumbnail.blobKey).catch(() => null);
            if (!head || head.sizeBytes !== thumbnail.size) {
              return { id, thumbnail: null };
            }
            try {
              const url = await ctx.blobs.getUrl(thumbnail.blobKey, {
                expiresInSeconds: BLOB_URL_TTL_SECONDS,
              });
              return {
                id,
                thumbnail: {
                  url,
                  size: thumbnail.size,
                  sha256: thumbnail.sha256,
                  width: thumbnail.width,
                  height: thumbnail.height,
                },
              };
            } catch {
              return { id, thumbnail: null };
            }
          }),
        );
        items.push(...resolved);
      }
      return { ok: true, items };
    },
  }),

  saveThumbnail: defineAction({
    description:
      "Stores a browser-generated 320px JPEG thumbnail (canvas re-encode without original EXIF, at most 512 KiB) as a private object linked to one image file, under the same owner-only permission as the original; counted separately and deleted with the file on purge. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      size: z.number().int().min(1).max(512 * 1024),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      width: z.number().int().min(1).max(320),
      height: z.number().int().min(1).max(320),
      dataBase64: z.string().max(Math.ceil((512 * 1024) / 3) * 4),
    }),
    response: saveThumbnailResponse,
    async handler(ctx, args): Promise<z.infer<typeof saveThumbnailResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return {
          ok: false,
          error: "文件不存在或已被删除，缩略图未保存。",
          code: "NOT_FOUND",
          stage: "backend",
        };
      }
      if (previewKind(row) !== "image") {
        return {
          ok: false,
          error: "只有图片文件可以保存缩略图。",
          code: "NOT_IMAGE",
          stage: "backend",
        };
      }
      const bytes = base64ToBytes(args.dataBase64);
      if (!bytes || bytes.length !== args.size) {
        return {
          ok: false,
          error: "缩略图字节数与声明不一致，未保存。",
          code: "SIZE_MISMATCH",
          stage: "backend",
        };
      }
      const isJpeg =
        bytes.length >= 4 &&
        bytes[0] === 0xff &&
        bytes[1] === 0xd8 &&
        bytes[2] === 0xff &&
        bytes[bytes.length - 2] === 0xff &&
        bytes[bytes.length - 1] === 0xd9;
      if (!isJpeg) {
        return {
          ok: false,
          error: "缩略图不是 JPEG 内容，未保存。",
          code: "CONTENT_TYPE_REJECTED",
          stage: "backend",
        };
      }
      if ((await sha256Hex(bytes)) !== args.sha256) {
        return {
          ok: false,
          error: "缩略图 SHA-256 与声明不一致，未保存。",
          code: "HASH_MISMATCH",
          stage: "backend",
        };
      }
      const previousThumbnail = await getThumbnailRow(ctx, row.id);
      const blobKey = `thumbs/${row.id}.jpg`;
      try {
        await ctx.blobs.put(blobKey, bytes, {
          contentType: "image/jpeg",
          public: false,
        });
      } catch (error) {
        const failure = classifyBlobPutError(error);
        return {
          ok: false,
          error: `缩略图写入存储失败（${failure.label}），原件不受影响。`,
          code: failure.code,
          stage: "blob",
        };
      }
      const head = await ctx.blobs.head(blobKey).catch(() => null);
      if (!head || head.sizeBytes !== args.size) {
        return {
          ok: false,
          error: "缩略图保存后无法确认（blob 存储），未产生缩略图记录，原件不受影响。",
          code: "BLOB_PUT_UNCONFIRMED",
          stage: "blob",
        };
      }
      const now = new Date();
      await ctx
        .db<typeof schema>()
        .insert(schema.thumbnails)
        .values({
          fileId: row.id,
          blobKey,
          size: args.size,
          sha256: args.sha256,
          width: args.width,
          height: args.height,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.thumbnails.fileId,
          set: {
            blobKey,
            size: args.size,
            sha256: args.sha256,
            width: args.width,
            height: args.height,
            updatedAt: now,
          },
        });
      // Replacing a thumbnail that a sprite sheet was built from
      // invalidates that sheet immediately; a first-time backfill
      // (no previous thumbnail) cannot be in any sheet yet.
      if (previousThumbnail && previousThumbnail.sha256 !== args.sha256) {
        await invalidateSpriteSheetsForFiles(ctx, [row.id]);
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        thumbnailSize: args.size,
        message: "缩略图已保存为关联私有对象。",
      };
    },
  }),

  getSpriteAtlas: defineAction({
    description:
      "Returns every active cloud thumbnail sprite sheet (batches of up to 25 photos composed by the owner's browser into private WebP/JPEG atlases, slot 0 = newest batch) with short-lived private URLs and per-file coordinates, after re-checking every member is still active and unchanged; a stale or mismatched sheet is invalidated and omitted so its tiles fall back to individual thumbnails. Owner only.",
    request: z.object({}),
    response: spriteAtlasResponse,
    async handler(ctx): Promise<z.infer<typeof spriteAtlasResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", forbidden: true };
      }
      const db = ctx.db<typeof schema>();
      // Retry cleanup of any stale sheet whose blob delete failed
      // earlier; stale sheets are never issued meanwhile.
      const staleRows = await db
        .select()
        .from(schema.spriteSheets)
        .where(eq(schema.spriteSheets.status, "stale"))
        .limit(20);
      for (const stale of staleRows) {
        await retireSpriteSheet(ctx, stale);
      }
      const sheets: z.infer<typeof spriteSheetInfoSchema>[] = [];
      for (const sheet of await activeSpriteSheets(ctx)) {
        const items = await spriteItemRows(ctx, sheet.id);
        // Defense in depth: never issue a sheet containing a photo
        // that was trashed, purged or changed since it was built,
        // even if an invalidation hook was somehow missed. Only
        // the offending batch is retired; other batches keep
        // serving so one trashed photo cannot slow the whole album.
        let valid = items.length === sheet.itemCount && items.length > 0;
        if (valid) {
          const fileRows = await db
            .select()
            .from(schema.files)
            .where(inArray(schema.files.id, items.map((item) => item.fileId)));
          const thumbRows = await db
            .select()
            .from(schema.thumbnails)
            .where(inArray(schema.thumbnails.fileId, items.map((item) => item.fileId)));
          const fileById = new Map(fileRows.map((row) => [row.id, row]));
          const thumbById = new Map(thumbRows.map((row) => [row.fileId, row]));
          valid = items.every((item) => {
            const file = fileById.get(item.fileId);
            const thumb = thumbById.get(item.fileId);
            return (
              file !== undefined &&
              file.deletedAt === null &&
              file.sha256 === item.fileSha256 &&
              thumb !== undefined &&
              thumb.sha256 === item.thumbSha256
            );
          });
        }
        const head = valid
          ? await ctx.blobs.head(sheet.blobKey).catch(() => null)
          : null;
        if (!valid || !head || head.sizeBytes !== sheet.size) {
          await retireSpriteSheet(ctx, sheet);
          continue;
        }
        try {
          const url = await ctx.blobs.getUrl(sheet.blobKey, {
            expiresInSeconds: BLOB_URL_TTL_SECONDS,
          });
          sheets.push({
            id: sheet.id,
            batchSlot: sheet.batchSlot,
            version: sheet.version,
            format: sheet.format,
            size: sheet.size,
            sha256: sheet.sha256,
            width: sheet.width,
            height: sheet.height,
            cellSize: sheet.cellSize,
            columns: sheet.columns,
            rows: sheet.rows,
            itemCount: sheet.itemCount,
            createdAt: sheet.createdAt.toISOString(),
            url,
            items: items.map((item) => ({
              fileId: item.fileId,
              position: item.position,
              x: item.x,
              y: item.y,
              width: item.width,
              height: item.height,
              aspect: item.aspectMilli / 1000,
              fileSha256: item.fileSha256,
              thumbSha256: item.thumbSha256,
            })),
          });
        } catch {
          // One unissuable batch falls back to individual
          // thumbnails; the rest of the album stays fast.
        }
      }
      const usageRows = await db.select().from(schema.spriteSheets).limit(100);
      return {
        ok: true,
        sheet: sheets.find((sheet) => sheet.batchSlot === 0) ?? sheets[0] ?? null,
        sheets,
        spriteBytes: usageRows.reduce((sum, row) => sum + row.size, 0),
        staleCount: usageRows.filter((row) => row.status === "stale").length,
      };
    },
  }),

  saveSpriteSheet: defineAction({
    description:
      "Stores a browser-composed thumbnail sprite sheet (one batch of up to 25 active photos in a numbered slot, 240-320px cells, WebP or JPEG, at most 2 MiB) as a private object with per-file coordinates and content versions, after validating every member is still active and unchanged; the new version is confirmed before it replaces the previous active sheet in the same slot. Originals and individual thumbnails are untouched. Owner only.",
    request: z.object({
      batchSlot: z.number().int().min(0).max(SPRITE_MAX_SLOT).default(0),
      format: z.enum(["webp", "jpeg"]),
      size: z.number().int().min(1).max(SPRITE_MAX_BYTES),
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      width: z.number().int().min(1).max(3200),
      height: z.number().int().min(1).max(3200),
      cellSize: z.number().int().min(240).max(320),
      columns: z.number().int().min(1).max(8),
      rows: z.number().int().min(1).max(8),
      items: z
        .array(
          z.object({
            fileId: z.string().min(1).max(64),
            x: z.number().int().min(0).max(3200),
            y: z.number().int().min(0).max(3200),
            width: z.number().int().min(1).max(320),
            height: z.number().int().min(1).max(320),
            aspect: z.number().min(0.05).max(20),
            fileSha256: z.string().regex(/^[0-9a-f]{64}$/),
            thumbSha256: z.string().regex(/^[0-9a-f]{64}$/),
          }),
        )
        .min(1)
        .max(SPRITE_MAX_ITEMS),
      dataBase64: z.string().max(Math.ceil(SPRITE_MAX_BYTES / 3) * 4),
    }),
    response: saveSpriteResponse,
    async handler(ctx, args): Promise<z.infer<typeof saveSpriteResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const fail = (error: string, code: string) => ({
        ok: false as const,
        error,
        code,
        stage: "backend" as const,
      });
      if (args.columns * args.cellSize !== args.width || args.rows * args.cellSize !== args.height) {
        return fail("图集尺寸与格子规格不一致，未保存。", "SPRITE_GEOMETRY_MISMATCH");
      }
      if (args.items.length > args.columns * args.rows) {
        return fail("图集照片数超过格子数，未保存。", "SPRITE_GEOMETRY_MISMATCH");
      }
      const seen = new Set<string>();
      for (const item of args.items) {
        if (seen.has(item.fileId)) {
          return fail("图集包含重复照片，未保存。", "SPRITE_DUPLICATE_ITEM");
        }
        seen.add(item.fileId);
        if (
          item.x + item.width > args.width ||
          item.y + item.height > args.height ||
          item.width > args.cellSize ||
          item.height > args.cellSize
        ) {
          return fail("图集坐标超出范围，未保存。", "SPRITE_GEOMETRY_MISMATCH");
        }
      }
      for (let i = 0; i < args.items.length; i++) {
        for (let j = i + 1; j < args.items.length; j++) {
          const a = args.items[i];
          const b = args.items[j];
          if (!a || !b) continue;
          const overlap =
            a.x < b.x + b.width &&
            b.x < a.x + a.width &&
            a.y < b.y + b.height &&
            b.y < a.y + a.height;
          if (overlap) {
            return fail("图集坐标重叠，未保存。", "SPRITE_GEOMETRY_MISMATCH");
          }
        }
      }
      // Every member must still be an active photo whose content
      // and thumbnail versions match what the browser composed.
      const db = ctx.db<typeof schema>();
      const fileRows = await db
        .select()
        .from(schema.files)
        .where(inArray(schema.files.id, args.items.map((item) => item.fileId)));
      const thumbRows = await db
        .select()
        .from(schema.thumbnails)
        .where(inArray(schema.thumbnails.fileId, args.items.map((item) => item.fileId)));
      const fileById = new Map(fileRows.map((row) => [row.id, row]));
      const thumbById = new Map(thumbRows.map((row) => [row.fileId, row]));
      for (const item of args.items) {
        const file = fileById.get(item.fileId);
        const thumb = thumbById.get(item.fileId);
        if (
          !file ||
          file.deletedAt !== null ||
          fileCategory(file) !== "photo" ||
          file.sha256 !== item.fileSha256 ||
          !thumb ||
          thumb.sha256 !== item.thumbSha256
        ) {
          return fail(
            "图集成员已变化（移入回收站、内容或缩略图版本不一致），未保存，旧图集保持不变。",
            "SPRITE_MEMBER_CHANGED",
          );
        }
      }
      const bytes = base64ToBytes(args.dataBase64);
      if (!bytes || bytes.length !== args.size) {
        return fail("图集字节数与声明不一致，未保存。", "SIZE_MISMATCH");
      }
      const isWebp =
        bytes.length >= 12 &&
        bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
        bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
      const isJpeg =
        bytes.length >= 4 &&
        bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff &&
        bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9;
      if ((args.format === "webp" && !isWebp) || (args.format === "jpeg" && !isJpeg)) {
        return fail("图集内容与声明格式不一致，未保存。", "CONTENT_TYPE_REJECTED");
      }
      if ((await sha256Hex(bytes)) !== args.sha256) {
        return fail("图集 SHA-256 与声明不一致，未保存。", "HASH_MISMATCH");
      }
      const previous = await activeSpriteSheet(ctx, args.batchSlot);
      const version = (previous?.version ?? 0) + 1;
      const id = crypto.randomUUID();
      const blobKey = `sprites/${id}.${args.format === "webp" ? "webp" : "jpg"}`;
      try {
        await ctx.blobs.put(blobKey, bytes, {
          contentType: args.format === "webp" ? "image/webp" : "image/jpeg",
          public: false,
        });
      } catch (error) {
        const failure = classifyBlobPutError(error);
        return {
          ok: false,
          error: `图集写入存储失败（${failure.label}），旧图集与原件不受影响。`,
          code: failure.code,
          stage: "blob",
        };
      }
      const head = await ctx.blobs.head(blobKey).catch(() => null);
      if (!head || head.sizeBytes !== args.size) {
        await ctx.blobs.delete(blobKey).catch(() => undefined);
        return {
          ok: false,
          error: "图集保存后无法确认（blob 存储），未切换版本，旧图集保持不变。",
          code: "BLOB_PUT_UNCONFIRMED",
          stage: "blob",
        };
      }
      const now = new Date();
      try {
        await db.insert(schema.spriteSheets).values({
          id,
          batchSlot: args.batchSlot,
          version,
          status: "active",
          blobKey,
          size: args.size,
          sha256: args.sha256,
          format: args.format,
          width: args.width,
          height: args.height,
          cellSize: args.cellSize,
          columns: args.columns,
          rows: args.rows,
          itemCount: args.items.length,
          createdAt: now,
          updatedAt: now,
        });
        await db.insert(schema.spriteItems).values(
          args.items.map((item, position) => ({
            sheetId: id,
            fileId: item.fileId,
            position,
            x: item.x,
            y: item.y,
            width: item.width,
            height: item.height,
            aspectMilli: Math.round(item.aspect * 1000),
            fileSha256: item.fileSha256,
            thumbSha256: item.thumbSha256,
          })),
        );
      } catch {
        // Roll back the half-written sheet; the previous active
        // version (if any) was never touched.
        await db.delete(schema.spriteItems).where(eq(schema.spriteItems.sheetId, id));
        await db.delete(schema.spriteSheets).where(eq(schema.spriteSheets.id, id));
        await ctx.blobs.delete(blobKey).catch(() => undefined);
        return fail("图集记录写入失败，未切换版本，旧图集保持不变。", "SPRITE_RECORD_FAILED");
      }
      // Safe version switch: the new sheet is stored and recorded,
      // only now retire the previous active sheet.
      if (previous) {
        await retireSpriteSheet(ctx, previous);
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        version,
        size: args.size,
        itemCount: args.items.length,
        message: `图集 v${version} 已保存（${args.items.length} 张照片合成一张私有图集）。`,
      };
    },
  }),

  deleteSpriteSheet: defineAction({
    description:
      "Deletes active thumbnail sprite sheets (private objects and records) — one numbered batch slot when batchSlot is given, otherwise every batch — so the album returns to individual thumbnails; originals and individual thumbnails are untouched. Owner only.",
    request: z.object({
      batchSlot: z.number().int().min(0).max(SPRITE_MAX_SLOT).optional(),
    }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const targets =
        args.batchSlot === undefined
          ? await activeSpriteSheets(ctx)
          : [await activeSpriteSheet(ctx, args.batchSlot)].filter(
              (sheet): sheet is SpriteSheetRow => sheet !== null,
            );
      if (targets.length === 0) {
        return { ok: true, affected: 0, message: "当前没有图集。" };
      }
      let retired = 0;
      for (const sheet of targets) {
        if (await retireSpriteSheet(ctx, sheet)) retired++;
      }
      ctx.invalidateQueries();
      return retired === targets.length
        ? {
            ok: true,
            affected: retired,
            message: `已删除 ${retired} 张图集，相册恢复逐张读取缩略图；原件与缩略图不受影响。`,
          }
        : {
            ok: false,
            error: "图集已失效不再下发，但私有对象删除失败，将在下次读取时重试清理。",
            code: "BLOB_DELETE_FAILED",
            stage: "blob",
          };
    },
  }),

  downloadFile: defineAction({
    description:
      "Issues short-lived private part URLs plus the size/SHA-256 baseline and change-guard so the owner's browser can download the unmodified original (merging chunked parts from raw bytes) and verify it before saving. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: downloadResponse,
    async handler(ctx, args): Promise<z.infer<typeof downloadResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", file: null };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return {
          ok: false,
          error: "文件不存在或已被删除。",
          code: "NOT_FOUND",
          stage: "backend",
          file: null,
        };
      }
      const file = toFileInfo(row);
      const parts = await partsForFile(ctx, row);
      if (!parts.ok) {
        return { ok: false, error: parts.error, code: parts.code, stage: parts.stage, file };
      }
      return {
        ok: true,
        file,
        parts: parts.parts,
        guard: parts.guard,
        sha256: row.sha256,
        size: row.size,
      };
    },
  }),

  createFolder: defineAction({
    description:
      "Creates a logical folder (optionally inside another folder). Folder names must be unique among siblings; metadata only, no stored objects are touched. Owner only.",
    request: z.object({
      name: z.string().trim().min(1).max(255),
      parentId: z.string().min(1).max(64).nullable().default(null),
    }),
    response: folderResponse,
    async handler(ctx, args): Promise<z.infer<typeof folderResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const name = args.name.normalize("NFC");
      if (!validFileName(name)) {
        return { ok: false, error: `文件夹名不合法：「${args.name}」。`, code: "BAD_NAME", stage: "backend" };
      }
      const folders = await allFolderRows(ctx);
      if (args.parentId) {
        const parent = folders.find((folder) => folder.id === args.parentId);
        if (!parent || parent.deletedAt !== null) {
          return { ok: false, error: "上级文件夹不存在或已在回收站。", code: "FOLDER_NOT_FOUND", stage: "backend" };
        }
        if (folderDepth(folders, args.parentId) >= 10) {
          return { ok: false, error: "文件夹层级已达 10 层上限。", code: "TOO_DEEP", stage: "backend" };
        }
      }
      const siblingTaken = folders.some(
        (folder) =>
          folder.parentId === args.parentId && folder.deletedAt === null && folder.name === name,
      );
      if (siblingTaken) {
        return {
          ok: false,
          error: `同目录已存在文件夹「${name}」，未创建。`,
          code: "DUPLICATE_NAME",
          stage: "backend",
        };
      }
      const now = new Date();
      const folder: FolderRow = {
        id: crypto.randomUUID(),
        name,
        parentId: args.parentId,
        deletedAt: null,
        trashRootId: null,
        createdAt: now,
        updatedAt: now,
      };
      await ctx.db<typeof schema>().insert(schema.folders).values(folder);
      ctx.invalidateQueries();
      return { ok: true, folder: toFolderInfo(folder), message: `已新建文件夹「${name}」。` };
    },
  }),

  renameFolder: defineAction({
    description:
      "Renames a logical folder; sibling name conflicts are refused, never silently merged. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      name: z.string().trim().min(1).max(255),
    }),
    response: folderResponse,
    async handler(ctx, args): Promise<z.infer<typeof folderResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const name = args.name.normalize("NFC");
      if (!validFileName(name)) {
        return { ok: false, error: `文件夹名不合法：「${args.name}」。`, code: "BAD_NAME", stage: "backend" };
      }
      const folder = await getFolderRow(ctx, args.id);
      if (!folder) {
        return { ok: false, error: "文件夹不存在。", code: "NOT_FOUND", stage: "backend" };
      }
      const folders = await allFolderRows(ctx);
      const conflict = folders.some(
        (other) =>
          other.id !== folder.id &&
          other.parentId === folder.parentId &&
          other.deletedAt === null &&
          other.name === name,
      );
      if (conflict) {
        return {
          ok: false,
          error: `同目录已存在文件夹「${name}」，未重命名。`,
          code: "DUPLICATE_NAME",
          stage: "backend",
        };
      }
      const now = new Date();
      await ctx
        .db<typeof schema>()
        .update(schema.folders)
        .set({ name, updatedAt: now })
        .where(eq(schema.folders.id, folder.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        folder: toFolderInfo({ ...folder, name, updatedAt: now }),
        message: `已重命名为「${name}」。`,
      };
    },
  }),

  moveFolder: defineAction({
    description:
      "Moves a logical folder under another folder or to the root, refusing cycles and sibling name conflicts. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      parentId: z.string().min(1).max(64).nullable(),
    }),
    response: folderResponse,
    async handler(ctx, args): Promise<z.infer<typeof folderResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const folder = await getFolderRow(ctx, args.id);
      if (!folder || folder.deletedAt !== null) {
        return { ok: false, error: "文件夹不存在或已在回收站。", code: "NOT_FOUND", stage: "backend" };
      }
      const folders = await allFolderRows(ctx);
      if (args.parentId) {
        const parent = folders.find((item) => item.id === args.parentId);
        if (!parent || parent.deletedAt !== null) {
          return { ok: false, error: "目标文件夹不存在或已在回收站。", code: "FOLDER_NOT_FOUND", stage: "backend" };
        }
        if (subtreeFolderIds(folders, folder.id).includes(args.parentId)) {
          return {
            ok: false,
            error: "不能把文件夹移动到它自己或其子文件夹里。",
            code: "FOLDER_CYCLE",
            stage: "backend",
          };
        }
        if (folderDepth(folders, args.parentId) >= 10) {
          return { ok: false, error: "目标位置层级已达 10 层上限。", code: "TOO_DEEP", stage: "backend" };
        }
      }
      const conflict = folders.some(
        (other) =>
          other.id !== folder.id &&
          other.parentId === args.parentId &&
          other.deletedAt === null &&
          other.name === folder.name,
      );
      if (conflict) {
        return {
          ok: false,
          error: `目标目录已存在文件夹「${folder.name}」，未移动。`,
          code: "DUPLICATE_NAME",
          stage: "backend",
        };
      }
      const now = new Date();
      await ctx
        .db<typeof schema>()
        .update(schema.folders)
        .set({ parentId: args.parentId, updatedAt: now })
        .where(eq(schema.folders.id, folder.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        folder: toFolderInfo({ ...folder, parentId: args.parentId, updatedAt: now }),
        message: `已移动文件夹「${folder.name}」。`,
      };
    },
  }),

  trashFolder: defineAction({
    description:
      "Moves a folder subtree (subfolders and contained files not already trashed) to the trash by metadata only; stored originals are untouched and everything can be restored together. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const folder = await getFolderRow(ctx, args.id);
      if (!folder) {
        return { ok: false, error: "文件夹不存在。", code: "NOT_FOUND", stage: "backend" };
      }
      if (folder.deletedAt !== null) {
        return { ok: false, error: `文件夹「${folder.name}」已在回收站。`, code: "ALREADY_IN_TRASH", stage: "backend" };
      }
      const folders = await allFolderRows(ctx);
      const subtree = subtreeFolderIds(folders, folder.id);
      const now = new Date();
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.folders)
        .set({ deletedAt: now, trashRootId: folder.id, updatedAt: now })
        .where(and(inArray(schema.folders.id, subtree), isNull(schema.folders.deletedAt)));
      const contained = await db
        .select({ id: schema.files.id })
        .from(schema.files)
        .where(and(inArray(schema.files.folderId, subtree), isNull(schema.files.deletedAt)));
      if (contained.length > 0) {
        await db
          .update(schema.files)
          .set({ deletedAt: now, trashRootId: folder.id })
          .where(inArray(schema.files.id, contained.map((row) => row.id)));
        // Any sprite sheet containing a just-trashed photo is
        // invalidated immediately and never issued again.
        await invalidateSpriteSheetsForFiles(
          ctx,
          contained.map((row) => row.id),
        );
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: contained.length,
        message: `已将文件夹「${folder.name}」移到回收站（含 ${contained.length} 个文件），原件未删除，可整体还原。`,
      };
    },
  }),

  restoreFolder: defineAction({
    description:
      "Restores a trashed folder subtree (exactly what was trashed with it). If its parent is gone or trashed it returns to the root; a sibling name conflict is suffixed only when keep_both is chosen, otherwise refused. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      onConflict: z.enum(["fail", "keep_both"]).default("fail"),
    }),
    response: folderResponse,
    async handler(ctx, args): Promise<z.infer<typeof folderResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const folder = await getFolderRow(ctx, args.id);
      if (!folder) {
        return { ok: false, error: "文件夹不存在。", code: "NOT_FOUND", stage: "backend" };
      }
      if (folder.deletedAt === null) {
        return { ok: false, error: `文件夹「${folder.name}」不在回收站。`, code: "NOT_IN_TRASH", stage: "backend" };
      }
      const folders = await allFolderRows(ctx);
      const parent = folder.parentId
        ? folders.find((item) => item.id === folder.parentId)
        : undefined;
      const targetParentId = parent && parent.deletedAt === null ? parent.id : null;
      const siblingNames = new Set(
        folders
          .filter(
            (other) =>
              other.id !== folder.id &&
              other.parentId === targetParentId &&
              other.deletedAt === null,
          )
          .map((other) => other.name),
      );
      let finalName = folder.name;
      if (siblingNames.has(folder.name)) {
        if (args.onConflict !== "keep_both") {
          return {
            ok: false,
            error: `目标目录已存在文件夹「${folder.name}」，未还原。可选择保留两份（自动加后缀）或取消。`,
            code: "DUPLICATE_NAME",
            stage: "backend",
          };
        }
        finalName = suffixedName(folder.name, siblingNames);
      }
      const now = new Date();
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.folders)
        .set({ deletedAt: null, trashRootId: null, updatedAt: now })
        .where(eq(schema.folders.trashRootId, folder.id));
      await db
        .update(schema.files)
        .set({ deletedAt: null, trashRootId: null })
        .where(eq(schema.files.trashRootId, folder.id));
      await db
        .update(schema.folders)
        .set({ name: finalName, parentId: targetParentId, updatedAt: now })
        .where(eq(schema.folders.id, folder.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        folder: toFolderInfo({
          ...folder,
          name: finalName,
          parentId: targetParentId,
          deletedAt: null,
          trashRootId: null,
          updatedAt: now,
        }),
        message:
          targetParentId === folder.parentId
            ? `已还原文件夹「${finalName}」。`
            : `已还原文件夹「${finalName}」到根目录（原上级文件夹不在）。`,
      };
    },
  }),

  purgeFolder: defineAction({
    description:
      "Permanently deletes a trashed folder subtree: only files trashed with that folder are purged (objects, manifest, record); files trashed individually beforehand stay in the trash. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const folder = await getFolderRow(ctx, args.id);
      if (!folder) {
        return { ok: false, error: "文件夹不存在。", code: "NOT_FOUND", stage: "backend" };
      }
      if (folder.deletedAt === null) {
        return {
          ok: false,
          error: `文件夹「${folder.name}」不在回收站，未永久删除。请先移到回收站再单独确认。`,
          code: "NOT_IN_TRASH",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      const contained = await db
        .select()
        .from(schema.files)
        .where(eq(schema.files.trashRootId, folder.id));
      let purged = 0;
      for (const row of contained) {
        const failure = await purgeFileRecord(ctx, row);
        if (failure) {
          ctx.invalidateQueries();
          return { ok: false, error: failure, code: "BLOB_DELETE_FAILED", stage: "blob" };
        }
        purged++;
      }
      await db.delete(schema.folders).where(eq(schema.folders.trashRootId, folder.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: purged,
        message: `已永久删除文件夹「${folder.name}」及其中 ${purged} 个文件。`,
      };
    },
  }),

  renameFile: defineAction({
    description:
      "Renames one file by stable id. A name already taken is refused unless keep_both is chosen, which stores a suffixed name; nothing is ever silently overwritten. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      name: z.string().trim().min(1).max(255),
      onConflict: z.enum(["fail", "keep_both"]).default("fail"),
    }),
    response: uploadResponse,
    async handler(ctx, args): Promise<z.infer<typeof uploadResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const name = args.name.normalize("NFC");
      if (!validFileName(name)) {
        return { ok: false, error: `文件名不合法：「${args.name}」。`, code: "BAD_NAME", stage: "backend" };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return { ok: false, error: "文件不存在或已被删除。", code: "NOT_FOUND", stage: "backend" };
      }
      const taken = await takenFileNames(ctx, row.id);
      let finalName = name;
      if (taken.has(name)) {
        if (args.onConflict !== "keep_both") {
          return {
            ok: false,
            error: `已存在同名文件「${name}」，未重命名、未覆盖。可选择保留两份（自动加后缀）或取消。`,
            code: "DUPLICATE_NAME",
            stage: "backend",
          };
        }
        finalName = suffixedName(name, taken);
      }
      const now = new Date();
      await ctx
        .db<typeof schema>()
        .update(schema.files)
        .set({ name: finalName, updatedAt: now })
        .where(eq(schema.files.id, row.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        file: toFileInfo({ ...row, name: finalName, updatedAt: now }),
        message: `已重命名为「${finalName}」。`,
      };
    },
  }),

  moveFiles: defineAction({
    description:
      "Moves files (by stable ids) into a logical folder or the root. Metadata only; trashed files and missing/trashed target folders are refused. Owner only.",
    request: z.object({
      ids: z.array(z.string().min(1).max(64)).min(1).max(200),
      folderId: z.string().min(1).max(64).nullable(),
    }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      if (args.folderId) {
        const folder = await getFolderRow(ctx, args.folderId);
        if (!folder || folder.deletedAt !== null) {
          return { ok: false, error: "目标文件夹不存在或已在回收站，未移动。", code: "FOLDER_NOT_FOUND", stage: "backend" };
        }
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({ id: schema.files.id, deletedAt: schema.files.deletedAt })
        .from(schema.files)
        .where(inArray(schema.files.id, args.ids));
      const movable = rows.filter((row) => row.deletedAt === null).map((row) => row.id);
      if (movable.length === 0) {
        return { ok: false, error: "所选文件不存在或已在回收站，未移动。", code: "NOT_FOUND", stage: "backend" };
      }
      await db
        .update(schema.files)
        .set({ folderId: args.folderId, updatedAt: new Date() })
        .where(inArray(schema.files.id, movable));
      ctx.invalidateQueries();
      return { ok: true, affected: movable.length, message: `已移动 ${movable.length} 个文件。` };
    },
  }),

  setFavorite: defineAction({
    description: "Marks or unmarks files as favorites by stable ids. Owner only.",
    request: z.object({
      ids: z.array(z.string().min(1).max(64)).min(1).max(200),
      favorite: z.boolean(),
    }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({ id: schema.files.id })
        .from(schema.files)
        .where(and(inArray(schema.files.id, args.ids), isNull(schema.files.deletedAt)));
      if (rows.length === 0) {
        return { ok: false, error: "所选文件不存在或已在回收站。", code: "NOT_FOUND", stage: "backend" };
      }
      await db
        .update(schema.files)
        .set({ favorite: args.favorite })
        .where(inArray(schema.files.id, rows.map((row) => row.id)));
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: rows.length,
        message: args.favorite ? `已收藏 ${rows.length} 个文件。` : `已取消收藏 ${rows.length} 个文件。`,
      };
    },
  }),

  trashFiles: defineAction({
    description:
      "Moves files to the trash by metadata only; originals stay stored and can be restored. Nothing is auto-emptied. Owner only.",
    request: z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(200) }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({ id: schema.files.id })
        .from(schema.files)
        .where(and(inArray(schema.files.id, args.ids), isNull(schema.files.deletedAt)));
      if (rows.length === 0) {
        return { ok: false, error: "所选文件不存在或已在回收站。", code: "NOT_FOUND", stage: "backend" };
      }
      await db
        .update(schema.files)
        .set({ deletedAt: new Date(), trashRootId: null })
        .where(inArray(schema.files.id, rows.map((row) => row.id)));
      // Any sprite sheet containing a just-trashed photo is
      // invalidated immediately and never issued again.
      await invalidateSpriteSheetsForFiles(ctx, rows.map((row) => row.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: rows.length,
        message: `已将 ${rows.length} 个文件移到回收站，可还原。`,
      };
    },
  }),

  restoreFiles: defineAction({
    description:
      "Restores trashed files. If a file's folder is gone or trashed it returns to the root. Names stay reserved while trashed, so restore never overwrites another file. Owner only.",
    request: z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(200) }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.files)
        .where(inArray(schema.files.id, args.ids));
      const trashed = rows.filter((row) => row.deletedAt !== null);
      if (trashed.length === 0) {
        return { ok: false, error: "所选文件不在回收站。", code: "NOT_IN_TRASH", stage: "backend" };
      }
      const folders = await allFolderRows(ctx);
      const liveFolderIds = new Set(
        folders.filter((folder) => folder.deletedAt === null).map((folder) => folder.id),
      );
      let toRoot = 0;
      for (const row of trashed) {
        const folderId = row.folderId && liveFolderIds.has(row.folderId) ? row.folderId : null;
        if (row.folderId && folderId === null) toRoot++;
        await db
          .update(schema.files)
          .set({ deletedAt: null, trashRootId: null, folderId })
          .where(eq(schema.files.id, row.id));
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: trashed.length,
        message:
          toRoot > 0
            ? `已还原 ${trashed.length} 个文件，其中 ${toRoot} 个原文件夹不在，已回到根目录。`
            : `已还原 ${trashed.length} 个文件。`,
      };
    },
  }),

  purgeFiles: defineAction({
    description:
      "Permanently deletes selected files that are already in the trash (objects, chunk manifest and record), refusing any file still referenced by an incomplete upload task. Owner only.",
    request: z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(200) }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.files)
        .where(inArray(schema.files.id, args.ids));
      const trashed = rows.filter((row) => row.deletedAt !== null);
      if (trashed.length === 0) {
        return {
          ok: false,
          error: "所选文件不在回收站，未永久删除。请先移到回收站再单独确认。",
          code: "NOT_IN_TRASH",
          stage: "backend",
        };
      }
      let purged = 0;
      for (const row of trashed) {
        const failure = await purgeFileRecord(ctx, row);
        if (failure) {
          ctx.invalidateQueries();
          return { ok: false, error: failure, code: "BLOB_DELETE_FAILED", stage: "blob" };
        }
        purged++;
      }
      ctx.invalidateQueries();
      return { ok: true, affected: purged, message: `已永久删除 ${purged} 个文件。` };
    },
  }),

  emptyTrash: defineAction({
    description:
      "Permanently deletes everything currently in the trash (files and folder subtrees) after explicit owner confirmation in the UI. Never runs automatically. Owner only.",
    request: z.object({ confirm: z.literal(true) }),
    response: batchResponse,
    async handler(ctx): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const trashedFiles = await db
        .select()
        .from(schema.files)
        .where(isNotNull(schema.files.deletedAt));
      let purged = 0;
      for (const row of trashedFiles) {
        if (row.deletedAt === null) continue;
        const failure = await purgeFileRecord(ctx, row);
        if (failure) {
          ctx.invalidateQueries();
          return { ok: false, error: failure, code: "BLOB_DELETE_FAILED", stage: "blob" };
        }
        purged++;
      }
      const trashedFolders = (await allFolderRows(ctx)).filter(
        (folder) => folder.deletedAt !== null,
      );
      if (trashedFolders.length > 0) {
        await db
          .delete(schema.folders)
          .where(inArray(schema.folders.id, trashedFolders.map((folder) => folder.id)));
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: purged,
        message: `回收站已清空：永久删除 ${purged} 个文件${trashedFolders.length > 0 ? `、${trashedFolders.length} 个文件夹` : ""}。`,
      };
    },
  }),

  getFileDetails: defineAction({
    description:
      "Returns full details for one file: hash baseline, storage kind, chunk manifest (part numbers, sizes, part hashes — never blob keys or URLs), and verification states/times. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: detailsResponse,
    async handler(ctx, args): Promise<z.infer<typeof detailsResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return { ok: false, error: "文件不存在或已被删除。", code: "NOT_FOUND", stage: "backend" };
      }
      const chunkRows =
        row.storageKind === "chunked" ? await getChunkRows(ctx, row.id) : [];
      return {
        ok: true,
        file: toFileInfo(row),
        chunks: chunkRows.map((chunk) => ({
          idx: chunk.idx,
          size: chunk.size,
          sha256: chunk.sha256,
        })),
      };
    },
  }),

  getAppearance: defineAction({
    description:
      "Returns the owner's saved appearance preference (UI template, light/dark/system mode, large/small album layout) for this Space, or null when none was saved yet. Owner only.",
    request: z.object({}),
    response: appearanceResponse,
    async handler(ctx): Promise<z.infer<typeof appearanceResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", forbidden: true };
      }
      const [row] = await ctx
        .db<typeof schema>()
        .select()
        .from(schema.settings)
        .where(eq(schema.settings.key, APPEARANCE_SETTING_KEY))
        .limit(1);
      if (!row) return { ok: true, appearance: null };
      try {
        const parsed = appearanceSchema.safeParse(JSON.parse(row.value));
        return { ok: true, appearance: parsed.success ? parsed.data : null };
      } catch {
        return { ok: true, appearance: null };
      }
    },
  }),

  saveAppearance: defineAction({
    description:
      "Saves the owner's appearance preference (UI template, light/dark/system mode, large/small album layout) in this Space's settings so it is remembered across reopen and devices. Owner only.",
    request: appearanceSchema,
    response: appearanceResponse,
    async handler(ctx, args): Promise<z.infer<typeof appearanceResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", forbidden: true };
      }
      const appearance = {
        template: args.template,
        mode: args.mode,
        album: args.album,
      };
      const now = new Date();
      await ctx
        .db<typeof schema>()
        .insert(schema.settings)
        .values({
          key: APPEARANCE_SETTING_KEY,
          value: JSON.stringify(appearance),
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { value: JSON.stringify(appearance), updatedAt: now },
        });
      return { ok: true, appearance };
    },
  }),

  setThumbCacheEnabled: defineAction({
    description:
      "Saves the owner's on-device thumbnail-cache switch in this Space's settings so reopening restores it even if the client's local storage was cleared. Only the boolean is stored; thumbnail bytes stay on the device. Owner only.",
    request: z.object({ enabled: z.boolean() }),
    response: thumbCacheResponse,
    async handler(ctx, args): Promise<z.infer<typeof thumbCacheResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend", forbidden: true };
      }
      const now = new Date();
      await ctx
        .db<typeof schema>()
        .insert(schema.settings)
        .values({
          key: THUMB_CACHE_SETTING_KEY,
          value: args.enabled ? "1" : "0",
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: schema.settings.key,
          set: { value: args.enabled ? "1" : "0", updatedAt: now },
        });
      return { ok: true, enabled: args.enabled };
    },
  }),

  /* ---------- V6: custom albums (logical links only) ---------- */

  listAlbums: defineAction({
    description:
      "Lists the owner's custom photo albums with valid (non-trashed) photo counts and effective covers (chosen cover, else first valid member). Albums are logical links — originals are never copied. Owner only.",
    request: z.object({}),
    response: albumsResponse,
    async handler(ctx): Promise<z.infer<typeof albumsResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const albumRows = await db
        .select()
        .from(schema.albums)
        .orderBy(asc(schema.albums.createdAt))
        .limit(500);
      const itemRows = await db
        .select()
        .from(schema.albumItems)
        .orderBy(asc(schema.albumItems.position))
        .limit(20000);
      const fileRows = await db
        .select()
        .from(schema.files)
        .where(isNull(schema.files.deletedAt))
        .limit(5000);
      const fileById = new Map(fileRows.map((row) => [row.id, row]));
      const thumbRows = await db.select().from(schema.thumbnails).limit(5000);
      const thumbById = new Map(thumbRows.map((row) => [row.fileId, row]));
      const albums = albumRows.map((album) => {
        const members = itemRows
          .filter((item) => item.albumId === album.id)
          .map((item) => fileById.get(item.fileId))
          .filter(
            (row): row is FileRow =>
              row !== undefined && fileCategory(row) === "photo",
          );
        const chosen =
          album.coverFileId !== null
            ? members.find((row) => row.id === album.coverFileId) ?? null
            : null;
        const cover = chosen ?? members[0] ?? null;
        return {
          id: album.id,
          name: album.name,
          coverFileId: album.coverFileId,
          effectiveCoverFileId: cover?.id ?? null,
          cover: cover
            ? toFileInfo(cover, thumbById.get(cover.id) ?? null)
            : null,
          photoCount: members.length,
          createdAt: album.createdAt.toISOString(),
          updatedAt: album.updatedAt.toISOString(),
        };
      });
      return { ok: true, albums };
    },
  }),

  createAlbum: defineAction({
    description:
      "Creates an empty custom photo album (logical collection; no files are copied). Owner only.",
    request: z.object({ name: z.string().trim().min(1).max(120) }),
    response: albumResponse,
    async handler(ctx, args): Promise<z.infer<typeof albumResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const name = args.name.normalize("NFC");
      if (!validFileName(name)) {
        return { ok: false, error: `相册名不合法：「${args.name}」。`, code: "BAD_NAME", stage: "backend" };
      }
      const now = new Date();
      const album: AlbumRow = {
        id: crypto.randomUUID(),
        name,
        coverFileId: null,
        createdAt: now,
        updatedAt: now,
      };
      await ctx.db<typeof schema>().insert(schema.albums).values(album);
      ctx.invalidateQueries();
      return {
        ok: true,
        album: {
          id: album.id,
          name: album.name,
          coverFileId: null,
          effectiveCoverFileId: null,
          cover: null,
          photoCount: 0,
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
        message: `已新建相册「${name}」。`,
      };
    },
  }),

  renameAlbum: defineAction({
    description: "Renames one custom photo album. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      name: z.string().trim().min(1).max(120),
    }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const name = args.name.normalize("NFC");
      if (!validFileName(name)) {
        return { ok: false, error: `相册名不合法：「${args.name}」。`, code: "BAD_NAME", stage: "backend" };
      }
      const album = await getAlbumRow(ctx, args.id);
      if (!album) {
        return { ok: false, error: "相册不存在。", code: "ALBUM_NOT_FOUND", stage: "backend" };
      }
      await ctx
        .db<typeof schema>()
        .update(schema.albums)
        .set({ name, updatedAt: new Date() })
        .where(eq(schema.albums.id, album.id));
      ctx.invalidateQueries();
      return { ok: true, affected: 1, message: `相册已重命名为「${name}」。` };
    },
  }),

  deleteAlbum: defineAction({
    description:
      "Deletes one custom album and its logical links only — photo originals, thumbnails and other albums are untouched. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const album = await getAlbumRow(ctx, args.id);
      if (!album) {
        return { ok: false, error: "相册不存在。", code: "ALBUM_NOT_FOUND", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const items = await db
        .select({ fileId: schema.albumItems.fileId })
        .from(schema.albumItems)
        .where(eq(schema.albumItems.albumId, album.id));
      await db.delete(schema.albumItems).where(eq(schema.albumItems.albumId, album.id));
      await db.delete(schema.albums).where(eq(schema.albums.id, album.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: items.length,
        message: `已删除相册「${album.name}」（${items.length} 张照片的关联已移除，原件未删除）。`,
      };
    },
  }),

  setAlbumCover: defineAction({
    description:
      "Sets (or clears, with null) a custom album's cover photo; the photo must be a current non-trashed member. When the cover later becomes invalid the first valid member is used automatically. Owner only.",
    request: z.object({
      albumId: z.string().min(1).max(64),
      fileId: z.string().min(1).max(64).nullable(),
    }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const album = await getAlbumRow(ctx, args.albumId);
      if (!album) {
        return { ok: false, error: "相册不存在。", code: "ALBUM_NOT_FOUND", stage: "backend" };
      }
      if (args.fileId) {
        const db = ctx.db<typeof schema>();
        const [item] = await db
          .select()
          .from(schema.albumItems)
          .where(
            and(
              eq(schema.albumItems.albumId, album.id),
              eq(schema.albumItems.fileId, args.fileId),
            ),
          )
          .limit(1);
        const file = await getFileRow(ctx, args.fileId);
        if (!item || !file || file.deletedAt !== null || fileCategory(file) !== "photo") {
          return {
            ok: false,
            error: "封面照片不在此相册中或已在回收站，未设置。",
            code: "NOT_IN_ALBUM",
            stage: "backend",
          };
        }
      }
      await ctx
        .db<typeof schema>()
        .update(schema.albums)
        .set({ coverFileId: args.fileId, updatedAt: new Date() })
        .where(eq(schema.albums.id, album.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: 1,
        message: args.fileId ? "相册封面已更新。" : "已恢复默认封面（相册第一张有效照片）。",
      };
    },
  }),

  addPhotosToAlbum: defineAction({
    description:
      "Adds non-trashed photos to a custom album by logical link (already-linked photos are skipped; originals are never copied). Owner only.",
    request: z.object({
      albumId: z.string().min(1).max(64),
      fileIds: z.array(z.string().min(1).max(64)).min(1).max(500),
    }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const album = await getAlbumRow(ctx, args.albumId);
      if (!album) {
        return { ok: false, error: "相册不存在。", code: "ALBUM_NOT_FOUND", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const uniqueIds = [...new Set(args.fileIds)];
      const rows = await db
        .select()
        .from(schema.files)
        .where(inArray(schema.files.id, uniqueIds));
      const rowById = new Map(rows.map((row) => [row.id, row]));
      const valid = uniqueIds
        .map((id) => rowById.get(id))
        .filter(
          (row): row is FileRow =>
            row !== undefined &&
            row.deletedAt === null &&
            fileCategory(row) === "photo",
        );
      if (valid.length === 0) {
        return { ok: false, error: "所选照片不存在或已在回收站，未加入相册。", code: "NOT_FOUND", stage: "backend" };
      }
      const existing = await db
        .select()
        .from(schema.albumItems)
        .where(eq(schema.albumItems.albumId, album.id));
      const existingIds = new Set(existing.map((item) => item.fileId));
      let nextPosition =
        existing.reduce((max, item) => Math.max(max, item.position), -1) + 1;
      const now = new Date();
      let added = 0;
      for (const row of valid) {
        if (existingIds.has(row.id)) continue;
        await db.insert(schema.albumItems).values({
          albumId: album.id,
          fileId: row.id,
          position: nextPosition++,
          addedAt: now,
        });
        added++;
      }
      await db
        .update(schema.albums)
        .set({ updatedAt: now })
        .where(eq(schema.albums.id, album.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: added,
        message:
          added > 0
            ? `已将 ${added} 张照片加入相册「${album.name}」${valid.length > added ? `（${valid.length - added} 张已在相册中）` : ""}。`
            : `所选照片已在相册「${album.name}」中。`,
      };
    },
  }),

  removePhotosFromAlbum: defineAction({
    description:
      "Removes photos from a custom album by deleting logical links only — originals stay in the drive. Owner only.",
    request: z.object({
      albumId: z.string().min(1).max(64),
      fileIds: z.array(z.string().min(1).max(64)).min(1).max(500),
    }),
    response: batchResponse,
    async handler(ctx, args): Promise<z.infer<typeof batchResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const album = await getAlbumRow(ctx, args.albumId);
      if (!album) {
        return { ok: false, error: "相册不存在。", code: "ALBUM_NOT_FOUND", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const items = await db
        .select({ fileId: schema.albumItems.fileId })
        .from(schema.albumItems)
        .where(
          and(
            eq(schema.albumItems.albumId, album.id),
            inArray(schema.albumItems.fileId, [...new Set(args.fileIds)]),
          ),
        );
      if (items.length === 0) {
        return { ok: false, error: "所选照片不在此相册中。", code: "NOT_IN_ALBUM", stage: "backend" };
      }
      await db
        .delete(schema.albumItems)
        .where(
          and(
            eq(schema.albumItems.albumId, album.id),
            inArray(schema.albumItems.fileId, items.map((item) => item.fileId)),
          ),
        );
      if (album.coverFileId && items.some((item) => item.fileId === album.coverFileId)) {
        await db
          .update(schema.albums)
          .set({ coverFileId: null, updatedAt: new Date() })
          .where(eq(schema.albums.id, album.id));
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        affected: items.length,
        message: `已从相册「${album.name}」移除 ${items.length} 张照片（原件未删除）。`,
      };
    },
  }),

  /* ---------- V6: duplicate detection (trusted SHA-256 only) ---------- */

  checkDuplicateContent: defineAction({
    description:
      "Checks whether an identical file already exists by full SHA-256 + size, considering only active files whose stored hash is trusted (server-computed or browser-verified). Returns matches with locations; never deletes or overwrites anything. Owner only.",
    request: z.object({
      sha256: z.string().regex(/^[0-9a-f]{64}$/),
      size: z.number().int().min(0).max(ABS_MAX_BYTES),
    }),
    response: duplicateCheckResponse,
    async handler(ctx, args): Promise<z.infer<typeof duplicateCheckResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.files)
        .where(
          and(
            eq(schema.files.sha256, args.sha256),
            eq(schema.files.size, args.size),
            isNull(schema.files.deletedAt),
          ),
        )
        .limit(50);
      const trusted = rows.filter(hasTrustedHash);
      const folders = await allFolderRows(ctx);
      return {
        ok: true,
        matches: trusted.map((row) => ({
          file: toFileInfo(row),
          folderPath: folderPathOf(folders, row.folderId),
        })),
      };
    },
  }),

  findDuplicateFiles: defineAction({
    description:
      "Groups active files with identical trusted SHA-256 + size so the owner can choose copies to move to the trash. Nothing is deleted automatically. Owner only.",
    request: z.object({}),
    response: duplicateGroupsResponse,
    async handler(ctx): Promise<z.infer<typeof duplicateGroupsResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.files)
        .where(isNull(schema.files.deletedAt))
        .orderBy(desc(schema.files.size))
        .limit(5000);
      const folders = await allFolderRows(ctx);
      const byKey = new Map<string, FileRow[]>();
      for (const row of rows) {
        if (!hasTrustedHash(row)) continue;
        const key = `${row.sha256}:${row.size}`;
        const group = byKey.get(key) ?? [];
        group.push(row);
        byKey.set(key, group);
      }
      const groups = [...byKey.values()]
        .filter((group) => group.length > 1)
        .sort((a, b) => (b[0]?.size ?? 0) - (a[0]?.size ?? 0))
        .slice(0, 100)
        .map((group) => ({
          sha256: group[0]?.sha256 ?? "",
          size: group[0]?.size ?? 0,
          files: group.map((row) => ({
            file: toFileInfo(row),
            folderPath: folderPathOf(folders, row.folderId),
          })),
        }));
      return {
        ok: true,
        groups,
        groupCount: groups.length,
        reclaimableBytes: groups.reduce(
          (sum, group) => sum + group.size * Math.max(0, group.files.length - 1),
          0,
        ),
      };
    },
  }),

  /* ---------- V6: storage center + batch download manifest ---------- */

  getStorageStats: defineAction({
    description:
      "Returns real storage composition for the storage center: counts/bytes by photo/document/video/audio/other, trash, thumbnails, sprite atlases, incomplete upload tasks, duplicate summary and largest files. Quota stays unknown — no total capacity is invented. Owner only.",
    request: z.object({}),
    response: storageStatsResponse,
    async handler(ctx): Promise<z.infer<typeof storageStatsResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.files).limit(5000);
      const active = rows.filter((row) => row.deletedAt === null);
      const trash = rows.filter((row) => row.deletedAt !== null);
      const keys: StorageCategory[] = ["photo", "document", "video", "audio", "other"];
      const categories = keys.map((key) => {
        const inCategory = active.filter((row) => storageCategory(row) === key);
        return {
          key,
          count: inCategory.length,
          bytes: inCategory.reduce((sum, row) => sum + row.size, 0),
        };
      });
      const thumbRows = await db.select().from(schema.thumbnails).limit(5000);
      const spriteRows = await db.select().from(schema.spriteSheets).limit(200);
      const taskRows = await db.select().from(schema.uploadTasks).limit(200);
      let pendingBytes = 0;
      for (const task of taskRows) {
        const chunkRows = await getChunkRows(ctx, task.id);
        pendingBytes += chunkRows.reduce((sum, chunk) => sum + chunk.size, 0);
      }
      const byKey = new Map<string, number>();
      for (const row of active) {
        if (!hasTrustedHash(row)) continue;
        const key = `${row.sha256}:${row.size}`;
        byKey.set(key, (byKey.get(key) ?? 0) + 1);
      }
      let duplicateGroupCount = 0;
      let duplicateReclaimableBytes = 0;
      for (const [key, count] of byKey) {
        if (count > 1) {
          duplicateGroupCount++;
          duplicateReclaimableBytes += Number(key.split(":")[1] ?? 0) * (count - 1);
        }
      }
      const folders = await allFolderRows(ctx);
      const largest = active
        .slice()
        .sort((a, b) => b.size - a.size)
        .slice(0, 20)
        .map((row) => ({
          file: toFileInfo(row),
          folderPath: folderPathOf(folders, row.folderId),
        }));
      return {
        ok: true,
        totalCount: active.length,
        totalBytes: active.reduce((sum, row) => sum + row.size, 0),
        categories,
        trashCount: trash.length,
        trashBytes: trash.reduce((sum, row) => sum + row.size, 0),
        thumbnailCount: thumbRows.length,
        thumbnailBytes: thumbRows.reduce((sum, row) => sum + row.size, 0),
        spriteCount: spriteRows.filter((row) => row.status === "active").length,
        spriteBytes: spriteRows.reduce((sum, row) => sum + row.size, 0),
        spriteItemCount: spriteRows
          .filter((row) => row.status === "active")
          .reduce((sum, row) => sum + row.itemCount, 0),
        pendingTaskCount: taskRows.length,
        pendingBytes,
        duplicateGroupCount,
        duplicateReclaimableBytes,
        largest,
      };
    },
  }),

  downloadManifest: defineAction({
    description:
      "Builds a batch-download manifest (active originals with safe relative paths preserving folder structure) for selected files/folders or one custom album, so the browser can stream them into a local ZIP through the existing authenticated per-file read. Owner only.",
    request: z.object({
      fileIds: z.array(z.string().min(1).max(64)).max(1000).default([]),
      folderIds: z.array(z.string().min(1).max(64)).max(200).default([]),
      albumId: z.string().min(1).max(64).nullable().default(null),
    }),
    response: downloadManifestResponse,
    async handler(ctx, args): Promise<z.infer<typeof downloadManifestResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const folders = await allFolderRows(ctx);
      const activeFolders = folders.filter((folder) => folder.deletedAt === null);
      const rows = await db
        .select()
        .from(schema.files)
        .where(isNull(schema.files.deletedAt))
        .limit(5000);
      const entries: { file: FileInfo; path: string }[] = [];
      const seen = new Set<string>();
      let label = "云盘文件";
      const push = (row: FileRow, path: string) => {
        if (seen.has(row.id) || entries.length >= 5000) return;
        seen.add(row.id);
        entries.push({ file: toFileInfo(row), path });
      };
      if (args.albumId) {
        const album = await getAlbumRow(ctx, args.albumId);
        if (!album) {
          return { ok: false, error: "相册不存在。", code: "ALBUM_NOT_FOUND", stage: "backend" };
        }
        label = album.name;
        const items = await db
          .select()
          .from(schema.albumItems)
          .where(eq(schema.albumItems.albumId, album.id))
          .orderBy(asc(schema.albumItems.position));
        const byId = new Map(rows.map((row) => [row.id, row]));
        for (const item of items) {
          const row = byId.get(item.fileId);
          if (row && fileCategory(row) === "photo") {
            push(row, `${album.name}/${row.name}`);
          }
        }
      }
      for (const folderId of args.folderIds) {
        const folder = activeFolders.find((item) => item.id === folderId);
        if (!folder) continue;
        if (args.folderIds.length === 1 && args.fileIds.length === 0 && !args.albumId) {
          label = folder.name;
        }
        const subtree = new Set(subtreeFolderIds(activeFolders, folder.id));
        const segmentsOf = (folderId: string | null): string[] => {
          const parts: string[] = [];
          let cursor = activeFolders.find((item) => item.id === folderId) ?? null;
          while (cursor) {
            parts.unshift(cursor.name);
            cursor = cursor.parentId
              ? activeFolders.find((item) => item.id === cursor?.parentId) ?? null
              : null;
          }
          return parts;
        };
        const rootSegments = segmentsOf(folder.parentId);
        for (const row of rows) {
          if (row.folderId === null || !subtree.has(row.folderId)) continue;
          const relative = [
            ...segmentsOf(row.folderId).slice(rootSegments.length),
            row.name,
          ].join("/");
          push(row, relative);
        }
      }
      if (args.fileIds.length > 0) {
        const wanted = new Set(args.fileIds);
        for (const row of rows) {
          if (!wanted.has(row.id)) continue;
          const parts: string[] = [];
          let cursor =
            activeFolders.find((item) => item.id === row.folderId) ?? null;
          while (cursor) {
            parts.unshift(cursor.name);
            cursor = cursor.parentId
              ? activeFolders.find((item) => item.id === cursor?.parentId) ?? null
              : null;
          }
          push(row, [...parts, row.name].join("/"));
        }
        if (args.fileIds.length === 1 && args.folderIds.length === 0 && !args.albumId) {
          label = entries[0]?.file.name.replace(/\.[^.]+$/, "") ?? label;
        }
      }
      if (entries.length === 0) {
        return {
          ok: false,
          error: "没有可下载的文件（可能为空或已在回收站）。",
          code: "NOT_FOUND",
          stage: "backend",
        };
      }
      entries.sort((a, b) => a.path.localeCompare(b.path, "zh-CN"));
      return {
        ok: true,
        entries,
        totalBytes: entries.reduce((sum, entry) => sum + entry.file.size, 0),
        label,
      };
    },
  }),

  /* ---------- backup & restore ---------- */

  getBackupPlan: defineAction({
    description:
      "Builds a read-only backup plan for one folder subtree or the whole drive: active originals only (trash, incomplete tasks, thumbnails and sprite atlases excluded and counted), logical folders including empty ones, favorites, capture times and album members/covers with partial-scope missing relations spelled out. Returns package-local ids for the manifest plus a client-only file-id mapping for reading originals; no blob keys or URLs. Owner only.",
    request: z.object({
      scope: z.enum(["folder", "all"]),
      folderId: z.string().min(1).max(64).nullable().default(null),
    }),
    response: backupPlanResponse,
    async handler(ctx, args): Promise<z.infer<typeof backupPlanResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const acceptanceDone = await backupAcceptanceDone(ctx);
      if (args.scope === "all" && !acceptanceDone) {
        return {
          ok: false,
          error:
            "全盘备份尚未解锁：第一轮只允许使用新建测试目录。请先完成测试目录的导出 → 只读预检 → 手动确认隔离恢复，恢复完成后全盘备份自动解锁。未生成全盘计划，未导出任何文件。",
          code: "ACCEPTANCE_REQUIRED",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      const folderRows = await db.select().from(schema.folders).limit(1001);
      if (folderRows.length > BACKUP_MAX_FOLDERS) {
        return {
          ok: false,
          error: `目录总数超过备份上限 ${BACKUP_MAX_FOLDERS}，未生成备份计划。`,
          code: "TOO_MANY_FOLDERS",
          stage: "backend",
        };
      }
      const fileRows = await db.select().from(schema.files).limit(5001);
      if (fileRows.length > BACKUP_MAX_FILES) {
        return {
          ok: false,
          error: `文件总数超过备份上限 ${BACKUP_MAX_FILES}，未生成备份计划。`,
          code: "TOO_MANY_FILES",
          stage: "backend",
        };
      }
      const albumRows = await db.select().from(schema.albums).limit(501);
      if (albumRows.length > BACKUP_MAX_ALBUMS) {
        return {
          ok: false,
          error: `相册总数超过备份上限 ${BACKUP_MAX_ALBUMS}，未生成备份计划。`,
          code: "TOO_MANY_ALBUMS",
          stage: "backend",
        };
      }
      const albumItemRows = await db
        .select()
        .from(schema.albumItems)
        .orderBy(asc(schema.albumItems.position))
        .limit(20001);
      if (albumItemRows.length > 20000) {
        return {
          ok: false,
          error: "相册成员总数超过备份上限 20000，未生成备份计划。",
          code: "TOO_MANY_ALBUM_ITEMS",
          stage: "backend",
        };
      }
      const activeFolders = folderRows.filter((folder) => folder.deletedAt === null);
      const activeFiles = fileRows.filter((row) => row.deletedAt === null);
      let includedFolders: FolderRow[];
      let includedFiles: FileRow[];
      let label: string;
      let scopeRootId: string | null = null;
      if (args.scope === "folder") {
        if (!args.folderId) {
          return {
            ok: false,
            error: "请选择要备份的目录。",
            code: "FOLDER_REQUIRED",
            stage: "backend",
          };
        }
        const root = activeFolders.find((folder) => folder.id === args.folderId);
        if (!root) {
          return {
            ok: false,
            error: "所选目录不存在或已在回收站，未生成备份计划。",
            code: "FOLDER_NOT_FOUND",
            stage: "backend",
          };
        }
        scopeRootId = root.id;
        label = root.name;
        const subtree = new Set(subtreeFolderIds(activeFolders, root.id));
        includedFolders = activeFolders.filter((folder) => subtree.has(folder.id));
        includedFiles = activeFiles.filter(
          (row) => row.folderId !== null && subtree.has(row.folderId),
        );
      } else {
        label = "全盘";
        includedFolders = activeFolders;
        includedFiles = activeFiles;
      }
      const includedFolderIds = new Set(includedFolders.map((folder) => folder.id));
      const folderById = new Map(includedFolders.map((folder) => [folder.id, folder]));
      // Relative path inside the backup: folder scope stops at the
      // selected root (its own name is the top segment); whole-drive
      // scope uses the full logical path. Orphan folders (parent
      // missing/trashed) become top-level and are warned about.
      let orphanFolders = 0;
      const pathOf = (folder: FolderRow): string => {
        const parts: string[] = [folder.name];
        let cursor = folder;
        const seen = new Set<string>([folder.id]);
        while (cursor.id !== scopeRootId && cursor.parentId !== null) {
          const parent = folderById.get(cursor.parentId);
          if (!parent || seen.has(parent.id)) {
            orphanFolders++;
            break;
          }
          seen.add(parent.id);
          parts.unshift(parent.name);
          cursor = parent;
        }
        return parts.join("/");
      };
      const folderPaths = new Map<string, string>();
      for (const folder of includedFolders) folderPaths.set(folder.id, pathOf(folder));
      const sortedFolders = includedFolders
        .slice()
        .sort((a, b) =>
          (folderPaths.get(a.id) ?? a.name).localeCompare(
            folderPaths.get(b.id) ?? b.name,
            "zh-CN",
          ),
        );
      const folderPkgId = new Map<string, string>();
      sortedFolders.forEach((folder, index) => {
        folderPkgId.set(folder.id, `d${String(index + 1).padStart(6, "0")}`);
      });
      const manifestFolders = sortedFolders.map((folder) => ({
        id: folderPkgId.get(folder.id) ?? "",
        name: folder.name,
        parentId:
          folder.id !== scopeRootId &&
          folder.parentId !== null &&
          includedFolderIds.has(folder.parentId)
            ? (folderPkgId.get(folder.parentId) ?? null)
            : null,
        path: folderPaths.get(folder.id) ?? folder.name,
      }));
      const relativeDirOf = (row: FileRow): string =>
        row.folderId !== null ? (folderPaths.get(row.folderId) ?? "") : "";
      const sortedFiles = includedFiles
        .slice()
        .sort(
          (a, b) =>
            relativeDirOf(a).localeCompare(relativeDirOf(b), "zh-CN") ||
            a.name.localeCompare(b.name, "zh-CN"),
        );
      const filePkgId = new Map<string, string>();
      sortedFiles.forEach((row, index) => {
        filePkgId.set(row.id, `f${String(index + 1).padStart(6, "0")}`);
      });
      const manifestFiles = sortedFiles.map((row) => {
        const pkgId = filePkgId.get(row.id) ?? "";
        return {
          id: pkgId,
          entry: `files/${pkgId}`,
          name: row.name,
          mimeType: row.mimeType,
          size: row.size,
          sha256: row.sha256,
          folderId:
            row.folderId !== null
              ? (folderPkgId.get(row.folderId) ?? null)
              : null,
          relativeDir: relativeDirOf(row),
          favorite: row.favorite,
          capturedAt: row.capturedAt?.toISOString() ?? null,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
          verification: hasTrustedHash(row)
            ? ("original_baseline" as const)
            : ("export_only" as const),
          volume: 1,
        };
      });
      const includedFileIds = new Set(includedFiles.map((row) => row.id));
      const fileRowById = new Map(fileRows.map((row) => [row.id, row]));
      const manifestAlbums: BackupManifest["albums"] = [];
      let excludedAlbums = 0;
      const sortedAlbums = albumRows
        .slice()
        .sort((a, b) => a.name.localeCompare(b.name, "zh-CN"));
      for (const album of sortedAlbums) {
        const members = albumItemRows.filter((item) => item.albumId === album.id);
        const includedMembers = members.filter((item) => {
          const row = fileRowById.get(item.fileId);
          return (
            row !== undefined &&
            includedFileIds.has(row.id) &&
            fileCategory(row) === "photo"
          );
        });
        if (args.scope === "folder" && includedMembers.length === 0) {
          excludedAlbums++;
          continue;
        }
        const includedMemberIds = new Set(includedMembers.map((item) => item.fileId));
        const coverIncluded =
          album.coverFileId !== null && includedMemberIds.has(album.coverFileId);
        manifestAlbums.push({
          id: `a${String(manifestAlbums.length + 1).padStart(6, "0")}`,
          name: album.name,
          coverFileId: coverIncluded
            ? (filePkgId.get(album.coverFileId ?? "") ?? null)
            : null,
          members: includedMembers.map((item) => ({
            fileId: filePkgId.get(item.fileId) ?? "",
            position: item.position,
          })),
          missingMemberCount: members.length - includedMembers.length,
          coverMissing: album.coverFileId !== null && !coverIncluded,
        });
      }
      const trashInScope =
        args.scope === "folder"
          ? fileRows.filter(
              (row) =>
                row.deletedAt !== null &&
                row.folderId !== null &&
                includedFolderIds.has(row.folderId),
            ).length
          : fileRows.filter((row) => row.deletedAt !== null).length;
      const pendingRows = await db
        .select({ id: schema.uploadTasks.id })
        .from(schema.uploadTasks)
        .limit(2000);
      const thumbnailRows = await db
        .select({ fileId: schema.thumbnails.fileId })
        .from(schema.thumbnails)
        .limit(10000);
      const spriteRows = await db
        .select({ id: schema.spriteSheets.id, status: schema.spriteSheets.status })
        .from(schema.spriteSheets)
        .limit(500);
      const foldersWithFiles = new Set(
        includedFiles
          .map((row) => row.folderId)
          .filter((id): id is string => id !== null),
      );
      const emptyFolderCount = includedFolders.filter(
        (folder) => !foldersWithFiles.has(folder.id),
      ).length;
      const exportOnlyCount = manifestFiles.filter(
        (file) => file.verification === "export_only",
      ).length;
      const warnings: string[] = [];
      if (args.scope === "folder") {
        warnings.push(
          `部分备份：仅包含目录「${label}」及其子目录内的在用原件；范围外的文件、相册成员不在包内（缺失关联逐项列在相册清单中）。`,
        );
      }
      if (trashInScope > 0) {
        warnings.push(`回收站中的 ${trashInScope} 个文件不进入备份。`);
      }
      if (pendingRows.length > 0) {
        warnings.push(`未完成上传任务 ${pendingRows.length} 个不进入备份。`);
      }
      if (thumbnailRows.length > 0 || spriteRows.length > 0) {
        warnings.push(
          `缩略图 ${thumbnailRows.length} 张、图集 ${spriteRows.filter((row) => row.status === "active").length} 张为派生数据，不进入备份（恢复后按需重新生成）。`,
        );
      }
      if (exportOnlyCount > 0) {
        warnings.push(
          `${exportOnlyCount} 个文件无原始上传基准，其 SHA-256 只能验证本次导出与云端存储内容一致。`,
        );
      }
      if (orphanFolders > 0) {
        warnings.push(
          `${orphanFolders} 个目录的上级目录不在备份范围内，恢复时将作为顶层目录重建。`,
        );
      }
      return {
        ok: true,
        scope: args.scope,
        label,
        folders: manifestFolders,
        files: manifestFiles,
        albums: manifestAlbums,
        exclusions: {
          trashFiles: trashInScope,
          pendingTasks: pendingRows.length,
          thumbnails: thumbnailRows.length,
          sprites: spriteRows.filter((row) => row.status === "active").length,
          excludedAlbums,
        },
        warnings,
        totals: {
          files: manifestFiles.length,
          folders: manifestFolders.length,
          albums: manifestAlbums.length,
          bytes: manifestFiles.reduce((sum, file) => sum + file.size, 0),
        },
        fileIds: sortedFiles.map((row) => ({
          pkgId: filePkgId.get(row.id) ?? "",
          fileId: row.id,
        })),
        emptyFolderCount,
        favoriteCount: manifestFiles.filter((file) => file.favorite).length,
        exportOnlyCount,
        backupAcceptanceDone: acceptanceDone,
      };
    },
  }),

  checkRestoreConflicts: defineAction({
    description:
      "Read-only restore precheck helper: reports which manifest file names already exist (they will be suffixed, never overwritten), whether the planned restore root folder name is taken, and which album names already exist. Writes nothing. Owner only.",
    request: z.object({
      names: z.array(z.string().min(1).max(255)).max(BACKUP_MAX_FILES),
      rootName: z.string().trim().min(1).max(255),
      albumNames: z.array(z.string().min(1).max(120)).max(BACKUP_MAX_ALBUMS),
    }),
    response: restoreConflictsResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreConflictsResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const taken = await allTakenFileNames(ctx);
      const conflicting = [...new Set(args.names.filter((name) => taken.has(name)))];
      const folders = await allFolderRows(ctx);
      const rootTaken = folders.some(
        (folder) =>
          folder.parentId === null &&
          folder.deletedAt === null &&
          folder.name === args.rootName.normalize("NFC"),
      );
      const albumRows = await ctx
        .db<typeof schema>()
        .select({ name: schema.albums.name })
        .from(schema.albums)
        .limit(1000);
      const albumNames = new Set(albumRows.map((row) => row.name));
      return {
        ok: true,
        conflictingNames: conflicting.slice(0, 500),
        conflictingCount: conflicting.length,
        rootTaken,
        albumConflicts: [...new Set(args.albumNames.filter((name) => albumNames.has(name)))],
      };
    },
  }),

  beginRestore: defineAction({
    description:
      "Starts (or resumes) an isolated restore of a validated backup manifest: re-validates the manifest server-side, then creates one new root folder, new subfolders and albums, and reserves fresh ids and suffixed names for every file under an idempotency key derived from the package. Repeating with the same key returns the same task without duplicates; existing records are never overwritten or re-linked. Owner only.",
    request: z.object({
      restoreKey: z.string().regex(/^[0-9a-f]{64}$/),
      rootName: z.string().trim().min(1).max(255),
      manifest: backupManifestSchema,
    }),
    response: restoreTaskResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreTaskResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const rootName = args.rootName.normalize("NFC");
      if (!validFileName(rootName)) {
        return {
          ok: false,
          error: `恢复目录名不合法：「${args.rootName}」。`,
          code: "BAD_NAME",
          stage: "backend",
        };
      }
      const manifest: BackupManifest = {
        ...args.manifest,
        volume: { index: 1, count: args.manifest.volume.count },
      };
      const problem = validateBackupManifest(manifest);
      if (problem) {
        return { ok: false, error: problem, code: "BAD_MANIFEST", stage: "backend" };
      }
      const manifestHash = await sha256Hex(
        new TextEncoder().encode(canonicalJson(manifest)),
      );
      const existing = await getRestoreTaskRow(ctx, args.restoreKey);
      if (existing) {
        if (existing.manifestHash !== manifestHash) {
          return {
            ok: false,
            error:
              "该恢复任务键已对应另一份备份清单，拒绝混用。请重新预检后再恢复。",
            code: "RESTORE_KEY_CONFLICT",
            stage: "backend",
          };
        }
        const items = await restoreItemRows(ctx, existing.id);
        return {
          ok: true,
          task: toRestoreTaskInfo(existing, items),
          resumed: true,
          message:
            existing.status === "complete"
              ? `这份备份已恢复完成到「${existing.rootName}」，未重复创建。`
              : `已核对未完成的恢复任务「${existing.rootName}」：${items.filter((item) => item.kind === "file" && item.status === "done").length}/${existing.totalFiles} 个文件已恢复，继续补齐剩余文件。`,
        };
      }
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const folders = await allFolderRows(ctx);
      const rootSiblingNames = new Set(
        folders
          .filter((folder) => folder.parentId === null && folder.deletedAt === null)
          .map((folder) => folder.name),
      );
      const finalRootName = suffixedName(rootName, rootSiblingNames);
      const rootFolderId = crypto.randomUUID();
      const folderNewId = new Map<string, string>();
      for (const folder of manifest.folders) {
        folderNewId.set(folder.id, crypto.randomUUID());
      }
      const albumRows = await db
        .select({ name: schema.albums.name })
        .from(schema.albums)
        .limit(1000);
      const takenAlbumNames = new Set(albumRows.map((row) => row.name));
      const takenNames = await allTakenFileNames(ctx);
      const task: RestoreTaskRow = {
        id: crypto.randomUUID(),
        restoreKey: args.restoreKey,
        backupId: manifest.backupId,
        manifestHash,
        manifestJson: JSON.stringify(manifest),
        rootFolderId,
        rootName: finalRootName,
        status: "in_progress",
        totalFiles: manifest.files.length,
        totalBytes: manifest.totals.bytes,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
      };
      const folderRowsToInsert: FolderRow[] = [
        {
          id: rootFolderId,
          name: finalRootName,
          parentId: null,
          deletedAt: null,
          trashRootId: null,
          createdAt: now,
          updatedAt: now,
        },
        ...manifest.folders.map((folder) => ({
          id: folderNewId.get(folder.id) ?? crypto.randomUUID(),
          name: folder.name,
          parentId:
            folder.parentId !== null
              ? (folderNewId.get(folder.parentId) ?? rootFolderId)
              : rootFolderId,
          deletedAt: null,
          trashRootId: null,
          createdAt: now,
          updatedAt: now,
        })),
      ];
      const albumRowsToInsert: AlbumRow[] = [];
      const itemRows: RestoreItemRow[] = manifest.folders.map((folder) => ({
        taskId: task.id,
        pkgId: folder.id,
        kind: "folder" as const,
        newId: folderNewId.get(folder.id) ?? "",
        uploadTaskId: null,
        status: "done" as const,
        finalName: folder.name,
        size: 0,
        sha256: null,
        createdAt: now,
        updatedAt: now,
      }));
      for (const album of manifest.albums) {
        const newId = crypto.randomUUID();
        const finalName = suffixedName(album.name, takenAlbumNames);
        takenAlbumNames.add(finalName);
        albumRowsToInsert.push({
          id: newId,
          name: finalName,
          coverFileId: null,
          createdAt: now,
          updatedAt: now,
        });
        itemRows.push({
          taskId: task.id,
          pkgId: album.id,
          kind: "album",
          newId,
          uploadTaskId: null,
          status: "done",
          finalName,
          size: 0,
          sha256: null,
          createdAt: now,
          updatedAt: now,
        });
      }
      for (const file of manifest.files) {
        const finalName = suffixedName(file.name, takenNames);
        takenNames.add(finalName);
        itemRows.push({
          taskId: task.id,
          pkgId: file.id,
          kind: "file",
          newId: crypto.randomUUID(),
          uploadTaskId: file.size > WHOLE_PACKAGE_MAX_BYTES ? crypto.randomUUID() : null,
          status: "pending",
          finalName,
          size: file.size,
          sha256: file.sha256,
          createdAt: now,
          updatedAt: now,
        });
      }
      const statements: BatchItem<"sqlite">[] = [
        db.insert(schema.restoreTasks).values(task),
      ];
      for (let i = 0; i < folderRowsToInsert.length; i += 200) {
        statements.push(
          db.insert(schema.folders).values(folderRowsToInsert.slice(i, i + 200)),
        );
      }
      for (let i = 0; i < albumRowsToInsert.length; i += 200) {
        statements.push(
          db.insert(schema.albums).values(albumRowsToInsert.slice(i, i + 200)),
        );
      }
      for (let i = 0; i < itemRows.length; i += 200) {
        statements.push(
          db.insert(schema.restoreItems).values(itemRows.slice(i, i + 200)),
        );
      }
      const [first, ...rest] = statements;
      if (!first) {
        return { ok: false, error: "创建恢复任务失败。", code: "RESTORE_CREATE_FAILED", stage: "backend" };
      }
      try {
        if (typeof db.batch === "function") {
          await db.batch([first, ...rest]);
        } else {
          for (const statement of statements) await statement;
        }
      } catch {
        return {
          ok: false,
          error: "创建恢复任务失败（可能与同名记录冲突），未开始恢复，旧数据未改动。",
          code: "RESTORE_CREATE_FAILED",
          stage: "backend",
        };
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        task: toRestoreTaskInfo(task, itemRows),
        resumed: false,
        message: `已新建隔离恢复目录「${finalRootName}」：${manifest.folders.length} 个子目录、${manifest.albums.length} 个新相册已建好，开始逐个恢复 ${manifest.files.length} 个文件（同名自动加后缀，绝不覆盖旧文件）。`,
      };
    },
  }),

  getRestoreTask: defineAction({
    description:
      "Returns one restore task by its idempotency key for reconciliation after interruption or reopening: status, isolated root folder and per-object progress. Owner only.",
    request: z.object({ restoreKey: z.string().regex(/^[0-9a-f]{64}$/) }),
    response: restoreTaskResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreTaskResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getRestoreTaskRow(ctx, args.restoreKey);
      if (!task) {
        return {
          ok: false,
          error: "没有这份备份的恢复任务记录。",
          code: "RESTORE_NOT_FOUND",
          stage: "backend",
        };
      }
      const items = await restoreItemRows(ctx, task.id);
      return {
        ok: true,
        task: toRestoreTaskInfo(task, items),
        resumed: true,
        message:
          task.status === "complete"
            ? `这份备份已恢复完成到「${task.rootName}」。`
            : `恢复任务「${task.rootName}」进行中：${items.filter((item) => item.kind === "file" && item.status === "done").length}/${task.totalFiles} 个文件已恢复。`,
      };
    },
  }),

  restoreFileWhole: defineAction({
    description:
      "Restores one ≤8 MiB original from a backup into the isolated restore directory: verifies byte count and SHA-256 against the manifest on the received bytes, writes a brand-new private object and record with the reserved id (favorite and capture time restored), and is idempotent on retry. Existing files are never touched. Owner only.",
    request: z.object({
      restoreKey: z.string().regex(/^[0-9a-f]{64}$/),
      pkgId: z.string().regex(/^f[0-9]{6}$/),
      dataBase64: z.string().max(MAX_BASE64_CHARS),
    }),
    response: restoreFileResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreFileResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getRestoreTaskRow(ctx, args.restoreKey);
      if (!task) {
        return { ok: false, error: "恢复任务不存在，请先确认恢复。", code: "RESTORE_NOT_FOUND", stage: "backend" };
      }
      const manifest = parseStoredManifest(task);
      const manifestFile = manifest?.files.find((file) => file.id === args.pkgId);
      const items = await restoreItemRows(ctx, task.id);
      const item = items.find((entry) => entry.pkgId === args.pkgId && entry.kind === "file");
      if (!manifest || !manifestFile || !item) {
        return { ok: false, error: "备份清单中没有这个文件。", code: "NOT_IN_MANIFEST", stage: "backend" };
      }
      if (manifestFile.size > WHOLE_PACKAGE_MAX_BYTES) {
        return {
          ok: false,
          error: `「${manifestFile.name}」超过 8 MiB，必须走分片恢复。`,
          code: "USE_CHUNKED_RESTORE",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      if (item.status === "done") {
        const existing = await getFileRow(ctx, item.newId);
        return {
          ok: true,
          pkgId: item.pkgId,
          fileId: item.newId,
          finalName: item.finalName,
          alreadyDone: true,
          message: existing
            ? `「${item.finalName}」此前已恢复，未重复创建。`
            : `「${item.finalName}」此前已恢复但记录已被删除，未自动重建。`,
        };
      }
      const bytes = base64ToBytes(args.dataBase64);
      if (!bytes) {
        return { ok: false, error: "恢复数据损坏（Base64 校验失败），未写入。", code: "BAD_BASE64", stage: "backend" };
      }
      if (bytes.length !== manifestFile.size) {
        return {
          ok: false,
          error: `「${manifestFile.name}」收到 ${bytes.length} 字节，清单为 ${manifestFile.size} 字节，未写入。`,
          code: "SIZE_MISMATCH",
          stage: "backend",
        };
      }
      const receivedSha = await sha256Hex(bytes);
      if (receivedSha !== manifestFile.sha256) {
        return {
          ok: false,
          error: `「${manifestFile.name}」SHA-256 与清单不一致，未写入；旧数据未改动。`,
          code: "HASH_MISMATCH",
          stage: "backend",
        };
      }
      // Crash-window reconciliation: the reserved id may already
      // have a committed record from an interrupted attempt.
      const reserved = await getFileRow(ctx, item.newId);
      if (reserved) {
        if (reserved.sha256 === manifestFile.sha256 && reserved.size === manifestFile.size) {
          const now = new Date();
          await db
            .update(schema.restoreItems)
            .set({ status: "done", finalName: reserved.name, updatedAt: now })
            .where(
              and(
                eq(schema.restoreItems.taskId, task.id),
                eq(schema.restoreItems.pkgId, item.pkgId),
              ),
            );
          ctx.invalidateQueries();
          return {
            ok: true,
            pkgId: item.pkgId,
            fileId: reserved.id,
            finalName: reserved.name,
            alreadyDone: true,
            message: `「${reserved.name}」此前已写入，已核对为本次恢复对象，未重复创建。`,
          };
        }
        return {
          ok: false,
          error: "恢复预留 ID 已被其他内容占用，已停止，未覆盖任何文件。",
          code: "RESERVED_ID_CONFLICT",
          stage: "backend",
        };
      }
      const taken = await allTakenFileNames(ctx);
      let finalName = item.finalName;
      if (taken.has(finalName)) {
        finalName = suffixedName(finalName, taken);
      }
      const folderItem =
        manifestFile.folderId !== null
          ? items.find((entry) => entry.pkgId === manifestFile.folderId)
          : null;
      const targetFolderId = folderItem?.newId ?? task.rootFolderId;
      const mimeType =
        manifestFile.mimeType.trim().toLowerCase() || "application/octet-stream";
      const blobKey = `files/${item.newId}`;
      try {
        await ctx.blobs.put(blobKey, bytes, { contentType: mimeType, public: false });
      } catch (error) {
        const failure = classifyBlobPutError(error);
        return {
          ok: false,
          error: `写入存储失败：「${finalName}」未恢复（${failure.label}）。恢复任务保留，可重试。`,
          code: failure.code,
          stage: "blob",
        };
      }
      const head = await ctx.blobs.head(blobKey).catch(() => null);
      if (!head || head.sizeBytes !== bytes.length) {
        return {
          ok: false,
          error: `保存后无法确认原件：「${finalName}」未产生文件记录，恢复任务保留，可重试。`,
          code: "BLOB_PUT_UNCONFIRMED",
          stage: "blob",
        };
      }
      const now = new Date();
      const draft: FileRow = {
        id: item.newId,
        name: finalName,
        blobKey,
        storageKind: "single",
        chunkSize: null,
        chunkCount: null,
        size: bytes.length,
        mimeType,
        sha256: manifestFile.sha256,
        verified: false,
        verifyStatus: "unverified",
        verifyErrorCode: null,
        verifyCheckedAt: null,
        verifiedAt: null,
        browserStatus: "unchecked",
        browserErrorCode: null,
        browserCheckedAt: null,
        browserVerifiedAt: null,
        folderId: targetFolderId,
        favorite: manifestFile.favorite,
        capturedAt:
          fileCategory({ name: finalName, mimeType }) === "photo"
            ? parseCapturedAt(manifestFile.capturedAt)
            : null,
        deletedAt: null,
        trashRootId: null,
        createdAt: now,
        updatedAt: now,
      };
      const attempt = await attemptServerVerify(ctx, draft);
      draft.verifyStatus = attempt.status;
      draft.verifyErrorCode = attempt.code;
      draft.verifyCheckedAt = now;
      draft.verified = attempt.status === "verified";
      draft.verifiedAt = attempt.status === "verified" ? now : null;
      try {
        await db.insert(schema.files).values(draft);
      } catch {
        const after = await getFileRow(ctx, item.newId);
        if (!after) {
          return {
            ok: false,
            error: `保存记录失败：「${finalName}」未恢复，恢复任务保留，可重试。`,
            code: "RECORD_INSERT_FAILED",
            stage: "backend",
          };
        }
      }
      await db
        .update(schema.restoreItems)
        .set({ status: "done", finalName, updatedAt: now })
        .where(
          and(
            eq(schema.restoreItems.taskId, task.id),
            eq(schema.restoreItems.pkgId, item.pkgId),
          ),
        );
      await db
        .update(schema.restoreTasks)
        .set({ updatedAt: now })
        .where(eq(schema.restoreTasks.id, task.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        pkgId: item.pkgId,
        fileId: item.newId,
        finalName,
        alreadyDone: false,
        message: `已恢复「${finalName}」（字节数与 SHA-256 与清单一致）。`,
      };
    },
  }),

  beginRestoreChunked: defineAction({
    description:
      "Creates or resumes the chunked-upload task bound to one >8 MiB file of an isolated restore (reserved task id, suffixed name, target restore folder, manifest size/SHA-256), so the existing uploadChunk/commitUploadTask path restores it part by part. Owner only.",
    request: z.object({
      restoreKey: z.string().regex(/^[0-9a-f]{64}$/),
      pkgId: z.string().regex(/^f[0-9]{6}$/),
    }),
    response: restoreChunkedResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreChunkedResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getRestoreTaskRow(ctx, args.restoreKey);
      if (!task) {
        return { ok: false, error: "恢复任务不存在，请先确认恢复。", code: "RESTORE_NOT_FOUND", stage: "backend" };
      }
      const manifest = parseStoredManifest(task);
      const manifestFile = manifest?.files.find((file) => file.id === args.pkgId);
      const items = await restoreItemRows(ctx, task.id);
      const item = items.find((entry) => entry.pkgId === args.pkgId && entry.kind === "file");
      if (!manifest || !manifestFile || !item || !item.uploadTaskId) {
        return { ok: false, error: "备份清单中没有这个分片文件。", code: "NOT_IN_MANIFEST", stage: "backend" };
      }
      const chunkCount = Math.ceil(manifestFile.size / CHUNK_SIZE_BYTES);
      if (item.status === "done") {
        return {
          ok: true,
          pkgId: item.pkgId,
          uploadTaskId: item.uploadTaskId,
          finalName: item.finalName,
          chunkCount,
          received: Array.from({ length: chunkCount }, (_, idx) => idx),
          alreadyDone: true,
          message: `「${item.finalName}」此前已恢复，未重复创建。`,
        };
      }
      const existingTask = await getTaskRow(ctx, item.uploadTaskId);
      if (existingTask) {
        const received = (await getChunkRows(ctx, existingTask.id)).map(
          (chunk) => chunk.idx,
        );
        return {
          ok: true,
          pkgId: item.pkgId,
          uploadTaskId: existingTask.id,
          finalName: existingTask.name,
          chunkCount: existingTask.chunkCount,
          received,
          alreadyDone: false,
          message: `已核对分片恢复任务「${existingTask.name}」：已收 ${received.length}/${existingTask.chunkCount} 片，只补缺片。`,
        };
      }
      const committed = await getFileRow(ctx, item.uploadTaskId);
      if (committed) {
        return {
          ok: true,
          pkgId: item.pkgId,
          uploadTaskId: item.uploadTaskId,
          finalName: committed.name,
          chunkCount,
          received: Array.from({ length: chunkCount }, (_, idx) => idx),
          alreadyDone: false,
          message: `「${committed.name}」分片已提交，等待完成核对。`,
        };
      }
      const db = ctx.db<typeof schema>();
      const taken = await allTakenFileNames(ctx);
      let finalName = item.finalName;
      if (taken.has(finalName)) {
        finalName = suffixedName(finalName, taken);
        await db
          .update(schema.restoreItems)
          .set({ finalName, updatedAt: new Date() })
          .where(
            and(
              eq(schema.restoreItems.taskId, task.id),
              eq(schema.restoreItems.pkgId, item.pkgId),
            ),
          );
      }
      const folderItem =
        manifestFile.folderId !== null
          ? items.find((entry) => entry.pkgId === manifestFile.folderId)
          : null;
      const mimeType =
        manifestFile.mimeType.trim().toLowerCase() || "application/octet-stream";
      const now = new Date();
      const uploadTask: TaskRow = {
        id: item.uploadTaskId,
        name: finalName,
        mimeType,
        totalSize: manifestFile.size,
        sha256: manifestFile.sha256,
        chunkSize: CHUNK_SIZE_BYTES,
        chunkCount,
        folderId: folderItem?.newId ?? task.rootFolderId,
        capturedAt:
          fileCategory({ name: finalName, mimeType }) === "photo"
            ? parseCapturedAt(manifestFile.capturedAt)
            : null,
        createdAt: now,
        updatedAt: now,
      };
      try {
        await db.insert(schema.uploadTasks).values(uploadTask);
      } catch {
        return {
          ok: false,
          error: `创建分片恢复任务失败：「${finalName}」未开始恢复，恢复任务保留。`,
          code: "TASK_CREATE_FAILED",
          stage: "backend",
        };
      }
      ctx.invalidateQueries();
      return {
        ok: true,
        pkgId: item.pkgId,
        uploadTaskId: uploadTask.id,
        finalName,
        chunkCount,
        received: [],
        alreadyDone: false,
        message: `分片恢复任务已创建：「${finalName}」共 ${chunkCount} 片（4 MiB/片）。`,
      };
    },
  }),

  finishRestoreChunked: defineAction({
    description:
      "Finishes one chunked restore file after commitUploadTask: verifies the committed record's size, SHA-256 and restore folder, restores favorite/capture time on that new record only, and marks the restore item done. Idempotent. Owner only.",
    request: z.object({
      restoreKey: z.string().regex(/^[0-9a-f]{64}$/),
      pkgId: z.string().regex(/^f[0-9]{6}$/),
    }),
    response: restoreFileResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreFileResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getRestoreTaskRow(ctx, args.restoreKey);
      if (!task) {
        return { ok: false, error: "恢复任务不存在，请先确认恢复。", code: "RESTORE_NOT_FOUND", stage: "backend" };
      }
      const manifest = parseStoredManifest(task);
      const manifestFile = manifest?.files.find((file) => file.id === args.pkgId);
      const items = await restoreItemRows(ctx, task.id);
      const item = items.find((entry) => entry.pkgId === args.pkgId && entry.kind === "file");
      if (!manifest || !manifestFile || !item || !item.uploadTaskId) {
        return { ok: false, error: "备份清单中没有这个分片文件。", code: "NOT_IN_MANIFEST", stage: "backend" };
      }
      if (item.status === "done") {
        return {
          ok: true,
          pkgId: item.pkgId,
          fileId: item.newId,
          finalName: item.finalName,
          alreadyDone: true,
          message: `「${item.finalName}」此前已恢复，未重复创建。`,
        };
      }
      const committed = await getFileRow(ctx, item.uploadTaskId);
      if (!committed) {
        const uploadTask = await getTaskRow(ctx, item.uploadTaskId);
        const received = uploadTask
          ? (await getChunkRows(ctx, uploadTask.id)).length
          : 0;
        return {
          ok: false,
          error: `「${manifestFile.name}」分片尚未提交为文件（已收 ${received} 片），恢复任务保留，可继续补片。`,
          code: "CHUNKS_INCOMPLETE",
          stage: "backend",
        };
      }
      const folderItem =
        manifestFile.folderId !== null
          ? items.find((entry) => entry.pkgId === manifestFile.folderId)
          : null;
      const targetFolderId = folderItem?.newId ?? task.rootFolderId;
      if (
        committed.size !== manifestFile.size ||
        committed.sha256 !== manifestFile.sha256 ||
        committed.folderId !== targetFolderId
      ) {
        return {
          ok: false,
          error: `「${manifestFile.name}」提交记录与清单不一致，已停止核对，未改动旧数据。`,
          code: "RESTORE_MISMATCH",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      const now = new Date();
      await db
        .update(schema.files)
        .set({
          favorite: manifestFile.favorite,
          capturedAt:
            fileCategory(committed) === "photo"
              ? (parseCapturedAt(manifestFile.capturedAt) ?? committed.capturedAt)
              : committed.capturedAt,
          updatedAt: now,
        })
        .where(eq(schema.files.id, committed.id));
      await db
        .update(schema.restoreItems)
        .set({
          status: "done",
          newId: committed.id,
          finalName: committed.name,
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.restoreItems.taskId, task.id),
            eq(schema.restoreItems.pkgId, item.pkgId),
          ),
        );
      await db
        .update(schema.restoreTasks)
        .set({ updatedAt: now })
        .where(eq(schema.restoreTasks.id, task.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        pkgId: item.pkgId,
        fileId: committed.id,
        finalName: committed.name,
        alreadyDone: false,
        message: `已恢复「${committed.name}」（分片齐全，大小与 SHA-256 与清单一致）。`,
      };
    },
  }),

  finalizeRestore: defineAction({
    description:
      "Finalizes an isolated restore once every file is restored: rebuilds album member links and covers on the new albums only (missing links inserted, existing links kept), then marks the task complete. Idempotent; refuses while files are still pending. Owner only.",
    request: z.object({ restoreKey: z.string().regex(/^[0-9a-f]{64}$/) }),
    response: restoreFinalizeResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreFinalizeResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const task = await getRestoreTaskRow(ctx, args.restoreKey);
      if (!task) {
        return { ok: false, error: "恢复任务不存在。", code: "RESTORE_NOT_FOUND", stage: "backend" };
      }
      const manifest = parseStoredManifest(task);
      if (!manifest) {
        return { ok: false, error: "恢复任务清单损坏，已停止。", code: "BAD_MANIFEST", stage: "backend" };
      }
      const items = await restoreItemRows(ctx, task.id);
      const pending = items.filter(
        (item) => item.kind === "file" && item.status !== "done",
      );
      if (pending.length > 0) {
        return {
          ok: false,
          error: `还有 ${pending.length} 个文件未恢复，不能完成恢复。恢复任务保留，可继续补齐。`,
          code: "RESTORE_INCOMPLETE",
          stage: "backend",
        };
      }
      const db = ctx.db<typeof schema>();
      const itemByPkgId = new Map(items.map((item) => [item.pkgId, item]));
      let linksAdded = 0;
      let coversSet = 0;
      const now = new Date();
      for (const album of manifest.albums) {
        const albumItem = itemByPkgId.get(album.id);
        if (!albumItem) continue;
        const albumRow = await getAlbumRow(ctx, albumItem.newId);
        if (!albumRow) continue;
        const existingLinks = await db
          .select()
          .from(schema.albumItems)
          .where(eq(schema.albumItems.albumId, albumRow.id))
          .limit(10000);
        const linkedIds = new Set(existingLinks.map((link) => link.fileId));
        for (const member of album.members) {
          const fileItem = itemByPkgId.get(member.fileId);
          if (!fileItem || linkedIds.has(fileItem.newId)) continue;
          const fileRow = await getFileRow(ctx, fileItem.newId);
          if (!fileRow || fileRow.deletedAt !== null || fileCategory(fileRow) !== "photo") {
            continue;
          }
          await db.insert(schema.albumItems).values({
            albumId: albumRow.id,
            fileId: fileRow.id,
            position: member.position,
            addedAt: now,
          });
          linkedIds.add(fileRow.id);
          linksAdded++;
        }
        if (album.coverFileId !== null) {
          const coverItem = itemByPkgId.get(album.coverFileId);
          if (
            coverItem &&
            linkedIds.has(coverItem.newId) &&
            albumRow.coverFileId !== coverItem.newId
          ) {
            await db
              .update(schema.albums)
              .set({ coverFileId: coverItem.newId, updatedAt: now })
              .where(eq(schema.albums.id, albumRow.id));
            coversSet++;
          }
        }
      }
      if (task.status !== "complete") {
        await db
          .update(schema.restoreTasks)
          .set({ status: "complete", completedAt: now, updatedAt: now })
          .where(eq(schema.restoreTasks.id, task.id));
      }
      // Completing an isolated restore of a folder-scope backup is
      // the recorded first-round acceptance that unlocks
      // whole-drive backup.
      if (manifest.scope.kind === "folder") {
        await db
          .insert(schema.settings)
          .values({
            key: BACKUP_ACCEPTANCE_SETTING_KEY,
            value: "1",
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: schema.settings.key,
            set: { value: "1", updatedAt: now },
          });
      }
      ctx.invalidateQueries();
      const doneFiles = items.filter(
        (item) => item.kind === "file" && item.status === "done",
      ).length;
      return {
        ok: true,
        doneFiles,
        albums: manifest.albums.length,
        linksAdded,
        coversSet,
        rootName: task.rootName,
        message: `恢复完成：${doneFiles} 个文件已恢复到隔离目录「${task.rootName}」，${manifest.albums.length} 个新相册的成员与封面已重建。旧文件、旧相册未改动。`,
      };
    },
  }),

  cleanupRestore: defineAction({
    description:
      "Deletes exactly the objects one restore task created (restored files and their part objects, pending restore chunk tasks, new albums/links and new folders) after explicit confirmation. Refuses if foreign files/folders/album members were added into the restored structure. Nothing outside the restore is touched. Owner only.",
    request: z.object({
      restoreKey: z.string().regex(/^[0-9a-f]{64}$/),
      confirm: z.boolean(),
    }),
    response: restoreCleanupResponse,
    async handler(ctx, args): Promise<z.infer<typeof restoreCleanupResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      if (!args.confirm) {
        return {
          ok: false,
          error: "清理恢复副本需要明确确认，未删除任何对象。",
          code: "CONFIRM_REQUIRED",
          stage: "backend",
        };
      }
      const task = await getRestoreTaskRow(ctx, args.restoreKey);
      if (!task) {
        return { ok: false, error: "恢复任务不存在，未删除任何对象。", code: "RESTORE_NOT_FOUND", stage: "backend" };
      }
      const db = ctx.db<typeof schema>();
      const items = await restoreItemRows(ctx, task.id);
      const folderIds = new Set<string>([
        task.rootFolderId,
        ...items.filter((item) => item.kind === "folder").map((item) => item.newId),
      ]);
      const albumIds = items
        .filter((item) => item.kind === "album")
        .map((item) => item.newId);
      const restoreFileIds = new Set<string>();
      for (const item of items) {
        if (item.kind !== "file") continue;
        restoreFileIds.add(item.newId);
        if (item.uploadTaskId) restoreFileIds.add(item.uploadTaskId);
      }
      // Foreign-content guard: anything the owner later placed into
      // the restored structure blocks cleanup instead of being
      // deleted or orphaned.
      const allFiles = await db
        .select({ id: schema.files.id, folderId: schema.files.folderId })
        .from(schema.files)
        .limit(20000);
      const foreignFiles = allFiles.filter(
        (row) =>
          row.folderId !== null &&
          folderIds.has(row.folderId) &&
          !restoreFileIds.has(row.id),
      );
      if (foreignFiles.length > 0) {
        return {
          ok: false,
          error: `恢复目录中另有 ${foreignFiles.length} 个不属于本次恢复的文件，已拒绝清理。请先把它们移出恢复目录。`,
          code: "RESTORE_FOREIGN_CONTENT",
          stage: "backend",
        };
      }
      const allFolders = await allFolderRows(ctx);
      const foreignFolders = allFolders.filter(
        (folder) =>
          folder.parentId !== null &&
          folderIds.has(folder.parentId) &&
          !folderIds.has(folder.id),
      );
      if (foreignFolders.length > 0) {
        return {
          ok: false,
          error: `恢复目录中另有 ${foreignFolders.length} 个不属于本次恢复的子目录，已拒绝清理。请先把它们移出恢复目录。`,
          code: "RESTORE_FOREIGN_CONTENT",
          stage: "backend",
        };
      }
      for (const albumId of albumIds) {
        const links = await db
          .select({ fileId: schema.albumItems.fileId })
          .from(schema.albumItems)
          .where(eq(schema.albumItems.albumId, albumId))
          .limit(10000);
        const foreignLinks = links.filter((link) => !restoreFileIds.has(link.fileId));
        if (foreignLinks.length > 0) {
          return {
            ok: false,
            error: `恢复相册中另有 ${foreignLinks.length} 张不属于本次恢复的照片，已拒绝清理。请先把它们移出恢复相册。`,
            code: "RESTORE_FOREIGN_CONTENT",
            stage: "backend",
          };
        }
      }
      let removedFiles = 0;
      for (const item of items) {
        if (item.kind !== "file") continue;
        const candidateIds = [
          ...new Set(
            [item.newId, item.uploadTaskId].filter(
              (id): id is string => id !== null,
            ),
          ),
        ];
        for (const candidateId of candidateIds) {
          const fileRow = await getFileRow(ctx, candidateId);
          if (fileRow) {
            // Committed crash window: a leftover task row with the
            // file's id must go first, its chunks belong to the file.
            const leftoverTask = await getTaskRow(ctx, candidateId);
            if (leftoverTask) {
              await db
                .delete(schema.uploadTasks)
                .where(eq(schema.uploadTasks.id, candidateId));
            }
            const failure = await purgeFileRecord(ctx, fileRow);
            if (failure) {
              return {
                ok: false,
                error: `清理「${fileRow.name}」失败：${failure}恢复任务记录保留，可重试清理。`,
                code: "BLOB_DELETE_FAILED",
                stage: "blob",
              };
            }
            removedFiles++;
          } else {
            const uploadTask = await getTaskRow(ctx, candidateId);
            if (uploadTask) {
              const chunkRows = await getChunkRows(ctx, uploadTask.id);
              for (const chunk of chunkRows) {
                const head = await ctx.blobs.head(chunk.blobKey).catch(() => null);
                if (head) {
                  try {
                    await ctx.blobs.delete(chunk.blobKey);
                  } catch {
                    return {
                      ok: false,
                      error: `清理未完成分片失败（「${uploadTask.name}」第 ${chunk.idx + 1} 片），恢复任务记录保留，可重试清理。`,
                      code: "BLOB_DELETE_FAILED",
                      stage: "blob",
                    };
                  }
                }
              }
              await db
                .delete(schema.chunks)
                .where(eq(schema.chunks.ownerId, uploadTask.id));
              await db
                .delete(schema.uploadTasks)
                .where(eq(schema.uploadTasks.id, uploadTask.id));
            }
          }
        }
      }
      let removedAlbums = 0;
      for (const albumId of albumIds) {
        const albumRow = await getAlbumRow(ctx, albumId);
        if (!albumRow) continue;
        await db
          .delete(schema.albumItems)
          .where(eq(schema.albumItems.albumId, albumId));
        await db.delete(schema.albums).where(eq(schema.albums.id, albumId));
        removedAlbums++;
      }
      let removedFolders = 0;
      for (const folderId of folderIds) {
        const folderRow = await getFolderRow(ctx, folderId);
        if (!folderRow) continue;
        await db.delete(schema.folders).where(eq(schema.folders.id, folderId));
        removedFolders++;
      }
      await db
        .delete(schema.restoreItems)
        .where(eq(schema.restoreItems.taskId, task.id));
      await db
        .delete(schema.restoreTasks)
        .where(eq(schema.restoreTasks.id, task.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        removedFiles,
        removedFolders,
        removedAlbums,
        message: `已清理本次恢复创建的对象：${removedFiles} 个文件、${removedFolders} 个目录、${removedAlbums} 个相册。旧数据未改动。`,
      };
    },
  }),

  setCapturedAt: defineAction({
    description:
      "Supplements a photo's EXIF capture time (read locally in the owner's browser when viewing the original) only when none is stored yet. No GPS or other EXIF is accepted. Owner only.",
    request: z.object({
      id: z.string().min(1).max(64),
      capturedAt: z.string().max(64),
    }),
    response: uploadResponse,
    async handler(ctx, args): Promise<z.infer<typeof uploadResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row || fileCategory(row) !== "photo") {
        return { ok: false, error: "照片不存在。", code: "NOT_FOUND", stage: "backend" };
      }
      if (row.capturedAt) {
        return { ok: true, file: toFileInfo(row), message: "拍摄时间已记录，未覆盖。" };
      }
      const capturedAt = parseCapturedAt(args.capturedAt);
      if (!capturedAt) {
        return { ok: false, error: "拍摄时间不合法，未保存。", code: "BAD_DATE", stage: "backend" };
      }
      await ctx
        .db<typeof schema>()
        .update(schema.files)
        .set({ capturedAt })
        .where(eq(schema.files.id, row.id));
      ctx.invalidateQueries();
      return {
        ok: true,
        file: toFileInfo({ ...row, capturedAt }),
        message: "拍摄时间已补充。",
      };
    },
  }),

  deleteFile: defineAction({
    description:
      "Permanently deletes one file that is already in the trash (every part object for chunked files, manifest and record). Files not in the trash are refused — use trashFiles first. Owner only.",
    request: z.object({ id: z.string().min(1).max(64) }),
    response: deleteResponse,
    async handler(ctx, args): Promise<z.infer<typeof deleteResponse>> {
      if (!isOwner(ctx)) {
        return { ok: false, error: FORBIDDEN, code: "FORBIDDEN", stage: "backend" };
      }
      const row = await getFileRow(ctx, args.id);
      if (!row) {
        return { ok: false, error: "文件不存在或已被删除。", code: "NOT_FOUND", stage: "backend" };
      }
      if (row.deletedAt === null) {
        return {
          ok: false,
          error: `「${row.name}」不在回收站，未永久删除。请先移到回收站，再单独确认永久删除。`,
          code: "NOT_IN_TRASH",
          stage: "backend",
        };
      }
      const failure = await purgeFileRecord(ctx, row);
      if (failure) {
        return { ok: false, error: failure, code: "BLOB_DELETE_FAILED", stage: "blob" };
      }
      ctx.invalidateQueries();
      return { ok: true, name: row.name };
    },
  }),
} satisfies ActionsModule;
