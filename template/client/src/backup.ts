// Backup package format + safe ZIP reader + read-only precheck.
//
// A backup is one ZIP (streamed to a chosen local file when the
// browser supports it) or several volume ZIPs (Blob fallback split
// by device memory). Every volume carries the same versioned
// manifest.json describing the WHOLE set — folders (including empty
// ones), files by package-local id under files/<id>, favorites,
// capture times, album members/covers, exclusions and partial-scope
// warnings — plus only the originals assigned to that volume. The
// manifest never contains tokens, private URLs, real storage keys
// or real record ids. A missing volume is therefore detectable
// from any single volume, and restore refuses an incomplete set.
//
// Import precheck is strictly read-only and local: it parses the
// ZIP central directories, rejects dangerous paths / symlinks /
// encryption / duplicate or unexpected entries / oversized entries,
// validates the manifest semantics (references, folder cycles,
// relative paths), then streams every original entry through
// CRC + size + SHA-256 verification against the manifest. Nothing
// is written to the cloud during precheck.

import { Sha256 } from "./sha256";
import { Crc32 } from "./zip";

export const BACKUP_FORMAT = "muse-drive-backup";
export const BACKUP_VERSION = 1;
export const BACKUP_MAX_FILES = 5000;
export const BACKUP_MAX_FOLDERS = 1000;
export const BACKUP_MAX_ALBUMS = 500;
export const BACKUP_MAX_FILE_BYTES = 100 * 1024 * 1024;
export const BACKUP_MAX_TOTAL_BYTES = 64 * 1024 * 1024 * 1024;
export const BACKUP_MAX_MANIFEST_BYTES = 16 * 1024 * 1024;
export const BACKUP_MAX_ENTRIES_PER_ZIP = 6000;

export type BackupFolder = {
  id: string;
  name: string;
  parentId: string | null;
  path: string;
};

export type BackupFile = {
  id: string;
  entry: string;
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  folderId: string | null;
  relativeDir: string;
  favorite: boolean;
  capturedAt: string | null;
  createdAt: string;
  updatedAt: string;
  verification: "original_baseline" | "export_only";
  volume: number;
};

export type BackupAlbum = {
  id: string;
  name: string;
  coverFileId: string | null;
  members: { fileId: string; position: number }[];
  missingMemberCount: number;
  coverMissing: boolean;
};

export type BackupManifest = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  backupId: string;
  createdAt: string;
  scope: { kind: "folder" | "all"; label: string };
  volume: { index: number; count: number };
  totals: { files: number; folders: number; albums: number; bytes: number };
  folders: BackupFolder[];
  files: BackupFile[];
  albums: BackupAlbum[];
  exclusions: {
    trashFiles: number;
    pendingTasks: number;
    thumbnails: number;
    sprites: number;
    excludedAlbums: number;
  };
  warnings: string[];
};

export class BackupError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
  }
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GiB`;
}

// Stable JSON with recursively sorted keys, for cross-volume
// manifest comparison and the restore idempotency key.
export function canonicalJson(value: unknown): string {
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

export function sha256HexOfText(text: string): string {
  const hash = new Sha256();
  hash.update(new TextEncoder().encode(text));
  return hash.digestHex();
}

// Manifest with volume.index normalized to 1: identical across all
// volumes of one set, and the form sent to the restore backend.
export function normalizedManifest(manifest: BackupManifest): BackupManifest {
  return { ...manifest, volume: { index: 1, count: manifest.volume.count } };
}

export function manifestCanonicalHash(manifest: BackupManifest): string {
  return sha256HexOfText(canonicalJson(normalizedManifest(manifest)));
}

// Deterministic idempotency key for restoring this exact package:
// re-running the same restore resumes/completes the same isolated
// copy instead of creating duplicates.
export function restoreKeyFor(manifest: BackupManifest): string {
  return sha256HexOfText(
    `${manifest.backupId}:${manifestCanonicalHash(manifest)}`,
  );
}

// Assign files (in order) to volumes capped by total original
// bytes; a single file always fits its own volume (≤100 MiB).
export function planVolumes(
  sizes: number[],
  capBytes: number,
): { count: number; assignment: number[] } {
  const assignment: number[] = [];
  let volume = 1;
  let used = 0;
  for (const size of sizes) {
    if (used > 0 && used + size > capBytes) {
      volume++;
      used = 0;
    }
    assignment.push(volume);
    used += size;
  }
  return { count: sizes.length === 0 ? 1 : volume, assignment };
}

/* ---------- manifest validation ---------- */

const PKG_ID_RE = /^[fda][0-9]{6}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length >= 1 &&
    name !== "." &&
    name !== ".." &&
    !/[/\\\u0000-\u001f\u007f]/.test(name) &&
    new TextEncoder().encode(name).length <= 255
  );
}

function validRelativeDir(dir: unknown): dir is string {
  if (typeof dir !== "string") return false;
  if (dir === "") return true;
  if (dir.length > 1024) return false;
  return dir.split("/").every((segment) => validName(segment));
}

function validDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 64 &&
    !Number.isNaN(new Date(value).getTime())
  );
}

function nonNegInt(value: unknown, max: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= max
  );
}

export type ManifestValidation = {
  manifest: BackupManifest | null;
  errors: string[];
  warnings: string[];
};

// Full semantic validation of an untrusted manifest object. Used by
// precheck; the backend re-validates independently before restore.
export function validateManifest(input: unknown): ManifestValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fail = (message: string) => {
    if (errors.length < 50) errors.push(message);
  };
  if (!isRecord(input)) {
    return { manifest: null, errors: ["manifest.json 不是 JSON 对象。"], warnings };
  }
  if (input.format !== BACKUP_FORMAT) {
    fail(`备份格式标识不符（应为 ${BACKUP_FORMAT}），不是本云盘的备份包。`);
  }
  if (input.version !== BACKUP_VERSION) {
    fail(
      `备份格式版本 ${String(input.version)} 不受支持（本版本只支持 v${BACKUP_VERSION}），未做任何恢复。`,
    );
  }
  if (typeof input.backupId !== "string" || !UUID_RE.test(input.backupId)) {
    fail("manifest 缺少合法的备份 ID。");
  }
  if (!validDate(input.createdAt)) fail("manifest 备份时间不合法。");
  const scope = isRecord(input.scope) ? input.scope : {};
  if (scope.kind !== "folder" && scope.kind !== "all") {
    fail("manifest 备份范围不合法。");
  }
  if (typeof scope.label !== "string" || scope.label.length > 255) {
    fail("manifest 备份范围名称不合法。");
  }
  const volume = isRecord(input.volume) ? input.volume : {};
  if (
    !nonNegInt(volume.count, 100) ||
    (volume.count as number) < 1 ||
    !nonNegInt(volume.index, 100) ||
    (volume.index as number) < 1 ||
    (volume.index as number) > (volume.count as number)
  ) {
    fail("manifest 分卷信息不合法。");
  }
  const volumeCount = nonNegInt(volume.count, 100) ? volume.count : 1;

  const foldersRaw = Array.isArray(input.folders) ? input.folders : null;
  const filesRaw = Array.isArray(input.files) ? input.files : null;
  const albumsRaw = Array.isArray(input.albums) ? input.albums : null;
  if (!foldersRaw || !filesRaw || !albumsRaw) {
    fail("manifest 缺少 folders/files/albums 清单。");
    return { manifest: null, errors, warnings };
  }
  if (foldersRaw.length > BACKUP_MAX_FOLDERS) {
    fail(`目录数量 ${foldersRaw.length} 超过上限 ${BACKUP_MAX_FOLDERS}。`);
  }
  if (filesRaw.length > BACKUP_MAX_FILES) {
    fail(`文件数量 ${filesRaw.length} 超过上限 ${BACKUP_MAX_FILES}。`);
  }
  if (albumsRaw.length > BACKUP_MAX_ALBUMS) {
    fail(`相册数量 ${albumsRaw.length} 超过上限 ${BACKUP_MAX_ALBUMS}。`);
  }

  // Folders: ids, names, parents, cycles, sibling duplicates, paths.
  const folders: BackupFolder[] = [];
  const folderById = new Map<string, BackupFolder>();
  for (const raw of foldersRaw) {
    if (!isRecord(raw)) {
      fail("manifest 中有目录条目不是对象。");
      continue;
    }
    const folder: BackupFolder = {
      id: typeof raw.id === "string" ? raw.id : "",
      name: typeof raw.name === "string" ? raw.name : "",
      parentId: typeof raw.parentId === "string" ? raw.parentId : null,
      path: typeof raw.path === "string" ? raw.path : "",
    };
    if (!PKG_ID_RE.test(folder.id) || !folder.id.startsWith("d")) {
      fail(`目录包内 ID 不合法：「${folder.id}」。`);
      continue;
    }
    if (folderById.has(folder.id)) {
      fail(`目录包内 ID 重复：「${folder.id}」。`);
      continue;
    }
    if (!validName(folder.name)) fail(`目录名不合法：「${folder.name}」。`);
    if (raw.parentId !== null && typeof raw.parentId !== "string") {
      fail(`目录「${folder.name}」的上级引用不合法。`);
    }
    if (!validRelativeDir(folder.path) || folder.path === "") {
      fail(`目录「${folder.name}」的相对路径不合法。`);
    }
    folderById.set(folder.id, folder);
    folders.push(folder);
  }
  const siblingKeys = new Set<string>();
  for (const folder of folders) {
    if (folder.parentId !== null && !folderById.has(folder.parentId)) {
      fail(`目录「${folder.name}」引用了不存在的上级目录（越界引用）。`);
    }
    const siblingKey = `${folder.parentId ?? ""}\u0000${folder.name}`;
    if (siblingKeys.has(siblingKey)) {
      fail(`同级目录重名：「${folder.name}」，无法无歧义恢复。`);
    }
    siblingKeys.add(siblingKey);
    // Walk parents: cycle + depth + path consistency.
    const chain: string[] = [folder.name];
    const seen = new Set<string>([folder.id]);
    let cursor = folder.parentId ? folderById.get(folder.parentId) : undefined;
    let cycle = false;
    while (cursor) {
      if (seen.has(cursor.id)) {
        cycle = true;
        break;
      }
      seen.add(cursor.id);
      chain.unshift(cursor.name);
      cursor = cursor.parentId ? folderById.get(cursor.parentId) : undefined;
    }
    if (cycle) {
      fail(`目录「${folder.name}」存在循环引用。`);
    } else if (seen.size > 20) {
      fail(`目录「${folder.name}」层级超过 20 层。`);
    } else if (folder.path !== chain.join("/")) {
      fail(
        `目录「${folder.name}」的相对路径与目录结构不一致（清单 ${folder.path}，结构 ${chain.join("/")}）。`,
      );
    }
  }

  // Files.
  const files: BackupFile[] = [];
  const fileById = new Map<string, BackupFile>();
  let totalBytes = 0;
  for (const raw of filesRaw) {
    if (!isRecord(raw)) {
      fail("manifest 中有文件条目不是对象。");
      continue;
    }
    const file: BackupFile = {
      id: typeof raw.id === "string" ? raw.id : "",
      entry: typeof raw.entry === "string" ? raw.entry : "",
      name: typeof raw.name === "string" ? raw.name : "",
      mimeType: typeof raw.mimeType === "string" ? raw.mimeType : "",
      size: typeof raw.size === "number" ? raw.size : -1,
      sha256: typeof raw.sha256 === "string" ? raw.sha256 : "",
      folderId: typeof raw.folderId === "string" ? raw.folderId : null,
      relativeDir: typeof raw.relativeDir === "string" ? raw.relativeDir : "?",
      favorite: raw.favorite === true,
      capturedAt: typeof raw.capturedAt === "string" ? raw.capturedAt : null,
      createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : "",
      verification:
        raw.verification === "export_only" ? "export_only" : "original_baseline",
      volume: typeof raw.volume === "number" ? raw.volume : 0,
    };
    if (!PKG_ID_RE.test(file.id) || !file.id.startsWith("f")) {
      fail(`文件包内 ID 不合法：「${file.id}」。`);
      continue;
    }
    if (fileById.has(file.id)) {
      fail(`文件包内 ID 重复：「${file.id}」。`);
      continue;
    }
    if (file.entry !== `files/${file.id}`) {
      fail(`文件「${file.name}」的包内条目路径不合法：「${file.entry}」。`);
    }
    if (!validName(file.name)) fail(`文件名不合法：「${file.name}」。`);
    if (
      file.mimeType.length < 1 ||
      file.mimeType.length > 255 ||
      /[\u0000-\u001f\u007f]/.test(file.mimeType)
    ) {
      fail(`文件「${file.name}」的类型记录不合法。`);
    }
    if (!nonNegInt(file.size, BACKUP_MAX_FILE_BYTES)) {
      fail(
        `文件「${file.name}」大小 ${String(raw.size)} 超过单文件上限 100 MiB 或不合法。`,
      );
    } else {
      totalBytes += file.size;
    }
    if (!SHA256_RE.test(file.sha256)) {
      fail(`文件「${file.name}」缺少合法的 SHA-256。`);
    }
    if (raw.folderId !== null && typeof raw.folderId !== "string") {
      fail(`文件「${file.name}」的目录引用不合法。`);
    }
    if (file.folderId !== null && !folderById.has(file.folderId)) {
      fail(`文件「${file.name}」引用了不存在的目录（越界引用）。`);
    }
    const expectedDir =
      file.folderId !== null
        ? (folderById.get(file.folderId)?.path ?? "?")
        : "";
    if (!validRelativeDir(file.relativeDir) || file.relativeDir !== expectedDir) {
      fail(
        `文件「${file.name}」的相对目录与目录结构不一致（清单 ${file.relativeDir}，结构 ${expectedDir || "（根目录）"}）。`,
      );
    }
    if (typeof raw.favorite !== "boolean") {
      fail(`文件「${file.name}」的收藏标记不合法。`);
    }
    if (raw.capturedAt !== null && !validDate(raw.capturedAt)) {
      fail(`文件「${file.name}」的拍摄时间不合法。`);
    }
    if (!validDate(file.createdAt) || !validDate(file.updatedAt)) {
      fail(`文件「${file.name}」的时间记录不合法。`);
    }
    if (
      raw.verification !== "original_baseline" &&
      raw.verification !== "export_only"
    ) {
      fail(`文件「${file.name}」的校验级别不合法。`);
    }
    if (
      !Number.isInteger(file.volume) ||
      file.volume < 1 ||
      file.volume > volumeCount
    ) {
      fail(`文件「${file.name}」的分卷编号不合法。`);
    }
    fileById.set(file.id, file);
    files.push(file);
  }
  if (totalBytes > BACKUP_MAX_TOTAL_BYTES) {
    fail(`备份总大小 ${formatBytes(totalBytes)} 超过上限 64 GiB。`);
  }

  // Albums.
  const albums: BackupAlbum[] = [];
  const albumIds = new Set<string>();
  for (const raw of albumsRaw) {
    if (!isRecord(raw)) {
      fail("manifest 中有相册条目不是对象。");
      continue;
    }
    const membersRaw = Array.isArray(raw.members) ? raw.members : [];
    const album: BackupAlbum = {
      id: typeof raw.id === "string" ? raw.id : "",
      name: typeof raw.name === "string" ? raw.name : "",
      coverFileId:
        typeof raw.coverFileId === "string" ? raw.coverFileId : null,
      members: [],
      missingMemberCount:
        typeof raw.missingMemberCount === "number" ? raw.missingMemberCount : 0,
      coverMissing: raw.coverMissing === true,
    };
    if (!PKG_ID_RE.test(album.id) || !album.id.startsWith("a")) {
      fail(`相册包内 ID 不合法：「${album.id}」。`);
      continue;
    }
    if (albumIds.has(album.id)) {
      fail(`相册包内 ID 重复：「${album.id}」。`);
      continue;
    }
    albumIds.add(album.id);
    if (!validName(album.name) || album.name.length > 120) {
      fail(`相册名不合法：「${album.name}」。`);
    }
    if (!Array.isArray(raw.members)) {
      fail(`相册「${album.name}」缺少成员清单。`);
    }
    const memberIds = new Set<string>();
    for (const memberRaw of membersRaw) {
      if (!isRecord(memberRaw) || typeof memberRaw.fileId !== "string") {
        fail(`相册「${album.name}」有成员条目不合法。`);
        continue;
      }
      const fileId = memberRaw.fileId;
      const position =
        typeof memberRaw.position === "number" ? memberRaw.position : -1;
      if (!fileById.has(fileId)) {
        fail(`相册「${album.name}」引用了备份外的文件（越界引用）。`);
        continue;
      }
      if (memberIds.has(fileId)) {
        fail(`相册「${album.name}」成员重复。`);
        continue;
      }
      if (!Number.isInteger(position) || position < 0 || position > 100000) {
        fail(`相册「${album.name}」成员顺序不合法。`);
        continue;
      }
      memberIds.add(fileId);
      album.members.push({ fileId, position });
    }
    album.members.sort((a, b) => a.position - b.position);
    if (album.coverFileId !== null && !memberIds.has(album.coverFileId)) {
      fail(`相册「${album.name}」的封面不在成员中（越界引用）。`);
    }
    if (!nonNegInt(album.missingMemberCount, 100000)) {
      fail(`相册「${album.name}」的缺失成员计数不合法。`);
    }
    if (album.missingMemberCount > 0) {
      warnings.push(
        `相册「${album.name}」为部分备份：${album.members.length} 张在备份内，${album.missingMemberCount} 张不在本次范围内，恢复后相册只含备份内成员。`,
      );
    }
    if (album.coverMissing) {
      warnings.push(
        `相册「${album.name}」的原封面不在备份范围内，恢复后将使用第一张成员照片作封面。`,
      );
    }
    albums.push(album);
  }

  const totals = isRecord(input.totals) ? input.totals : {};
  if (
    totals.files !== files.length ||
    totals.folders !== folders.length ||
    totals.albums !== albums.length ||
    totals.bytes !== totalBytes
  ) {
    fail("manifest 汇总数量/字节数与清单不一致，备份可能已被改动。");
  }
  const exclusionsRaw = isRecord(input.exclusions) ? input.exclusions : {};
  const exclusions = {
    trashFiles: nonNegInt(exclusionsRaw.trashFiles, 100000)
      ? exclusionsRaw.trashFiles
      : -1,
    pendingTasks: nonNegInt(exclusionsRaw.pendingTasks, 100000)
      ? exclusionsRaw.pendingTasks
      : -1,
    thumbnails: nonNegInt(exclusionsRaw.thumbnails, 100000)
      ? exclusionsRaw.thumbnails
      : -1,
    sprites: nonNegInt(exclusionsRaw.sprites, 100000)
      ? exclusionsRaw.sprites
      : -1,
    excludedAlbums: nonNegInt(exclusionsRaw.excludedAlbums, 100000)
      ? exclusionsRaw.excludedAlbums
      : -1,
  };
  if (Object.values(exclusions).some((value) => value < 0)) {
    fail("manifest 排除项计数不合法。");
  }
  const manifestWarnings = Array.isArray(input.warnings)
    ? input.warnings.filter(
        (item): item is string =>
          typeof item === "string" && item.length <= 500,
      )
    : [];
  if (!Array.isArray(input.warnings) || manifestWarnings.length > 50) {
    fail("manifest 警告清单不合法。");
  }
  const exportOnlyCount = files.filter(
    (file) => file.verification === "export_only",
  ).length;
  if (exportOnlyCount > 0) {
    warnings.push(
      `${exportOnlyCount} 个文件无原始上传基准（分片上传后未做浏览器复核），其 SHA-256 只能验证本次导出与云端存储内容一致。`,
    );
  }

  if (errors.length > 0) return { manifest: null, errors, warnings };
  return {
    manifest: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      backupId: input.backupId as string,
      createdAt: input.createdAt as string,
      scope: {
        kind: scope.kind as "folder" | "all",
        label: scope.label as string,
      },
      volume: {
        index: volume.index as number,
        count: volume.count as number,
      },
      totals: {
        files: files.length,
        folders: folders.length,
        albums: albums.length,
        bytes: totalBytes,
      },
      folders,
      files,
      albums,
      exclusions,
      warnings: manifestWarnings,
    },
    errors,
    warnings,
  };
}

/* ---------- safe ZIP reader ---------- */

export type ZipEntryInfo = {
  name: string;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  localOffset: number;
  isDirectory: boolean;
  isSymlink: boolean;
};

function dangerousEntryName(name: string): boolean {
  if (name.length === 0 || name.length > 512) return true;
  if (/[\\\u0000-\u001f\u007f]/.test(name)) return true;
  if (name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return true;
  const segments = name.split("/");
  return segments.some(
    (segment, index) =>
      segment === "." ||
      segment === ".." ||
      (segment === "" && index !== segments.length - 1),
  );
}

// Parse the central directory only (no decompression). Rejects
// multi-disk, encrypted, unsupported-method and malformed archives
// with specific errors; entry-name safety is reported per entry so
// precheck can list every problem at once.
export async function parseZipCentralDirectory(
  blob: Blob,
  label: string,
): Promise<{ entries: ZipEntryInfo[]; centralOffset: number }> {
  if (blob.size < 22) {
    throw new BackupError("ZIP_TOO_SMALL", `「${label}」太小，不是有效的 ZIP 文件。`);
  }
  const tailSize = Math.min(blob.size, 22 + 65535);
  const tail = new Uint8Array(
    await blob.slice(blob.size - tailSize).arrayBuffer(),
  );
  const tailView = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let eocdAt = -1;
  for (let i = tail.length - 22; i >= 0; i--) {
    if (tailView.getUint32(i, true) === 0x06054b50) {
      const commentLength = tailView.getUint16(i + 20, true);
      if (i + 22 + commentLength === tail.length) {
        eocdAt = i;
        break;
      }
    }
  }
  if (eocdAt < 0) {
    throw new BackupError(
      "ZIP_NO_EOCD",
      `「${label}」找不到 ZIP 中央目录结尾记录，可能已损坏或被截断。`,
    );
  }
  const eocdOffset = blob.size - tailSize + eocdAt;
  const diskNumber = tailView.getUint16(eocdAt + 4, true);
  const centralDisk = tailView.getUint16(eocdAt + 6, true);
  let entryCount = tailView.getUint16(eocdAt + 10, true);
  let centralSize = tailView.getUint32(eocdAt + 12, true);
  let centralOffset = tailView.getUint32(eocdAt + 16, true);
  if (diskNumber !== 0 || centralDisk !== 0) {
    throw new BackupError("ZIP_MULTI_DISK", `「${label}」是多磁盘 ZIP，不支持。`);
  }
  if (
    entryCount === 0xffff ||
    centralSize === 0xffffffff ||
    centralOffset === 0xffffffff
  ) {
    // ZIP64: locator (20 bytes) immediately before the EOCD.
    if (eocdAt < 20 || tailView.getUint32(eocdAt - 20, true) !== 0x07064b50) {
      throw new BackupError("ZIP64_LOCATOR", `「${label}」ZIP64 定位记录缺失或损坏。`);
    }
    const recordOffset = Number(tailView.getBigUint64(eocdAt - 20 + 8, true));
    if (!Number.isSafeInteger(recordOffset) || recordOffset + 56 > blob.size) {
      throw new BackupError("ZIP64_RECORD", `「${label}」ZIP64 记录位置不合法。`);
    }
    const record = new DataView(
      await blob.slice(recordOffset, recordOffset + 56).arrayBuffer(),
    );
    if (record.getUint32(0, true) !== 0x06064b50) {
      throw new BackupError("ZIP64_RECORD", `「${label}」ZIP64 记录损坏。`);
    }
    entryCount = Number(record.getBigUint64(32, true));
    centralSize = Number(record.getBigUint64(40, true));
    centralOffset = Number(record.getBigUint64(48, true));
    if (
      !Number.isSafeInteger(entryCount) ||
      !Number.isSafeInteger(centralSize) ||
      !Number.isSafeInteger(centralOffset)
    ) {
      throw new BackupError("ZIP64_RECORD", `「${label}」ZIP64 尺寸超出可处理范围。`);
    }
  }
  if (entryCount > BACKUP_MAX_ENTRIES_PER_ZIP) {
    throw new BackupError(
      "ZIP_TOO_MANY_ENTRIES",
      `「${label}」条目数 ${entryCount} 超过上限 ${BACKUP_MAX_ENTRIES_PER_ZIP}，拒绝处理异常压缩包。`,
    );
  }
  if (
    centralOffset < 0 ||
    centralSize < 0 ||
    centralOffset + centralSize > eocdOffset
  ) {
    throw new BackupError("ZIP_CENTRAL_RANGE", `「${label}」中央目录位置不合法。`);
  }
  const central = new Uint8Array(
    await blob.slice(centralOffset, centralOffset + centralSize).arrayBuffer(),
  );
  const view = new DataView(central.buffer, central.byteOffset, central.byteLength);
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const entries: ZipEntryInfo[] = [];
  let offset = 0;
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > central.length || view.getUint32(offset, true) !== 0x02014b50) {
      throw new BackupError("ZIP_CENTRAL_CORRUPT", `「${label}」中央目录第 ${index + 1} 条损坏。`);
    }
    const versionMadeBy = view.getUint16(offset + 4, true);
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const crc = view.getUint32(offset + 16, true);
    let compressedSize = view.getUint32(offset + 20, true);
    let size = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const diskStart = view.getUint16(offset + 34, true);
    const externalAttrs = view.getUint32(offset + 38, true);
    let localOffset = view.getUint32(offset + 42, true);
    const nameStart = offset + 46;
    const extraStart = nameStart + nameLength;
    const recordEnd = extraStart + extraLength + commentLength;
    if (recordEnd > central.length) {
      throw new BackupError("ZIP_CENTRAL_CORRUPT", `「${label}」中央目录条目越界。`);
    }
    let name: string;
    try {
      name = decoder.decode(central.subarray(nameStart, extraStart));
    } catch {
      throw new BackupError(
        "ZIP_NAME_ENCODING",
        `「${label}」有条目名不是 UTF-8 编码，拒绝处理。`,
      );
    }
    // ZIP64 extra field: values in order size, compressed, offset,
    // disk — present only for fields maxed out in the fixed part.
    let extraAt = extraStart;
    const extraEnd = extraStart + extraLength;
    while (extraAt + 4 <= extraEnd) {
      const tag = view.getUint16(extraAt, true);
      const length = view.getUint16(extraAt + 2, true);
      const dataAt = extraAt + 4;
      if (dataAt + length > extraEnd) break;
      if (tag === 0x0001) {
        let cursor = dataAt;
        const read64 = (): number => {
          const value = Number(view.getBigUint64(cursor, true));
          cursor += 8;
          return value;
        };
        if (size === 0xffffffff) size = read64();
        if (compressedSize === 0xffffffff) compressedSize = read64();
        if (localOffset === 0xffffffff) localOffset = read64();
      }
      extraAt = dataAt + length;
    }
    if (diskStart !== 0) {
      throw new BackupError("ZIP_MULTI_DISK", `「${label}」条目「${name}」位于其他磁盘，不支持。`);
    }
    if (flags & 0x0001) {
      throw new BackupError("ZIP_ENCRYPTED", `「${label}」条目「${name}」已加密，不支持。`);
    }
    if (method !== 0 && method !== 8) {
      throw new BackupError(
        "ZIP_METHOD",
        `「${label}」条目「${name}」压缩方法 ${method} 不受支持（只接受存储/DEFLATE）。`,
      );
    }
    if (
      !Number.isSafeInteger(size) ||
      !Number.isSafeInteger(compressedSize) ||
      !Number.isSafeInteger(localOffset) ||
      size < 0 ||
      compressedSize < 0 ||
      localOffset < 0
    ) {
      throw new BackupError("ZIP_ENTRY_RANGE", `「${label}」条目「${name}」尺寸/位置不合法。`);
    }
    const unixMode = externalAttrs >>> 16;
    const isSymlink =
      versionMadeBy >> 8 === 3 && (unixMode & 0o170000) === 0o120000;
    entries.push({
      name,
      method,
      crc,
      compressedSize,
      size,
      localOffset,
      isDirectory: name.endsWith("/"),
      isSymlink,
    });
    offset = recordEnd;
  }
  if (offset !== central.length) {
    throw new BackupError("ZIP_CENTRAL_SIZE", `「${label}」中央目录大小与条目不一致。`);
  }
  return { entries, centralOffset };
}

// Stream one entry's decompressed bytes to onChunk, verifying the
// local header, exact size and CRC-32. SHA-256 is the caller's job
// (incremental over the same chunks). Throws BackupError on any
// inconsistency; shouldCancel is polled between chunks.
export async function streamZipEntry(
  blob: Blob,
  entry: ZipEntryInfo,
  label: string,
  onChunk: (bytes: Uint8Array) => Promise<void> | void,
  shouldCancel?: () => boolean,
): Promise<{ size: number }> {
  const headerBytes = new Uint8Array(
    await blob.slice(entry.localOffset, entry.localOffset + 30).arrayBuffer(),
  );
  if (headerBytes.length < 30) {
    throw new BackupError("ZIP_LOCAL_TRUNCATED", `「${label}」条目「${entry.name}」本地头被截断。`);
  }
  const header = new DataView(
    headerBytes.buffer,
    headerBytes.byteOffset,
    headerBytes.byteLength,
  );
  if (header.getUint32(0, true) !== 0x04034b50) {
    throw new BackupError("ZIP_LOCAL_SIGNATURE", `「${label}」条目「${entry.name}」本地头损坏。`);
  }
  const localMethod = header.getUint16(8, true);
  const nameLength = header.getUint16(26, true);
  const extraLength = header.getUint16(28, true);
  const nameBytes = new Uint8Array(
    await blob
      .slice(entry.localOffset + 30, entry.localOffset + 30 + nameLength)
      .arrayBuffer(),
  );
  let localName = "";
  try {
    localName = new TextDecoder("utf-8", { fatal: true }).decode(nameBytes);
  } catch {
    localName = "";
  }
  if (localName !== entry.name || localMethod !== entry.method) {
    throw new BackupError(
      "ZIP_LOCAL_MISMATCH",
      `「${label}」条目「${entry.name}」本地头与中央目录不一致，拒绝处理。`,
    );
  }
  const dataStart = entry.localOffset + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataStart < 0 || dataEnd > blob.size) {
    throw new BackupError("ZIP_DATA_RANGE", `「${label}」条目「${entry.name}」数据越界。`);
  }
  const compressed = blob.slice(dataStart, dataEnd);
  let stream: ReadableStream<Uint8Array>;
  if (entry.method === 8) {
    if (typeof DecompressionStream !== "function") {
      throw new BackupError(
        "ZIP_DEFLATE_UNSUPPORTED",
        "当前浏览器不支持 DEFLATE 解压（DecompressionStream），无法预检/恢复压缩条目。",
      );
    }
    stream = compressed
      .stream()
      .pipeThrough(new DecompressionStream("deflate-raw"));
  } else {
    stream = compressed.stream();
  }
  const reader = stream.getReader();
  const crc = new Crc32();
  let size = 0;
  try {
    for (;;) {
      if (shouldCancel?.()) {
        await reader.cancel().catch(() => null);
        throw new BackupError("CANCELLED", "已取消。");
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.length === 0) continue;
      size += value.length;
      if (size > entry.size) {
        await reader.cancel().catch(() => null);
        throw new BackupError(
          "ZIP_SIZE_MISMATCH",
          `「${label}」条目「${entry.name}」解压后超过清单字节数，拒绝处理异常压缩包。`,
        );
      }
      crc.update(value);
      await onChunk(value);
    }
  } catch (error) {
    if (error instanceof BackupError) throw error;
    throw new BackupError(
      "ZIP_DECOMPRESS_FAILED",
      `「${label}」条目「${entry.name}」解压失败，备份可能已损坏。`,
    );
  }
  if (size !== entry.size) {
    throw new BackupError(
      "ZIP_SIZE_MISMATCH",
      `「${label}」条目「${entry.name}」解压后 ${size} 字节，清单为 ${entry.size} 字节。`,
    );
  }
  if (crc.digest() !== entry.crc) {
    throw new BackupError(
      "ZIP_CRC_MISMATCH",
      `「${label}」条目「${entry.name}」CRC-32 校验不一致，备份可能已损坏。`,
    );
  }
  return { size };
}

// Read a small entry fully (manifest), with a hard byte cap.
export async function readZipEntryBytes(
  blob: Blob,
  entry: ZipEntryInfo,
  label: string,
  maxBytes: number,
): Promise<Uint8Array> {
  if (entry.size > maxBytes) {
    throw new BackupError(
      "ZIP_ENTRY_TOO_LARGE",
      `「${label}」条目「${entry.name}」为 ${formatBytes(entry.size)}，超过上限 ${formatBytes(maxBytes)}。`,
    );
  }
  const parts: Uint8Array[] = [];
  let total = 0;
  await streamZipEntry(blob, entry, label, (bytes) => {
    total += bytes.length;
    if (total > maxBytes) {
      throw new BackupError(
        "ZIP_ENTRY_TOO_LARGE",
        `「${label}」条目「${entry.name}」解压后超过上限 ${formatBytes(maxBytes)}。`,
      );
    }
    parts.push(new Uint8Array(bytes));
  });
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/* ---------- read-only precheck ---------- */

export type PrecheckEntrySource = {
  file: File;
  entry: ZipEntryInfo;
};

export type PrecheckResult = {
  ok: boolean;
  manifest: BackupManifest | null;
  errors: string[];
  warnings: string[];
  missingVolumes: number[];
  presentVolumes: number[];
  // pkg file id -> where its bytes live (only when ok).
  sources: Map<string, PrecheckEntrySource>;
  hashedFiles: number;
  hashedBytes: number;
};

// Validate a set of selected backup ZIPs without writing anything:
// structure, manifest semantics, cross-volume consistency, entry
// safety, then full CRC/size/SHA-256 verification of every original.
export async function precheckBackup(
  files: File[],
  onProgress?: (detail: string, fraction: number | null) => void,
  shouldCancel?: () => boolean,
): Promise<PrecheckResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const fail = (message: string) => {
    if (errors.length < 80) errors.push(message);
  };
  const empty: PrecheckResult = {
    ok: false,
    manifest: null,
    errors,
    warnings,
    missingVolumes: [],
    presentVolumes: [],
    sources: new Map(),
    hashedFiles: 0,
    hashedBytes: 0,
  };
  if (files.length === 0) {
    fail("尚未选择备份 ZIP 文件。");
    return empty;
  }
  if (files.length > 100) {
    fail(`选择了 ${files.length} 个文件，超过分卷上限 100。`);
    return empty;
  }

  type VolumeData = {
    file: File;
    manifest: BackupManifest;
    entries: ZipEntryInfo[];
    centralOffset: number;
  };
  const volumes: VolumeData[] = [];
  for (const file of files) {
    if (shouldCancel?.()) throw new BackupError("CANCELLED", "已取消预检。");
    onProgress?.(`正在读取「${file.name}」的目录结构…`, null);
    let parsed: { entries: ZipEntryInfo[]; centralOffset: number };
    try {
      parsed = await parseZipCentralDirectory(file, file.name);
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error));
      continue;
    }
    const names = new Set<string>();
    for (const entry of parsed.entries) {
      if (names.has(entry.name)) {
        fail(`「${file.name}」有重复条目「${entry.name}」，拒绝处理。`);
      }
      names.add(entry.name);
      if (dangerousEntryName(entry.name)) {
        fail(`「${file.name}」有危险路径条目「${entry.name}」，拒绝处理。`);
      }
      if (entry.isSymlink) {
        fail(`「${file.name}」条目「${entry.name}」是软链接，拒绝处理。`);
      }
      if (entry.isDirectory) {
        fail(`「${file.name}」含目录条目「${entry.name}」，不是本云盘备份格式，拒绝处理。`);
      }
      // No compression-ratio rejection: a legitimate sparse or
      // repetitive original compresses extremely well. Bomb safety
      // comes from the declared-size caps enforced while streaming
      // (decompression aborts past the declared entry size).
      if (entry.size > BACKUP_MAX_FILE_BYTES && entry.name !== "manifest.json") {
        fail(
          `「${file.name}」条目「${entry.name}」解压后 ${formatBytes(entry.size)}，超过单文件上限 100 MiB。`,
        );
      }
    }
    // Overlapping compressed-data ranges indicate a crafted archive.
    const ranges = parsed.entries
      .map((entry) => ({
        name: entry.name,
        start: entry.localOffset,
        end: entry.localOffset + 30 + entry.compressedSize,
      }))
      .sort((a, b) => a.start - b.start);
    for (let i = 1; i < ranges.length; i++) {
      const prev = ranges[i - 1];
      const current = ranges[i];
      if (prev && current && current.start < prev.end) {
        fail(`「${file.name}」条目数据区间重叠（「${prev.name}」与「${current.name}」），拒绝处理异常压缩包。`);
        break;
      }
    }
    const manifestEntries = parsed.entries.filter(
      (entry) => entry.name === "manifest.json",
    );
    if (manifestEntries.length !== 1) {
      fail(
        `「${file.name}」${manifestEntries.length === 0 ? "缺少" : "有多个"} manifest.json，不是完整的备份分卷。`,
      );
      continue;
    }
    const manifestEntry = manifestEntries[0];
    if (!manifestEntry) continue;
    let manifestJson: unknown;
    try {
      const bytes = await readZipEntryBytes(
        file,
        manifestEntry,
        file.name,
        BACKUP_MAX_MANIFEST_BYTES,
      );
      manifestJson = JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      ) as unknown;
    } catch (error) {
      fail(
        `「${file.name}」manifest.json 读取失败：${error instanceof Error ? error.message : String(error)}`,
      );
      continue;
    }
    const validation = validateManifest(manifestJson);
    for (const message of validation.errors) {
      fail(`「${file.name}」${message}`);
    }
    if (!validation.manifest) continue;
    volumes.push({
      file,
      manifest: validation.manifest,
      entries: parsed.entries,
      centralOffset: parsed.centralOffset,
    });
  }
  if (volumes.length === 0) {
    if (errors.length === 0) fail("没有可识别的备份分卷。");
    return empty;
  }

  // Cross-volume consistency: same backup, same canonical manifest.
  const first = volumes[0];
  if (!first) return empty;
  const manifest = first.manifest;
  const canonical = canonicalJson(normalizedManifest(manifest));
  const byIndex = new Map<number, VolumeData>();
  for (const volume of volumes) {
    if (volume.manifest.backupId !== manifest.backupId) {
      fail(
        `「${volume.file.name}」属于另一份备份（备份 ID 不同），不能与其它分卷混用。`,
      );
      continue;
    }
    if (canonicalJson(normalizedManifest(volume.manifest)) !== canonical) {
      fail(`「${volume.file.name}」的 manifest 与其它分卷不一致，备份可能已被改动。`);
      continue;
    }
    if (byIndex.has(volume.manifest.volume.index)) {
      fail(`第 ${volume.manifest.volume.index} 卷被重复选择。`);
      continue;
    }
    byIndex.set(volume.manifest.volume.index, volume);
  }
  const presentVolumes = [...byIndex.keys()].sort((a, b) => a - b);
  const missingVolumes: number[] = [];
  for (let index = 1; index <= manifest.volume.count; index++) {
    if (!byIndex.has(index)) missingVolumes.push(index);
  }
  if (missingVolumes.length > 0) {
    fail(
      `备份不完整：共 ${manifest.volume.count} 卷，缺少第 ${missingVolumes.join("、")} 卷。补齐全部分卷后重新预检；缺卷时不能恢复。`,
    );
  }
  warnings.push(...validateManifest(manifest).warnings);
  warnings.push(...manifest.warnings);

  // Physical entries must match the manifest assignment exactly.
  const sources = new Map<string, PrecheckEntrySource>();
  const fileByEntry = new Map(manifest.files.map((file) => [file.entry, file]));
  for (const [index, volume] of byIndex) {
    const expected = new Set<string>(["manifest.json"]);
    for (const file of manifest.files) {
      if (file.volume === index) expected.add(file.entry);
    }
    for (const entry of volume.entries) {
      if (!expected.has(entry.name)) {
        fail(
          `「${volume.file.name}」含清单外条目「${entry.name}」，拒绝处理异常压缩包。`,
        );
        continue;
      }
      const manifestFile = fileByEntry.get(entry.name);
      if (manifestFile) {
        if (entry.size !== manifestFile.size) {
          fail(
            `文件「${manifestFile.name}」包内字节数 ${entry.size} 与清单 ${manifestFile.size} 不一致。`,
          );
        }
        sources.set(manifestFile.id, { file: volume.file, entry });
      }
    }
    for (const name of expected) {
      if (!volume.entries.some((entry) => entry.name === name)) {
        const manifestFile = fileByEntry.get(name);
        fail(
          `第 ${index} 卷缺少条目「${name}」${manifestFile ? `（文件「${manifestFile.name}」）` : ""}，备份不完整。`,
        );
      }
    }
  }
  if (errors.length > 0) {
    return { ...empty, manifest, missingVolumes, presentVolumes, sources };
  }

  // Full byte verification of every original (read-only, local).
  let hashedFiles = 0;
  let hashedBytes = 0;
  const totalBytes = manifest.totals.bytes;
  for (const file of manifest.files) {
    if (shouldCancel?.()) throw new BackupError("CANCELLED", "已取消预检。");
    const source = sources.get(file.id);
    if (!source) {
      fail(`文件「${file.name}」在所选分卷中找不到原件条目。`);
      continue;
    }
    onProgress?.(
      `正在校验原件 ${hashedFiles + 1}/${manifest.files.length}：「${file.name}」…`,
      totalBytes > 0 ? hashedBytes / totalBytes : null,
    );
    const hash = new Sha256();
    try {
      await streamZipEntry(
        source.file,
        source.entry,
        source.file.name,
        (bytes) => hash.update(bytes),
        shouldCancel,
      );
    } catch (error) {
      if (error instanceof BackupError && error.code === "CANCELLED") throw error;
      fail(error instanceof Error ? error.message : String(error));
      continue;
    }
    if (hash.digestHex() !== file.sha256) {
      fail(
        `文件「${file.name}」SHA-256 与清单不一致，备份内容已损坏或被改动，不能恢复。`,
      );
      continue;
    }
    hashedFiles++;
    hashedBytes += file.size;
  }
  onProgress?.("预检完成。", 1);
  return {
    ok: errors.length === 0,
    manifest,
    errors,
    warnings,
    missingVolumes,
    presentVolumes,
    sources,
    hashedFiles,
    hashedBytes,
  };
}
