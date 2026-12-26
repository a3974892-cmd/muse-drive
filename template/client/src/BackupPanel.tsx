// 存储管理 → 备份与恢复 (owner-only).
//
// Export: pick a folder subtree (first-round acceptance scope) or
// the whole drive (extra explicit confirmation), preview the exact
// plan (scope, partial album relations, exclusions), then stream
// originals through the existing authenticated per-file read —
// per-part + whole-file SHA-256 verified in this browser — into a
// local ZIP with a versioned manifest.json. With File System
// Access the ZIP streams to the chosen file; otherwise it splits
// into memory-capped volumes, each carrying the full manifest so
// missing volumes are detectable. Failure/cancel discards the
// incomplete archive and never marks it complete.
//
// Import: read-only local precheck first (structure, manifest
// semantics, entry safety, full CRC/size/SHA-256 of every
// original, conflict estimate) — nothing is written to the cloud.
// Only after the owner confirms does restore run, always into a
// newly created isolated directory with new albums and fresh ids,
// idempotently resumable, with cleanup limited to that restore's
// own objects. Nothing here auto-exports or auto-restores.

import { useEffect, useMemo, useRef, useState } from "react";
import { bytesToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import { Sha256 } from "./sha256";
import { ZipWriter, sanitizeZipSegment, shouldStoreInZip } from "./zip";
import {
  BackupError,
  formatBytes,
  normalizedManifest,
  planVolumes,
  precheckBackup,
  restoreKeyFor,
  sha256HexOfText,
  streamZipEntry,
  type BackupManifest,
  type PrecheckResult,
} from "./backup";

type Plan = Extract<ApiResponse<typeof api, "getBackupPlan">, { ok: true }>;
type Conflicts = Extract<
  ApiResponse<typeof api, "checkRestoreConflicts">,
  { ok: true }
>;
type RestoreTask = Extract<
  ApiResponse<typeof api, "getRestoreTask">,
  { ok: true }
>["task"];

export type BackupFolderOption = {
  id: string;
  name: string;
  parentId: string | null;
};

type Props = {
  folders: BackupFolderOption[];
  folderPath: (folderId: string | null) => string;
  initialFolderId: string | null;
  onClose: () => void;
  showNotice: (type: "success" | "warn" | "error", text: string) => void;
  onDataChanged: () => Promise<void>;
};

const MIB = 1024 * 1024;
const WHOLE_PACKAGE_MAX = 8 * MIB;
const CHUNK_SIZE = 4 * MIB;

type LocalWritable = {
  write: (data: Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort: (reason?: unknown) => Promise<void>;
};
type LocalFileHandle = { createWritable: () => Promise<LocalWritable> };

function newUuid(): string {
  const cryptoApi = globalThis.crypto as Crypto & {
    randomUUID?: () => string;
  };
  if (typeof cryptoApi.randomUUID === "function") {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  cryptoApi.getRandomValues(bytes);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function stamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isCancel(error: unknown): boolean {
  return error instanceof BackupError && error.code === "CANCELLED";
}

export function BackupPanel({
  folders,
  folderPath,
  initialFolderId,
  onClose,
  showNotice,
  onDataChanged,
}: Props) {
  const [scope, setScope] = useState<"folder" | "all">("folder");
  const [folderId, setFolderId] = useState<string>(initialFolderId ?? "");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planReload, setPlanReload] = useState(0);
  const [fullConfirm, setFullConfirm] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    detail: string;
    fraction: number | null;
  } | null>(null);
  const [exportResult, setExportResult] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportCancelRef = useRef(false);

  const [importFiles, setImportFiles] = useState<File[]>([]);
  const [prechecking, setPrechecking] = useState(false);
  const [precheckProgress, setPrecheckProgress] = useState<{
    detail: string;
    fraction: number | null;
  } | null>(null);
  const [precheck, setPrecheck] = useState<PrecheckResult | null>(null);
  const [conflicts, setConflicts] = useState<Conflicts | null>(null);
  const [existingTask, setExistingTask] = useState<RestoreTask | null>(null);
  const [rootName, setRootName] = useState("");
  const [restoreConfirm, setRestoreConfirm] = useState(false);
  const [anotherCopy, setAnotherCopy] = useState(false);
  const precheckCancelRef = useRef(false);

  const [restoring, setRestoring] = useState(false);
  const [restoreProgress, setRestoreProgress] = useState<{
    detail: string;
    fraction: number | null;
  } | null>(null);
  const [restoreResult, setRestoreResult] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [cleanupConfirm, setCleanupConfirm] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const restoreCancelRef = useRef(false);

  const busy = exporting || prechecking || restoring || cleaning;
  const supportsStreaming =
    typeof window !== "undefined" &&
    typeof (window as Window & { showSaveFilePicker?: unknown })
      .showSaveFilePicker === "function";

  const folderOptions = useMemo(
    () =>
      folders
        .map((folder) => ({ id: folder.id, label: folderPath(folder.id) }))
        .sort((a, b) => a.label.localeCompare(b.label, "zh-CN")),
    [folders, folderPath],
  );

  // Load the read-only plan whenever the scope changes. This only
  // reads metadata; exporting always needs an explicit click.
  useEffect(() => {
    let cancelled = false;
    if (scope === "folder" && !folderId) {
      setPlan(null);
      setPlanError(null);
      setPlanLoading(false);
      return;
    }
    setPlanLoading(true);
    setPlanError(null);
    setExportResult(null);
    setExportError(null);
    void (async () => {
      try {
        const result = await api.getBackupPlan({
          scope,
          folderId: scope === "folder" ? folderId : null,
        });
        if (cancelled) return;
        if (!result.ok) {
          setPlan(null);
          setPlanError(result.error);
        } else {
          setPlan(result);
        }
      } catch (error) {
        if (!cancelled) {
          setPlan(null);
          setPlanError(`读取备份计划失败：${errorText(error)}`);
        }
      } finally {
        if (!cancelled) setPlanLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scope, folderId, planReload]);

  const partialAlbums = useMemo(
    () =>
      plan?.albums.filter(
        (album) => album.missingMemberCount > 0 || album.coverMissing,
      ) ?? [],
    [plan],
  );

  // Verified read of one original through the existing private
  // path: every part size + SHA-256, then whole-file size + SHA-256
  // against the manifest. Any mismatch throws and the caller
  // discards the incomplete archive.
  async function verifiedReadInto(
    fileId: string,
    manifestFile: BackupManifest["files"][number],
    write: (bytes: Uint8Array) => Promise<void>,
  ): Promise<void> {
    const result = await api.downloadFile({ id: fileId });
    if (!result.ok) {
      throw new Error(`「${manifestFile.name}」读取失败：${result.error}`);
    }
    if (result.sha256 !== manifestFile.sha256 || result.size !== manifestFile.size) {
      throw new Error(
        `「${manifestFile.name}」内容已变化（与备份计划的摘要/大小不一致），已停止导出，未标记为完整备份。请重新生成计划后再导出。`,
      );
    }
    const whole = new Sha256();
    let total = 0;
    const parts = result.parts.slice().sort((a, b) => a.idx - b.idx);
    for (const part of parts) {
      if (exportCancelRef.current) {
        throw new BackupError("CANCELLED", "已取消导出。");
      }
      let response: Response;
      try {
        response = await fetch(part.url, { credentials: "same-origin" });
      } catch {
        throw new Error(
          `「${manifestFile.name}」第 ${part.idx + 1} 片传输失败（网络错误），已停止导出，未标记为完整备份。`,
        );
      }
      if (!response.ok) {
        throw new Error(
          `「${manifestFile.name}」第 ${part.idx + 1} 片传输失败（HTTP ${response.status}），已停止导出，未标记为完整备份。`,
        );
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.length !== part.size) {
        throw new Error(
          `「${manifestFile.name}」第 ${part.idx + 1} 片读回 ${bytes.length} 字节，清单基准为 ${part.size} 字节，已停止导出。`,
        );
      }
      const partHash = new Sha256();
      partHash.update(bytes);
      if (partHash.digestHex() !== part.sha256) {
        throw new Error(
          `「${manifestFile.name}」第 ${part.idx + 1} 片 SHA-256 与清单基准不一致，已停止导出；原件与基准保留。`,
        );
      }
      whole.update(bytes);
      total += bytes.length;
      await write(bytes);
    }
    if (total !== manifestFile.size || whole.digestHex() !== manifestFile.sha256) {
      throw new Error(
        `「${manifestFile.name}」整文件校验不一致，已停止导出，未标记为完整备份；原件与基准保留。`,
      );
    }
  }

  async function handleExport() {
    if (!plan || exporting) return;
    if (scope === "all" && !fullConfirm) return;
    const currentPlan = plan;
    const baseName = sanitizeZipSegment(
      `云盘备份-${currentPlan.label}-${stamp(new Date())}`,
    );
    // Open the save picker synchronously in the click gesture.
    let pickerPromise: Promise<LocalFileHandle> | null = null;
    const picker = (
      window as Window & {
        showSaveFilePicker?: (options?: {
          suggestedName?: string;
        }) => Promise<LocalFileHandle>;
      }
    ).showSaveFilePicker;
    if (typeof picker === "function") {
      try {
        pickerPromise = picker({ suggestedName: `${baseName}.zip` });
      } catch {
        pickerPromise = null;
      }
    }
    setExporting(true);
    setExportResult(null);
    setExportError(null);
    exportCancelRef.current = false;
    const savedVolumes: number[] = [];
    let volumeCount = 1;
    try {
      const backupId = newUuid();
      const createdAt = new Date().toISOString();
      let assignment: number[];
      if (pickerPromise) {
        assignment = currentPlan.files.map(() => 1);
        volumeCount = 1;
      } else {
        const deviceMemory =
          (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
        const cap = Math.min(
          512 * MIB,
          Math.max(128 * MIB, deviceMemory * 128 * MIB),
        );
        const planned = planVolumes(
          currentPlan.files.map((file) => file.size),
          cap,
        );
        assignment = planned.assignment;
        volumeCount = planned.count;
      }
      const manifestFiles = currentPlan.files.map((file, index) => ({
        ...file,
        volume: assignment[index] ?? 1,
      }));
      const fileIdByPkgId = new Map(
        currentPlan.fileIds.map((entry) => [entry.pkgId, entry.fileId]),
      );
      const buildManifest = (volumeIndex: number): BackupManifest => ({
        format: "muse-drive-backup",
        version: 1,
        backupId,
        createdAt,
        scope: { kind: currentPlan.scope, label: currentPlan.label },
        volume: { index: volumeIndex, count: volumeCount },
        totals: currentPlan.totals,
        folders: currentPlan.folders,
        files: manifestFiles,
        albums: currentPlan.albums,
        exclusions: currentPlan.exclusions,
        warnings: currentPlan.warnings,
      });
      const totalBytes = currentPlan.totals.bytes;
      let doneBytes = 0;
      let doneFiles = 0;

      const packVolume = async (
        volumeIndex: number,
        sink: { write: (bytes: Uint8Array) => Promise<void> },
      ) => {
        const writer = new ZipWriter(sink);
        const manifest = buildManifest(volumeIndex);
        const manifestBytes = new TextEncoder().encode(
          `${JSON.stringify(manifest, null, 2)}\n`,
        );
        await writer.addEntry(
          "manifest.json",
          manifestBytes.length,
          new Date(createdAt),
          async (write) => {
            await write(manifestBytes);
          },
        );
        for (const file of manifestFiles) {
          if (file.volume !== volumeIndex) continue;
          if (exportCancelRef.current) {
            throw new BackupError("CANCELLED", "已取消导出。");
          }
          setExportProgress({
            detail: `正在导出 ${doneFiles + 1}/${manifestFiles.length}：「${file.name}」（逐片校验原件）${volumeCount > 1 ? `，第 ${volumeIndex}/${volumeCount} 卷` : ""}…`,
            fraction: totalBytes > 0 ? doneBytes / totalBytes : null,
          });
          const fileId = fileIdByPkgId.get(file.id);
          if (!fileId) throw new Error(`备份计划缺少「${file.name}」的读取映射。`);
          await writer.addEntry(
            file.entry,
            file.size,
            new Date(file.updatedAt),
            async (write) => {
              await verifiedReadInto(fileId, file, write);
            },
            // Entry paths carry no extension; decide store-vs-deflate
            // from the original name like batch ZIP download does.
            { store: shouldStoreInZip(file.name) },
          );
          doneBytes += file.size;
          doneFiles++;
          setExportProgress({
            detail: `已导出 ${doneFiles}/${manifestFiles.length} 个文件…`,
            fraction: totalBytes > 0 ? doneBytes / totalBytes : 1,
          });
        }
        await writer.finish();
      };

      if (pickerPromise) {
        let handle: LocalFileHandle;
        try {
          handle = await pickerPromise;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            setExportError("已取消选择保存位置，未导出任何文件。");
            return;
          }
          throw new Error("打开本机保存位置失败，未开始导出。");
        }
        const writable = await handle.createWritable();
        try {
          await packVolume(1, { write: (bytes) => writable.write(bytes) });
          await writable.close();
        } catch (error) {
          await writable.abort().catch(() => null);
          throw error;
        }
        savedVolumes.push(1);
      } else {
        for (let volumeIndex = 1; volumeIndex <= volumeCount; volumeIndex++) {
          if (exportCancelRef.current) {
            throw new BackupError("CANCELLED", "已取消导出。");
          }
          const parts: Blob[] = [];
          await packVolume(volumeIndex, {
            write: async (bytes) => {
              parts.push(new Blob([new Uint8Array(bytes)]));
            },
          });
          const suffix =
            volumeCount > 1 ? `.part${volumeIndex}of${volumeCount}` : "";
          saveBlob(
            new Blob(parts, { type: "application/zip" }),
            `${baseName}${suffix}.zip`,
          );
          savedVolumes.push(volumeIndex);
          if (volumeCount > 1) {
            setExportProgress({
              detail: `第 ${volumeIndex}/${volumeCount} 卷已交给浏览器下载，继续导出下一卷…`,
              fraction: totalBytes > 0 ? doneBytes / totalBytes : null,
            });
          }
        }
      }
      const message = `备份导出完成：${manifestFiles.length} 个文件（${formatBytes(totalBytes)}）${volumeCount > 1 ? `，共 ${volumeCount} 卷` : ""}，逐个校验一致。备份包含私人内容且未加密，请保存在安全位置，不要放入源码包或聊天附件。建议立即在下方选择刚导出的 ZIP 做一次只读预检，确认可恢复。`;
      setExportResult(message);
      setExportProgress({ detail: "导出完成。", fraction: 1 });
      showNotice("success", "备份导出完成，逐个校验一致。");
    } catch (error) {
      const cancelled = isCancel(error);
      const missing =
        volumeCount > 1 && savedVolumes.length > 0
          ? `已保存第 ${savedVolumes.join("、")} 卷，缺少第 ${Array.from({ length: volumeCount }, (_, i) => i + 1).filter((index) => !savedVolumes.includes(index)).join("、")} 卷，这套分卷不完整、不能恢复，请删除已保存分卷后重新导出。`
          : "未保存不完整的 ZIP。";
      setExportError(
        `${cancelled ? "已取消导出" : `导出失败：${errorText(error)}`}。${missing}云盘文件不受影响。`,
      );
      setExportProgress(null);
      showNotice(cancelled ? "warn" : "error", cancelled ? "已取消导出。" : "备份导出失败。");
    } finally {
      setExporting(false);
      exportCancelRef.current = false;
    }
  }

  const manifest = precheck?.manifest ?? null;
  const baseRestoreKey = useMemo(
    () => (manifest ? restoreKeyFor(manifest) : null),
    [manifest],
  );
  const restoreKey = useMemo(() => {
    if (!baseRestoreKey) return null;
    return anotherCopy
      ? sha256HexOfText(`${baseRestoreKey}:another:${rootName}`)
      : baseRestoreKey;
  }, [baseRestoreKey, anotherCopy, rootName]);

  async function handlePrecheck() {
    if (prechecking || importFiles.length === 0) return;
    setPrechecking(true);
    setPrecheck(null);
    setConflicts(null);
    setExistingTask(null);
    setRestoreResult(null);
    setRestoreError(null);
    setRestoreConfirm(false);
    setAnotherCopy(false);
    setCleanupConfirm(false);
    precheckCancelRef.current = false;
    try {
      const result = await precheckBackup(
        importFiles,
        (detail, fraction) => setPrecheckProgress({ detail, fraction }),
        () => precheckCancelRef.current,
      );
      setPrecheck(result);
      if (result.manifest) {
        const suggestedRoot = sanitizeZipSegment(
          `${result.manifest.scope.label} 恢复 ${stamp(new Date())}`,
        );
        setRootName(suggestedRoot);
        if (result.ok) {
          const conflictResult = await api
            .checkRestoreConflicts({
              names: result.manifest.files.map((file) => file.name),
              rootName: suggestedRoot,
              albumNames: result.manifest.albums.map((album) => album.name),
            })
            .catch(() => null);
          if (conflictResult?.ok) setConflicts(conflictResult);
          const taskResult = await api
            .getRestoreTask({ restoreKey: restoreKeyFor(result.manifest) })
            .catch(() => null);
          if (taskResult?.ok) setExistingTask(taskResult.task);
        }
      }
      showNotice(
        result.ok ? "success" : "warn",
        result.ok
          ? "预检通过：备份完整且校验一致（尚未写入云端）。"
          : "预检未通过，详情见下方；未写入云端。",
      );
    } catch (error) {
      if (isCancel(error)) {
        setPrecheckProgress(null);
        showNotice("warn", "已取消预检，未写入云端。");
      } else {
        setPrecheck({
          ok: false,
          manifest: null,
          errors: [`预检失败：${errorText(error)}`],
          warnings: [],
          missingVolumes: [],
          presentVolumes: [],
          sources: new Map(),
          hashedFiles: 0,
          hashedBytes: 0,
        });
      }
    } finally {
      setPrechecking(false);
      precheckCancelRef.current = false;
    }
  }

  async function handleRestore() {
    if (!precheck?.ok || !manifest || !restoreKey || restoring) return;
    if (!restoreConfirm) return;
    const trimmedRoot = rootName.trim();
    if (!trimmedRoot) {
      setRestoreError("请输入恢复目录名。");
      return;
    }
    setRestoring(true);
    setRestoreResult(null);
    setRestoreError(null);
    setCleanupConfirm(false);
    restoreCancelRef.current = false;
    const totalBytes = manifest.totals.bytes;
    let doneBytes = 0;
    let doneFiles = 0;
    try {
      setRestoreProgress({ detail: "正在创建/核对隔离恢复任务…", fraction: 0 });
      const begun = await api.beginRestore({
        restoreKey,
        rootName: trimmedRoot,
        manifest: normalizedManifest(manifest),
      });
      if (!begun.ok) throw new Error(begun.error);
      setExistingTask(begun.task);
      const itemByPkgId = new Map(
        begun.task.items.map((item) => [item.pkgId, item]),
      );
      for (const file of manifest.files) {
        if (restoreCancelRef.current) {
          throw new BackupError("CANCELLED", "已取消恢复。");
        }
        const item = itemByPkgId.get(file.id);
        if (item?.status === "done") {
          doneFiles++;
          doneBytes += file.size;
          continue;
        }
        const source = precheck.sources.get(file.id);
        if (!source) throw new Error(`找不到「${file.name}」的备份条目。`);
        setRestoreProgress({
          detail: `正在恢复 ${doneFiles + 1}/${manifest.files.length}：「${file.name}」…`,
          fraction: totalBytes > 0 ? doneBytes / totalBytes : null,
        });
        if (file.size <= WHOLE_PACKAGE_MAX) {
          const parts: Uint8Array[] = [];
          const hash = new Sha256();
          await streamZipEntry(
            source.file,
            source.entry,
            source.file.name,
            (bytes) => {
              hash.update(bytes);
              parts.push(new Uint8Array(bytes));
            },
            () => restoreCancelRef.current,
          );
          if (hash.digestHex() !== file.sha256) {
            throw new Error(
              `「${file.name}」SHA-256 与清单不一致（文件可能在预检后被更换），已停止恢复。`,
            );
          }
          const bytes = new Uint8Array(file.size);
          let at = 0;
          for (const part of parts) {
            bytes.set(part, at);
            at += part.length;
          }
          const restored = await api.restoreFileWhole({
            restoreKey,
            pkgId: file.id,
            dataBase64: bytesToBase64(bytes),
          });
          if (!restored.ok) throw new Error(restored.error);
        } else {
          const begunChunked = await api.beginRestoreChunked({
            restoreKey,
            pkgId: file.id,
          });
          if (!begunChunked.ok) throw new Error(begunChunked.error);
          if (!begunChunked.alreadyDone) {
            const received = new Set(begunChunked.received);
            const whole = new Sha256();
            let pending = new Uint8Array(0);
            let chunkIdx = 0;
            const flushChunk = async (chunk: Uint8Array, idx: number) => {
              if (received.has(idx)) return;
              if (restoreCancelRef.current) {
                throw new BackupError("CANCELLED", "已取消恢复。");
              }
              const chunkHash = new Sha256();
              chunkHash.update(chunk);
              const uploaded = await api.uploadChunk({
                taskId: begunChunked.uploadTaskId,
                idx,
                size: chunk.length,
                sha256: chunkHash.digestHex(),
                dataBase64: bytesToBase64(chunk),
              });
              if (!uploaded.ok) throw new Error(uploaded.error);
              setRestoreProgress({
                detail: `正在恢复「${file.name}」第 ${idx + 1}/${begunChunked.chunkCount} 片…`,
                fraction:
                  totalBytes > 0
                    ? (doneBytes + Math.min(file.size, (idx + 1) * CHUNK_SIZE)) /
                      totalBytes
                    : null,
              });
            };
            await streamZipEntry(
              source.file,
              source.entry,
              source.file.name,
              async (bytes) => {
                whole.update(bytes);
                let merged = new Uint8Array(pending.length + bytes.length);
                merged.set(pending, 0);
                merged.set(bytes, pending.length);
                while (merged.length >= CHUNK_SIZE) {
                  const chunk = merged.slice(0, CHUNK_SIZE);
                  merged = merged.slice(CHUNK_SIZE);
                  await flushChunk(chunk, chunkIdx);
                  chunkIdx++;
                }
                pending = merged;
              },
              () => restoreCancelRef.current,
            );
            if (pending.length > 0) {
              await flushChunk(pending, chunkIdx);
              chunkIdx++;
            }
            if (chunkIdx !== begunChunked.chunkCount) {
              throw new Error(
                `「${file.name}」分片数 ${chunkIdx} 与清单不一致，已停止恢复，未提交。`,
              );
            }
            if (whole.digestHex() !== file.sha256) {
              throw new Error(
                `「${file.name}」SHA-256 与清单不一致（文件可能在预检后被更换），已停止恢复，未提交为文件。`,
              );
            }
            const committed = await api.commitUploadTask({
              taskId: begunChunked.uploadTaskId,
            });
            if (!committed.ok) throw new Error(committed.error);
          }
          const finished = await api.finishRestoreChunked({
            restoreKey,
            pkgId: file.id,
          });
          if (!finished.ok) throw new Error(finished.error);
        }
        doneFiles++;
        doneBytes += file.size;
        setRestoreProgress({
          detail: `已恢复 ${doneFiles}/${manifest.files.length} 个文件…`,
          fraction: totalBytes > 0 ? doneBytes / totalBytes : 1,
        });
      }
      setRestoreProgress({ detail: "正在重建相册成员与封面…", fraction: 1 });
      const finalized = await api.finalizeRestore({ restoreKey });
      if (!finalized.ok) throw new Error(finalized.error);
      setRestoreResult(finalized.message);
      setRestoreProgress({ detail: "恢复完成。", fraction: 1 });
      const taskResult = await api.getRestoreTask({ restoreKey }).catch(() => null);
      if (taskResult?.ok) setExistingTask(taskResult.task);
      await onDataChanged();
      showNotice("success", "隔离恢复完成，旧数据未改动。");
    } catch (error) {
      const cancelled = isCancel(error);
      setRestoreError(
        `${cancelled ? "已取消恢复" : `恢复中断：${errorText(error)}`}。已恢复的文件保留在隔离目录中，恢复任务可核对；重新预检同一备份后点「继续恢复」只补剩余文件，不会重复创建。旧数据未改动。`,
      );
      setRestoreProgress(null);
      const taskResult = await api.getRestoreTask({ restoreKey }).catch(() => null);
      if (taskResult?.ok) setExistingTask(taskResult.task);
      await onDataChanged().catch(() => null);
      showNotice(cancelled ? "warn" : "error", cancelled ? "已取消恢复。" : "恢复中断，可继续补齐。");
    } finally {
      setRestoring(false);
      restoreCancelRef.current = false;
    }
  }

  async function handleCleanup() {
    if (!restoreKey || cleaning) return;
    setCleaning(true);
    setRestoreError(null);
    try {
      const result = await api.cleanupRestore({ restoreKey, confirm: true });
      if (!result.ok) throw new Error(result.error);
      setRestoreResult(result.message);
      setExistingTask(null);
      setCleanupConfirm(false);
      setRestoreConfirm(false);
      await onDataChanged();
      showNotice("success", "已清理本次恢复创建的对象。");
    } catch (error) {
      setRestoreError(`清理失败：${errorText(error)}`);
      showNotice("error", "清理恢复副本失败。");
    } finally {
      setCleaning(false);
    }
  }

  const restoreAlreadyComplete =
    existingTask?.status === "complete" && !anotherCopy;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="备份与恢复"
        className="flex max-h-[94dvh] w-full max-w-2xl flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">存储管理 → 备份与恢复</h2>
            <p className="text-xs text-[var(--dim)]">
              仅本人可用 · 备份下载到本机 · 恢复只新建隔离目录，绝不覆盖旧数据
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭备份与恢复"
            disabled={busy}
            onClick={onClose}
            className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)] disabled:opacity-40"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="overflow-auto px-4 py-3 pb-safe text-sm">
          <div className="rounded-lg border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-[13px] text-[var(--warn)]">
            备份包含私人内容且<strong>未加密</strong>：请保存在安全位置，
            <strong>不要放入源码包或聊天附件</strong>，不要上传第三方。
            备份只含在用原件与逻辑结构；回收站、未完成任务、缓存、缩略图、图集和账户信息不进入备份。
          </div>

          {/* ---------- export ---------- */}
          <h3 className="mt-5 font-semibold">导出备份</h3>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="backup-scope"
                checked={scope === "folder"}
                disabled={busy}
                onChange={() => setScope("folder")}
              />
              指定目录（第一轮验收）
            </label>
            <label className="flex items-center gap-1.5">
              <input
                type="radio"
                name="backup-scope"
                checked={scope === "all"}
                disabled={busy}
                onChange={() => setScope("all")}
              />
              全盘（完成测试验收后解锁）
            </label>
            {scope === "folder" && (
              <select
                aria-label="选择要备份的目录"
                value={folderId}
                disabled={busy}
                onChange={(event) => setFolderId(event.target.value)}
                className="min-h-9 max-w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-2"
              >
                <option value="">请选择目录…</option>
                {folderOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {scope === "folder" && !folderId && (
            <p className="mt-2 text-[var(--dim)]">
              先新建一个测试目录（含两张无敏感照片、一份中文文档、一个空子目录和一个分片样本），
              再在这里选择它导出。未完成测试验收前不要做全盘导出。
            </p>
          )}
          {planLoading && <p className="mt-2 text-[var(--dim)]">正在生成备份计划…</p>}
          {planError && (
            <div className="mt-2 rounded-lg border border-[var(--err-border)] bg-[var(--err-bg)] px-3 py-2 text-[13px] text-[var(--err)]">
              <p>{planError}</p>
              <button
                type="button"
                onClick={() => setPlanReload((value) => value + 1)}
                className="mt-1 font-medium underline"
              >
                重试
              </button>
            </div>
          )}
          {plan && (
            <div className="mt-2 rounded-xl border border-[var(--border)] p-3">
              <p className="font-medium">
                {plan.scope === "folder" ? `目录「${plan.label}」` : "全盘"}：
                {plan.totals.files} 个文件（{formatBytes(plan.totals.bytes)}）、
                {plan.totals.folders} 个目录（含 {plan.emptyFolderCount} 个空目录）、
                {plan.totals.albums} 个相册、{plan.favoriteCount} 个收藏
              </p>
              <p className="mt-1 text-[13px] text-[var(--dim)]">
                ZIP 内含版本化 manifest.json（相对目录、名称、字节数、SHA-256、收藏、拍摄时间、相册成员/封面）
                与按包内唯一 ID 存放的原件；相册与文件夹引用同一原件只存一份。
                清单不含令牌、私有地址或真实存储键。
                {supportsStreaming
                  ? "本机支持流式写入所选文件（单 ZIP）。"
                  : "本机不支持流式保存，将按内存上限分卷下载，每卷都含总清单，缺卷可检出。"}
              </p>
              {partialAlbums.length > 0 && (
                <div className="mt-2 text-[13px]">
                  <p className="font-medium">部分备份的缺失关联：</p>
                  <ul className="mt-1 list-disc pl-5 text-[var(--dim)]">
                    {partialAlbums.map((album) => (
                      <li key={album.id}>
                        相册「{album.name}」：{album.members.length} 张在范围内
                        {album.missingMemberCount > 0 &&
                          `，${album.missingMemberCount} 张不在范围内`}
                        {album.coverMissing && "，原封面不在范围内"}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {plan.warnings.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-[13px] text-[var(--dim)]">
                  {plan.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
              {!plan.backupAcceptanceDone && (
                <p className="mt-2 text-[13px] text-[var(--dim)]">
                  全盘备份尚未解锁：完成一次目录备份的隔离恢复后自动解锁（服务端记录，不能仅靠勾选绕过）。
                </p>
              )}
              {scope === "all" && (
                <label className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-[13px] text-[var(--warn)]">
                  <input
                    type="checkbox"
                    checked={fullConfirm}
                    disabled={busy}
                    onChange={(event) => setFullConfirm(event.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    我已完成测试目录的导出→预检→隔离恢复验收，确认现在导出<strong>全盘</strong>备份。
                  </span>
                </label>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={
                    exporting ||
                    plan.totals.files === 0 ||
                    (scope === "all" && !fullConfirm)
                  }
                  onClick={() => void handleExport()}
                  className="h-10 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {exporting ? "正在导出…" : "导出备份 ZIP 到本机"}
                </button>
                {exporting && (
                  <button
                    type="button"
                    onClick={() => {
                      exportCancelRef.current = true;
                    }}
                    className="h-10 rounded-[var(--radius)] border border-[var(--border-strong)] px-4 font-medium hover:bg-[var(--hover)]"
                  >
                    取消导出
                  </button>
                )}
              </div>
              {plan.totals.files === 0 && (
                <p className="mt-2 text-[13px] text-[var(--dim)]">
                  所选范围内没有在用文件，无可导出内容（空目录结构需至少含一个文件才生成备份）。
                </p>
              )}
            </div>
          )}
          {exportProgress && (
            <div className="mt-2" aria-live="polite">
              <p className="text-[13px] text-[var(--dim)]">{exportProgress.detail}</p>
              {exportProgress.fraction !== null && (
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--panel-2)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width]"
                    style={{
                      width: `${Math.min(100, Math.max(0, exportProgress.fraction * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
          {exportResult && (
            <p className="mt-2 rounded-lg border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3 py-2 text-[13px] text-[var(--ok)]">
              {exportResult}
            </p>
          )}
          {exportError && (
            <p className="mt-2 rounded-lg border border-[var(--err-border)] bg-[var(--err-bg)] px-3 py-2 text-[13px] text-[var(--err)]">
              {exportError}
            </p>
          )}

          {/* ---------- import ---------- */}
          <h3 className="mt-6 font-semibold">导入恢复（先预检，后确认）</h3>
          <p className="mt-1 text-[13px] text-[var(--dim)]">
            选择备份 ZIP（分卷需全选）。预检只在本机只读校验：格式版本、路径、重复条目、
            数量与解压体积、单文件上限、每份原件的 CRC/字节数/SHA-256、缺失文件与缺卷、
            目录循环及越界引用；危险路径、软链接和异常压缩包会被拒绝。预检不写云端。
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <label className="inline-flex h-10 cursor-pointer items-center rounded-[var(--radius)] border border-[var(--border-strong)] px-4 font-medium hover:bg-[var(--hover)]">
              选择备份 ZIP
              <input
                type="file"
                accept=".zip,application/zip"
                multiple
                aria-label="选择备份 ZIP 文件"
                disabled={busy}
                className="sr-only"
                onChange={(event) => {
                  setImportFiles(Array.from(event.target.files ?? []));
                  setPrecheck(null);
                  setConflicts(null);
                  setExistingTask(null);
                  setRestoreResult(null);
                  setRestoreError(null);
                  event.target.value = "";
                }}
              />
            </label>
            <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--dim)]">
              {importFiles.length === 0
                ? "尚未选择文件"
                : importFiles.map((file) => file.name).join("、")}
            </span>
            <button
              type="button"
              disabled={prechecking || importFiles.length === 0 || restoring}
              onClick={() => void handlePrecheck()}
              className="h-10 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {prechecking ? "正在预检…" : "只读预检"}
            </button>
            {prechecking && (
              <button
                type="button"
                onClick={() => {
                  precheckCancelRef.current = true;
                }}
                className="h-10 rounded-[var(--radius)] border border-[var(--border-strong)] px-4 font-medium hover:bg-[var(--hover)]"
              >
                取消预检
              </button>
            )}
          </div>
          {precheckProgress && (
            <div className="mt-2" aria-live="polite">
              <p className="text-[13px] text-[var(--dim)]">{precheckProgress.detail}</p>
              {precheckProgress.fraction !== null && (
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--panel-2)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width]"
                    style={{
                      width: `${Math.min(100, Math.max(0, precheckProgress.fraction * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {precheck && (
            <div className="mt-3 rounded-xl border border-[var(--border)] p-3">
              {manifest ? (
                <p className="font-medium">
                  备份范围：{manifest.scope.kind === "folder" ? `目录「${manifest.scope.label}」` : "全盘"}
                  {" · "}备份时间 {new Date(manifest.createdAt).toLocaleString("zh-CN", { hour12: false })}
                  {" · "}第 {precheck.presentVolumes.join("、") || "—"}/{manifest.volume.count} 卷
                </p>
              ) : (
                <p className="font-medium">未能识别为本云盘备份包。</p>
              )}
              {manifest && (
                <p className="mt-1 text-[13px] text-[var(--dim)]">
                  预计新增：{manifest.totals.files} 个文件（占用 {formatBytes(manifest.totals.bytes)}）、
                  {manifest.totals.folders + 1} 个目录（含新建隔离根目录）、
                  {manifest.totals.albums} 个新相册；
                  已逐份校验 {precheck.hashedFiles}/{manifest.totals.files} 个原件
                  （{formatBytes(precheck.hashedBytes)}）。
                  恢复会再占用一份空间，云盘总配额未知，请确认空间足够。
                </p>
              )}
              {conflicts && (
                <p className="mt-1 text-[13px] text-[var(--dim)]">
                  冲突预估：
                  {conflicts.conflictingCount > 0
                    ? `${conflicts.conflictingCount} 个文件名已存在（${conflicts.conflictingNames.slice(0, 5).join("、")}${conflicts.conflictingCount > 5 ? " 等" : ""}），恢复时自动加后缀，绝不覆盖`
                    : "无同名文件冲突"}
                  {conflicts.rootTaken ? "；建议的恢复目录名已存在，将自动加后缀" : ""}
                  {conflicts.albumConflicts.length > 0
                    ? `；相册名已存在：${conflicts.albumConflicts.join("、")}，新相册将自动加后缀`
                    : ""}
                  。
                </p>
              )}
              {existingTask && (
                <p className="mt-1 text-[13px] text-[var(--dim)]">
                  已有恢复任务「{existingTask.rootName}」：
                  {existingTask.status === "complete"
                    ? "已恢复完成，重复恢复不会重复创建。"
                    : `已恢复 ${existingTask.doneFiles}/${existingTask.totalFiles} 个文件，继续恢复只补剩余文件。`}
                </p>
              )}
              {precheck.warnings.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-[13px] text-[var(--warn)]">
                  {[...new Set(precheck.warnings)].map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
              {precheck.errors.length > 0 && (
                <div className="mt-2 rounded-lg border border-[var(--err-border)] bg-[var(--err-bg)] px-3 py-2 text-[13px] text-[var(--err)]">
                  <p className="font-medium">预检未通过（未写入云端）：</p>
                  <ul className="mt-1 list-disc pl-5">
                    {precheck.errors.map((message) => (
                      <li key={message}>{message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {precheck.ok && manifest && (
                <div className="mt-3 border-t border-[var(--border)] pt-3">
                  <label className="block text-[13px] font-medium">
                    恢复到新建隔离目录
                    <input
                      {...FIELDS.beginRestore.rootName}
                      type="text"
                      value={rootName}
                      disabled={busy}
                      onChange={(event) => setRootName(event.target.value)}
                      aria-label="恢复目录名"
                      className="mt-1 h-10 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] px-3 font-normal"
                    />
                  </label>
                  <p className="mt-1 text-[13px] text-[var(--dim)]">
                    目录结构、空文件夹、收藏、拍摄时间、相册成员与封面将在隔离目录和新相册中重建，
                    全部使用全新 ID；即使内容摘要相同，也不会修改原有文件的收藏或相册关系。
                  </p>
                  {existingTask?.status === "complete" && (
                    <label className="mt-2 flex items-start gap-2 text-[13px]">
                      <input
                        type="checkbox"
                        checked={anotherCopy}
                        disabled={busy}
                        onChange={(event) => setAnotherCopy(event.target.checked)}
                        className="mt-0.5"
                      />
                      <span>另建一份恢复副本（默认重复恢复同一备份不会重复创建）</span>
                    </label>
                  )}
                  <label className="mt-2 flex items-start gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      checked={restoreConfirm}
                      disabled={busy}
                      onChange={(event) => setRestoreConfirm(event.target.checked)}
                      className="mt-0.5"
                    />
                    <span>
                      我确认把这份备份隔离恢复到新建目录「{rootName.trim() || "（未命名）"}」，
                      不覆盖、不删除、不改写任何旧记录。
                    </span>
                  </label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        restoring ||
                        !restoreConfirm ||
                        !rootName.trim() ||
                        restoreAlreadyComplete
                      }
                      onClick={() => void handleRestore()}
                      className="h-10 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                    >
                      {restoring
                        ? "正在恢复…"
                        : existingTask && existingTask.status !== "complete"
                          ? "继续隔离恢复"
                          : restoreAlreadyComplete
                            ? "已恢复完成"
                            : "确认隔离恢复"}
                    </button>
                    {restoring && (
                      <button
                        type="button"
                        onClick={() => {
                          restoreCancelRef.current = true;
                        }}
                        className="h-10 rounded-[var(--radius)] border border-[var(--border-strong)] px-4 font-medium hover:bg-[var(--hover)]"
                      >
                        取消恢复
                      </button>
                    )}
                    {existingTask && !restoring && (
                      <button
                        type="button"
                        disabled={cleaning}
                        onClick={() => setCleanupConfirm((value) => !value)}
                        className="h-10 rounded-[var(--radius)] border border-[var(--border-strong)] px-4 font-medium text-[var(--danger)] hover:bg-[var(--hover)] disabled:opacity-50"
                      >
                        清理本次恢复副本
                      </button>
                    )}
                  </div>
                  {cleanupConfirm && existingTask && (
                    <div className="mt-2 rounded-lg border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-[13px] text-[var(--warn)]">
                      <p>
                        确认删除恢复目录「{existingTask.rootName}」中本次恢复创建的全部文件、目录和相册？
                        只删本次恢复的对象；若你在恢复目录/相册里另放了东西，清理会被拒绝。旧数据不受影响。
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          disabled={cleaning}
                          onClick={() => void handleCleanup()}
                          className="h-9 rounded-lg bg-[var(--danger)] px-3 font-medium text-[var(--on-danger)] hover:opacity-90 disabled:opacity-50"
                        >
                          {cleaning ? "正在清理…" : "确认清理恢复副本"}
                        </button>
                        <button
                          type="button"
                          disabled={cleaning}
                          onClick={() => setCleanupConfirm(false)}
                          className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--text-2)] hover:bg-[var(--hover)]"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
          {restoreProgress && (
            <div className="mt-2" aria-live="polite">
              <p className="text-[13px] text-[var(--dim)]">{restoreProgress.detail}</p>
              {restoreProgress.fraction !== null && (
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--panel-2)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-[width]"
                    style={{
                      width: `${Math.min(100, Math.max(0, restoreProgress.fraction * 100))}%`,
                    }}
                  />
                </div>
              )}
            </div>
          )}
          {restoreResult && (
            <p className="mt-2 rounded-lg border border-[var(--ok-border)] bg-[var(--ok-bg)] px-3 py-2 text-[13px] text-[var(--ok)]">
              {restoreResult}
            </p>
          )}
          {restoreError && (
            <p className="mt-2 rounded-lg border border-[var(--err-border)] bg-[var(--err-bg)] px-3 py-2 text-[13px] text-[var(--err)]">
              {restoreError}
            </p>
          )}

          <details className="mt-6 rounded-xl border border-[var(--border)] p-3">
            <summary className="cursor-pointer font-medium">
              第一轮验收清单（测试目录）
            </summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-[var(--dim)]">
              <li>新建测试目录，放入两张无敏感照片、一份中文文档、一个空子目录和一个大于 8 MiB 的分片样本。</li>
              <li>用这两张照片建测试相册并设置封面，收藏其中一张。</li>
              <li>在上方选择该测试目录，核对计划（文件/空目录/相册/收藏/缺失关联）后导出 ZIP。</li>
              <li>在下方选择刚导出的 ZIP，先只读预检，确认完整与校验一致。</li>
              <li>由你手动确认隔离恢复；完成后重开云盘，比对原件字节、目录、收藏、相册及封面，并确认旧数据未变。</li>
              <li>未完成这轮验收前全盘备份保持锁定；隔离恢复完成后自动解锁，导出全盘时仍需再次确认。</li>
            </ol>
          </details>

          <details className="mt-3 rounded-xl border border-[var(--border)] p-3">
            <summary className="cursor-pointer font-medium">能力与限制</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-[var(--dim)]">
              <li>平台存储接口只有写入/元数据/签发浏览器私有链接/删除，没有服务端读字节和配额查询；导出由你的浏览器逐片读回校验，总容量仍未知。</li>
              <li>浏览器不支持流式保存时按内存分卷；分卷必须集齐才能恢复，缺卷会在预检中列明。</li>
              <li>备份 ZIP 未加密，清单与原件为明文；请自行保管在安全位置。</li>
              <li>单文件上限 100 MiB、文件数上限 {5000}、目录上限 {1000}、相册上限 {500}（本应用上限，非平台配额）。</li>
              <li>恢复不重建缩略图/图集（派生数据，按需重新生成），不恢复回收站与未完成任务。</li>
              <li>恢复中断后重新预检同一备份即可核对任务并续补；清理只删本次恢复创建的对象。</li>
            </ul>
          </details>
        </div>
      </div>
    </div>
  );
}
