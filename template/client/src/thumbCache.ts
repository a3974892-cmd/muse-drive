// Opt-in on-device persistent thumbnail cache (v9, diagnostics v10).
//
// Only 320px JPEG thumbnail Blobs that already passed the owner's
// authenticated private read path and content verification are
// stored — never originals, chunks, credentials, private URLs,
// EXIF or Base64. Entries are keyed by an opaque scope hash
// (stable Space + owner identity, issued by the backend after the
// owner check), the stable file id, the file's content SHA-256 and
// the thumbnail spec version, so renames/moves/template switches
// keep hits while content replacement, trash and purge evict them.
//
// Round-2 client test: the switch stayed on after reopen but every
// photo reloaded (persistent hits 0, 8 network requests, yet 6
// entries / 65.9 KiB present). That pattern has three candidate
// causes this module now distinguishes instead of guessing:
//   1. the client resets IndexedDB / storage origin on reopen
//      (startup snapshot: 0 records, no previous-session probe);
//   2. the cache scope changed between sessions, so old entries
//      sit under a different key (snapshot: records exist, scope
//      comparison differs; lookups adopt same file-id + content
//      hash entries from the old scope after the owner check);
//   3. thumbnails raced ahead of identity/cache initialization
//      (the app now gates network loads on identity + snapshot).
// The startup snapshot is taken before any thumbnail network
// request or cache write — every public operation awaits it — and
// is kept separately so this session's writes never overwrite it.
//
// The cache is off by default and only enabled from 设置 → 缓存.
// Cap: 50 MiB with LRU eviction, further bounded by the client's
// real storage quota. Every operation fails soft to the in-memory
// cache; a reopen hit is never promised.

import { localDbName, localKey } from "./localScope";

export const THUMB_SPEC_VERSION = "320-v1";
export const THUMB_CACHE_CAP_BYTES = 50 * 1024 * 1024;
export const THUMB_CACHE_ENABLED_KEY = localKey("thumb-cache-enabled-v1");
export const THUMB_CACHE_DB_NAME = localDbName("thumb-cache");
export const THUMB_CACHE_DB_VERSION = 2;

const STORE = "thumbs";
const META_STORE = "meta";
const PROBE_KEY = "session-probe";
const MARKER_KEY = "persistence-test-marker";
const LAST_SCOPE_KEY = "last-scope";
const LS_PROBE_KEY = localKey("cache-probe-v1");
const LS_MARKER_KEY = localKey("cache-test-marker-v1");

const SESSION_STARTED_AT = Date.now();
const SESSION_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${SESSION_STARTED_AT}-${Math.random().toString(36).slice(2)}`;

type ThumbRecord = {
  key: string;
  scope: string;
  blob: Blob;
  size: number;
  lastUsed: number;
  createdAt?: number;
};

type SessionProbe = {
  sessionId: string;
  startedAt: number;
  originHash: string;
  dbName: string;
  dbVersion: number;
  sessionCount: number;
  lastKnownCount: number;
  lastKnownBytes: number;
};

type TestMarker = {
  writtenAt: number;
  sessionCount: number;
  token: string;
};

export type ThumbMissReason =
  | "not-found"
  | "key-mismatch"
  | "content-changed"
  | "db-unavailable"
  | "read-error"
  | "corrupt"
  | "cleared";

export type ThumbLookupResult =
  | {
      status: "hit";
      blob: Blob;
      /** Entry predates this session (actual cross-reopen reuse). */
      reusedFromPrevious: boolean;
      /** Entry was stored under a previous scope key and migrated. */
      adoptedFromOtherScope: boolean;
    }
  | { status: "miss"; reason: ThumbMissReason };

/** Leftover cache state captured before any network/write this open. */
export type ThumbStartupSnapshot = {
  takenAt: number;
  dbAvailable: boolean;
  dbErrorName: string | null;
  dbName: string;
  dbVersion: number | null;
  /** Whether the database already existed before this open. */
  dbExistedBefore: boolean | null;
  recordCount: number;
  bytes: number;
  distinctScopes: number;
  prevProbePresent: boolean;
  prevSessionStartedAt: number | null;
  prevSessionRecordCount: number | null;
  /** Previous probe's db name/version vs this build's. */
  dbIdentitySameAsPrev: boolean | null;
  /** Storage origin comparison only — the origin itself is never shown. */
  originSameAsPrev: boolean | null;
  localStorageProbePresent: boolean;
  testMarkerPresentAtStartup: boolean;
  testMarkerWrittenAt: number | null;
  /** Opens survived by the marker (0 = written this session). */
  testMarkerSessionsSurvived: number | null;
  localStorageMarkerPresentAtStartup: boolean;
  /** Previous session left entries but startup found none. */
  clearedSuspected: boolean;
  currentSessionCount: number;
  // Filled in once the backend confirms the owner (listFiles).
  scopeSameAsPrev: boolean | null;
  currentScopeRecordsAtStartup: number | null;
  otherScopeRecordsAtStartup: number | null;
  identitySource: string | null;
  enabledInitMs: number | null;
  enabledAtInit: boolean | null;
};

export function thumbCacheKey(
  scope: string,
  fileId: string,
  contentSha256: string,
): string {
  return `${scope}:${fileId}:${contentSha256}:${THUMB_SPEC_VERSION}`;
}

/** Small non-cryptographic hash for equality comparisons only. */
function hashForCompare(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16)}${(h1 >>> 0).toString(16)}`;
}

function currentOriginHash(): string {
  try {
    return hashForCompare(window.location.origin);
  } catch {
    return "unknown";
  }
}

type DbResult = { db: IDBDatabase } | { errorName: string };

function openDb(): Promise<DbResult> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === "undefined") {
        resolve({ errorName: "IndexedDBUndefined" });
        return;
      }
      const request = indexedDB.open(THUMB_CACHE_DB_NAME, THUMB_CACHE_DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE, { keyPath: "key" });
        }
      };
      request.onsuccess = () => resolve({ db: request.result });
      request.onerror = () =>
        resolve({ errorName: request.error?.name ?? "OpenError" });
      request.onblocked = () => resolve({ errorName: "Blocked" });
    } catch (error) {
      resolve({
        errorName: error instanceof Error ? error.name : "OpenThrow",
      });
    }
  });
}

type TxResult<T> = { ok: true; value: T } | { ok: false; errorName: string };

function tx<T>(
  db: IDBDatabase,
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<TxResult<T>> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result: TxResult<T>) => {
      if (!settled) {
        settled = true;
        resolve(result);
      }
    };
    try {
      const transaction = db.transaction(storeName, mode);
      const request = run(transaction.objectStore(storeName));
      request.onsuccess = () => done({ ok: true, value: request.result });
      request.onerror = () =>
        done({ ok: false, errorName: request.error?.name ?? "TxError" });
      transaction.onerror = () =>
        done({ ok: false, errorName: transaction.error?.name ?? "TxError" });
      transaction.onabort = () =>
        done({ ok: false, errorName: transaction.error?.name ?? "AbortError" });
    } catch (error) {
      done({
        ok: false,
        errorName: error instanceof Error ? error.name : "TxThrow",
      });
    }
  });
}

type ThumbMeta = {
  key: string;
  scope: string;
  size: number;
  lastUsed: number;
  createdAt: number | null;
};

function scanThumbMeta(db: IDBDatabase): Promise<TxResult<ThumbMeta[]>> {
  return new Promise((resolve) => {
    const metas: ThumbMeta[] = [];
    try {
      const transaction = db.transaction(STORE, "readonly");
      const request = transaction.objectStore(STORE).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve({ ok: true, value: metas });
          return;
        }
        const record = cursor.value as ThumbRecord;
        metas.push({
          key: record.key,
          scope: record.scope,
          size: record.size || 0,
          lastUsed: record.lastUsed || 0,
          createdAt: record.createdAt ?? null,
        });
        cursor.continue();
      };
      request.onerror = () =>
        resolve({ ok: false, errorName: request.error?.name ?? "CursorError" });
    } catch (error) {
      resolve({
        ok: false,
        errorName: error instanceof Error ? error.name : "CursorThrow",
      });
    }
  });
}

async function readMeta<T>(db: IDBDatabase, key: string): Promise<T | null> {
  const result = await tx<{ key: string; value: T } | undefined>(
    db,
    META_STORE,
    "readonly",
    (store) => store.get(key),
  );
  return result.ok ? (result.value?.value ?? null) : null;
}

async function writeMeta(db: IDBDatabase, key: string, value: unknown): Promise<void> {
  await tx(db, META_STORE, "readwrite", (store) => store.put({ key, value }));
}

function readLocalStorageJson(key: string): Record<string, unknown> | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed !== null && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/* ---------- startup snapshot ---------- */

let snapshot: ThumbStartupSnapshot | null = null;
let snapshotPromise: Promise<ThumbStartupSnapshot> | null = null;
let startupScopeCounts = new Map<string, number>();
let prevScope: string | null = null;
let approxCount = 0;
let approxBytes = 0;
let clearedThisSessionAt: number | null = null;
let notedScope: string | null = null;

async function takeStartupSnapshot(): Promise<ThumbStartupSnapshot> {
  const base: ThumbStartupSnapshot = {
    takenAt: Date.now(),
    dbAvailable: false,
    dbErrorName: null,
    dbName: THUMB_CACHE_DB_NAME,
    dbVersion: null,
    dbExistedBefore: null,
    recordCount: 0,
    bytes: 0,
    distinctScopes: 0,
    prevProbePresent: false,
    prevSessionStartedAt: null,
    prevSessionRecordCount: null,
    dbIdentitySameAsPrev: null,
    originSameAsPrev: null,
    localStorageProbePresent: false,
    testMarkerPresentAtStartup: false,
    testMarkerWrittenAt: null,
    testMarkerSessionsSurvived: null,
    localStorageMarkerPresentAtStartup: false,
    clearedSuspected: false,
    currentSessionCount: 1,
    scopeSameAsPrev: null,
    currentScopeRecordsAtStartup: null,
    otherScopeRecordsAtStartup: null,
    identitySource: null,
    enabledInitMs: null,
    enabledAtInit: null,
  };

  // localStorage channel first (read before writing this session's
  // probe) so an origin reset shows up on both channels.
  const lsProbe = readLocalStorageJson(LS_PROBE_KEY);
  const lsMarker = readLocalStorageJson(LS_MARKER_KEY);
  base.localStorageProbePresent = lsProbe !== null;
  base.localStorageMarkerPresentAtStartup = lsMarker !== null;
  try {
    window.localStorage.setItem(
      LS_PROBE_KEY,
      JSON.stringify({ writtenAt: SESSION_STARTED_AT }),
    );
  } catch {
    // Diagnostics only; storage may be unavailable.
  }

  // Did the database exist before we opened it? Opening creates it,
  // which would otherwise hide a client-side reset.
  try {
    const databasesFn = (
      indexedDB as IDBFactory & {
        databases?: () => Promise<{ name?: string; version?: number }[]>;
      }
    ).databases;
    if (typeof databasesFn === "function") {
      const existing = await databasesFn.call(indexedDB);
      base.dbExistedBefore = existing.some(
        (entry) => entry.name === THUMB_CACHE_DB_NAME,
      );
    }
  } catch {
    base.dbExistedBefore = null;
  }

  const opened = await openDb();
  if (!("db" in opened)) {
    base.dbErrorName = opened.errorName;
    snapshot = base;
    return base;
  }
  const db = opened.db;
  try {
    base.dbAvailable = true;
    base.dbVersion = db.version;
    const metas = await scanThumbMeta(db);
    const records = metas.ok ? metas.value : [];
    base.recordCount = records.length;
    base.bytes = records.reduce((sum, r) => sum + r.size, 0);
    startupScopeCounts = new Map();
    for (const record of records) {
      startupScopeCounts.set(
        record.scope,
        (startupScopeCounts.get(record.scope) ?? 0) + 1,
      );
    }
    base.distinctScopes = startupScopeCounts.size;
    approxCount = base.recordCount;
    approxBytes = base.bytes;

    const prevProbe = await readMeta<SessionProbe>(db, PROBE_KEY);
    const marker = await readMeta<TestMarker>(db, MARKER_KEY);
    const lastScope = await readMeta<{ scope: string }>(db, LAST_SCOPE_KEY);
    prevScope = lastScope?.scope ?? null;
    if (prevProbe) {
      base.prevProbePresent = true;
      base.prevSessionStartedAt = prevProbe.startedAt;
      base.prevSessionRecordCount = prevProbe.lastKnownCount;
      base.dbIdentitySameAsPrev =
        prevProbe.dbName === THUMB_CACHE_DB_NAME &&
        prevProbe.dbVersion === THUMB_CACHE_DB_VERSION;
      base.originSameAsPrev = prevProbe.originHash === currentOriginHash();
      base.currentSessionCount = (prevProbe.sessionCount || 0) + 1;
      base.clearedSuspected =
        prevProbe.lastKnownCount > 0 && base.recordCount === 0;
    }
    if (marker) {
      base.testMarkerPresentAtStartup = true;
      base.testMarkerWrittenAt = marker.writtenAt;
      base.testMarkerSessionsSurvived = Math.max(
        0,
        base.currentSessionCount - (marker.sessionCount || base.currentSessionCount),
      );
    }

    // Snapshot is captured; only now record this session's probe.
    const probe: SessionProbe = {
      sessionId: SESSION_ID,
      startedAt: SESSION_STARTED_AT,
      originHash: currentOriginHash(),
      dbName: THUMB_CACHE_DB_NAME,
      dbVersion: THUMB_CACHE_DB_VERSION,
      sessionCount: base.currentSessionCount,
      lastKnownCount: base.recordCount,
      lastKnownBytes: base.bytes,
    };
    await writeMeta(db, PROBE_KEY, probe);
  } finally {
    db.close();
  }
  snapshot = base;
  return base;
}

/**
 * Capture leftover cache state exactly once, before any thumbnail
 * network request or cache write. Every other operation in this
 * module awaits this first, so ordering holds even if a photo tile
 * mounts before the app's own startup effect runs.
 */
export function ensureThumbCacheStartupSnapshot(): Promise<ThumbStartupSnapshot> {
  if (!snapshotPromise) snapshotPromise = takeStartupSnapshot();
  return snapshotPromise;
}

export function getThumbCacheStartupSnapshot(): ThumbStartupSnapshot | null {
  return snapshot;
}

/**
 * Record the backend-confirmed scope for comparison against the
 * previous session's. Other-scope entries are NOT deleted here:
 * scope instability across sessions is one of the failure modes
 * under diagnosis, and reads are keyed by the current scope, so
 * leftover entries are never displayed without a fresh owner check
 * plus an exact file-id + content-hash match (adoption in lookup).
 * Auth failure still clears everything (thumbCacheClearAll).
 */
export async function noteThumbCacheScope(
  scope: string,
  identitySource: string,
): Promise<void> {
  const snap = await ensureThumbCacheStartupSnapshot();
  snap.identitySource = identitySource;
  snap.scopeSameAsPrev = prevScope === null ? null : prevScope === scope;
  snap.currentScopeRecordsAtStartup = startupScopeCounts.get(scope) ?? 0;
  snap.otherScopeRecordsAtStartup =
    snap.recordCount - (snap.currentScopeRecordsAtStartup ?? 0);
  if (notedScope === scope) return;
  notedScope = scope;
  const opened = await openDb();
  if (!("db" in opened)) return;
  try {
    await writeMeta(opened.db, LAST_SCOPE_KEY, { scope, notedAt: Date.now() });
  } finally {
    opened.db.close();
  }
}

export function noteThumbCacheEnabledInitialized(
  enabled: boolean,
  msSinceMount: number,
): void {
  // The identity response may beat the startup snapshot; record
  // against the snapshot once it lands instead of dropping it.
  void ensureThumbCacheStartupSnapshot().then((snap) => {
    if (snap.enabledInitMs !== null) return;
    snap.enabledInitMs = msSinceMount;
    snap.enabledAtInit = enabled;
  });
}

/* ---------- lookup / put / delete ---------- */

function validThumbBlob(record: ThumbRecord | undefined): Blob | null {
  if (!record) return null;
  const blob = record.blob;
  if (
    !(blob instanceof Blob) ||
    blob.size === 0 ||
    blob.size !== record.size ||
    (blob.type !== "image/jpeg" && blob.type !== "")
  ) {
    return null;
  }
  return blob.type === "image/jpeg"
    ? blob
    : new Blob([blob], { type: "image/jpeg" });
}

function parseThumbKey(
  key: string,
): { scope: string; fileId: string; sha256: string; spec: string } | null {
  const parts = key.split(":");
  if (parts.length !== 4) return null;
  const [scope, fileId, sha256, spec] = parts as [string, string, string, string];
  return { scope, fileId, sha256, spec };
}

/**
 * Read one cached thumbnail with a classified miss reason.
 * Order inside: exact key → same file under another scope (adopt
 * after owner check + exact content-hash match) → stale content /
 * spec entries (evicted) → not found / cleared.
 */
export async function thumbCacheLookup(
  key: string,
  fileId: string,
  contentSha256: string,
  scope: string,
): Promise<ThumbLookupResult> {
  const snap = await ensureThumbCacheStartupSnapshot();
  const opened = await openDb();
  if (!("db" in opened)) return { status: "miss", reason: "db-unavailable" };
  const db = opened.db;
  try {
    const exact = await tx<ThumbRecord | undefined>(db, STORE, "readonly", (store) =>
      store.get(key),
    );
    if (!exact.ok) return { status: "miss", reason: "read-error" };
    if (exact.value) {
      const blob = validThumbBlob(exact.value);
      if (!blob) {
        await tx(db, STORE, "readwrite", (store) => store.delete(key));
        return { status: "miss", reason: "corrupt" };
      }
      const reused =
        (exact.value.createdAt ?? exact.value.lastUsed) < SESSION_STARTED_AT;
      void tx(db, STORE, "readwrite", (store) =>
        store.put({ ...exact.value, lastUsed: Date.now() }),
      );
      return { status: "hit", blob, reusedFromPrevious: reused, adoptedFromOtherScope: false };
    }

    // Exact-key miss: classify against whatever is actually stored.
    const keysResult = await tx<IDBValidKey[]>(db, STORE, "readonly", (store) =>
      store.getAllKeys(),
    );
    if (!keysResult.ok) return { status: "miss", reason: "read-error" };
    let sawKeyMismatch = false;
    let sawContentChanged = false;
    for (const rawKey of keysResult.value) {
      if (typeof rawKey !== "string") continue;
      const parsed = parseThumbKey(rawKey);
      if (!parsed || parsed.fileId !== fileId) continue;
      if (parsed.sha256 === contentSha256 && parsed.spec === THUMB_SPEC_VERSION) {
        if (parsed.scope === scope) continue; // exact key, handled above
        // Same file, same content, previous scope key: adopt it.
        // The caller has already passed the backend owner check and
        // the content hash matches this owner's file exactly.
        const candidate = await tx<ThumbRecord | undefined>(
          db,
          STORE,
          "readonly",
          (store) => store.get(rawKey),
        );
        if (!candidate.ok) return { status: "miss", reason: "read-error" };
        const blob = validThumbBlob(candidate.value);
        if (!blob || !candidate.value) {
          await tx(db, STORE, "readwrite", (store) => store.delete(rawKey));
          return { status: "miss", reason: "corrupt" };
        }
        const adoptedCreatedAt =
          candidate.value.createdAt ?? candidate.value.lastUsed;
        const migrated: ThumbRecord = {
          key,
          scope,
          blob,
          size: blob.size,
          lastUsed: Date.now(),
          createdAt: adoptedCreatedAt,
        };
        await tx(db, STORE, "readwrite", (store) => store.put(migrated));
        await tx(db, STORE, "readwrite", (store) => store.delete(rawKey));
        return {
          status: "hit",
          blob,
          reusedFromPrevious: adoptedCreatedAt < SESSION_STARTED_AT,
          adoptedFromOtherScope: true,
        };
      }
      if (parsed.scope === scope && parsed.sha256 !== contentSha256) {
        // Content replaced under the current scope: evict the stale
        // entry so it can never be served for the new content.
        sawContentChanged = true;
        await tx(db, STORE, "readwrite", (store) => store.delete(rawKey));
      } else if (parsed.scope === scope && parsed.spec !== THUMB_SPEC_VERSION) {
        sawKeyMismatch = true;
        await tx(db, STORE, "readwrite", (store) => store.delete(rawKey));
      } else {
        sawKeyMismatch = true;
      }
    }
    if (sawContentChanged) return { status: "miss", reason: "content-changed" };
    if (sawKeyMismatch) return { status: "miss", reason: "key-mismatch" };
    if (snap.clearedSuspected || clearedThisSessionAt !== null) {
      return { status: "miss", reason: "cleared" };
    }
    return { status: "miss", reason: "not-found" };
  } catch {
    return { status: "miss", reason: "read-error" };
  } finally {
    db.close();
  }
}

async function updateProbeCounts(db: IDBDatabase): Promise<void> {
  const probe = await readMeta<SessionProbe>(db, PROBE_KEY);
  if (!probe || probe.sessionId !== SESSION_ID) return;
  await writeMeta(db, PROBE_KEY, {
    ...probe,
    lastKnownCount: approxCount,
    lastKnownBytes: approxBytes,
  });
}

/** Store one verified thumbnail, evicting LRU entries over the cap. */
export async function thumbCachePut(
  key: string,
  scope: string,
  blob: Blob,
): Promise<boolean> {
  if (blob.size === 0 || blob.size > THUMB_CACHE_CAP_BYTES) return false;
  await ensureThumbCacheStartupSnapshot();
  const opened = await openDb();
  if (!("db" in opened)) return false;
  const db = opened.db;
  try {
    const existing = await tx<ThumbRecord | undefined>(db, STORE, "readonly", (store) =>
      store.get(key),
    );
    const now = Date.now();
    const record: ThumbRecord = {
      key,
      scope,
      blob,
      size: blob.size,
      lastUsed: now,
      createdAt:
        existing.ok && existing.value
          ? (existing.value.createdAt ?? existing.value.lastUsed)
          : now,
    };
    const put = await tx(db, STORE, "readwrite", (store) => store.put(record));
    if (!put.ok) return false;
    if (existing.ok && existing.value) {
      approxBytes += blob.size - existing.value.size;
    } else {
      approxCount += 1;
      approxBytes += blob.size;
    }
    if (approxBytes > THUMB_CACHE_CAP_BYTES) {
      const metas = await scanThumbMeta(db);
      if (metas.ok) {
        let total = metas.value.reduce((sum, r) => sum + r.size, 0);
        const oldest = metas.value
          .filter((r) => r.key !== key)
          .sort((a, b) => a.lastUsed - b.lastUsed);
        for (const victim of oldest) {
          if (total <= THUMB_CACHE_CAP_BYTES) break;
          await tx(db, STORE, "readwrite", (store) => store.delete(victim.key));
          total -= victim.size;
        }
        const remaining = await scanThumbMeta(db);
        if (remaining.ok) {
          approxCount = remaining.value.length;
          approxBytes = remaining.value.reduce((sum, r) => sum + r.size, 0);
        }
      }
    }
    await updateProbeCounts(db);
    return true;
  } catch {
    return false;
  } finally {
    db.close();
  }
}

export async function thumbCacheDeleteKeys(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await ensureThumbCacheStartupSnapshot();
  const opened = await openDb();
  if (!("db" in opened)) return;
  try {
    for (const key of keys) {
      await tx(opened.db, STORE, "readwrite", (store) => store.delete(key));
    }
  } finally {
    opened.db.close();
  }
}

/**
 * Clear every cached thumbnail. The non-sensitive session probe and
 * persistence-test marker are kept so the next open can still tell
 * "user cleared" apart from "client reset the storage".
 */
export async function thumbCacheClearAll(): Promise<void> {
  await ensureThumbCacheStartupSnapshot();
  clearedThisSessionAt = Date.now();
  approxCount = 0;
  approxBytes = 0;
  const opened = await openDb();
  if (!("db" in opened)) return;
  try {
    await tx(opened.db, STORE, "readwrite", (store) => store.clear());
    await updateProbeCounts(opened.db);
  } finally {
    opened.db.close();
  }
}

export async function thumbCacheUsage(): Promise<{
  bytes: number;
  count: number;
  available: boolean;
}> {
  await ensureThumbCacheStartupSnapshot();
  const opened = await openDb();
  if (!("db" in opened)) return { bytes: 0, count: 0, available: false };
  try {
    const metas = await scanThumbMeta(opened.db);
    if (!metas.ok) return { bytes: 0, count: 0, available: false };
    approxCount = metas.value.length;
    approxBytes = metas.value.reduce((sum, r) => sum + r.size, 0);
    await updateProbeCounts(opened.db);
    return { bytes: approxBytes, count: approxCount, available: true };
  } finally {
    opened.db.close();
  }
}

/* ---------- cross-reopen persistence test marker ---------- */

/**
 * Write an independent, non-sensitive marker (timestamp + random
 * token, no file or identity data) to IndexedDB and mirror it in
 * localStorage. After closing and reopening the Space, the startup
 * snapshot reports whether each channel retained it.
 */
export async function writeThumbCacheTestMarker(): Promise<{
  writtenAt: number;
  sessionCount: number;
  stored: boolean;
}> {
  const snap = await ensureThumbCacheStartupSnapshot();
  const marker: TestMarker = {
    writtenAt: Date.now(),
    sessionCount: snap.currentSessionCount,
    token:
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : Math.random().toString(36).slice(2),
  };
  try {
    window.localStorage.setItem(
      LS_MARKER_KEY,
      JSON.stringify({ writtenAt: marker.writtenAt }),
    );
  } catch {
    // Mirror is best-effort; IndexedDB is the primary channel.
  }
  const opened = await openDb();
  if (!("db" in opened)) {
    return { writtenAt: marker.writtenAt, sessionCount: marker.sessionCount, stored: false };
  }
  try {
    await writeMeta(opened.db, MARKER_KEY, marker);
    return { writtenAt: marker.writtenAt, sessionCount: marker.sessionCount, stored: true };
  } finally {
    opened.db.close();
  }
}
