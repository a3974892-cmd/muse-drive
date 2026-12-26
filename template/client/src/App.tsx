// 我的云盘 — owner-only private cloud drive (Chinese UI), formal
// file-manager version (v6).
//
// Storage/transfer layer is the measured one and is unchanged:
// originals live in the Space's official private blob storage,
// metadata in ctx.db; ≤8 MiB whole-package Base64 action, >8 MiB
// application-layer 4 MiB serial chunking with pause/resume after
// reopen, per-part + whole-file SHA-256 verification, browser
// re-read check kept separate from the (unsupported) server re-read.
// The owner confirmed the 100 MiB file was reopened from the
// sidebar, downloaded locally and byte-compared identical, so the
// formal app limit is 100 MiB (104,857,600 bytes, boundary
// included), test mode is closed and the tier selector is removed;
// limits shown are this app's limits, not platform limits.
//
// v6 UI: the homepage belongs to files — title/lock, search, new
// folder, upload; 全部/最近/收藏/回收站 tabs with list/grid toggle;
// breadcrumb; compact aligned columns （名称/大小/修改时间/操作）;
// one short verification status per row (full hash, chunk numbers,
// verify times and browser/server capability detail live in 详情）;
// uploads/downloads unified in a collapsible 传输 panel with one
// progress line per task. Logical folders, rename/move/favorite/
// search/sort/multi-select/batch upload queue, duplicate prompt
// (keep both with suffix, or cancel — never silent overwrite), trash
// with restore and separately confirmed permanent delete.
//
// v7 photo thumbnails + viewer: grid tiles and 44×44 list thumbs are
// real photos generated in this browser from the authenticated
// private read path (original fetched, size/SHA-256 verified,
// content-sniffed — SVG/HTML/disguised files rejected), decoded
// honoring orientation into 320px JPEGs kept in a capped in-memory
// LRU cache; only visible tiles load, at most 2 at a time, and
// existing chunked photos without a stored thumbnail show
// 「点击加载」 instead of reading every part on folder open. New
// image uploads additionally save that thumbnail (no original EXIF)
// as a linked private object, counted separately. Clicking a photo
// or its name opens a dark full-screen viewer over the verified
// original bytes (Blob + temporary Object URL, released on close):
// fit-to-screen at native aspect, zoom/pan/pinch, prev/next,
// arrow keys, Esc, swipe; download always saves the original.
// Layout (list/grid) preference is remembered locally.
//
// v8 category navigation + interface refresh: second row is
// 文件｜照片｜文档　最近｜收藏｜回收站 (light-blue current item,
// horizontally scrollable on narrow screens, no extra sidebar).
// Warm-white background, dark-gray text, thin dividers, blue only
// for upload and selected states; compact 52px list rows with
// aligned icons/real thumbnails, search on its own row when narrow
// and secondary actions in the 更多 menu. 文件 keeps the folder
// hierarchy, breadcrumb, list/grid and sort, and returning to it
// restores the folder and scroll position. 照片 is a light album
// wall over every non-trashed photo in all folders: grouped by
// local upload date (newest first, count per day), Eagle-style
// justified rows preserving native aspect ratios (~150px tall,
// 4px gaps, last row left-aligned, a single photo never stretched),
// no filenames/sizes/badges/action column; tapping (or keyboard)
// opens the dark viewer paging only within the current filtered
// photos, and multi-select is entered explicitly via 「选择」.
// 文档 lists non-trashed documents across folders with type
// icon, name, size, modified time and containing folder; formats
// without online preview offer download. Search is scoped to the
// current category and switching clears search + selection; the
// 文件 layout preference never affects the photo wall. 照片/文档 hide
// 「新建文件夹」 and uploads there go to the root folder. Categories
// are filtered and paginated on the server (listCategoryFiles)
// over the same index — no copies, no double-counted usage.
//
// v9 appearance system: four UI templates （晴空极简/艺廊留白/雾森卡片/
// 专业文件库） × 白天/黑夜/跟随系统 × 照片大图/小图， three independent
// choices over the same components and data (theme tokens in
// theme.css, deployment defaults in appearance.ts). 大图 is the
// square grid (5/4/3 columns by content width), 小图 the justified
// equal-height wall from real aspect ratios (76% last-row merge).
// The saved preference lives in this Space's settings table
// (owner-only actions) with a local cache for instant paint; a
// brand-new empty drive shows a skippable first-run picker, the
// in-use drive never gets a forced popup. Switching appearance
// never reloads the page, interrupts transfers, or touches files,
// originals, thumbnails, chunks or usage. The photo viewer is an
// immersive dark preview over the verified original (never the
// thumbnail): index/download/info/close, double-tap & pinch zoom,
// pan when zoomed, swipe/arrow paging within the current filter,
// idle-fading chrome, Esc, and scroll+focus restored on return.
//
// v12 cloud thumbnail sprite sheet (small-scope validation): the
// third reopen test proved this client resets IndexedDB and
// localStorage when the Space closes, so cross-session on-device
// caching is paused (session memory cache retained) and one batch
// of the newest ~24 photos is composed in-browser into a single
// private atlas (288px cells, WebP preferred). The album fetches
// the atlas once, decodes it once, and crops tiles in memory at
// native aspect; every failure falls back to the existing
// per-photo thumbnail path, and trash/purge/thumbnail replacement
// invalidates the sheet server-side immediately. Settings → 缓存
// carries the build/update/delete controls plus live and
// controlled old-vs-new diagnostics. The platform blob API has
// no private HTTP-cache control (BlobUrlOptions: expiry/public
// only, fresh short-lived URL per issuance), so the atlas is the
// official-capability batch-read route.
//
// v13 follow-on preload: the atlas covers the first screen, but
// photos beyond the batch still waited until scrolled to (tiles
// loaded within 240px, and the old idle prefetch only ran when
// the on-device cache switch was on). Now, once the first screen
// is displayed, the next screen preloads immediately and the
// rest warms in the background during idle time — a small album
// (≤160 photos, ≤10 MiB of thumbnails) is fully warmed, larger
// or save-data/slow-network albums preload a scroll-direction
// window of ~3 screens ahead instead. Tiles trigger ~1500px
// early, visible photos always outrank background work in a
// priority queue (queued jobs are boosted on entering the
// viewport, fast scrolling re-aims at the landing area), and
// preload only ever fetches stored thumbnails / the atlas —
// never originals. Session memory LRU (360 entries / 32 MiB),
// in-flight merging and the existing identity gate are shared
// by every path; Settings → 缓存 shows first-screen time, full
// preload time, ready/total, scroll cache-hit rate, duplicate
// network requests and current image-cache memory.
//
// v14 whole-album atlas: v13 still left every photo beyond the
// first 24-batch on individual thumbnail requests, and tiles
// below the fold only picked up preloaded cache entries when
// the IntersectionObserver fired during scroll — so follow-on
// photos visibly waited. Now the atlas covers the whole album
// in numbered batches (slot 0 newest, slot 1 next, …; a
// 38-photo album = 2 atlases = 2 image requests), uncovered
// photos are auto-composed into new batches in the background
// after the first screen (reusing already-preloaded thumbnail
// bytes, never originals, skipped on save-data), every atlas
// preloads right after the first screen, and a cache-ready
// notification makes already-mounted tiles render + decode
// their preloaded thumbnail immediately, before scrolling.

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { bytesToBase64, fileToBase64 } from "@hatch/space-sdk/client";
import { PdfViewer } from "@hatch/space-sdk/pdf";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import { localKey } from "./localScope";
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();
import { Sha256 } from "./sha256";
import {
  THUMB_CACHE_DB_NAME,
  THUMB_CACHE_DB_VERSION,
  THUMB_CACHE_ENABLED_KEY,
  ensureThumbCacheStartupSnapshot,
  getThumbCacheStartupSnapshot,
  noteThumbCacheEnabledInitialized,
  noteThumbCacheScope,
  thumbCacheClearAll,
  thumbCacheDeleteKeys,
  thumbCacheKey,
  thumbCacheLookup,
  thumbCachePut,
  thumbCacheUsage,
  writeThumbCacheTestMarker,
  type ThumbStartupSnapshot,
} from "./thumbCache";
import {
  ALBUM_OPTIONS,
  APPEARANCE_SEEN_KEY,
  APPEARANCE_STORAGE_KEY,
  DEPLOYMENT_DEFAULTS,
  DEPLOYMENT_GUIDE,
  MODE_OPTIONS,
  TEMPLATES,
  albumColumns,
  justifiedLayout,
  parseAppearance,
  resolveDark,
  templateName,
  type AlbumSize,
  type Appearance,
  type TemplateId,
} from "./appearance";
import {
  SPRITE_BATCH_SIZE,
  composeSpriteSheet,
  decodeSpriteSheet,
  extractSpriteItem,
} from "./spriteSheet";
import { ZipWriter, sanitizeZipSegment } from "./zip";
import { BackupPanel } from "./BackupPanel";
import { readCaptureTimeIso } from "./exif";
import { CsvPreview, MarkdownPreview } from "./markdown";
import { FILE_KIND_CHIP, fileVisualKind } from "./fileTypes";
import {
  ImagePreviewError,
  MAX_DECODE_PIXELS,
  ObjectUrlCache,
  PriorityTaskQueue,
  SNIFFED_MIME,
  isImageCandidate,
  makeThumbnail,
  parseImageDimensions,
  sniffImageType,
  type SniffedImageType,
} from "./imagePreview";

type ListResult = ApiResponse<typeof api, "listFiles">;
type ListOk = Extract<ListResult, { ok: true }>;
type FileItem = ListOk["files"][number];
type FolderItem = ListOk["folders"][number];
type TaskItem = ListOk["tasks"][number];
type PartItem = { idx: number; url: string; size: number; sha256: string };

type LocalWritable = {
  write: (data: Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort: (reason?: unknown) => Promise<void>;
};
type LocalFileHandle = { createWritable: () => Promise<LocalWritable> };
declare global {
  interface Window {
    showSaveFilePicker?: (options?: {
      suggestedName?: string;
    }) => Promise<LocalFileHandle>;
  }
}
const MIB = 1024 * 1024;
const FORMAL_MAX_BYTES = 100 * MIB; // app limit fallback until listFiles returns it

/* ---------- inline icons (stroke, currentColor) ---------- */

function Icon({ children, size = 20 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const UploadIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 16V4m0 0 4 4m-4-4L8 8" />
    <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
  </Icon>
);
const SearchIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.8-3.8" />
  </Icon>
);
const DownloadIcon = ({ size = 16 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 4v12m0 0 4-4m-4 4-4-4" />
    <path d="M4 17v2a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-2" />
  </Icon>
);
const XIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
const LockIcon = ({ size = 14 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
);
const RefreshIcon = ({ size = 15 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4" />
  </Icon>
);
const FileIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
    <path d="M14 3v5h5" />
  </Icon>
);
const FileTextIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" />
    <path d="M14 3v5h5M9 13h6M9 17h6" />
  </Icon>
);
const ImageIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="9" cy="10" r="1.6" />
    <path d="m5 19 5-5 3 3 3-3 3 3" />
  </Icon>
);
const FolderIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
  </Icon>
);
const StarIcon = ({ size = 14, filled = false }: { size?: number; filled?: boolean }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? "currentColor" : "none"}
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9Z" />
  </svg>
);
const MoreIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="5" r="1" fill="currentColor" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
    <circle cx="12" cy="19" r="1" fill="currentColor" />
  </Icon>
);
const ListIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
  </Icon>
);
const GridIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" />
    <rect x="14" y="3" width="7" height="7" rx="1.5" />
    <rect x="3" y="14" width="7" height="7" rx="1.5" />
    <rect x="14" y="14" width="7" height="7" rx="1.5" />
  </Icon>
);
const PlusIcon = ({ size = 16 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
const CheckIcon = ({ size = 14 }: { size?: number }) => (
  <Icon size={size}>
    <path d="m4.5 12.5 5 5 10-11" />
  </Icon>
);
const ChevronRightIcon = ({ size = 14 }: { size?: number }) => (
  <Icon size={size}>
    <path d="m9 5 7 7-7 7" />
  </Icon>
);
const CloudIcon = ({ size = 26 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M6.5 19a4.5 4.5 0 0 1-.4-9A7 7 0 0 1 19.7 11 4.2 4.2 0 0 1 18 19Z" />
  </Icon>
);
const SunIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5 5l1.6 1.6M17.4 17.4 19 19M19 5l-1.6 1.6M6.6 17.4 5 19" />
  </Icon>
);
const MoonIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z" />
  </Icon>
);
const AutoModeIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3v18M15.5 5.5v13M18.5 8.5v7" />
  </Icon>
);
const ClockIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Icon>
);
const TrashIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 6h16M9.5 6V3.5h5V6M6.5 6l1 14h9l1-14M10 10.5v6M14 10.5v6" />
  </Icon>
);
const SlidersIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M3 7h6M15 7h6M3 17h11M20 17h1" />
    <rect x="9" y="4" width="6" height="6" rx="1.5" />
    <rect x="14" y="14" width="6" height="6" rx="1.5" />
  </Icon>
);
const BigGridIcon = ({ size = 15 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="3" y="3" width="8" height="8" rx="1" />
    <rect x="13" y="3" width="8" height="8" rx="1" />
    <rect x="3" y="13" width="8" height="8" rx="1" />
    <rect x="13" y="13" width="8" height="8" rx="1" />
  </Icon>
);
const SmallGridIcon = ({ size = 15 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="3" y="3" width="18" height="18" rx="1" />
    <path d="M9 3v18M15 3v18M3 9h18M3 15h18" />
  </Icon>
);
const InfoIcon = ({ size = 18 }: { size?: number }) => (
  <Icon size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5.5M12 7.8h.01" />
  </Icon>
);

/* ---------- helpers ---------- */

const ArchiveIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M4 4h16v4H4z" />
    <path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" />
    <path d="M10 12h4" />
  </Icon>
);
const VideoIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="3" y="6" width="13" height="12" rx="2" />
    <path d="m16 10 5-3v10l-5-3" />
  </Icon>
);
const AudioIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <path d="M9 18V6l10-2v11" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="15" r="2.5" />
  </Icon>
);
const AlbumIcon = ({ size = 20 }: { size?: number }) => (
  <Icon size={size}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <circle cx="8.5" cy="10" r="1.5" />
    <path d="m5 19 5-5 3 3 3-3 3 3" />
  </Icon>
);

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MiB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GiB`;
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function sha256Hex(bytes: Uint8Array): Promise<string | null> {
  if (!crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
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

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder("gb18030").decode(bytes);
    } catch {
      return new TextDecoder("utf-8").decode(bytes);
    }
  }
}

function fileKind(
  file: FileItem,
): "text" | "image" | "pdf" | "video" | "audio" | "other" {
  const mime = (file.mimeType.split(";")[0] ?? "").trim().toLowerCase();
  const dot = file.name.lastIndexOf(".");
  const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  const generic =
    mime === "" ||
    mime === "application/octet-stream" ||
    mime === "binary/octet-stream" ||
    mime === "application/x-unknown" ||
    mime === "application/unknown";
  if (mime === "application/pdf" || (generic && ext === "pdf")) return "pdf";
  if (file.category === "photo" || isImageCandidate(file.name, file.mimeType)) {
    return "image";
  }
  if (mime.startsWith("image/")) return "other";
  if (ext === "html" || ext === "htm" || ext === "svg") return "other";
  if (mime.startsWith("video/") || (generic && ["mp4", "webm", "mov", "m4v", "mkv", "avi"].includes(ext))) return "video";
  if (mime.startsWith("audio/") || (generic && ["mp3", "wav", "m4a", "ogg", "oga", "flac", "aac"].includes(ext))) return "audio";
  if (mime.startsWith("text/") || mime === "application/json") return "text";
  if (
    generic &&
    ["txt", "md", "markdown", "log", "csv", "tsv", "json", "xml", "yaml", "yml"].includes(ext)
  ) {
    return "text";
  }
  return "other";
}

// Short type label for the 文档 list icon (PDF/Word/Excel/PPT/…).
// A specific recorded MIME type wins; generic types use the name.
function documentTypeLabel(file: FileItem): string {
  const mime = (file.mimeType.split(";")[0] ?? "").trim().toLowerCase();
  const dot = file.name.lastIndexOf(".");
  const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
  const generic =
    mime === "" ||
    mime === "application/octet-stream" ||
    mime === "binary/octet-stream" ||
    mime === "application/x-unknown" ||
    mime === "application/unknown";
  const byExt = (exts: string[]) => generic && exts.includes(ext);
  if (mime === "application/pdf" || byExt(["pdf"])) return "PDF";
  if (mime.includes("word") || byExt(["doc", "docx"])) return "Word";
  if (mime.includes("excel") || mime.includes("spreadsheet") || byExt(["xls", "xlsx"])) {
    return "Excel";
  }
  if (mime.includes("powerpoint") || mime.includes("presentation") || byExt(["ppt", "pptx"])) {
    return "PPT";
  }
  if (mime === "text/markdown" || byExt(["md", "markdown"])) return "MD";
  if (mime === "text/csv" || byExt(["csv"])) return "CSV";
  if (mime === "text/plain" || byExt(["txt", "text"])) return "TXT";
  if (mime.includes("rtf") || byExt(["rtf"])) return "RTF";
  if (mime === "application/epub+zip" || byExt(["epub"])) return "EPUB";
  if (byExt(["odt", "ods", "odp"])) return ext.toUpperCase();
  if (mime.includes("opendocument.text")) return "ODT";
  if (mime.includes("opendocument.spreadsheet")) return "ODS";
  if (mime.includes("opendocument.presentation")) return "ODP";
  return "文档";
}

// Album grouping key/label by the viewer's local upload date.
function localDateKey(iso: string): string {
  const date = new Date(iso);
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function localDateLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const formatted = new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(date);
  if (localDateKey(iso) === localDateKey(today.toISOString())) {
    return `今天 · ${formatted}`;
  }
  if (localDateKey(iso) === localDateKey(yesterday.toISOString())) {
    return `昨天 · ${formatted}`;
  }
  return formatted;
}

// Album date bar, styled per template: the date and the count each
// appear exactly once; the weekday (and 今天/昨天） stays as the
// small suffix so the upload-date meaning survives on phones.
function albumDateParts(
  iso: string,
  template: TemplateId,
): { title: string; suffix: string } {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const relative =
    localDateKey(iso) === localDateKey(today.toISOString())
      ? "今天 · "
      : localDateKey(iso) === localDateKey(yesterday.toISOString())
        ? "昨天 · "
        : "";
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const title =
    template === "gallery"
      ? `${day} / ${month} / ${year}`
      : template === "pro"
        ? `${year}-${`${month}`.padStart(2, "0")}-${`${day}`.padStart(2, "0")}`
        : `${month} 月 ${day} 日`;
  return { title, suffix: relative.replace(/ · $/, "") };
}

function stageLabel(stage: string): string {
  switch (stage) {
    case "frontend":
      return "前端校验";
    case "transport":
      return "请求传输";
    case "backend":
      return "后端";
    case "blob":
      return "blob 存储";
    case "download":
      return "下载";
    case "decode":
      return "图片解码";
    case "thumbnail":
      return "缩略图";
    default:
      return stage;
  }
}

class StageError extends Error {
  stage: string;
  code: string;
  part: number | null;
  constructor(stage: string, code: string, message: string, part: number | null = null) {
    super(message);
    this.stage = stage;
    this.code = code;
    this.part = part;
  }
}

function formatElapsed(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return "未记录";
  if (ms < 1000) return `${Math.round(ms)} 毫秒`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)} 秒`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes} 分 ${Math.round(seconds - minutes * 60)} 秒`;
}

type FailureRecord = {
  part: number | null;
  stage: string;
  code: string;
  message: string;
  at: string;
};

function failureRecord(error: unknown, part: number | null = null): FailureRecord {
  if (error instanceof StageError) {
    return {
      part: error.part ?? part,
      stage: error.stage,
      code: error.code,
      message: error.message.replace(/https?:\/\/\S+/g, "[已脱敏]").slice(0, 300),
      at: new Date().toISOString(),
    };
  }
  return {
    part,
    stage: "transport",
    code: "TRANSPORT_ERROR",
    message: "请求传输失败（详情已脱敏），已先核对服务端已收分片再决定是否重试。",
    at: new Date().toISOString(),
  };
}

function failureText(failure: FailureRecord | null | undefined): string {
  if (!failure) return "无";
  return `${failure.part !== null ? `第 ${failure.part} 片 · ` : ""}[${stageLabel(failure.stage)} · ${failure.code}] ${failure.message}`;
}

function describeError(error: unknown): string {
  if (error instanceof StageError || error instanceof ImagePreviewError) {
    return `[${stageLabel(error.stage)} · ${error.code}] ${error.message}`;
  }
  return `[${stageLabel("transport")} · TRANSPORT_ERROR] ${errorMessage(error)}`;
}

// One short verification status per row; anomalies are prominent.
// Full detail (hash, chunks, times, server/browser split) is in 详情.
function shortVerifyStatus(file: FileItem): { text: string; tone: "green" | "red" | "slate" } {
  if (file.verifyStatus === "mismatch" || file.browserStatus === "mismatch") {
    return { text: "校验不一致", tone: "red" };
  }
  if (file.browserStatus === "matched" || file.verifyStatus === "verified") {
    return { text: "已校验", tone: "green" };
  }
  if (file.browserStatus === "read_failed" || file.verifyStatus === "read_failed") {
    return { text: "读取失败", tone: "red" };
  }
  return { text: "未校验", tone: "slate" };
}

function serverStatusText(file: FileItem): string {
  switch (file.verifyStatus) {
    case "verified":
      return `已从原件复核（服务端）${file.verifiedAt ? ` · ${formatTime(file.verifiedAt)}` : ""}`;
    case "mismatch":
      return `服务端校验不一致${file.verifyErrorCode ? ` · ${file.verifyErrorCode}` : ""}`;
    case "read_failed":
      return `服务端读取失败${file.verifyErrorCode ? ` · ${file.verifyErrorCode}` : ""}`;
    case "unsupported":
      return "平台不支持服务端读取原件字节（blob 接口无读字节方法），不等于文件损坏";
    default:
      return "服务端未复核";
  }
}

function browserStatusText(file: FileItem): string {
  switch (file.browserStatus) {
    case "matched":
      return `浏览器下载校验一致${file.browserVerifiedAt ? ` · ${formatTime(file.browserVerifiedAt)}` : ""}`;
    case "mismatch":
      return `浏览器校验不一致${file.browserErrorCode ? ` · ${file.browserErrorCode}` : ""}`;
    case "read_failed":
      return `浏览器读取失败${file.browserErrorCode ? ` · ${file.browserErrorCode}` : ""}`;
    default:
      return "浏览器下载校验未做（点「复核原件」或「下载」时逐片读回比对）";
  }
}

type PreviewState = {
  file: FileItem;
  status: "loading" | "ready" | "error";
  kind: "text" | "image" | "pdf" | "video" | "audio" | "unsupported";
  textKind: "plain" | "markdown" | "csv" | null;
  text: string | null;
  truncated: boolean;
  url: string | null;
  note: string | null;
  error: string | null;
};

type Notice = { type: "success" | "warn" | "error"; text: string };

type Transfer = {
  key: string;
  name: string;
  kind: "upload" | "download" | "verify";
  status: "active" | "paused" | "done" | "error";
  progress: number | null; // 0..1, null = indeterminate
  detail: string;
  error: string | null;
  canPause: boolean;
  canCancel?: boolean;
  retry: (() => void) | null;
};

// Acceptance records kept across reopen in localStorage (part
// numbers, status, sanitized errors, timings only). Shown collapsed
// inside the transfer panel, not as homepage long text.
type PauseOutcome =
  | "none"
  | "auto_pause"
  | "manual_pause"
  | "page_closed_or_hidden"
  | "not_reached";

type AcceptanceRecord = {
  id: string;
  name: string;
  totalSize: number | null;
  chunkCount: number | null;
  updatedAt: string;
  upload: {
    status: string;
    reopenConfirmed: number[];
    sent: number[];
    skipped: number[];
    retries: { part: number; attempts: number }[];
    armedPausePoint: number;
    pauseOutcome: PauseOutcome;
    pauseDetail: string;
    lastServerConfirmed: number[];
    inFlightPart: number | null;
    elapsedMs: number | null;
    failure: FailureRecord | null;
  } | null;
  verification: {
    status: string;
    partsVerified: number;
    elapsedMs: number | null;
    checkedAt: string | null;
    failure: FailureRecord | null;
  } | null;
  download: {
    status: string;
    method: string;
    partsRead: number;
    elapsedMs: number | null;
    finishedAt: string | null;
    failure: FailureRecord | null;
  } | null;
};

const ACCEPTANCE_KEY = localKey("acceptance-v2");
const LEGACY_ACCEPTANCE_KEY = localKey("acceptance");

function partList(parts: number[]): string {
  return parts.length > 0 ? `第 ${parts.join("、")} 片` : "无";
}

function emptyAcceptance(id: string, name: string): AcceptanceRecord {
  return {
    id,
    name,
    totalSize: null,
    chunkCount: null,
    updatedAt: new Date().toISOString(),
    upload: null,
    verification: null,
    download: null,
  };
}

function loadAcceptanceRecords(): AcceptanceRecord[] {
  try {
    const raw = window.localStorage.getItem(ACCEPTANCE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AcceptanceRecord[];
      if (Array.isArray(parsed)) return parsed.slice(0, 10);
    }
    const legacyRaw = window.localStorage.getItem(LEGACY_ACCEPTANCE_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        name: string;
        reopenConfirmed: number[];
        sent: number[];
        skipped: number[];
        retries: { part: number; attempts: number }[];
        status: string;
        updatedAt: string;
      };
      const record = emptyAcceptance(`legacy:${legacy.name}`, legacy.name);
      record.updatedAt = legacy.updatedAt;
      record.upload = {
        status: legacy.status,
        reopenConfirmed: legacy.reopenConfirmed ?? [],
        sent: legacy.sent ?? [],
        skipped: legacy.skipped ?? [],
        retries: legacy.retries ?? [],
        armedPausePoint: 0,
        pauseOutcome: "none",
        pauseDetail:
          "旧版记录未保存暂停原因：无法区分手动关闭、系统回收与自动暂停；进度以服务端确认片号为准。",
        lastServerConfirmed: legacy.reopenConfirmed ?? [],
        inFlightPart: null,
        elapsedMs: null,
        failure: null,
      };
      return [record];
    }
  } catch {
    // A malformed local record is simply not shown.
  }
  return [];
}

function persistAcceptanceRecords(records: AcceptanceRecord[]) {
  try {
    window.localStorage.setItem(ACCEPTANCE_KEY, JSON.stringify(records.slice(0, 10)));
  } catch {
    // Local record is best-effort; the operation itself is unaffected.
  }
}

// 小图 justified rows: native aspect ratios preserved, target
// height ~140px on desktop / ~100px on phones, 4px gaps, last row
// left-aligned and never stretched, one leftover photo merged into
// the previous row when it stays >= 76% of target height (see
// justifiedLayout in appearance.ts).
function justifiedRows(
  files: FileItem[],
  ratioOf: (file: FileItem) => number,
  containerWidth: number,
  targetHeight: number,
  gap = 4,
): { height: number; items: { file: FileItem; width: number }[] }[] {
  return justifiedLayout(
    files.map(ratioOf),
    containerWidth,
    targetHeight,
    gap,
  ).map((row) => ({
    height: row.height,
    items: row.items.flatMap(({ index, width }) => {
      const file = files[index];
      return file ? [{ file, width }] : [];
    }),
  }));
}

type View = "all" | "photos" | "documents" | "recent" | "favorites" | "trash";
type SortKey = "name" | "size" | "modified";

// 文件｜照片｜文档　最近｜收藏｜回收站
const VIEW_ORDER: View[] = [
  "all",
  "photos",
  "documents",
  "recent",
  "favorites",
  "trash",
];

const VIEW_LABELS: Record<View, string> = {
  all: "文件",
  photos: "照片",
  documents: "文档",
  recent: "最近",
  favorites: "收藏",
  trash: "回收站",
};

/* ---------- photo thumbnails + viewer ---------- */

// In-memory thumbnail cache with hard caps (entries + bytes);
// eviction revokes the Object URL. The caps hold a small album
// whole (38 thumbnails ≈ 0.6 MiB) and bound larger ones by LRU.
// Network jobs run through a priority queue: visible photos
// (0) and near-viewport tiles (1) always outrank next-screen
// (2) and idle background preload (3); background concurrency
// is additionally limited by the preload scheduler so uploads
// and downloads keep their bandwidth.
const thumbnailCache = new ObjectUrlCache({
  maxEntries: 360,
  maxBytes: 32 * MIB,
});
const thumbnailQueue = new PriorityTaskQueue(4);
// Whole-album atlas cap: 16 batches × 24 = 384 photos covered by
// atlases; beyond that the scroll-window preload takes over so
// atlas storage stays bounded.
const SPRITE_MAX_AUTO_SHEETS = 16;

// Cache-ready notification (v14): when preload / atlas extraction
// fills the session cache for a tile that is already mounted
// below the fold, the tile renders and decodes its <img> right
// away instead of waiting for the IntersectionObserver to fire
// mid-scroll. Scrolling then shows decoded photos, not an
// async cache-hit + decode stall.
const thumbReadyListeners = new Map<string, Set<() => void>>();
function cacheThumbnail(key: string, url: string, bytes: number): void {
  thumbnailCache.set(key, url, bytes);
  const listeners = thumbReadyListeners.get(key);
  if (listeners) {
    for (const listener of [...listeners]) listener();
  }
  // Warm the decoder even if no tile is mounted for this photo.
  try {
    const image = new Image();
    image.src = url;
    void image.decode?.().catch(() => undefined);
  } catch {
    // Decode warm-up is best-effort.
  }
}
function subscribeThumbCached(key: string, listener: () => void): () => void {
  let listeners = thumbReadyListeners.get(key);
  if (!listeners) {
    listeners = new Set();
    thumbReadyListeners.set(key, listeners);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) thumbReadyListeners.delete(key);
  };
}

// priority: 0 visible, 1 within ~1500px, 2 next screen,
// 3 idle background. thumbnailOnly is the preload contract:
// stored thumbnail / atlas / caches only, never the original.
type ThumbLoadOptions = {
  priority?: number;
  thumbnailOnly?: boolean;
};
const thumbnailInFlight = new Map<string, Promise<string>>();

function thumbnailCacheKey(file: FileItem): string {
  return `${file.id}:${file.sha256}`;
}

type ThumbStatus = "idle" | "manual" | "loading" | "ready" | "error";

function PhotoThumb({
  file,
  variant,
  onOpen,
  loadThumbnail,
  selectMode = false,
  selected = false,
  onAspect,
  onDisplayed,
  onVisible,
}: {
  file: FileItem;
  variant: "list" | "grid" | "album";
  onOpen: (file: FileItem) => void;
  loadThumbnail: (
    file: FileItem,
    forceOriginal: boolean,
    options?: ThumbLoadOptions,
  ) => Promise<string>;
  // Album multi-select: tapping toggles selection instead of opening
  // the viewer (and instead of the chunked 点击加载 first tap).
  selectMode?: boolean;
  selected?: boolean;
  // Reports the thumbnail's real aspect ratio for justified layout.
  onAspect?: (fileId: string, ratio: number) => void;
  // Reports the tile image actually displayed (diagnostics timing).
  onDisplayed?: (fileId: string) => void;
  // Reports the tile entering the actual viewport (scroll
  // cache-hit diagnostics; also boosts queued preload work).
  onVisible?: (fileId: string) => void;
}) {
  const manual = file.storageKind === "chunked" && !file.hasThumbnail;
  const [status, setStatus] = useState<ThumbStatus>(() =>
    thumbnailCache.peek(thumbnailCacheKey(file))
      ? "ready"
      : manual
        ? "manual"
        : "idle",
  );
  const [url, setUrl] = useState<string | null>(() =>
    thumbnailCache.peek(thumbnailCacheKey(file)),
  );
  const [error, setError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const statusRef = useRef(status);
  statusRef.current = status;
  const loadRef = useRef(loadThumbnail);
  loadRef.current = loadThumbnail;
  const imgRetryRef = useRef(false);
  const fileRef = useRef(file);
  fileRef.current = file;

  const [imgLoaded, setImgLoaded] = useState(false);
  const startLoad = (forceOriginal: boolean, priority = 0) => {
    if (statusRef.current === "loading") {
      // Already loading (e.g. background preload): merging into
      // the same job boosts its queue priority instead of
      // starting a duplicate request.
      if (!forceOriginal) {
        void loadRef
          .current(fileRef.current, false, { priority })
          .catch(() => null);
      }
      return;
    }
    setStatus("loading");
    setError(null);
    loadRef
      .current(fileRef.current, forceOriginal, { priority })
      .then((loadedUrl) => {
        setUrl(loadedUrl);
        setStatus("ready");
      })
      .catch((loadError: unknown) => {
        setError(describeError(loadError));
        setStatus("error");
      });
  };
  const startLoadRef = useRef(startLoad);
  startLoadRef.current = startLoad;

  // Reset when the underlying file identity changes (rename/move
  // keep the same id + SHA-256, so the cached thumbnail survives).
  useEffect(() => {
    const cached = thumbnailCache.peek(thumbnailCacheKey(file));
    setUrl(cached);
    setImgLoaded(false);
    setError(null);
    setStatus(cached ? "ready" : manual ? "manual" : "idle");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.sha256, file.hasThumbnail]);

  // Preloaded into the session cache while mounted below the
  // fold: render (and decode) now, so scrolling shows the photo
  // instantly instead of an async cache-hit stall.
  useEffect(() => {
    const key = thumbnailCacheKey(file);
    const adopt = () => {
      const cached = thumbnailCache.peek(key);
      if (!cached) return;
      setUrl((previous) => previous ?? cached);
      setStatus((previous) => (previous === "ready" ? previous : "ready"));
      setError(null);
    };
    adopt();
    return subscribeThumbCached(key, adopt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, file.sha256]);

  // Start loading ~1500px before the tile reaches the viewport
  // (visible tiles get top priority, near tiles next), so by
  // the time scrolling brings a photo on screen it is normally
  // already decoded from the session cache. Chunked photos
  // without a stored thumbnail stay in "manual" until
  // explicitly clicked, so opening a folder never reads back
  // every part.
  useEffect(() => {
    if (status !== "idle") return;
    const root = rootRef.current;
    if (!root) return;
    if (typeof IntersectionObserver !== "function") {
      startLoadRef.current(false);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.disconnect();
          const rect = entry.boundingClientRect;
          const visible = rect.bottom > 0 && rect.top < window.innerHeight;
          startLoadRef.current(false, visible ? 0 : 1);
          break;
        }
      },
      { rootMargin: "1500px 0px" },
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, [status, file.id]);

  // Actual-viewport entry: report for scroll cache-hit
  // diagnostics and boost any queued preload job for this tile
  // to top priority (the landing area of a fast scroll wins).
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;
  useEffect(() => {
    if (!onVisibleRef.current) return;
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          onVisibleRef.current?.(fileRef.current.id);
          if (
            statusRef.current === "idle" ||
            statusRef.current === "loading"
          ) {
            startLoadRef.current(false, 0);
          }
        }
      },
      { threshold: 0.01 },
    );
    observer.observe(root);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id]);

  const sizeClass =
    variant === "list"
      ? "h-10 w-10 shrink-0"
      : variant === "album"
        ? "h-full w-full"
        : "aspect-square w-full";
  return (
    <div
      ref={rootRef}
      className={`relative overflow-hidden bg-[var(--panel-2)] ${
        variant === "list" ? "rounded-[6px]" : "yd-tile"
      } ${sizeClass} ${
        selectMode && selected
          ? "outline-3 outline-[var(--accent)] outline-offset-[-3px]"
          : ""
      }`}
    >
      <button
        type="button"
        aria-label={
          selectMode
            ? `${selected ? "取消选择" : "选择"}照片 ${file.name}`
            : status === "manual"
              ? `点击加载缩略图 ${file.name}`
              : `查看大图 ${file.name}`
        }
        aria-pressed={selectMode ? selected : undefined}
        title={status === "error" && error ? error : file.name}
        onClick={() => {
          if (selectMode) onOpen(file);
          else if (status === "manual") startLoad(false);
          else onOpen(file);
        }}
        className="absolute inset-0 block h-full w-full"
      >
        {status === "ready" && url ? (
          <img
            src={url}
            alt={file.name}
            draggable={false}
            onLoad={(event) => {
              const image = event.currentTarget;
              setImgLoaded(true);
              if (image.naturalWidth > 0 && image.naturalHeight > 0) {
                onAspect?.(file.id, image.naturalWidth / image.naturalHeight);
              }
              onDisplayed?.(file.id);
            }}
            onError={() => {
              // The Object URL may have been evicted from the
              // capped memory cache while off-screen; reload once
              // through the cache instead of showing a broken tile.
              if (imgRetryRef.current) {
                setError("[图片解码 · DECODE_UNSUPPORTED] 缩略图无法解码，可点击重试或下载原件。");
                setStatus("error");
                return;
              }
              imgRetryRef.current = true;
              thumbnailCache.delete(thumbnailCacheKey(fileRef.current));
              setUrl(null);
              setStatus("idle");
            }}
            data-loaded={imgLoaded ? "true" : "false"}
            className="yd-thumb-img h-full w-full object-cover"
          />
        ) : (
          <span className="grid h-full w-full place-items-center bg-[var(--panel)] text-[var(--dim-2)]">
            <ImageIcon size={variant === "list" ? 20 : 30} />
            {status === "manual" && (
              <span
                className={`absolute inset-x-0 bottom-0 bg-black/45 py-0.5 text-center text-white ${
                  variant === "list" ? "text-[10px] leading-3" : "text-xs"
                }`}
              >
                点击加载
              </span>
            )}
            {status === "loading" && (
              <span className="sr-only">正在加载缩略图…</span>
            )}
          </span>
        )}
      </button>
      {status === "error" && (
        <button
          type="button"
          aria-label={`重试加载缩略图 ${file.name}`}
          title={error ?? "缩略图加载失败"}
          onClick={(event) => {
            event.stopPropagation();
            startLoad(true);
          }}
          className="absolute bottom-0 right-0 z-10 flex items-center gap-0.5 rounded-tl-lg bg-white/92 px-1.5 py-1 text-[11px] font-medium text-[var(--text-2)] shadow-sm"
        >
          <RefreshIcon size={12} />
          重试
        </button>
      )}
    </div>
  );
}

type ViewerState = {
  files: FileItem[];
  index: number;
  status: "loading" | "ready" | "error";
  url: string | null;
  error: string | null;
  progress: string | null;
  dimensions: { width: number; height: number } | null;
};

function PhotoViewer({
  viewer,
  downloading,
  folderPathOf,
  onClose,
  onNavigate,
  onDownload,
  onRetry,
}: {
  viewer: ViewerState;
  downloading: boolean;
  folderPathOf: (file: FileItem) => string;
  onClose: () => void;
  onNavigate: (direction: 1 | -1) => void;
  onDownload: (file: FileItem) => void;
  onRetry: () => void;
}) {
  const file = viewer.files[viewer.index] ?? viewer.files[0];
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [decodeError, setDecodeError] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  // Immersive chrome: top/bottom bars and arrows fade after idle;
  // any tap, pointer move, key or keyboard focus brings them back.
  const [chromeIdle, setChromeIdle] = useState(false);
  const idleTimerRef = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{
    startX: number;
    startY: number;
    startOffset: { x: number; y: number };
    startDistance: number;
    startScale: number;
    moved: boolean;
  } | null>(null);
  const lastTapRef = useRef(0);
  const callbacksRef = useRef({ onClose, onNavigate });
  callbacksRef.current = { onClose, onNavigate };

  const wakeChrome = () => {
    setChromeIdle(false);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => setChromeIdle(true), 2600);
  };
  const wakeRef = useRef(wakeChrome);
  wakeRef.current = wakeChrome;

  useEffect(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
    setDecodeError(null);
    setNaturalSize(null);
    pointersRef.current.clear();
    gestureRef.current = null;
    wakeRef.current();
  }, [file?.id]);

  useEffect(() => {
    wakeRef.current();
    closeRef.current?.focus();
    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      wakeRef.current();
      if (event.key === "Escape") callbacksRef.current.onClose();
      else if (event.key === "ArrowRight") callbacksRef.current.onNavigate(1);
      else if (event.key === "ArrowLeft") callbacksRef.current.onNavigate(-1);
      else if (event.key === "+" || event.key === "=")
        setScale((value) => Math.min(5, value * 1.25));
      else if (event.key === "-")
        setScale((value) => {
          const next = Math.max(1, value / 1.25);
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      else if (event.key === "0") {
        setScale(1);
        setOffset({ x: 0, y: 0 });
      } else if (event.key === "Tab") {
        // Keep keyboard focus inside the viewer while it is open.
        const root = rootRef.current;
        if (!root) return;
        const focusables = Array.from(
          root.querySelectorAll<HTMLButtonElement>("button:not([disabled])"),
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!file) return null;
  const hasPrevious = viewer.index > 0;
  const hasNext = viewer.index < viewer.files.length - 1;
  const shownSize = naturalSize ?? viewer.dimensions;

  const clampScale = (value: number) => Math.min(5, Math.max(1, value));

  const toggleZoom = () => {
    if (scale > 1) {
      setScale(1);
      setOffset({ x: 0, y: 0 });
    } else {
      setScale(2.5);
    }
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    wakeChrome();
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pointersRef.current.values()];
    if (points.length === 2) {
      const [first, second] = points;
      if (first && second) {
        gestureRef.current = {
          startX: (first.x + second.x) / 2,
          startY: (first.y + second.y) / 2,
          startOffset: offset,
          startDistance: Math.hypot(first.x - second.x, first.y - second.y),
          startScale: scale,
          moved: true,
        };
      }
    } else {
      gestureRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        startOffset: offset,
        startDistance: 0,
        startScale: scale,
        moved: false,
      };
    }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse") wakeChrome();
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = gestureRef.current;
    if (!gesture) return;
    const points = [...pointersRef.current.values()];
    if (points.length === 2 && gesture.startDistance > 0) {
      const [first, second] = points;
      if (!first || !second) return;
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      const nextScale = clampScale(
        gesture.startScale * (distance / gesture.startDistance),
      );
      setScale(nextScale);
      if (nextScale === 1) setOffset({ x: 0, y: 0 });
      return;
    }
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) gesture.moved = true;
    if (scale > 1) {
      setOffset({ x: gesture.startOffset.x + dx, y: gesture.startOffset.y + dy });
    }
  };

  const endPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = gestureRef.current;
    const wasSingle = pointersRef.current.size === 1;
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size > 0) return;
    gestureRef.current = null;
    if (!gesture || !wasSingle) return;
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    // Swipe to prev/next only at fit scale; when zoomed, drag pans.
    if (scale === 1 && Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0 && hasNext) onNavigate(1);
      else if (dx > 0 && hasPrevious) onNavigate(-1);
      return;
    }
    // Double-tap toggles zoom (mouse double-click handled below).
    if (!gesture.moved && event.pointerType !== "mouse") {
      const now = Date.now();
      if (now - lastTapRef.current < 320) {
        lastTapRef.current = 0;
        toggleZoom();
      } else {
        lastTapRef.current = now;
      }
    }
  };

  const onWheel = (event: ReactWheelEvent<HTMLDivElement>) => {
    wakeChrome();
    const nextScale = clampScale(scale * Math.exp(-event.deltaY * 0.0016));
    setScale(nextScale);
    if (nextScale === 1) setOffset({ x: 0, y: 0 });
  };

  const chromeClass = "yd-viewer-chrome";
  const idle = chromeIdle && !infoOpen;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={`查看大图 ${file.name}`}
      className="fixed inset-0 z-50 flex flex-col bg-[#0b0d11] text-white"
      onFocusCapture={wakeChrome}
    >
      <div
        data-idle={idle}
        className={`${chromeClass} flex items-center gap-2 px-3 pb-2 pt-safe sm:px-4`}
      >
        <div className="min-w-0 flex-1 pt-2">
          <p className="truncate text-sm font-medium" title={file.name}>
            <span aria-live="polite">
              {viewer.index + 1} / {viewer.files.length}
            </span>
            <span className="text-white/60"> · {file.name}</span>
          </p>
        </div>
        <button
          type="button"
          aria-label="照片信息"
          aria-pressed={infoOpen}
          onClick={() => setInfoOpen((open) => !open)}
          className={`mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-white/20 ${
            infoOpen ? "bg-white/24" : "bg-white/12"
          }`}
        >
          <InfoIcon />
        </button>
        <button
          type="button"
          onClick={() => onDownload(file)}
          disabled={downloading}
          className="mt-2 flex h-11 shrink-0 items-center gap-1.5 rounded-lg bg-white/12 px-3 text-sm font-medium hover:bg-white/20 disabled:opacity-50"
        >
          <DownloadIcon size={18} />
          下载原件
        </button>
        <button
          ref={closeRef}
          type="button"
          aria-label="关闭大图"
          onClick={onClose}
          className="mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-white/12 hover:bg-white/20"
        >
          <XIcon />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onWheel={onWheel}
        onDoubleClick={toggleZoom}
        onClick={wakeChrome}
      >
        {viewer.status === "loading" ? (
          <div className="px-6 text-center">
            <p className="animate-pulse text-white/85">正在读取原件…</p>
            {viewer.progress && (
              <p className="mt-1 text-sm text-white/60">{viewer.progress}</p>
            )}
          </div>
        ) : viewer.status === "error" || decodeError ? (
          <div className="max-w-md px-6 text-center">
            <p className="font-medium">大图打开失败</p>
            <p className="mt-1 text-sm leading-6 text-white/70">
              {decodeError ?? viewer.error}
            </p>
            <div className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                onClick={onRetry}
                className="h-11 rounded-lg bg-white/14 px-4 font-medium hover:bg-white/22"
              >
                重试
              </button>
              <button
                type="button"
                onClick={() => onDownload(file)}
                disabled={downloading}
                className="h-11 rounded-lg bg-white px-4 font-medium text-black hover:bg-white/85 disabled:opacity-50"
              >
                下载原件
              </button>
            </div>
          </div>
        ) : viewer.url ? (
          <img
            src={viewer.url}
            alt={file.name}
            draggable={false}
            onLoad={(event) => {
              const image = event.currentTarget;
              setNaturalSize({
                width: image.naturalWidth,
                height: image.naturalHeight,
              });
            }}
            onError={() =>
              setDecodeError(
                "[图片解码 · DECODE_UNSUPPORTED] 当前浏览器无法解码这张图片（HEIC/AVIF 等格式取决于客户端支持），可下载原件查看。",
              )
            }
            className={`max-h-full max-w-full object-contain ${
              scale > 1 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in"
            }`}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
            }}
          />
        ) : null}

        {hasPrevious && (
          <button
            type="button"
            aria-label="上一张"
            data-idle={idle}
            onClick={(event) => {
              event.stopPropagation();
              onNavigate(-1);
            }}
            onPointerDown={(event) => event.stopPropagation()}
            className={`${chromeClass} absolute left-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/12 hover:bg-white/22 sm:left-4`}
          >
            <span className="rotate-180">
              <ChevronRightIcon size={20} />
            </span>
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            aria-label="下一张"
            data-idle={idle}
            onClick={(event) => {
              event.stopPropagation();
              onNavigate(1);
            }}
            onPointerDown={(event) => event.stopPropagation()}
            className={`${chromeClass} absolute right-2 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/12 hover:bg-white/22 sm:right-4`}
          >
            <ChevronRightIcon size={20} />
          </button>
        )}

        {infoOpen && (
          <div
            role="note"
            aria-label="照片信息"
            className="absolute bottom-3 left-3 max-w-[min(92vw,360px)] rounded-xl bg-black/72 px-4 py-3 text-sm leading-6 backdrop-blur"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <p className="break-all font-medium">{file.name}</p>
            <dl className="mt-1 grid grid-cols-[72px_minmax(0,1fr)] gap-x-2 text-[13px] text-white/80">
              <dt className="text-white/55">大小</dt>
              <dd>{formatSize(file.size)}</dd>
              {shownSize && (
                <>
                  <dt className="text-white/55">尺寸</dt>
                  <dd>
                    {shownSize.width}×{shownSize.height}
                  </dd>
                </>
              )}
              <dt className="text-white/55">上传日期</dt>
              <dd>{formatTime(file.createdAt)}</dd>
              <dt className="text-white/55">所在目录</dt>
              <dd className="break-all">{folderPathOf(file)}</dd>
              <dt className="text-white/55">原件</dt>
              <dd>
                {file.storageKind === "chunked"
                  ? `分片原件 · ${file.chunkCount ?? "?"} 片，逐片校验后合并显示`
                  : "单对象原件，校验后显示"}
              </dd>
            </dl>
          </div>
        )}
      </div>

      <div
        data-idle={idle}
        className={`${chromeClass} flex items-center justify-center gap-2 px-3 pb-safe pt-1 sm:px-4`}
      >
        <div className="mb-2 flex items-center gap-1 rounded-full bg-white/10 px-1.5 py-1">
          <button
            type="button"
            aria-label="缩小"
            onClick={() => {
              const next = clampScale(scale / 1.25);
              setScale(next);
              if (next === 1) setOffset({ x: 0, y: 0 });
            }}
            className="grid h-11 w-11 place-items-center rounded-full text-lg hover:bg-white/16"
          >
            −
          </button>
          <span className="min-w-12 text-center text-sm tabular-nums">
            {Math.round(scale * 100)}%
          </span>
          <button
            type="button"
            aria-label="放大"
            onClick={() => setScale(clampScale(scale * 1.25))}
            className="grid h-11 w-11 place-items-center rounded-full text-lg hover:bg-white/16"
          >
            +
          </button>
          <button
            type="button"
            onClick={() => {
              setScale(1);
              setOffset({ x: 0, y: 0 });
            }}
            className="h-11 rounded-full px-3 text-sm hover:bg-white/16"
          >
            适应屏幕
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- appearance picker (reusable) ---------- */

// Local schematic preview of a template: navigation, primary
// button, a file row and photo tiles drawn with plain blocks —
// no external resources, no real or demo photos.
function TemplatePreviewCard({
  meta,
  selected,
  onSelect,
}: {
  meta: (typeof TEMPLATES)[number];
  selected: boolean;
  onSelect: () => void;
}) {
  const c = meta.swatch;
  const tileRadius =
    meta.id === "mist" ? 6 : meta.id === "gallery" ? 1 : meta.id === "pro" ? 2 : 4;
  const photoBlocks = ["#7d9b76", "#a8b8c4", "#c4a484", "#8aa5b8", "#b5c49a", "#d3b48f"];
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`模板 ${meta.name}`}
      onClick={onSelect}
      className={`flex flex-col items-stretch gap-2 rounded-xl border p-2.5 text-left ${
        selected
          ? "border-[var(--accent)] bg-[var(--accent-soft)]"
          : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--hover)]"
      }`}
    >
      <span
        aria-hidden="true"
        className="block overflow-hidden rounded-lg border"
        style={{ background: c.bg, borderColor: c.line }}
      >
        <span className="flex items-center gap-1.5 px-2 pt-2">
          <span
            className="block h-2 w-10 rounded-full"
            style={{ background: c.fg, opacity: 0.75 }}
          />
          <span className="flex-1" />
          <span
            className="block h-3.5 w-9"
            style={{
              background: c.accent,
              borderRadius: meta.id === "mist" ? 999 : 4,
            }}
          />
        </span>
        <span
          className="mx-2 mt-2 flex items-center gap-1 px-1 py-1"
          style={{
            background:
              meta.id === "mist" || meta.id === "pro" ? c.panel : "transparent",
            borderRadius: meta.id === "mist" ? 999 : 4,
            borderBottom:
              meta.id === "gallery" || meta.id === "sky"
                ? `1px solid ${c.line}`
                : undefined,
          }}
        >
          {[0, 1, 2].map((i) => (
            <span
              key={i}
              className="block h-2"
              style={{
                width: i === 1 ? 22 : 16,
                background: i === 1 ? c.accent : c.dim,
                opacity: i === 1 ? 1 : 0.55,
                borderRadius:
                  meta.id === "gallery" ? 0 : 999,
                boxShadow:
                  meta.id === "gallery" && i === 1
                    ? `0 3px 0 ${c.accent}`
                    : undefined,
              }}
            />
          ))}
        </span>
        <span className="grid grid-cols-3 gap-1 px-2 pb-1 pt-2">
          {photoBlocks.slice(0, 3).map((color) => (
            <span
              key={color}
              className="block aspect-square"
              style={{ background: color, borderRadius: tileRadius }}
            />
          ))}
        </span>
        <span className="flex items-center gap-1.5 px-2 pb-2 pt-1">
          <span
            className="block h-3 w-3 shrink-0"
            style={{ background: c.panel, border: `1px solid ${c.line}`, borderRadius: 3 }}
          />
          <span
            className="block h-2 flex-1 rounded-full"
            style={{ background: c.dim, opacity: 0.5 }}
          />
          <span
            className="block h-2 w-8 rounded-full"
            style={{ background: c.dim, opacity: 0.35 }}
          />
        </span>
      </span>
      <span className="flex items-baseline gap-2 px-0.5">
        <span
          className={`text-sm font-medium ${
            selected ? "text-[var(--accent)]" : "text-[var(--text)]"
          }`}
        >
          {meta.name}
        </span>
        <span className="text-[11px] leading-4 text-[var(--dim)]">{meta.desc}</span>
        {selected && (
          <span className="ml-auto text-[var(--accent)]">
            <CheckIcon size={15} />
          </span>
        )}
      </span>
    </button>
  );
}

function AppearancePicker({
  value,
  onChange,
}: {
  value: Appearance;
  onChange: (next: Appearance) => void;
}) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="界面模板">
        {TEMPLATES.map((meta) => (
          <TemplatePreviewCard
            key={meta.id}
            meta={meta}
            selected={value.template === meta.id}
            onSelect={() => onChange({ ...value, template: meta.id })}
          />
        ))}
      </div>
      <h3 className="mt-5 text-sm font-medium">显示模式</h3>
      <div className="yd-seg mt-2 flex w-full" role="group" aria-label="显示模式">
        {MODE_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value.mode === option.id}
            onClick={() => onChange({ ...value, mode: option.id })}
            className="flex-1 justify-center"
          >
            {option.id === "light" ? (
              <SunIcon size={15} />
            ) : option.id === "dark" ? (
              <MoonIcon size={15} />
            ) : (
              <AutoModeIcon size={15} />
            )}
            {option.label}
          </button>
        ))}
      </div>
      <h3 className="mt-5 text-sm font-medium">照片布局</h3>
      <div className="yd-seg mt-2 flex w-full" role="group" aria-label="照片布局">
        {ALBUM_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value.album === option.id}
            onClick={() => onChange({ ...value, album: option.id })}
            className="flex-1 justify-center"
          >
            {option.id === "large" ? <BigGridIcon /> : <SmallGridIcon />}
            {option.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs leading-5 text-[var(--dim)]">
        大图为方形网格（桌面一行五张），小图为等高相册（保留横竖比例）。模板、模式与照片布局互不影响，切换不中断上传、下载与已选照片。
      </p>
    </div>
  );
}

/* ---------- app ---------- */

export function App() {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ["files"],
    queryFn: () => api.listFiles({}),
  });

  const [view, setView] = useState<View>("all");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("modified");
  const [sortDir, setSortDir] = useState<1 | -1>(-1);
  const [layout, setLayout] = useState<"list" | "grid">(() => {
    try {
      return window.localStorage.getItem(localKey("layout")) === "grid"
        ? "grid"
        : "list";
    } catch {
      return "list";
    }
  });
  const changeLayout = (next: "list" | "grid") => {
    setLayout(next);
    try {
      window.localStorage.setItem(localKey("layout"), next);
    } catch {
      // Preference persistence is best-effort.
    }
  };

  /* ----- appearance: template / mode / album size (v9) ----- */
  // Instant paint from the local cache, then the Space-saved
  // preference (owner-only settings) wins when it arrives. With no
  // saved choice anywhere, DEPLOYMENT_DEFAULTS apply.
  const [appearance, setAppearance] = useState<Appearance>(() => {
    try {
      const cached = parseAppearance(
        JSON.parse(window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "null"),
      );
      return cached ?? DEPLOYMENT_DEFAULTS;
    } catch {
      return DEPLOYMENT_DEFAULTS;
    }
  });
  const appearanceRef = useRef(appearance);
  appearanceRef.current = appearance;
  // null = not loaded yet; true = a saved choice exists in the
  // Space; false = none saved (first-run picker may apply).
  const [appearanceSaved, setAppearanceSaved] = useState<boolean | null>(null);
  const [systemDark, setSystemDark] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  useEffect(() => {
    const query = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent) => setSystemDark(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);
  // Only 跟随系统 reacts to the system setting.
  const darkMode = resolveDark(appearance.mode, systemDark);

  const cacheAppearance = (next: Appearance): boolean => {
    try {
      window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  };

  // Apply + remember a choice. The page never reloads and transfers
  // are untouched; a storage failure is surfaced, not swallowed.
  const persistAppearance = (next: Appearance) => {
    setAppearance(next);
    const cached = cacheAppearance(next);
    void api
      .saveAppearance(next)
      .then((result) => {
        if (result.ok) {
          setAppearanceSaved(true);
          if (!cached) {
            showNotice("warn", "外观已保存到云盘，但本机缓存写入失败，下次打开可能先闪现默认外观。");
          }
        } else {
          showNotice("warn", "外观已在本机应用，但保存到云盘失败，换设备可能不保留。");
        }
      })
      .catch(() => {
        showNotice("warn", "外观已在本机应用，但保存到云盘失败，换设备可能不保留。");
      });
  };
  const persistAppearanceRef = useRef(persistAppearance);
  persistAppearanceRef.current = persistAppearance;

  useEffect(() => {
    let cancelled = false;
    void api
      .getAppearance({})
      .then((result) => {
        if (cancelled) return;
        if (result.ok && result.appearance) {
          const saved = parseAppearance(result.appearance);
          if (saved) {
            setAppearance(saved);
            cacheAppearance(saved);
          }
          setAppearanceSaved(true);
        } else if (result.ok) {
          setAppearanceSaved(false);
          // A choice made on this device before server storage
          // existed is migrated up, never silently dropped.
          try {
            const local = parseAppearance(
              JSON.parse(
                window.localStorage.getItem(APPEARANCE_STORAGE_KEY) ?? "null",
              ),
            );
            if (local) persistAppearanceRef.current(local);
          } catch {
            // No local choice; deployment defaults stand.
          }
        } else {
          // Non-owner or read failure: defaults/local cache stand,
          // and no first-run picker is forced.
          setAppearanceSaved(true);
        }
      })
      .catch(() => {
        if (!cancelled) setAppearanceSaved(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [modeMenuOpen, setModeMenuOpen] = useState(false);

  /* ----- on-device thumbnail cache (opt-in, default off) ----- */
  const [thumbCacheEnabled, setThumbCacheEnabled] = useState(() => {
    try {
      return window.localStorage.getItem(THUMB_CACHE_ENABLED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const thumbCacheEnabledRef = useRef(thumbCacheEnabled);
  // True once the owner flips the switch this session; until then
  // the Space-saved value from listFiles wins over localStorage,
  // which this client does not retain across closing the Space
  // (the switch used to turn itself back off on reopen).
  const thumbCacheUserSetRef = useRef(false);
  const thumbCacheMigratedRef = useRef(false);
  const [cacheUsage, setCacheUsage] = useState<{
    bytes: number;
    count: number;
    available: boolean;
  } | null>(null);
  const refreshCacheUsage = () => {
    void thumbCacheUsage().then(setCacheUsage);
  };
  // Session diagnostics (counts only, nothing sensitive).
  const diagRef = useRef({
    memoryHits: 0,
    persistentHits: 0,
    reusedFromPrevious: 0,
    adoptedFromOtherScope: 0,
    missNotFound: 0,
    missKeyMismatch: 0,
    missContentChanged: 0,
    missDbUnavailable: 0,
    missNotInitialized: 0,
    missReadError: 0,
    missCorrupt: 0,
    missCleared: 0,
    writes: 0,
    clearedEvents: 0,
    thumbNetwork: 0,
    thumbUrlRequests: 0,
    thumbUrlItems: 0,
    prefetched: 0,
    originalRequests: 0,
    firstPhotosMs: null as number | null,
    // Sprite-sheet (v12) live diagnostics, display path only;
    // build/compare runs report separately and do not pollute
    // these counters.
    spriteManifestRequests: 0,
    spriteNetwork: 0,
    spriteBytes: 0,
    spriteDecodeMs: null as number | null,
    spriteHits: 0,
    spriteFallbacks: 0,
    thumbBytes: 0,
    firstTileMs: null as number | null,
    // Batch ready = every batch thumbnail loaded/cropped into the
    // session memory cache; first-screen displayed = every tile
    // that was in the viewport on entering 照片 actually fired its
    // <img> onLoad. They are different measurements, labeled so.
    batchReadyMs: null as number | null,
    firstScreenMs: null as number | null,
    firstScreenCount: 0,
    spriteCacheControl: null as string | null,
    spriteEtagPresent: null as boolean | null,
    // Follow-on preload (v13): mode is "full" (small album fully
    // warmed), "batch" (scroll-window), "save-data" (save-data /
    // slow network / low memory window) or null before 照片 opens.
    preloadMode: null as string | null,
    preloadTotal: 0,
    preloadReady: 0,
    preloadCompleteMs: null as number | null,
    // Distinct tiles entering the viewport after scrolling began
    // (first-screen tiles excluded) and how many were already in
    // the session memory cache at that moment.
    scrollVisibleTiles: 0,
    scrollCacheHits: 0,
    // Actual repeat network fetches of the same thumbnail/atlas
    // this session, and concurrent duplicate calls merged into
    // one in-flight job instead of a second request.
    duplicateNetwork: 0,
    mergedRequests: 0,
    // Filled in by makeDiagSnapshot at display time.
    cacheEntries: 0,
    cacheBytes: 0,
    spriteBitmapBytes: 0,
    // Atlas coverage (v14), filled by makeDiagSnapshot.
    spriteSheetCount: 0,
    spriteCovered: 0,
    spriteAutoBuilt: 0,
  });
  /* ----- cloud thumbnail sprite sheets (v12 batches, v14 whole album) ----- */
  type SpriteAtlasOk = Extract<
    ApiResponse<typeof api, "getSpriteAtlas">,
    { ok: true }
  >;
  type SpriteSheetInfo = NonNullable<SpriteAtlasOk["sheet"]>;
  const [spriteInfo, setSpriteInfo] = useState<SpriteAtlasOk | null>(null);
  const [spriteInfoUnavailable, setSpriteInfoUnavailable] = useState(false);
  const [spriteBusy, setSpriteBusy] = useState<string | null>(null);
  const [spriteBuildReport, setSpriteBuildReport] = useState<string | null>(
    null,
  );
  const [spriteCompareReport, setSpriteCompareReport] = useState<
    string[] | null
  >(null);
  // Manifest over every active batch: sheets in slot order
  // (sheet = slot 0 for first-screen timing/compare), itemsById
  // maps each covered photo to its batch + coordinates.
  const spriteManifestRef = useRef<{
    sheets: SpriteSheetInfo[];
    sheet: SpriteSheetInfo | null;
    itemsById: Map<
      string,
      { sheet: SpriteSheetInfo; item: SpriteSheetInfo["items"][number] }
    >;
  } | null>(null);
  const spriteManifestPromiseRef = useRef<Promise<void> | null>(null);
  const spriteManifestAttemptedRef = useRef(false);
  type SpriteBitmapEntry = {
    sheetId: string;
    version: number;
    bitmap: CanvasImageSource;
    width: number;
    height: number;
    close: () => void;
  };
  const spriteBitmapsRef = useRef(new Map<string, SpriteBitmapEntry>());
  const spriteBitmapPromisesRef = useRef(
    new Map<string, Promise<CanvasImageSource>>(),
  );
  // Sheet versions that failed this session (per batch, so one
  // bad atlas never disables the others).
  const spriteFailedRef = useRef(new Set<string>());
  const spriteExtractTokensRef = useRef(new Map<string, number>());
  const spriteKeyOf = (sheet: SpriteSheetInfo) =>
    `${sheet.id}:${sheet.version}`;
  const photosEnteredAtRef = useRef<number | null>(null);
  const readyThumbIdsRef = useRef(new Set<string>());
  const displayedThumbIdsRef = useRef(new Set<string>());
  const firstScreenIdsRef = useRef<string[] | null>(null);
  const batchIdsRef = useRef<string[]>([]);
  // Clear one batch's decoded bitmap (by sheet key), or every
  // batch when no key is given (forbidden / delete / rebuild).
  const clearSpriteBitmap = (sheetKey?: string) => {
    if (sheetKey) {
      spriteExtractTokensRef.current.set(
        sheetKey,
        (spriteExtractTokensRef.current.get(sheetKey) ?? 0) + 1,
      );
      spriteBitmapsRef.current.get(sheetKey)?.close();
      spriteBitmapsRef.current.delete(sheetKey);
      spriteBitmapPromisesRef.current.delete(sheetKey);
      return;
    }
    for (const [key, entry] of spriteBitmapsRef.current) {
      spriteExtractTokensRef.current.set(
        key,
        (spriteExtractTokensRef.current.get(key) ?? 0) + 1,
      );
      entry.close();
    }
    spriteBitmapsRef.current.clear();
    spriteBitmapPromisesRef.current.clear();
  };
  /* ----- follow-on preload scheduler state (v13) ----- */
  // Eligible preload targets in album order (stored thumbnail or
  // atlas member only — preload never reads originals).
  const preloadEligibleRef = useRef<FileItem[]>([]);
  const preloadInFlightRef = useRef(new Set<string>());
  const preloadFailedRef = useRef(new Set<string>());
  const preloadIdleGrantedUntilRef = useRef(0);
  const preloadIdleRequestedRef = useRef(false);
  // Scroll direction/velocity and the visible tile index range,
  // used to aim preload at where the owner is heading.
  const scrollStateRef = useRef({
    lastY: 0,
    lastAt: 0,
    direction: 1 as 1 | -1,
    velocity: 0, // px per ms, smoothed
    hasScrolled: false,
    firstVisible: 0,
    lastVisible: -1,
  });
  const scrollCountedIdsRef = useRef(new Set<string>());
  const networkFetchedKeysRef = useRef(new Set<string>());
  const categoryFilesRef = useRef<FileItem[]>([]);
  const categoryPagingRef = useRef<{
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => Promise<unknown>;
  } | null>(null);
  const viewRef = useRef<View>("all");
  const transferActiveRef = useRef(false);
  const viewerOpenRef = useRef(false);
  // Startup snapshot of leftover on-device cache state, captured
  // before any thumbnail network request or cache write this open.
  const [startupSnapshot, setStartupSnapshot] =
    useState<ThumbStartupSnapshot | null>(null);
  const [markerNotice, setMarkerNotice] = useState<string | null>(null);
  // Identity gate: thumbnail network loads wait until the backend
  // owner check (listFiles) has confirmed scope + switch state and
  // the startup snapshot is taken, so a fast category response can
  // no longer race ahead and skip the on-device cache entirely.
  const cacheGateRef = useRef<{
    promise: Promise<void>;
    resolve: () => void;
  } | null>(null);
  if (cacheGateRef.current === null) {
    let resolveGate: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
      resolveGate = resolve;
    });
    cacheGateRef.current = { promise, resolve: resolveGate };
  }
  const cacheGateResolvedRef = useRef(false);
  useEffect(() => {
    void ensureThumbCacheStartupSnapshot().then((snap) => {
      setStartupSnapshot({ ...snap });
      refreshCacheUsage();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const mountTimeRef = useRef(
    typeof performance !== "undefined" ? performance.now() : 0,
  );
  const [diagSnapshot, setDiagSnapshot] = useState({ ...diagRef.current });
  // Diagnostics snapshot with live cache occupancy: ready count
  // is recomputed from the session cache itself, so it stays
  // truthful after eviction, trash or category switches.
  function makeDiagSnapshot() {
    const eligible = preloadEligibleRef.current;
    const ready = eligible.filter((file) =>
      thumbnailCache.peek(thumbnailCacheKey(file)),
    ).length;
    let bitmapBytes = 0;
    for (const entry of spriteBitmapsRef.current.values()) {
      bitmapBytes += entry.width * entry.height * 4;
    }
    const manifest = spriteManifestRef.current;
    return {
      ...diagRef.current,
      preloadTotal: eligible.length || diagRef.current.preloadTotal,
      preloadReady: ready,
      cacheEntries: thumbnailCache.size,
      cacheBytes: thumbnailCache.bytes,
      spriteBitmapBytes: bitmapBytes,
      spriteSheetCount: manifest?.sheets.length ?? 0,
      spriteCovered: manifest?.itemsById.size ?? 0,
    };
  }
  const [cacheEnableConfirm, setCacheEnableConfirm] = useState(false);
  const settingsScrollRef = useRef<HTMLDivElement>(null);
  const [firstRunDismissed, setFirstRunDismissed] = useState(false);
  const settingsSnapshotRef = useRef<Appearance | null>(null);
  const [uploadConfirmOpen, setUploadConfirmOpen] = useState(false);
  const [viewer, setViewer] = useState<ViewerState | null>(null);
  const viewerUrlRef = useRef<string | null>(null);
  const viewerLoadSeqRef = useRef(0);
  const scrollRestoreRef = useRef<number | null>(null);
  const viewerFocusRef = useRef<HTMLElement | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [transferOpen, setTransferOpen] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set());
  const [selectedFolders, setSelectedFolders] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<{ kind: "file" | "folder" | "album"; id: string } | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [renameTarget, setRenameTarget] = useState<
    { kind: "file" | "folder"; id: string; name: string } | null
  >(null);
  const [renameValue, setRenameValue] = useState("");
  const [renameConflict, setRenameConflict] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<
    { fileIds: string[]; folderId: string | null } | null
  >(null);
  const [detailsFile, setDetailsFile] = useState<FileItem | null>(null);
  const [detailsChunks, setDetailsChunks] = useState<
    { idx: number; size: number; sha256: string }[] | null
  >(null);
  const [purgeTarget, setPurgeTarget] = useState<
    | { kind: "files"; ids: string[]; label: string }
    | { kind: "folder"; id: string; label: string }
    | { kind: "emptyTrash"; label: string }
    | null
  >(null);
  const [busyAction, setBusyAction] = useState(false);
  // Album multi-select is explicit （选择 button) so tapping a photo
  // normally opens the viewer instead of selecting it.
  const [photoSelectMode, setPhotoSelectMode] = useState(false);
  // V6 photo sub-navigation: 全部照片 (default) / 我的相册 /
  // 收藏照片, plus photo sorting (upload default, EXIF capture
  // time with upload fallback, or name; either direction).
  const [photoTab, setPhotoTab] = useState<"all" | "albums" | "favorites">("all");
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [photoSortKey, setPhotoSortKey] = useState<"upload" | "captured" | "name">("upload");
  const [photoSortDir, setPhotoSortDir] = useState<1 | -1>(-1);
  const [albumNameTarget, setAlbumNameTarget] = useState<
    { kind: "create" } | { kind: "rename"; id: string; name: string } | null
  >(null);
  const [albumNameValue, setAlbumNameValue] = useState("");
  const [albumDeleteTarget, setAlbumDeleteTarget] = useState<
    { id: string; name: string; photoCount: number } | null
  >(null);
  const [addToAlbumOpen, setAddToAlbumOpen] = useState(false);
  // Photos selected when "加入相册 → 新建相册" was chosen; added
  // automatically once the new album exists.
  const pendingAlbumAddRef = useRef<string[]>([]);
  const [storageOpen, setStorageOpen] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const [duplicatesOpen, setDuplicatesOpen] = useState(false);
  const [duplicateTrashSelection, setDuplicateTrashSelection] = useState<Set<string>>(new Set());
  const [duplicateTrashConfirm, setDuplicateTrashConfirm] = useState(false);
  // Real aspect ratios reported by loaded thumbnails (stored
  // thumbnail dimensions seed the layout before that).
  const [aspectRatios, setAspectRatios] = useState<Record<string, number>>({});
  const reportAspect = (fileId: string, ratio: number) => {
    setAspectRatios((prev) =>
      prev[fileId] !== undefined && Math.abs(prev[fileId] - ratio) < 0.001
        ? prev
        : { ...prev, [fileId]: ratio },
    );
  };
  const albumRef = useRef<HTMLDivElement>(null);
  const [albumWidth, setAlbumWidth] = useState(() =>
    typeof window !== "undefined"
      ? Math.min(window.innerWidth - 24, 1120)
      : 960,
  );
  // Scroll position per category, restored when returning (notably
  // back to 文件 with its folder intact).
  const scrollPositionsRef = useRef<Partial<Record<View, number>>>({});
  const pendingScrollRestoreRef = useRef<View | null>(null);
  const categorySentinelRef = useRef<HTMLDivElement>(null);

  // 照片/文档 are filtered + paginated on the server over the whole
  // index; search is scoped to the current category.
  const inAlbumList =
    view === "photos" && photoTab === "albums" && selectedAlbumId === null;
  const category: "photo" | "document" | null =
    view === "photos"
      ? inAlbumList
        ? null
        : "photo"
      : view === "documents"
        ? "document"
        : null;
  const categoryQuery = useInfiniteQuery({
    queryKey: [
      "category",
      category,
      search.trim(),
      category === "document" ? sortKey : photoSortKey,
      category === "document" ? sortDir : photoSortDir,
      view === "photos" ? photoTab : "",
      view === "photos" ? selectedAlbumId : null,
    ],
    enabled: category !== null,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      if (!category) throw new Error("no category");
      return api.listCategoryFiles({
        category,
        search: search.trim(),
        offset: pageParam,
        limit: 120,
        sortKey: category === "document" ? sortKey : "modified",
        sortDir: category === "document" ? sortDir : photoSortDir,
        favoritesOnly: view === "photos" && photoTab === "favorites",
        albumId:
          view === "photos" && photoTab === "albums" ? selectedAlbumId : null,
        photoSort: photoSortKey,
      });
    },
    getNextPageParam: (lastPage) =>
      lastPage.ok && lastPage.hasMore
        ? lastPage.offset + lastPage.files.length
        : undefined,
  });
  const categoryFiles = useMemo<FileItem[]>(() => {
    if (!categoryQuery.data) return [];
    const seen = new Set<string>();
    const files: FileItem[] = [];
    for (const page of categoryQuery.data.pages) {
      if (!page.ok) continue;
      for (const file of page.files) {
        if (seen.has(file.id)) continue;
        seen.add(file.id);
        files.push(file);
      }
    }
    return files;
  }, [categoryQuery.data]);
  const categoryFirstPage = categoryQuery.data?.pages[0];
  const categoryTotal =
    categoryFirstPage?.ok ? categoryFirstPage.total : null;
  const categoryError = categoryQuery.error
    ? errorMessage(categoryQuery.error)
    : categoryFirstPage && !categoryFirstPage.ok
      ? categoryFirstPage.error
      : null;
  // 文件 page: non-photo files only, filtered + paginated on the
  // server (photos live only on the 照片 page; 最近/收藏/回收站 may
  // still include them). Search spans all folders, still non-photo.
  const filePageQuery = useInfiniteQuery({
    queryKey: [
      "filepage",
      currentFolderId,
      search.trim(),
      sortKey,
      sortDir,
    ],
    enabled: view === "all",
    initialPageParam: 0,
    queryFn: async ({ pageParam }) =>
      api.listCategoryFiles({
        category: "file",
        folderId: currentFolderId,
        search: search.trim(),
        offset: pageParam,
        limit: 120,
        sortKey,
        sortDir,
      }),
    getNextPageParam: (lastPage) =>
      lastPage.ok && lastPage.hasMore
        ? lastPage.offset + lastPage.files.length
        : undefined,
  });
  const filePageFiles = useMemo<FileItem[]>(() => {
    if (!filePageQuery.data) return [];
    const seen = new Set<string>();
    const files: FileItem[] = [];
    for (const page of filePageQuery.data.pages) {
      if (!page.ok) continue;
      for (const file of page.files) {
        if (seen.has(file.id)) continue;
        seen.add(file.id);
        files.push(file);
      }
    }
    return files;
  }, [filePageQuery.data]);
  const filePageFirst = filePageQuery.data?.pages[0];
  const filePageTotal = filePageFirst?.ok ? filePageFirst.total : null;
  const filePageError = filePageQuery.error
    ? errorMessage(filePageQuery.error)
    : filePageFirst && !filePageFirst.ok
      ? filePageFirst.error
      : null;

  const albumsQuery = useQuery({
    queryKey: ["albums"],
    enabled: view === "photos" || addToAlbumOpen,
    queryFn: () => api.listAlbums({}),
  });
  const albums = useMemo(
    () => (albumsQuery.data?.ok ? albumsQuery.data.albums : []),
    [albumsQuery.data],
  );
  const selectedAlbum =
    selectedAlbumId !== null
      ? albums.find((album) => album.id === selectedAlbumId) ?? null
      : null;
  const inAlbumListEarly =
    view === "photos" && photoTab === "albums" && selectedAlbumId === null;
  const visibleAlbums = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return albums;
    return albums.filter((album) => album.name.toLowerCase().includes(needle));
  }, [albums, search]);
  const storageQuery = useQuery({
    queryKey: ["storage-stats"],
    enabled: storageOpen,
    queryFn: () => api.getStorageStats({}),
  });
  const duplicatesQuery = useQuery({
    queryKey: ["duplicate-files"],
    enabled: duplicatesOpen,
    queryFn: () => api.findDuplicateFiles({}),
  });

  const [duplicatePrompt, setDuplicatePrompt] = useState<{ name: string } | null>(null);
  const [contentDuplicatePrompt, setContentDuplicatePrompt] = useState<{
    fileName: string;
    existingName: string;
    folderPath: string;
    size: number;
    existingId: string;
    remaining: number;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [pausePoint, setPausePoint] = useState(0);
  const [acceptanceRecords, setAcceptanceRecords] = useState<AcceptanceRecord[]>([]);
  const [localSaveFallback, setLocalSaveFallback] = useState<FileItem | null>(null);
  const [cancelTaskTarget, setCancelTaskTarget] = useState<TaskItem | null>(null);
  const [cancellingTaskId, setCancellingTaskId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const resumeTaskRef = useRef<TaskItem | null>(null);
  const transferKey = useRef(0);
  const pauseRequestedRef = useRef(false);
  const cancelRequestedRef = useRef(false);
  const duplicateResolverRef = useRef<((choice: "keep_both" | "cancel") => void) | null>(null);
  const contentDuplicateResolverRef = useRef<
    ((choice: { action: "skip" | "keep" | "view"; applyAll: boolean }) => void) | null
  >(null);
  const zipCancelRef = useRef(false);
  const [zipBusy, setZipBusy] = useState(false);
  const acceptanceRecordsRef = useRef<AcceptanceRecord[]>([]);
  const activeOperationRef = useRef<{
    recordId: string;
    kind: "upload" | "download";
    armedPausePoint: number;
    serverConfirmed: number[];
    inFlightPart: number | null;
    manualPauseRequested: boolean;
  } | null>(null);

  const allFiles = useMemo(() => (list.data?.ok ? list.data.files : []), [list.data]);
  const allFolders = useMemo(() => (list.data?.ok ? list.data.folders : []), [list.data]);
  const tasks = useMemo(() => (list.data?.ok ? list.data.tasks : []), [list.data]);
  const activeFiles = useMemo(
    () => allFiles.filter((file) => file.deletedAt === null),
    [allFiles],
  );
  const activeFolders = useMemo(
    () => allFolders.filter((folder) => folder.deletedAt === null),
    [allFolders],
  );

  const effectiveMaxBytes = list.data?.ok ? list.data.effectiveMaxBytes : FORMAL_MAX_BYTES;
  const pendingBytes = list.data?.ok ? list.data.pendingBytes : 0;
  const wholePackageMaxBytes = list.data?.ok ? list.data.wholePackageMaxBytes : 8 * MIB;
  const chunkSizeBytes = list.data?.ok ? list.data.chunkSizeBytes : 4 * MIB;
  const chunkedMaxBytes = list.data?.ok ? list.data.chunkedMaxBytes : 100 * MIB;
  const supportsFileSystemSave =
    typeof window !== "undefined" && "showSaveFilePicker" in window;

  const folderById = useMemo(
    () => new Map(allFolders.map((folder) => [folder.id, folder])),
    [allFolders],
  );
  const currentFolder = currentFolderId ? folderById.get(currentFolderId) ?? null : null;

  const breadcrumb = useMemo(() => {
    const chain: FolderItem[] = [];
    let cursor = currentFolder;
    while (cursor) {
      chain.unshift(cursor);
      cursor = cursor.parentId ? folderById.get(cursor.parentId) ?? null : null;
    }
    return chain;
  }, [currentFolder, folderById]);

  function folderPath(folderId: string | null): string {
    if (!folderId) return "全部文件";
    const parts: string[] = [];
    let cursor = folderById.get(folderId) ?? null;
    while (cursor) {
      parts.unshift(cursor.name);
      cursor = cursor.parentId ? folderById.get(cursor.parentId) ?? null : null;
    }
    return parts.join(" / ") || "全部文件";
  }

  function descendantFolderIds(rootId: string): Set<string> {
    const ids = new Set([rootId]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const folder of allFolders) {
        if (folder.parentId && ids.has(folder.parentId) && !ids.has(folder.id)) {
          ids.add(folder.id);
          grew = true;
        }
      }
    }
    return ids;
  }

  function folderStats(folder: FolderItem): { count: number; bytes: number } {
    const ids = descendantFolderIds(folder.id);
    const contained = allFiles.filter(
      (file) => file.folderId !== null && ids.has(file.folderId),
    );
    return {
      count: contained.length,
      bytes: contained.reduce((sum, file) => sum + file.size, 0),
    };
  }

  const searching = search.trim().length > 0;

  const visibleFolders = useMemo(() => {
    let folders: FolderItem[];
    if (searching) {
      // Search is scoped to the current category: folders only
      // appear when searching 文件 (or 回收站）.
      const keyword = search.trim().toLowerCase();
      folders =
        view === "trash"
          ? allFolders.filter(
              (folder) =>
                folder.deletedAt !== null &&
                folder.name.toLowerCase().includes(keyword),
            )
          : view === "all"
            ? activeFolders.filter((folder) =>
                folder.name.toLowerCase().includes(keyword),
              )
            : [];
    } else if (view === "all") {
      folders = activeFolders.filter((folder) => folder.parentId === currentFolderId);
    } else if (view === "trash") {
      // Only trash roots: subfolders trashed with a parent restore
      // together with it and are not listed separately.
      folders = allFolders.filter(
        (folder) => folder.deletedAt !== null && folder.trashRootId === folder.id,
      );
    } else {
      folders = [];
    }
    const sorted = folders.slice();
    if (sortKey === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name, "zh-CN") * sortDir);
    } else if (sortKey === "modified") {
      sorted.sort(
        (a, b) =>
          (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * sortDir,
      );
    }
    return sorted;
  }, [searching, search, view, allFolders, activeFolders, currentFolderId, sortKey, sortDir]);

  const visibleFiles = useMemo(() => {
    if (view === "all") return filePageFiles;
    let files: FileItem[];
    if (searching) {
      // Scoped to the current category （照片/文档 search runs on the
      // server via listCategoryFiles and never reaches this list).
      const keyword = search.trim().toLowerCase();
      const scope =
        view === "trash"
          ? allFiles.filter((f) => f.deletedAt !== null)
          : view === "recent"
            ? activeFiles
            : view === "favorites"
              ? activeFiles.filter((f) => f.favorite)
              : [];
      files = scope.filter((file) =>
        file.name.toLowerCase().includes(keyword),
      );
    } else if (view === "recent") {
      files = activeFiles.slice();
    } else if (view === "favorites") {
      files = activeFiles.filter((file) => file.favorite);
    } else if (view === "photos" || view === "documents") {
      files = [];
    } else {
      files = allFiles.filter(
        (file) => file.deletedAt !== null && file.trashRootId === null,
      );
    }
    const sorted = files.slice();
    if (view === "recent" && !searching) {
      sorted.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
    } else if (sortKey === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name, "zh-CN") * sortDir);
    } else if (sortKey === "size") {
      sorted.sort((a, b) => (a.size - b.size) * sortDir);
    } else {
      sorted.sort(
        (a, b) =>
          (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * sortDir,
      );
    }
    return sorted;
  }, [searching, search, view, allFiles, activeFiles, sortKey, sortDir, filePageFiles]);

  const listError = list.error
    ? errorMessage(list.error)
    : list.data && !list.data.ok
      ? list.data.error
      : null;
  const forbidden =
    (list.data && !list.data.ok && list.data.forbidden) ||
    (listError?.includes("无权访问") ?? false);

  // Identity for the on-device thumbnail cache comes only from the
  // backend owner check (listFiles); without it, persistent hits
  // are never read. A scope change (account switch) prunes the
  // previous scope's entries; auth failure clears everything.
  const cacheScope = list.data?.ok ? list.data.cacheScope : null;
  const cacheScopeRef = useRef<string | null>(null);
  cacheScopeRef.current = cacheScope;
  // Latest values for the preload scheduler / scroll tracker,
  // which run outside render.
  categoryFilesRef.current = categoryFiles;
  categoryPagingRef.current = {
    hasNextPage: categoryQuery.hasNextPage,
    isFetchingNextPage: categoryQuery.isFetchingNextPage,
    fetchNextPage: () => categoryQuery.fetchNextPage(),
  };
  viewRef.current = view;
  transferActiveRef.current =
    uploading ||
    downloadingId !== null ||
    transfers.some((transfer) => transfer.status === "active");
  viewerOpenRef.current = viewer !== null;
  // Effective switch, resolved synchronously during render so the
  // first screen of thumbnails already reads/writes the on-device
  // cache after a reopen that wiped localStorage.
  const serverThumbCacheEnabled = list.data?.ok
    ? list.data.thumbCacheEnabled
    : null;
  const effectiveThumbCacheEnabled =
    !thumbCacheUserSetRef.current && serverThumbCacheEnabled !== null
      ? serverThumbCacheEnabled
      : thumbCacheEnabled;
  thumbCacheEnabledRef.current = effectiveThumbCacheEnabled;
  // Identity confirmed: record scope/switch initialization for the
  // startup diagnostics and release the thumbnail gate. Leftover
  // entries under a previous scope are deliberately NOT deleted
  // here — if the scope changed between opens, deleting them at
  // startup is exactly what would make every reopen miss; lookup
  // adopts exact file-id + content-hash matches instead, and auth
  // failure (forbidden) still clears everything below.
  useEffect(() => {
    if (list.data?.ok && cacheScope) {
      void noteThumbCacheScope(cacheScope, list.data.cacheScopeSource).then(
        () => {
          const snap = getThumbCacheStartupSnapshot();
          if (snap) setStartupSnapshot({ ...snap });
        },
      );
      noteThumbCacheEnabledInitialized(
        effectiveThumbCacheEnabled,
        Math.round(performance.now() - mountTimeRef.current),
      );
      cacheGateResolvedRef.current = true;
      cacheGateRef.current?.resolve();
    } else if (forbidden || list.error) {
      // Identity could not be confirmed: release the gate so photo
      // loads fail through the normal authenticated path instead of
      // hanging; no persistent entries are read without a scope.
      cacheGateResolvedRef.current = true;
      cacheGateRef.current?.resolve();
    }
  }, [list.data, list.error, cacheScope, forbidden, effectiveThumbCacheEnabled]);
  // Keep localStorage in sync with the Space-saved switch, and
  // migrate a pre-existing local "on" up to the Space once.
  useEffect(() => {
    if (!list.data?.ok || thumbCacheUserSetRef.current) return;
    if (serverThumbCacheEnabled !== null) {
      try {
        if (serverThumbCacheEnabled) {
          window.localStorage.setItem(THUMB_CACHE_ENABLED_KEY, "1");
        } else {
          window.localStorage.removeItem(THUMB_CACHE_ENABLED_KEY);
        }
      } catch {
        // Local copy is only a fast path; the Space value stands.
      }
    } else if (thumbCacheEnabled && !thumbCacheMigratedRef.current) {
      thumbCacheMigratedRef.current = true;
      void api.setThumbCacheEnabled({ enabled: true }).catch(() => null);
    }
  }, [list.data, serverThumbCacheEnabled, thumbCacheEnabled]);

  // Flip the switch: apply now, remember in the Space (survives
  // reopen even when local storage is cleared) and locally.
  const persistThumbCacheEnabled = (enabled: boolean) => {
    thumbCacheUserSetRef.current = true;
    setThumbCacheEnabled(enabled);
    try {
      if (enabled) {
        window.localStorage.setItem(THUMB_CACHE_ENABLED_KEY, "1");
      } else {
        window.localStorage.removeItem(THUMB_CACHE_ENABLED_KEY);
      }
    } catch {
      // Space-saved value below is the durable one.
    }
    void api
      .setThumbCacheEnabled({ enabled })
      .then((result) => {
        if (!result.ok) {
          showNotice(
            "warn",
            "缓存开关已在本机应用，但保存到云盘失败，下次打开可能恢复之前的状态。",
          );
        }
      })
      .catch(() => {
        showNotice(
          "warn",
          "缓存开关已在本机应用，但保存到云盘失败，下次打开可能恢复之前的状态。",
        );
      });
  };

  // Enabling after photos are already on screen: those thumbnails
  // are memory hits and would never be written to the on-device
  // cache, so backfill them now from the verified in-memory copies.
  const backfillThumbCacheFromMemory = async (): Promise<number> => {
    const scope = cacheScopeRef.current;
    if (!scope) return 0;
    let written = 0;
    for (const file of allFiles) {
      if (file.deletedAt !== null) continue;
      const url = thumbnailCache.peek(thumbnailCacheKey(file));
      if (!url) continue;
      try {
        const blob = await (await fetch(url)).blob();
        const head = new Uint8Array(await blob.slice(0, 64).arrayBuffer());
        if (sniffImageType(head) !== "jpeg") continue;
        const ok = await thumbCachePut(
          thumbCacheKey(scope, file.id, file.sha256),
          scope,
          blob.type === "image/jpeg"
            ? blob
            : new Blob([blob], { type: "image/jpeg" }),
        );
        if (ok) written++;
      } catch {
        // Best-effort per photo; browsing is unaffected.
      }
    }
    diagRef.current.writes += written;
    return written;
  };
  useEffect(() => {
    if (forbidden) {
      thumbnailCache.clear();
      thumbnailInFlight.clear();
      clearSpriteBitmap();
      spriteManifestRef.current = null;
      setSpriteInfo(null);
      readyThumbIdsRef.current.clear();
      displayedThumbIdsRef.current.clear();
      preloadEligibleRef.current = [];
      preloadInFlightRef.current.clear();
      preloadFailedRef.current.clear();
      scrollCountedIdsRef.current.clear();
      networkFetchedKeysRef.current.clear();
      diagRef.current.clearedEvents++;
      void thumbCacheClearAll();
    }
    // clearSpriteBitmap only touches refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forbidden]);

  // Trash / purge / content replacement evict cached thumbnails;
  // rename, move and template switches keep them (key = file id +
  // content hash, never the name).
  const knownFilesRef = useRef(new Map<string, string>());
  useEffect(() => {
    if (!list.data?.ok || !cacheScope) return;
    const current = new Map<string, string>();
    const evictKeys: string[] = [];
    const trashedIds: string[] = [];
    for (const file of list.data.files) {
      current.set(file.id, file.sha256);
      if (file.deletedAt !== null) {
        trashedIds.push(file.id);
        readyThumbIdsRef.current.delete(file.id);
        evictKeys.push(thumbCacheKey(cacheScope, file.id, file.sha256));
        thumbnailCache.delete(thumbnailCacheKey(file));
      }
    }
    // A trashed photo must not keep displaying from the decoded
    // atlas bitmap in memory; the server already invalidated the
    // sheet, and tiles fall back until the manifest refreshes.
    const manifest = spriteManifestRef.current;
    if (
      manifest &&
      trashedIds.some((id) => manifest.itemsById.has(id))
    ) {
      clearSpriteBitmap();
      spriteManifestRef.current = null;
    }
    for (const [id, sha256] of knownFilesRef.current) {
      if (!current.has(id)) {
        evictKeys.push(thumbCacheKey(cacheScope, id, sha256));
      }
    }
    knownFilesRef.current = current;
    if (evictKeys.length > 0) void thumbCacheDeleteKeys(evictKeys);
  }, [list.data, cacheScope]);

  // First photo-list timing for the diagnostics fold.
  useEffect(() => {
    if (
      view === "photos" &&
      categoryFiles.length > 0 &&
      diagRef.current.firstPhotosMs === null
    ) {
      diagRef.current.firstPhotosMs = Math.round(
        performance.now() - mountTimeRef.current,
      );
    }
  }, [view, categoryFiles.length]);

  /* ----- sprite sheet manifest / bitmap / timing (v12) ----- */

  function checkBatchReady() {
    const diag = diagRef.current;
    if (diag.batchReadyMs !== null) return;
    const enteredAt = photosEnteredAtRef.current;
    const batch = batchIdsRef.current;
    if (enteredAt === null || batch.length === 0) return;
    if (batch.every((id) => readyThumbIdsRef.current.has(id))) {
      diag.batchReadyMs = Math.round(performance.now() - enteredAt);
    }
  }

  function noteThumbReady(fileId: string) {
    readyThumbIdsRef.current.add(fileId);
    checkBatchReady();
  }

  function checkFirstScreenDisplayed() {
    const diag = diagRef.current;
    if (diag.firstScreenMs !== null) return;
    const enteredAt = photosEnteredAtRef.current;
    const firstScreen = firstScreenIdsRef.current;
    if (enteredAt === null || !firstScreen || firstScreen.length === 0) return;
    if (firstScreen.every((id) => displayedThumbIdsRef.current.has(id))) {
      diag.firstScreenMs = Math.round(performance.now() - enteredAt);
    }
  }

  function noteTileDisplayed(fileId: string) {
    noteThumbReady(fileId);
    displayedThumbIdsRef.current.add(fileId);
    const diag = diagRef.current;
    const enteredAt = photosEnteredAtRef.current;
    if (diag.firstTileMs === null && enteredAt !== null) {
      diag.firstTileMs = Math.round(performance.now() - enteredAt);
    }
    checkFirstScreenDisplayed();
  }

  // Fetch the active sheet manifest (owner-only action; the server
  // re-validates every member before issuing the private URL).
  // Concurrent callers share one request.
  function refreshSpriteManifest(): Promise<void> {
    if (spriteManifestPromiseRef.current) {
      return spriteManifestPromiseRef.current;
    }
    spriteManifestAttemptedRef.current = true;
    const promise = (async () => {
      diagRef.current.spriteManifestRequests++;
      try {
        const result = await api.getSpriteAtlas({});
        if (!result.ok) {
          spriteManifestRef.current = null;
          setSpriteInfo(null);
          setSpriteInfoUnavailable(true);
          return;
        }
        setSpriteInfoUnavailable(false);
        setSpriteInfo(result);
        const sheets = result.sheets ?? (result.sheet ? [result.sheet] : []);
        // Drop decoded bitmaps / failure marks for batches that
        // are no longer active (invalidated, replaced, deleted);
        // a new version of a batch gets a fresh chance.
        const liveKeys = new Set(sheets.map((sheet) => spriteKeyOf(sheet)));
        for (const key of [...spriteBitmapsRef.current.keys()]) {
          if (!liveKeys.has(key)) clearSpriteBitmap(key);
        }
        for (const key of [...spriteFailedRef.current]) {
          if (!liveKeys.has(key)) spriteFailedRef.current.delete(key);
        }
        if (sheets.length === 0) {
          spriteManifestRef.current = null;
          return;
        }
        const itemsById = new Map<
          string,
          { sheet: SpriteSheetInfo; item: SpriteSheetInfo["items"][number] }
        >();
        for (const sheet of sheets) {
          for (const item of sheet.items) {
            if (!itemsById.has(item.fileId)) {
              itemsById.set(item.fileId, { sheet, item });
            }
          }
        }
        spriteManifestRef.current = {
          sheets,
          sheet:
            sheets.find((sheet) => sheet.batchSlot === 0) ?? sheets[0] ?? null,
          itemsById,
        };
      } catch {
        // Manifest unavailable: tiles fall back to individual
        // thumbnails; browsing is unaffected.
        spriteManifestRef.current = null;
        setSpriteInfoUnavailable(true);
      }
    })();
    spriteManifestPromiseRef.current = promise;
    void promise.finally(() => {
      if (spriteManifestPromiseRef.current === promise) {
        spriteManifestPromiseRef.current = null;
      }
    });
    return promise;
  }

  // One private atlas fetch with size/SHA-256/format verification.
  // The issued URL lives 60s; if it expired while the owner was on
  // another page, refresh the manifest once and retry with the
  // fresh URL. Response cache headers are recorded for the
  // diagnostics (presence only) — the platform offers no private
  // HTTP-cache control, and fetches stay no-store for privacy.
  async function fetchSpriteSheetBytes(
    sheet: SpriteSheetInfo,
    allowRetry: boolean,
  ): Promise<Uint8Array> {
    diagRef.current.spriteNetwork++;
    const networkKey = `sprite:${sheet.id}:${sheet.version}`;
    if (networkFetchedKeysRef.current.has(networkKey)) {
      diagRef.current.duplicateNetwork++;
    } else {
      networkFetchedKeysRef.current.add(networkKey);
    }
    let response: Response;
    try {
      response = await fetch(sheet.url, { cache: "no-store" });
    } catch {
      throw new StageError("download", "SPRITE_FETCH_NETWORK", "图集读取失败（网络错误）。");
    }
    if (!response.ok) {
      if (allowRetry) {
        await refreshSpriteManifest();
        const fresh = spriteManifestRef.current?.sheets.find(
          (candidate) =>
            candidate.id === sheet.id && candidate.version === sheet.version,
        );
        if (fresh) {
          return fetchSpriteSheetBytes(fresh, false);
        }
      }
      throw new StageError(
        "download",
        `SPRITE_FETCH_HTTP_${response.status}`,
        `图集读取失败（HTTP ${response.status}）。`,
      );
    }
    diagRef.current.spriteCacheControl =
      response.headers.get("cache-control") ?? "（无）";
    diagRef.current.spriteEtagPresent = response.headers.has("etag");
    const bytes = new Uint8Array(await response.arrayBuffer());
    diagRef.current.spriteBytes += bytes.length;
    if (bytes.length !== sheet.size) {
      throw new StageError("download", "SPRITE_SIZE_MISMATCH", "图集字节数与记录不一致。");
    }
    const sha256 = await sha256Hex(bytes);
    if (sha256 !== sheet.sha256) {
      throw new StageError("download", "SPRITE_HASH_MISMATCH", "图集 SHA-256 与记录不一致。");
    }
    if (sniffImageType(bytes) !== sheet.format) {
      throw new StageError("download", "CONTENT_TYPE_REJECTED", "图集内容格式与记录不一致。");
    }
    return bytes;
  }

  // Decode the atlas once per sheet version and reuse the bitmap
  // for every tile; concurrent tiles share one fetch + decode.
  function ensureSpriteBitmap(
    sheet: SpriteSheetInfo,
  ): Promise<CanvasImageSource> {
    const sheetKey = spriteKeyOf(sheet);
    const current = spriteBitmapsRef.current.get(sheetKey);
    if (current) return Promise.resolve(current.bitmap);
    const pending = spriteBitmapPromisesRef.current.get(sheetKey);
    if (pending) return pending;
    const promise = (async (): Promise<CanvasImageSource> => {
      const bytes = await fetchSpriteSheetBytes(sheet, true);
      const blob = new Blob([new Uint8Array(bytes)], {
        type: sheet.format === "webp" ? "image/webp" : "image/jpeg",
      });
      const decoded = await decodeSpriteSheet(blob);
      if (decoded.width !== sheet.width || decoded.height !== sheet.height) {
        decoded.close();
        throw new StageError("download", "SPRITE_SIZE_MISMATCH", "图集像素尺寸与记录不一致。");
      }
      diagRef.current.spriteDecodeMs = decoded.decodeMs;
      spriteBitmapsRef.current.set(sheetKey, {
        sheetId: sheet.id,
        version: sheet.version,
        bitmap: decoded.bitmap,
        width: decoded.width,
        height: decoded.height,
        close: decoded.close,
      });
      scheduleSpriteExtraction(sheet, decoded.bitmap);
      return decoded.bitmap;
    })();
    spriteBitmapPromisesRef.current.set(sheetKey, promise);
    void promise
      .catch(() => null)
      .finally(() => {
        if (spriteBitmapPromisesRef.current.get(sheetKey) === promise) {
          spriteBitmapPromisesRef.current.delete(sheetKey);
        }
      });
    return promise;
  }

  // After a batch atlas is fetched, crop every tile of the batch
  // into the session memory cache in the background (yielding
  // between tiles); cacheThumbnail notifies mounted tiles so
  // they render + decode before scrolling reaches them.
  function scheduleSpriteExtraction(
    sheet: SpriteSheetInfo,
    bitmap: CanvasImageSource,
  ) {
    const sheetKey = spriteKeyOf(sheet);
    const token = (spriteExtractTokensRef.current.get(sheetKey) ?? 0) + 1;
    spriteExtractTokensRef.current.set(sheetKey, token);
    void (async () => {
      for (const item of sheet.items) {
        if (spriteExtractTokensRef.current.get(sheetKey) !== token) return;
        const key = `${item.fileId}:${item.fileSha256}`;
        if (thumbnailCache.peek(key)) {
          noteThumbReady(item.fileId);
          continue;
        }
        try {
          const blob = await extractSpriteItem(bitmap, item);
          if (spriteExtractTokensRef.current.get(sheetKey) !== token) return;
          if (!thumbnailCache.peek(key)) {
            cacheThumbnail(key, URL.createObjectURL(blob), blob.size);
          }
          noteThumbReady(item.fileId);
        } catch {
          // Per-tile fallback still applies on view.
        }
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
    })();
  }

  // Manifest loads in parallel with the file list so the first
  // photo screen can use the atlas without waiting on it later.
  useEffect(() => {
    void refreshSpriteManifest();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // First entry into 照片 starts the first-tile / batch timing;
  // the batch is the atlas membership, or the first screenful of
  // photos when no atlas exists yet (old-scheme baseline).
  useEffect(() => {
    if (view === "photos" && photosEnteredAtRef.current === null) {
      photosEnteredAtRef.current = performance.now();
      checkBatchReady();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);
  useEffect(() => {
    const sheet = spriteInfo?.sheet;
    batchIdsRef.current = sheet
      ? sheet.items.map((item) => item.fileId)
      : categoryFiles.slice(0, SPRITE_BATCH_SIZE).map((file) => file.id);
    checkBatchReady();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spriteInfo, categoryFiles]);
  // First-screen set: album tiles inside the viewport when 照片
  // first renders this session; their real <img> onLoad times
  // define 首屏全部显示耗时 (distinct from batch-ready above).
  useEffect(() => {
    if (view !== "photos" || categoryFiles.length === 0) return;
    if (firstScreenIdsRef.current !== null) return;
    const frame = window.requestAnimationFrame(() => {
      if (firstScreenIdsRef.current !== null) return;
      const tiles = Array.from(
        document.querySelectorAll<HTMLElement>("[data-photo-id]"),
      );
      const ids = tiles
        .filter((tile) => {
          const rect = tile.getBoundingClientRect();
          return rect.bottom > 0 && rect.top < window.innerHeight;
        })
        .map((tile) => tile.dataset.photoId ?? "")
        .filter((id) => id.length > 0);
      if (ids.length > 0) {
        firstScreenIdsRef.current = ids;
        diagRef.current.firstScreenCount = ids.length;
        // First-screen tiles are not scroll encounters; excluding
        // them keeps the scroll cache-hit rate about follow-on
        // photos only.
        for (const id of ids) scrollCountedIdsRef.current.add(id);
        checkFirstScreenDisplayed();
      }
    });
    return () => window.cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, categoryFiles.length]);

  /* ----- scroll tracking for preload aiming (v13) ----- */

  // Visible tile index range in album order, from the DOM.
  function refreshVisibleRange() {
    const files = categoryFilesRef.current;
    if (files.length === 0) return;
    const indexById = new Map(files.map((file, index) => [file.id, index]));
    let first = -1;
    let last = -1;
    for (const tile of Array.from(
      document.querySelectorAll<HTMLElement>("[data-photo-id]"),
    )) {
      const index = indexById.get(tile.dataset.photoId ?? "");
      if (index === undefined) continue;
      const rect = tile.getBoundingClientRect();
      if (rect.bottom > 0 && rect.top < window.innerHeight) {
        if (first < 0 || index < first) first = index;
        if (index > last) last = index;
      }
    }
    if (first >= 0) {
      scrollStateRef.current.firstVisible = first;
      scrollStateRef.current.lastVisible = last;
    }
  }

  // A tile entered the actual viewport: touch its LRU entry so
  // on-screen photos are evicted last, and count scroll cache
  // hits once per distinct follow-on photo.
  function noteTileVisible(fileId: string) {
    const file = categoryFilesRef.current.find((item) => item.id === fileId);
    const cached = file
      ? thumbnailCache.get(thumbnailCacheKey(file)) !== null
      : false;
    if (!scrollStateRef.current.hasScrolled) return;
    if (scrollCountedIdsRef.current.has(fileId)) return;
    scrollCountedIdsRef.current.add(fileId);
    diagRef.current.scrollVisibleTiles++;
    if (cached) diagRef.current.scrollCacheHits++;
  }

  useEffect(() => {
    if (view !== "photos") return;
    const state = scrollStateRef.current;
    state.lastY = window.scrollY;
    state.lastAt = performance.now();
    let frame = 0;
    const onScroll = () => {
      const now = performance.now();
      const y = window.scrollY;
      const dy = y - state.lastY;
      const dt = Math.max(1, now - state.lastAt);
      if (Math.abs(dy) > 2) {
        state.direction = dy > 0 ? 1 : -1;
        const instant = Math.abs(dy) / dt;
        state.velocity = state.velocity * 0.65 + instant * 0.35;
        if (Math.abs(y) > 40) state.hasScrolled = true;
      }
      state.lastY = y;
      state.lastAt = now;
      if (!frame) {
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          refreshVisibleRange();
        });
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const frame0 = window.requestAnimationFrame(refreshVisibleRange);
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
      window.cancelAnimationFrame(frame0);
    };
    // refreshVisibleRange reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, categoryFiles.length]);

  // Every mutation refreshes both the file index and the category
  // pages/counts, so 照片/文档 stay in sync after upload, trash and
  // restore without touching the originals or usage totals. The
  // sprite manifest refreshes too, so a sheet invalidated by the
  // mutation (trash/purge/thumbnail replacement) stops being used.
  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["files"] });
    await queryClient.invalidateQueries({ queryKey: ["category"] });
    await queryClient.invalidateQueries({ queryKey: ["filepage"] });
    await queryClient.invalidateQueries({ queryKey: ["albums"] });
    await queryClient.invalidateQueries({ queryKey: ["storage-stats"] });
    await queryClient.invalidateQueries({ queryKey: ["duplicate-files"] });
    await refreshSpriteManifest();
  };

  function showNotice(type: Notice["type"], text: string) {
    setNotice({ type, text });
  }

  // Lock background scroll while the photo viewer is open; the
  // scroll position itself is restored on close.
  useEffect(() => {
    if (!viewer) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [viewer !== null]);

  // Restore the saved scroll position after switching back to a
  // category (waits for its data so the page height is real).
  useEffect(() => {
    if (pendingScrollRestoreRef.current !== view) return;
    if (list.isPending) return;
    if (category !== null && categoryQuery.isPending) return;
    pendingScrollRestoreRef.current = null;
    const target = scrollPositionsRef.current[view] ?? 0;
    window.requestAnimationFrame(() => window.scrollTo(0, target));
  }, [view, list.isPending, category, categoryQuery.isPending, categoryFiles.length]);

  // Measure the album wall for justified rows.
  useEffect(() => {
    const element = albumRef.current;
    if (!element || view !== "photos") return;
    const measure = () => {
      const width = element.clientWidth;
      if (width > 0) setAlbumWidth(width);
    };
    measure();
    if (typeof ResizeObserver !== "function") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [view, categoryFiles.length]);

  useEffect(() => {
    if (view === "photos" && categoryFiles.length === 0) {
      setPhotoSelectMode(false);
    }
  }, [view, categoryFiles.length]);

  // Auto-load the next category page when the sentinel nears the
  // viewport (the 加载更多 button remains as an explicit control).
  useEffect(() => {
    const sentinel = categorySentinelRef.current;
    const paging =
      view === "all"
        ? {
            hasNextPage: filePageQuery.hasNextPage,
            isFetchingNextPage: filePageQuery.isFetchingNextPage,
            fetchNextPage: filePageQuery.fetchNextPage,
          }
        : {
            hasNextPage: categoryQuery.hasNextPage,
            isFetchingNextPage: categoryQuery.isFetchingNextPage,
            fetchNextPage: categoryQuery.fetchNextPage,
          };
    if (!sentinel || !paging.hasNextPage) return;
    if (typeof IntersectionObserver !== "function") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (
          entries.some((entry) => entry.isIntersecting) &&
          !paging.isFetchingNextPage
        ) {
          void paging.fetchNextPage();
        }
      },
      // Photos page ahead ~1500px so the next list page is ready
      // before scrolling reaches it; other categories keep 480px.
      { rootMargin: view === "photos" ? "1500px 0px" : "480px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    categoryQuery.hasNextPage,
    categoryQuery.isFetchingNextPage,
    categoryFiles.length,
    filePageQuery.hasNextPage,
    filePageQuery.isFetchingNextPage,
    filePageFiles.length,
    view,
  ]);

  // While the album viewer is open, keep paging within the current
  // filtered photos: fetch remaining pages in the background and
  // extend the viewer's list without losing the current photo.
  useEffect(() => {
    if (!viewer || view !== "photos") return;
    if (categoryQuery.hasNextPage && !categoryQuery.isFetchingNextPage) {
      void categoryQuery.fetchNextPage();
    }
    const currentId = viewer.files[viewer.index]?.id;
    if (
      currentId &&
      categoryFiles.length > viewer.files.length &&
      categoryFiles.some((file) => file.id === currentId)
    ) {
      setViewer((prev) => {
        if (!prev) return prev;
        const id = prev.files[prev.index]?.id;
        const index = categoryFiles.findIndex((file) => file.id === id);
        if (index < 0) return prev;
        return { ...prev, files: categoryFiles, index };
      });
    }
  }, [viewer, view, categoryFiles, categoryQuery.hasNextPage, categoryQuery.isFetchingNextPage]);

  useEffect(() => {
    if (!notice || notice.type !== "success") return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    const prevent = (event: globalThis.DragEvent) => event.preventDefault();
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  useEffect(() => {
    const records = loadAcceptanceRecords();
    acceptanceRecordsRef.current = records;
    setAcceptanceRecords(records);
    persistAcceptanceRecords(records);
  }, []);

  useEffect(() => {
    const onPageHide = () => {
      const active = activeOperationRef.current;
      if (!active) return;
      const records = acceptanceRecordsRef.current.map((record) => {
        if (record.id !== active.recordId) return record;
        const next: AcceptanceRecord = { ...record, updatedAt: new Date().toISOString() };
        if (active.kind === "upload" && record.upload) {
          next.upload = {
            ...record.upload,
            status: "页面关闭/隐藏时中断，未完成任务保留",
            pauseOutcome: "page_closed_or_hidden",
            pauseDetail: `页面关闭/隐藏时服务端已确认 ${partList(active.serverConfirmed)}${
              active.inFlightPart !== null
                ? `，第 ${active.inFlightPart} 片发送中或尚未被服务端确认`
                : ""
            }${active.manualPauseRequested ? "；当时已请求手动暂停但尚未生效" : ""}。${
              active.armedPausePoint > 0
                ? `预设自动暂停点为第 ${active.armedPausePoint} 片后，本次未触发（自动暂停只在该片被服务端确认后生效）。`
                : "本次未预设自动暂停点。"
            }手动关闭与系统回收在页面内无法区分，不据此认定故障；进度以服务端确认片号为准。`,
            lastServerConfirmed: active.serverConfirmed,
            inFlightPart: active.inFlightPart,
          };
        }
        if (active.kind === "download" && record.download) {
          next.download = {
            ...record.download,
            status: "页面关闭/隐藏时中断，本机保存未确认完成",
            failure: {
              part: active.inFlightPart,
              stage: "download",
              code: "PAGE_CLOSED_OR_HIDDEN",
              message: "页面关闭/隐藏时下载中断；云盘原件与任务保留，可重新下载。",
              at: new Date().toISOString(),
            },
          };
        }
        return next;
      });
      acceptanceRecordsRef.current = records;
      persistAcceptanceRecords(records);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closePreview();
        setMenu(null);
        setNewFolderOpen(false);
        setRenameTarget(null);
        setMoveTarget(null);
        setDetailsFile(null);
        setPurgeTarget(null);
        setCancelTaskTarget(null);
        cancelSettingsRef.current();
        setModeMenuOpen(false);
        setUploadConfirmOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!menu && !modeMenuOpen) return;
    const close = () => {
      setMenu(null);
      setModeMenuOpen(false);
    };
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [menu, modeMenuOpen]);

  function updateAcceptance(
    id: string,
    name: string,
    update: (record: AcceptanceRecord) => AcceptanceRecord,
  ) {
    const existing = acceptanceRecordsRef.current.find((record) => record.id === id);
    const base = existing ?? emptyAcceptance(id, name);
    const next = { ...update(base), updatedAt: new Date().toISOString() };
    const records = [next, ...acceptanceRecordsRef.current.filter((r) => r.id !== id)].slice(0, 10);
    acceptanceRecordsRef.current = records;
    setAcceptanceRecords(records);
    persistAcceptanceRecords(records);
    return next;
  }

  /* ---------- transfer panel state ---------- */

  function upsertTransfer(transfer: Transfer) {
    setTransfers((prev) => {
      const existing = prev.findIndex((item) => item.key === transfer.key);
      if (existing >= 0) {
        const next = prev.slice();
        next[existing] = transfer;
        return next;
      }
      return [transfer, ...prev].slice(0, 30);
    });
  }

  function patchTransfer(key: string, patch: Partial<Transfer>) {
    setTransfers((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  }

  function askDuplicate(name: string): Promise<"keep_both" | "cancel"> {
    return new Promise((resolve) => {
      duplicateResolverRef.current = resolve;
      setDuplicatePrompt({ name });
    });
  }

  function resolveDuplicate(choice: "keep_both" | "cancel") {
    setDuplicatePrompt(null);
    duplicateResolverRef.current?.(choice);
    duplicateResolverRef.current = null;
  }

  function askContentDuplicate(prompt: {
    fileName: string;
    existingName: string;
    folderPath: string;
    size: number;
    existingId: string;
    remaining: number;
  }): Promise<{ action: "skip" | "keep" | "view"; applyAll: boolean }> {
    return new Promise((resolve) => {
      contentDuplicateResolverRef.current = resolve;
      setContentDuplicatePrompt(prompt);
    });
  }

  function resolveContentDuplicate(choice: {
    action: "skip" | "keep" | "view";
    applyAll: boolean;
  }) {
    setContentDuplicatePrompt(null);
    contentDuplicateResolverRef.current?.(choice);
    contentDuplicateResolverRef.current = null;
  }

  // Incremental whole-file SHA-256 over 4 MiB slices: computed
  // once per upload and reused for duplicate detection and the
  // chunked task binding (never re-read or re-hashed).
  async function hashLocalFile(file: File): Promise<string> {
    const hash = new Sha256();
    const sliceSize = 4 * MIB;
    for (let offset = 0; offset < file.size; offset += sliceSize) {
      const slice = file.slice(offset, Math.min(offset + sliceSize, file.size));
      hash.update(new Uint8Array(await slice.arrayBuffer()));
    }
    if (file.size === 0) hash.update(new Uint8Array(0));
    return hash.digestHex();
  }

  // Application-layer chunked upload (>8 MiB): reads one 4 MiB slice
  // at a time, incremental whole-file SHA-256, serial parts, progress
  // = server-confirmed parts. Transport errors reconcile against the
  // server manifest first, max 3 attempts per part; backend/blob
  // errors stop immediately and keep the task. Auto-pause point fires
  // once when this run sends and the server confirms that part.
  async function runChunkedUpload(
    file: File,
    resumeTask: TaskItem | null,
    options: {
      folderId: string | null;
      onDuplicate: "fail" | "keep_both";
      transferKey: string;
      precomputedSha?: string;
      capturedAt?: string | null;
    },
  ): Promise<{ outcome: "done" | "paused" | "error" | "cancelled"; message: string }> {
    pauseRequestedRef.current = false;
    cancelRequestedRef.current = false;
    const armedPausePoint = pausePoint;
    const runStartedAt = performance.now();
    const elapsed = () => Math.round(performance.now() - runStartedAt);
    const chunkSize = chunkSizeBytes;
    const chunkCount = Math.ceil(file.size / chunkSize);
    const show = (
      status: Transfer["status"],
      detail: string,
      progress: number | null,
      canPause = false,
    ) =>
      patchTransfer(options.transferKey, { status, detail, progress, canPause });

    const wholeSha =
      options.precomputedSha ??
      (await (async () => {
        const wholeHash = new Sha256();
        for (let idx = 0; idx < chunkCount; idx++) {
          const slice = file.slice(idx * chunkSize, Math.min((idx + 1) * chunkSize, file.size));
          wholeHash.update(new Uint8Array(await slice.arrayBuffer()));
        }
        return wholeHash.digestHex();
      })());

    let recordId = resumeTask?.id ?? `pending:${file.name}:${file.size}:${wholeSha}`;
    const recordName = resumeTask?.name ?? file.name;
    const sent: number[] = [];
    const retries: { part: number; attempts: number }[] = [];
    let reopenConfirmed: number[] = resumeTask
      ? resumeTask.received.map((chunk) => chunk.idx + 1).sort((a, b) => a - b)
      : [];
    let skipped: number[] = [...reopenConfirmed];

    const saveUpload = (
      status: string,
      extra: Partial<NonNullable<AcceptanceRecord["upload"]>> = {},
    ) => {
      updateAcceptance(recordId, recordName, (record) => ({
        ...record,
        totalSize: file.size,
        chunkCount,
        upload: {
          status,
          reopenConfirmed,
          sent: [...sent],
          skipped: [...skipped],
          retries: [...retries],
          armedPausePoint,
          pauseOutcome: record.upload?.pauseOutcome ?? "none",
          pauseDetail: record.upload?.pauseDetail ?? "",
          lastServerConfirmed: record.upload?.lastServerConfirmed ?? reopenConfirmed,
          inFlightPart: null,
          elapsedMs: elapsed(),
          failure: null,
          ...extra,
        },
      }));
    };

    if (resumeTask && (file.size !== resumeTask.totalSize || wholeSha !== resumeTask.sha256)) {
      const error = new StageError(
        "frontend",
        "TASK_CONTENT_MISMATCH",
        `已停止续传：所选文件与未完成任务「${resumeTask.name}」不一致（大小或整文件 SHA-256 不同），未发送任何片，任务保留。请选择同一个本地文件，或先取消该任务。`,
      );
      saveUpload("已停止：所选文件与任务不一致，未发送任何片", {
        failure: failureRecord(error),
      });
      throw error;
    }

    let created: Awaited<ReturnType<typeof api.createUploadTask>>;
    try {
      created = await api.createUploadTask({
        name: file.name,
        mimeType: file.type || "application/octet-stream",
        size: file.size,
        sha256: wholeSha,
        folderId: resumeTask ? resumeTask.folderId : options.folderId,
        onDuplicate: options.onDuplicate,
        capturedAt: options.capturedAt ?? null,
        ...(resumeTask ? { taskId: resumeTask.id } : {}),
      });
    } catch (error) {
      saveUpload("已停止：创建/恢复任务时传输失败，任务保留", {
        failure: failureRecord(error),
      });
      throw error;
    }
    if (!created.ok) {
      const error = new StageError(created.stage, created.code, created.error);
      saveUpload("已停止：任务未创建/未恢复", { failure: failureRecord(error) });
      throw error;
    }
    let task = created.task;
    patchTransfer(options.transferKey, { name: task.name });
    if (recordId !== task.id) {
      const records = acceptanceRecordsRef.current.filter((r) => r.id !== recordId);
      acceptanceRecordsRef.current = records;
      setAcceptanceRecords(records);
      persistAcceptanceRecords(records);
      recordId = task.id;
    }
    reopenConfirmed = task.received.map((chunk) => chunk.idx + 1).sort((a, b) => a - b);
    skipped = [...reopenConfirmed];
    const confirmedParts = () =>
      task.received.map((chunk) => chunk.idx + 1).sort((a, b) => a - b);
    const pendingParts = () =>
      Array.from({ length: task.chunkCount }, (_, idx) => idx + 1).filter(
        (part) => !task.received.some((chunk) => chunk.idx === part - 1),
      );
    const progressOf = () =>
      task.totalSize > 0 ? task.receivedBytes / task.totalSize : 0;
    const pauseArmedNote =
      armedPausePoint > 0
        ? reopenConfirmed.includes(armedPausePoint)
          ? `预设暂停点第 ${armedPausePoint} 片已确认，本次不重复暂停。`
          : `已预设第 ${armedPausePoint} 片确认后自动暂停一次。`
        : "";
    const previousUpload = acceptanceRecordsRef.current.find((r) => r.id === recordId)?.upload;
    saveUpload(created.resumed ? "已重开任务，准备续传" : "新任务，开始发送", {
      pauseOutcome: previousUpload?.pauseOutcome ?? "none",
      pauseDetail: previousUpload?.pauseDetail
        ? `${previousUpload.pauseDetail} 本次重开服务端已确认 ${partList(reopenConfirmed)}；${pauseArmedNote}`
        : pauseArmedNote,
      lastServerConfirmed: confirmedParts(),
    });
    activeOperationRef.current = {
      recordId,
      kind: "upload",
      armedPausePoint,
      serverConfirmed: confirmedParts(),
      inFlightPart: null,
      manualPauseRequested: false,
    };
    show(
      "active",
      created.resumed
        ? `已恢复任务：服务端已确认 ${task.received.length}/${task.chunkCount} 片，只补缺片。${pauseArmedNote}`
        : `分片上传中：共 ${task.chunkCount} 片（4 MiB/片，串行）。${pauseArmedNote}`,
      progressOf(),
      true,
    );
    await invalidate();

    const receivedSet = () => new Set(task.received.map((chunk) => chunk.idx));
    try {
      for (let idx = 0; idx < task.chunkCount; idx++) {
        if (receivedSet().has(idx)) continue;
        if (cancelRequestedRef.current) {
          show("active", "正在取消任务并清理临时分片…", progressOf());
          const cancelled = await api.cancelUploadTask({ taskId: task.id });
          if (!cancelled.ok) throw new StageError(cancelled.stage, cancelled.code, cancelled.error);
          const message = `任务已取消，已清理临时分片 ${formatSize(cancelled.freedBytes)}。`;
          saveUpload("已取消并清理临时分片", { lastServerConfirmed: confirmedParts() });
          show("done", message, progressOf());
          await invalidate();
          return { outcome: "cancelled", message };
        }
        if (pauseRequestedRef.current) {
          const message = `已手动暂停：服务端已确认 ${task.received.length}/${task.chunkCount} 片。重开后在传输面板重新选择同一文件续传。`;
          saveUpload("已暂停（手动）", {
            pauseOutcome: "manual_pause",
            pauseDetail: `手动暂停在第 ${idx + 1} 片发送前生效；服务端已确认 ${partList(confirmedParts())}。这不是自动暂停点触发。`,
            lastServerConfirmed: confirmedParts(),
          });
          show("paused", message, progressOf());
          await invalidate();
          return { outcome: "paused", message };
        }
        const slice = file.slice(
          idx * task.chunkSize,
          Math.min((idx + 1) * task.chunkSize, file.size),
        );
        const partBytes = new Uint8Array(await slice.arrayBuffer());
        const partHash = new Sha256();
        partHash.update(partBytes);
        const partSha = partHash.digestHex();
        if (activeOperationRef.current) {
          activeOperationRef.current.inFlightPart = idx + 1;
          activeOperationRef.current.serverConfirmed = confirmedParts();
          activeOperationRef.current.manualPauseRequested = pauseRequestedRef.current;
        }
        show(
          "active",
          `正在发送第 ${idx + 1}/${task.chunkCount} 片（服务端已确认 ${task.received.length} 片）…`,
          progressOf(),
          true,
        );
        let attempt = 0;
        for (;;) {
          attempt++;
          if (!sent.includes(idx + 1)) sent.push(idx + 1);
          if (attempt > 1) {
            const entry = retries.find((item) => item.part === idx + 1);
            if (entry) entry.attempts = attempt;
            else retries.push({ part: idx + 1, attempts: attempt });
          }
          saveUpload(`正在发送第 ${idx + 1} 片`, {
            lastServerConfirmed: confirmedParts(),
            inFlightPart: idx + 1,
          });
          try {
            const result = await api.uploadChunk({
              taskId: task.id,
              idx,
              size: partBytes.length,
              sha256: partSha,
              dataBase64: bytesToBase64(partBytes),
            });
            if (!result.ok) throw new StageError(result.stage, result.code, result.error, idx + 1);
            task = result.task;
            break;
          } catch (error) {
            if (error instanceof StageError) {
              saveUpload(`已停止：第 ${idx + 1} 片失败（${error.code}），任务保留`, {
                lastServerConfirmed: confirmedParts(),
                inFlightPart: idx + 1,
                failure: failureRecord(error, idx + 1),
              });
              throw error;
            }
            const reconciled = await api.getUploadTask({ id: task.id }).catch(() => null);
            if (reconciled?.ok) {
              task = reconciled.task;
              if (receivedSet().has(idx)) break;
            }
            if (attempt >= 3) {
              const failure = failureRecord(error, idx + 1);
              const message = `[请求传输 · TRANSPORT_ERROR] 第 ${idx + 1} 片连续 ${attempt} 次传输失败且核对确认未收到，已停止。服务端已确认 ${task.received.length}/${task.chunkCount} 片，任务保留，可重新选择同一文件续传。`;
              saveUpload(`已停止：第 ${idx + 1} 片传输失败，任务保留`, {
                lastServerConfirmed: confirmedParts(),
                inFlightPart: idx + 1,
                failure,
              });
              show("error", message, progressOf());
              await invalidate();
              return { outcome: "error", message };
            }
            show(
              "active",
              `第 ${idx + 1} 片传输失败，已核对未收到，正在第 ${attempt + 1} 次尝试（最多 3 次）…`,
              progressOf(),
              true,
            );
            await new Promise((resolve) => window.setTimeout(resolve, 800 * attempt));
          }
        }
        if (activeOperationRef.current) {
          activeOperationRef.current.inFlightPart = null;
          activeOperationRef.current.serverConfirmed = confirmedParts();
        }
        saveUpload(`服务端已确认 ${task.received.length}/${task.chunkCount} 片`, {
          lastServerConfirmed: confirmedParts(),
        });
        show(
          "active",
          `服务端已确认 ${task.received.length}/${task.chunkCount} 片。`,
          progressOf(),
          true,
        );
        await invalidate();
        if (armedPausePoint > 0 && idx + 1 === armedPausePoint && task.chunkCount > armedPausePoint) {
          const message = `已在预设暂停点暂停一次（第 ${armedPausePoint} 片已确认，待传 ${partList(pendingParts())}）。关闭重开后在传输面板重新选择同一文件续传，不会重复暂停。`;
          saveUpload(`已在第 ${armedPausePoint} 片后自动暂停一次`, {
            pauseOutcome: "auto_pause",
            pauseDetail: `自动暂停已触发：第 ${armedPausePoint} 片被服务端确认后暂停；服务端已确认 ${partList(confirmedParts())}。`,
            lastServerConfirmed: confirmedParts(),
          });
          show("paused", message, progressOf());
          await invalidate();
          return { outcome: "paused", message };
        }
      }
    } finally {
      activeOperationRef.current = null;
    }

    show("active", "分片齐全，正在提交…", 1);
    const committed = await api.commitUploadTask({ taskId: task.id });
    if (!committed.ok) {
      const error = new StageError(committed.stage, committed.code, committed.error);
      saveUpload(`已停止：提交失败（${committed.code}），任务保留`, {
        lastServerConfirmed: confirmedParts(),
        failure: failureRecord(error),
      });
      throw error;
    }
    saveUpload("已提交为一条文件记录", { lastServerConfirmed: confirmedParts() });
    show("active", "已提交，浏览器正在逐片读回校验…", 1);
    const verifyStartedAt = performance.now();
    let message: string;
    try {
      const verify = await api.verifyOriginal({ id: committed.file.id });
      if (!verify.ok) throw new StageError(verify.stage, verify.code, verify.error);
      if (!verify.browserCheck) {
        throw new StageError("download", "BROWSER_CHECK_UNAVAILABLE", "浏览器校验未能启动（无私有链接）。");
      }
      const checked = await processParts(verify.browserCheck.parts);
      const recorded = await api.recordBrowserVerification({
        id: committed.file.id,
        size: checked.size,
        sha256: checked.sha256,
        guard: verify.browserCheck.guard,
      });
      if (!recorded.ok) throw new StageError(recorded.stage, recorded.code, recorded.error);
      const verifyElapsed = Math.round(performance.now() - verifyStartedAt);
      updateAcceptance(recordId, recordName, (record) => ({
        ...record,
        verification: {
          status: recorded.matched ? "浏览器逐片读回校验一致" : "浏览器逐片读回校验不一致",
          partsVerified: checked.partsRead,
          elapsedMs: verifyElapsed,
          checkedAt: new Date().toISOString(),
          failure: recorded.matched
            ? null
            : {
                part: null,
                stage: "download",
                code: "BROWSER_MISMATCH",
                message: recorded.message,
                at: new Date().toISOString(),
              },
        },
      }));
      message = recorded.matched
        ? `上传完成，浏览器逐片读回校验一致（${task.chunkCount} 片）。`
        : `已提交，但浏览器重读校验不一致，原件与基准保留。`;
      saveUpload(recorded.matched ? "已提交，浏览器重读校验一致" : "已提交，浏览器重读校验不一致", {
        lastServerConfirmed: confirmedParts(),
      });
    } catch (error) {
      const failure = failureRecord(error);
      updateAcceptance(recordId, recordName, (record) => ({
        ...record,
        verification: {
          status: "提交后浏览器重读校验未完成，可重试",
          partsVerified: 0,
          elapsedMs: Math.round(performance.now() - verifyStartedAt),
          checkedAt: new Date().toISOString(),
          failure,
        },
      }));
      message = `已提交（${task.chunkCount} 片齐全），提交后校验未完成，可在文件菜单点「复核原件」重试。`;
      saveUpload("已提交，浏览器重读校验未完成，可重试", {
        lastServerConfirmed: confirmedParts(),
        failure,
      });
    }
    await saveThumbnailBestEffort(file, committed.file.id);
    show("done", message, 1);
    await invalidate();
    return { outcome: "done", message };
  }

  async function handleResumePick(task: TaskItem, picked: File[]) {
    const file = picked[0];
    if (!file || uploading) return;
    setUploading(true);
    const key = `transfer-${++transferKey.current}`;
    upsertTransfer({
      key,
      name: task.name,
      kind: "upload",
      status: "active",
      progress: task.totalSize > 0 ? task.receivedBytes / task.totalSize : 0,
      detail: "正在校验所选文件并续传…",
      error: null,
      canPause: false,
      retry: null,
    });
    try {
      const { outcome, message } = await runChunkedUpload(file, task, {
        folderId: task.folderId,
        onDuplicate: "fail",
        transferKey: key,
      });
      if (outcome === "done") showNotice("success", `「${task.name}」上传完成。`);
      else if (outcome === "paused") showNotice("warn", `「${task.name}」已暂停，任务保留。`);
      else if (outcome === "error") showNotice("error", message);
    } catch (error) {
      patchTransfer(key, {
        status: "error",
        detail: "续传失败，任务保留。",
        error: describeError(error),
        canPause: false,
        retry: () => {
          resumeTaskRef.current = task;
          resumeInputRef.current?.click();
        },
      });
      showNotice("error", describeError(error));
    } finally {
      setUploading(false);
      await invalidate();
    }
  }

  async function handleCancelTask(task: TaskItem) {
    if (cancellingTaskId) return;
    setCancellingTaskId(task.id);
    try {
      const result = await api.cancelUploadTask({ taskId: task.id });
      if (!result.ok) throw new StageError(result.stage, result.code, result.error);
      setCancelTaskTarget(null);
      showNotice(
        "success",
        `已取消任务「${result.name}」，清理临时分片 ${formatSize(result.freedBytes)}。`,
      );
    } catch (error) {
      showNotice("error", describeError(error));
    } finally {
      setCancellingTaskId(null);
      await invalidate();
    }
  }

  // Batch upload queue: strictly serial, one file at a time; a single
  // failure (or a cancelled duplicate prompt) never loses the rest.
  async function handleUpload(picked: File[]) {
    if (picked.length === 0) return;
    if (uploading) {
      showNotice("warn", "正在上传，请等当前队列完成或暂停后再添加。");
      return;
    }
    if (view === "trash") {
      showNotice("warn", "回收站中不能上传，请先切换到「文件」。");
      return;
    }
    setUploading(true);
    const targetFolderId = view === "all" && !searching ? currentFolderId : null;
    const knownNames = new Set<string>([
      ...allFiles.map((file) => file.name.normalize("NFC")),
      ...tasks.map((task) => task.name.normalize("NFC")),
    ]);
    let succeeded = 0;
    let succeededPhotos = 0;
    let failed = 0;
    let pausedCount = 0;
    let skippedCount = 0;
    let duplicateApplyAll: "skip" | "keep" | null = null;
    for (let fileIndex = 0; fileIndex < picked.length; fileIndex++) {
      const file = picked[fileIndex];
      if (!file) continue;
      const key = `transfer-${++transferKey.current}`;
      upsertTransfer({
        key,
        name: file.name,
        kind: "upload",
        status: "active",
        progress: 0,
        detail: "排队等待上传…",
        error: null,
        canPause: false,
        retry: null,
      });
      try {
        if (file.size > chunkedMaxBytes) {
          throw new StageError(
            "frontend",
            "TOO_LARGE",
            `文件过大：${file.size.toLocaleString("en-US")} 字节，超过本应用单文件上限 100 MiB（104,857,600 字节，含边界），未上传。`,
          );
        }
        // Content duplicate detection first (full SHA-256 +
        // size, trusted stored hashes only): identical content
        // under a different name is caught here; nothing is
        // silently overwritten or deleted.
        patchTransfer(key, { detail: "正在计算校验值并检查重复…" });
        const wholeSha = await hashLocalFile(file);
        const capturedAt = isImageCandidate(file.name, file.type)
          ? await readCaptureTimeIso(file)
          : null;
        let onDuplicate: "fail" | "keep_both" = "fail";
        const duplicateCheck = await api
          .checkDuplicateContent({ sha256: wholeSha, size: file.size })
          .catch(() => null);
        const existingMatch =
          duplicateCheck?.ok && duplicateCheck.matches.length > 0
            ? duplicateCheck.matches[0]
            : null;
        if (existingMatch) {
          let action: "skip" | "keep" | "view" = duplicateApplyAll ?? "skip";
          if (!duplicateApplyAll) {
            patchTransfer(key, { detail: "已存在相同内容的文件，等待确认…" });
            const choice = await askContentDuplicate({
              fileName: file.name,
              existingName: existingMatch.file.name,
              folderPath: existingMatch.folderPath,
              size: existingMatch.file.size,
              existingId: existingMatch.file.id,
              remaining: picked.length - fileIndex - 1,
            });
            action = choice.action;
            if (choice.applyAll && choice.action !== "view") {
              duplicateApplyAll = choice.action;
            }
          }
          if (action === "skip" || action === "view") {
            skippedCount++;
            patchTransfer(key, {
              status: "done",
              detail: `已跳过：与已有文件「${existingMatch.file.name}」内容相同，未重复上传。`,
              progress: 0,
            });
            if (action === "view") {
              const existing = existingMatch.file;
              if (existing.category === "photo") {
                setView("photos");
                setPhotoTab("all");
                setSelectedAlbumId(null);
                openPhotoViewer(existing);
              } else {
                setView("all");
                setCurrentFolderId(existing.folderId);
                void openDetails(existing);
              }
            }
            continue;
          }
          // Keep both copies: same-name handling below suffixes.
          if (knownNames.has(file.name.normalize("NFC"))) {
            onDuplicate = "keep_both";
          }
        } else if (knownNames.has(file.name.normalize("NFC"))) {
          patchTransfer(key, { detail: "同名文件已存在，等待确认…" });
          const choice = await askDuplicate(file.name);
          if (choice === "cancel") {
            skippedCount++;
            patchTransfer(key, {
              status: "done",
              detail: "已取消（同名文件保留原样，未覆盖）。",
              progress: 0,
            });
            continue;
          }
          onDuplicate = "keep_both";
        }
        if (file.size > wholePackageMaxBytes) {
          const { outcome, message } = await runChunkedUpload(file, null, {
            folderId: targetFolderId,
            onDuplicate,
            transferKey: key,
            precomputedSha: wholeSha,
            capturedAt,
          });
          if (outcome === "done") {
            succeeded++;
            if (isImageCandidate(file.name, file.type)) succeededPhotos++;
            knownNames.add(file.name.normalize("NFC"));
          } else if (outcome === "paused") {
            pausedCount++;
          } else if (outcome === "cancelled") {
            skippedCount++;
          } else {
            failed++;
            patchTransfer(key, { error: message });
          }
          continue;
        }
        if (file.size > effectiveMaxBytes) {
          throw new StageError(
            "frontend",
            "TOO_LARGE",
            `文件过大：${(file.size / MIB).toFixed(2)} MiB，超过本应用单文件上限 ${effectiveMaxBytes / MIB} MiB，未上传。`,
          );
        }
        patchTransfer(key, { detail: "上传中…", progress: null });
        const { dataBase64, mimeType } = await fileToBase64(file);
        const result = await api.uploadFile({
          name: file.name,
          mimeType: file.type || mimeType,
          size: file.size,
          dataBase64,
          folderId: targetFolderId,
          onDuplicate,
          capturedAt,
        });
        if (!result.ok) throw new StageError(result.stage, result.code, result.error);
        knownNames.add(result.file.name.normalize("NFC"));
        succeeded++;
        if (result.file.category === "photo") succeededPhotos++;
        patchTransfer(key, {
          name: result.file.name,
          status: "done",
          progress: 1,
          detail: `上传完成（${formatSize(result.file.size)}）。`,
        });
        await saveThumbnailBestEffort(file, result.file.id);
        await invalidate();
      } catch (error) {
        failed++;
        patchTransfer(key, {
          status: "error",
          detail: "上传失败。",
          error: describeError(error),
          canPause: false,
          retry: () => void handleUpload([file]),
        });
      }
    }
    setUploading(false);
    await invalidate();
    if (failed === 0 && pausedCount === 0 && succeeded > 0) {
      if (view === "all" && succeededPhotos === succeeded) {
        showNotice(
          "success",
          `已上传 ${succeeded} 张照片，已保存到「照片」（文件页只显示非照片文件）。`,
        );
      } else if (view === "all" && succeededPhotos > 0) {
        showNotice(
          "success",
          `已上传 ${succeeded} 个文件，其中 ${succeededPhotos} 张照片已保存到「照片」。`,
        );
      } else {
        showNotice("success", `已上传 ${succeeded} 个文件。`);
      }
    } else if (pausedCount > 0) {
      showNotice("warn", `上传已暂停（${pausedCount} 个），任务保留，可在传输面板续传。`);
    } else if (succeeded > 0) {
      showNotice("warn", `已上传 ${succeeded} 个，失败 ${failed} 个，原因见传输面板。`);
    } else if (skippedCount > 0 && failed === 0) {
      showNotice("warn", "已跳过重复/同名文件，未覆盖已有原件。");
    } else if (failed > 0) {
      showNotice("error", "上传失败，原因见传输面板。");
    }
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    const picked = Array.from(event.dataTransfer.files);
    if (picked.length > 0) {
      showNotice("success", `正在上传到：${uploadTargetLabel}`);
    }
    void handleUpload(picked);
  }

  // Fetch one photo's original through the authenticated private
  // read path and verify it before any decoding: chunked parts are
  // read in order with per-part + whole-file SHA-256 checks (the
  // existing download logic), single objects are size + SHA-256
  // checked, and the actual bytes are content-sniffed so HTML, SVG
  // or disguised files are rejected instead of rendered. Returns a
  // Blob typed by the sniffed format, never the declared MIME type.
  async function fetchVerifiedImageBlob(
    file: FileItem,
    onProgress?: (text: string) => void,
  ): Promise<{
    blob: Blob;
    type: SniffedImageType;
    dimensions: { width: number; height: number } | null;
  }> {
    const result = await api.previewFile({ id: file.id });
    if (!result.ok) throw new StageError(result.stage, result.code, result.error);
    if (result.kind !== "image") {
      throw new StageError(
        "download",
        "CONTENT_TYPE_REJECTED",
        "此文件不是可预览的照片格式（SVG、HTML 等不作为图片渲染），可下载原件查看。",
      );
    }
    let blob: Blob;
    let head: Uint8Array;
    if (result.parts) {
      const blobParts: Blob[] = [];
      let capturedHead: Uint8Array | null = null;
      const checked = await processParts(
        result.parts,
        async (bytes) => {
          if (capturedHead === null) {
            capturedHead = bytes.slice(0, 256 * 1024);
          }
          blobParts.push(new Blob([new Uint8Array(bytes)]));
        },
        (part, total) => onProgress?.(`正在逐片读取原件（${part}/${total} 片）…`),
      );
      if (checked.size !== result.file.size || checked.sha256 !== result.file.sha256) {
        throw new StageError(
          "download",
          "BROWSER_MISMATCH",
          "逐片读回后整文件字节数或 SHA-256 与基准不一致，已停止预览；原件和基准保留。",
        );
      }
      head = capturedHead ?? new Uint8Array();
      const type = sniffImageType(head);
      if (!type) {
        throw new StageError(
          "download",
          "CONTENT_TYPE_REJECTED",
          "文件内容不是 JPEG/PNG/WebP/GIF/AVIF/HEIC/BMP/TIFF 照片（可能为伪装文件），已拒绝渲染，可下载原件核对。",
        );
      }
      blob = new Blob(blobParts, { type: SNIFFED_MIME[type] });
      return { blob, type, dimensions: parseImageDimensions(head, type) };
    }
    if (!result.url) {
      throw new StageError(
        "download",
        "PREVIEW_URL_MISSING",
        "浏览器读取原件失败（无私有链接），可重试或下载原件。",
      );
    }
    const bytes = await fetchOriginalBytes(result.url, null);
    if (bytes.length !== result.file.size) {
      throw new StageError(
        "download",
        "BROWSER_SIZE_MISMATCH",
        `读回 ${bytes.length} 字节，基准为 ${result.file.size} 字节，已停止预览；原件和基准保留。`,
      );
    }
    const sha256 = await sha256Hex(bytes);
    if (sha256 === null) {
      throw new StageError(
        "download",
        "BROWSER_HASH_UNSUPPORTED",
        "当前浏览器不支持 SHA-256 计算，无法校验原件，已停止预览。",
      );
    }
    if (sha256 !== result.file.sha256) {
      throw new StageError(
        "download",
        "BROWSER_MISMATCH",
        "读回后 SHA-256 与基准不一致，已停止预览；原件和基准保留。",
      );
    }
    head = bytes.slice(0, 256 * 1024);
    const type = sniffImageType(head);
    if (!type) {
      throw new StageError(
        "download",
        "CONTENT_TYPE_REJECTED",
        "文件内容不是 JPEG/PNG/WebP/GIF/AVIF/HEIC/BMP/TIFF 照片（可能为伪装文件），已拒绝渲染，可下载原件核对。",
      );
    }
    blob = new Blob([new Uint8Array(bytes)], { type: SNIFFED_MIME[type] });
    return { blob, type, dimensions: parseImageDimensions(head, type) };
  }

  // Batched thumbnail-URL issuance: photos that miss both caches
  // within a short window share one thumbnailFiles action call
  // instead of one call per photo. Byte fetches stay per photo
  // (private URLs, verified by size + SHA-256 + JPEG sniff).
  type ThumbInfo = {
    url: string;
    size: number;
    sha256: string;
    width: number;
    height: number;
  } | null;
  const thumbInfoPendingRef = useRef(
    new Map<
      string,
      { resolve: (info: ThumbInfo) => void; reject: (error: unknown) => void }[]
    >(),
  );
  const thumbInfoTimerRef = useRef<number | null>(null);
  function requestThumbnailInfo(id: string): Promise<ThumbInfo> {
    return new Promise<ThumbInfo>((resolve, reject) => {
      const pending = thumbInfoPendingRef.current;
      const waiters = pending.get(id) ?? [];
      waiters.push({ resolve, reject });
      pending.set(id, waiters);
      if (thumbInfoTimerRef.current === null) {
        thumbInfoTimerRef.current = window.setTimeout(() => {
          thumbInfoTimerRef.current = null;
          const batch = [...thumbInfoPendingRef.current.entries()];
          thumbInfoPendingRef.current.clear();
          void (async () => {
            for (let start = 0; start < batch.length; start += 60) {
              const chunk = batch.slice(start, start + 60);
              diagRef.current.thumbUrlRequests++;
              diagRef.current.thumbUrlItems += chunk.length;
              try {
                const result = await api.thumbnailFiles({
                  ids: chunk.map(([fileId]) => fileId),
                });
                if (!result.ok) {
                  throw new StageError(result.stage, result.code, result.error);
                }
                const byId = new Map(
                  result.items.map((item) => [item.id, item.thumbnail]),
                );
                for (const [fileId, chunkWaiters] of chunk) {
                  for (const waiter of chunkWaiters) {
                    waiter.resolve(byId.get(fileId) ?? null);
                  }
                }
              } catch (error) {
                for (const [, chunkWaiters] of chunk) {
                  for (const waiter of chunkWaiters) waiter.reject(error);
                }
              }
            }
          })();
        }, 25);
      }
    });
  }

  // Thumbnail Object URL for one photo, strict order:
  //   1. backend owner identity + switch state confirmed (gate),
  //      with the startup cache snapshot already taken;
  //   2. in-memory cache;
  //   3. cloud sprite sheet (v12, one batch) — the atlas is
  //      fetched/decoded once and tiles are cropped in memory;
  //   4. on-device IndexedDB cache (opt-in) — a hit displays with
  //      no image-byte request and does not queue behind network
  //      jobs;
  //   5. only on a classified miss, the stored private thumbnail
  //      (batched URL issuance, verified bytes), otherwise
  //      generated in-browser from the verified original;
  //   6. network success is written back to the on-device cache.
  // At most 2 network jobs run at once; duplicate requests for the
  // same photo share one job. Any atlas failure falls through to
  // the next step unchanged.
  function loadThumbnailUrl(
    file: FileItem,
    forceOriginal: boolean,
    options?: ThumbLoadOptions,
  ): Promise<string> {
    const priority = options?.priority ?? 0;
    const thumbnailOnly = options?.thumbnailOnly === true;
    const key = thumbnailCacheKey(file);
    const cached = thumbnailCache.get(key);
    if (cached) {
      diagRef.current.memoryHits++;
      noteThumbReady(file.id);
      return Promise.resolve(cached);
    }
    const inFlight = thumbnailInFlight.get(key);
    if (inFlight && !forceOriginal) {
      // Concurrent duplicate: merge into the one job and boost
      // its queue priority to this caller's level.
      diagRef.current.mergedRequests++;
      thumbnailQueue.reprioritize(key, priority);
      if (thumbnailOnly) return inFlight;
      // A merged preload job is thumbnail-only; if it fails, a
      // visible tile retries through the full path (which may
      // generate from the original) instead of showing an error.
      return inFlight.catch(() =>
        loadThumbnailUrl(file, false, { priority }),
      );
    }
    const job = (async (): Promise<string> => {
      const rechecked = thumbnailCache.get(key);
      if (rechecked) {
        diagRef.current.memoryHits++;
        return rechecked;
      }
      let scope: string | null = null;
      let persistentKey: string | null = null;
      if (!forceOriginal) {
        // Wait for identity + snapshot before touching the network,
        // so a fast category response cannot skip the local cache.
        // The timeout only guards a hung identity request; it is
        // counted as a not-initialized miss in diagnostics.
        const gateState = await Promise.race([
          Promise.all([
            cacheGateRef.current?.promise ?? Promise.resolve(),
            // Startup snapshot of leftover cache state must be
            // captured before any thumbnail network request or
            // cache write, even when the cache switch is off.
            ensureThumbCacheStartupSnapshot(),
          ]).then(() => "ready" as const),
          new Promise<"timeout">((resolve) =>
            window.setTimeout(() => resolve("timeout"), 8000),
          ),
        ]);
        if (gateState === "timeout" && !cacheGateResolvedRef.current) {
          diagRef.current.missNotInitialized++;
        }
        const memoryAfterGate = thumbnailCache.get(key);
        if (memoryAfterGate) {
          diagRef.current.memoryHits++;
          return memoryAfterGate;
        }
        // Sprite sheet: only for active photos whose content
        // version matches the sheet item exactly. Trashed photos
        // never come from the atlas (the server also invalidates
        // the sheet on trash).
        if (file.deletedAt === null) {
          if (!spriteManifestAttemptedRef.current) {
            await Promise.race([
              refreshSpriteManifest(),
              new Promise((resolve) => window.setTimeout(resolve, 8000)),
            ]);
          } else if (spriteManifestPromiseRef.current) {
            await Promise.race([
              spriteManifestPromiseRef.current,
              new Promise((resolve) => window.setTimeout(resolve, 8000)),
            ]);
          }
          const manifest = spriteManifestRef.current;
          const entry = manifest?.itemsById.get(file.id);
          if (
            entry &&
            entry.item.fileSha256 === file.sha256 &&
            !spriteFailedRef.current.has(spriteKeyOf(entry.sheet))
          ) {
            try {
              const bitmap = await ensureSpriteBitmap(entry.sheet);
              const memoryAfterAtlas = thumbnailCache.get(key);
              if (memoryAfterAtlas) {
                diagRef.current.memoryHits++;
                return memoryAfterAtlas;
              }
              const blob = await extractSpriteItem(bitmap, entry.item);
              const url = URL.createObjectURL(blob);
              cacheThumbnail(key, url, blob.size);
              diagRef.current.spriteHits++;
              return url;
            } catch {
              // One failure disables only this batch version for
              // the session; its tiles fall back to the existing
              // IndexedDB / individual-thumbnail path.
              diagRef.current.spriteFallbacks++;
              spriteFailedRef.current.add(spriteKeyOf(entry.sheet));
              clearSpriteBitmap(spriteKeyOf(entry.sheet));
            }
          }
        }
        scope = cacheScopeRef.current;
        if (thumbCacheEnabledRef.current && scope) {
          persistentKey = thumbCacheKey(scope, file.id, file.sha256);
          const lookup = await thumbCacheLookup(
            persistentKey,
            file.id,
            file.sha256,
            scope,
          );
          if (lookup.status === "hit") {
            // Sniff before trusting the stored bytes.
            const head = new Uint8Array(
              await lookup.blob.slice(0, 64).arrayBuffer(),
            );
            if (sniffImageType(head) === "jpeg") {
              diagRef.current.persistentHits++;
              if (lookup.reusedFromPrevious) {
                diagRef.current.reusedFromPrevious++;
              }
              if (lookup.adoptedFromOtherScope) {
                diagRef.current.adoptedFromOtherScope++;
              }
              const url = URL.createObjectURL(lookup.blob);
              cacheThumbnail(key, url, lookup.blob.size);
              return url;
            }
            diagRef.current.missCorrupt++;
            await thumbCacheDeleteKeys([persistentKey]);
          } else {
            const diag = diagRef.current;
            if (lookup.reason === "not-found") diag.missNotFound++;
            else if (lookup.reason === "key-mismatch") diag.missKeyMismatch++;
            else if (lookup.reason === "content-changed") diag.missContentChanged++;
            else if (lookup.reason === "db-unavailable") diag.missDbUnavailable++;
            else if (lookup.reason === "read-error") diag.missReadError++;
            else if (lookup.reason === "corrupt") diag.missCorrupt++;
            else if (lookup.reason === "cleared") diag.missCleared++;
          }
        } else if (thumbCacheEnabledRef.current && !scope) {
          // Enabled but identity/scope not confirmed: never read
          // leftover entries, and count why this load went to network.
          diagRef.current.missNotInitialized++;
        }
      }
      const rememberPersistent = (blob: Blob) => {
        if (persistentKey && scope) {
          void thumbCachePut(persistentKey, scope, blob).then((ok) => {
            if (ok) diagRef.current.writes++;
          });
        }
      };
      return thumbnailQueue.enqueue(
        async () => {
          const queuedRecheck = thumbnailCache.get(key);
          if (queuedRecheck) {
            diagRef.current.memoryHits++;
            return queuedRecheck;
          }
          if (file.hasThumbnail && !forceOriginal) {
            try {
              const thumbnailInfo = await requestThumbnailInfo(file.id);
              if (thumbnailInfo) {
                diagRef.current.thumbNetwork++;
                const networkKey = `thumb:${key}`;
                if (networkFetchedKeysRef.current.has(networkKey)) {
                  diagRef.current.duplicateNetwork++;
                } else {
                  networkFetchedKeysRef.current.add(networkKey);
                }
            const bytes = await fetchOriginalBytes(
              thumbnailInfo.url,
              null,
              "缩略图",
            );
            diagRef.current.thumbBytes += bytes.length;
            if (bytes.length !== thumbnailInfo.size) {
              throw new StageError(
                "thumbnail",
                "THUMBNAIL_SIZE_MISMATCH",
                "缩略图字节数与记录不一致。",
              );
            }
            const sha256 = await sha256Hex(bytes);
            if (sha256 !== thumbnailInfo.sha256) {
              throw new StageError(
                "thumbnail",
                "THUMBNAIL_HASH_MISMATCH",
                "缩略图 SHA-256 与记录不一致。",
              );
            }
            if (sniffImageType(bytes) !== "jpeg") {
              throw new StageError(
                "thumbnail",
                "CONTENT_TYPE_REJECTED",
                "缩略图内容不是 JPEG，已拒绝渲染。",
              );
            }
            const blob = new Blob([new Uint8Array(bytes)], {
              type: "image/jpeg",
            });
            const url = URL.createObjectURL(blob);
            cacheThumbnail(key, url, bytes.length);
            rememberPersistent(blob);
            return url;
          }
        } catch (error) {
          // Single-object photos fall back to generating from the
          // original right away; chunked photos surface the failure
          // with a retry that forces the original path, instead of
          // silently reading back every part.
          if (file.storageKind === "chunked") throw error;
        }
      }
      // Preload contract: never fall back to reading the
      // original in the background. The tile itself still can
      // when it scrolls into view.
      if (thumbnailOnly) {
        throw new StageError(
          "thumbnail",
          "THUMBNAIL_ONLY_MISS",
          "预加载未取得云端缩略图，已跳过（不读取原图）。",
        );
      }
      diagRef.current.originalRequests++;
      const { blob, dimensions } = await fetchVerifiedImageBlob(file);
      if (
        dimensions &&
        dimensions.width * dimensions.height > MAX_DECODE_PIXELS
      ) {
        throw new ImagePreviewError(
          "decode",
          "PIXEL_LIMIT",
          `图片为 ${dimensions.width}×${dimensions.height}，像素过大，已停止生成缩略图以保护内存，可下载原件查看。`,
        );
      }
      const thumbnail = await makeThumbnail(blob);
      const url = URL.createObjectURL(thumbnail.blob);
      cacheThumbnail(key, url, thumbnail.blob.size);
      rememberPersistent(thumbnail.blob);
      // Backfill the cloud thumbnail for older photos that lack
      // one (e.g. the pre-thumbnail PNG), so later opens reuse the
      // small private thumbnail instead of reading the original.
      if (!file.hasThumbnail) {
        void backfillCloudThumbnail(file, thumbnail);
      }
          return url;
        },
        { priority, key },
      );
    })();
    thumbnailInFlight.set(key, job);
    void job
      .then(() => noteThumbReady(file.id))
      .catch(() => null)
      .finally(() => {
        if (thumbnailInFlight.get(key) === job) {
          thumbnailInFlight.delete(key);
        }
      });
    return job;
  }

  // Follow-on preload scheduler (v13). The atlas makes the
  // first screen instant; this warms everything after it so
  // scrolling does not wait. It runs regardless of the
  // on-device cache switch (session memory is the cache; the
  // switch only adds IndexedDB persistence inside
  // loadThumbnailUrl). Contract: stored thumbnails / atlas
  // only, never originals (thumbnailOnly), identity gate and
  // in-flight merging shared with visible tiles, background
  // concurrency capped (1 while a transfer or the viewer is
  // active, 2 on save-data/slow/low-memory, else 3) so upload
  // and download keep their bandwidth.
  //
  // Order is re-aimed every pass from the actual viewport,
  // scroll direction and velocity: next screen first
  // (priority 2, launched immediately after the first screen
  // displays), then the rest during idle time (priority 3).
  // A small album (<=160 photos and <=10 MiB of thumbnails,
  // e.g. the current ~38 / ~555 KiB) is fully warmed without
  // waiting for scroll; larger or constrained albums preload
  // a window ~3 screens ahead in the scroll direction (more
  // when scrolling fast) and fetch the next list page early.
  // Fast scrolling skips far tiles being flown past, so slots
  // go to the landing area, whose tiles also boost themselves
  // to priority 0 on entering the viewport.
  useEffect(() => {
    if (view !== "photos" || forbidden) return;
    let cancelled = false;
    const sleep = (ms: number) =>
      new Promise((resolve) => window.setTimeout(resolve, ms));
    const requestIdleGrant = () => {
      if (preloadIdleRequestedRef.current) return;
      preloadIdleRequestedRef.current = true;
      const grant = () => {
        preloadIdleGrantedUntilRef.current = performance.now() + 1500;
        preloadIdleRequestedRef.current = false;
      };
      const ric = (
        window as Window & {
          requestIdleCallback?: (
            callback: () => void,
            options?: { timeout: number },
          ) => number;
        }
      ).requestIdleCallback;
      if (typeof ric === "function") ric(grant, { timeout: 1500 });
      else window.setTimeout(grant, 300);
    };
    void (async () => {
      // First screen first: do not compete with it. The cap
      // keeps preload moving if a first-screen tile is manual
      // (chunked without thumbnail) or fails.
      const enteredAt = photosEnteredAtRef.current ?? performance.now();
      while (
        !cancelled &&
        diagRef.current.firstScreenMs === null &&
        performance.now() - enteredAt < 2000
      ) {
        await sleep(100);
      }
      let lastRangeAt = 0;
      while (!cancelled) {
        const files = categoryFilesRef.current;
        const manifest = spriteManifestRef.current;
        const eligible = files.filter(
          (file) =>
            file.deletedAt === null &&
            (file.hasThumbnail ||
              (manifest?.itemsById.has(file.id) ?? false)),
        );
        preloadEligibleRef.current = eligible;
        const diag = diagRef.current;
        diag.preloadTotal = eligible.length;
        const notReady = eligible.filter(
          (file) => !thumbnailCache.peek(thumbnailCacheKey(file)),
        );
        diag.preloadReady = eligible.length - notReady.length;
        if (eligible.length > 0 && notReady.length === 0) {
          if (diag.preloadCompleteMs === null) {
            diag.preloadCompleteMs = Math.round(
              performance.now() - (photosEnteredAtRef.current ?? enteredAt),
            );
          }
          return;
        }
        // New photos arrived after a completed warm-up.
        diag.preloadCompleteMs = null;
        if (
          notReady.length > 0 &&
          preloadInFlightRef.current.size === 0 &&
          notReady.every((file) =>
            preloadFailedRef.current.has(thumbnailCacheKey(file)),
          )
        ) {
          // Everything left failed once; tiles retry on view.
          return;
        }
        // Network / memory conditions decide full warm vs window.
        const nav = navigator as Navigator & {
          connection?: { saveData?: boolean; effectiveType?: string };
          deviceMemory?: number;
        };
        const saveData = nav.connection?.saveData === true;
        const slowNetwork = ["slow-2g", "2g"].includes(
          nav.connection?.effectiveType ?? "",
        );
        const lowMemory =
          typeof nav.deviceMemory === "number" && nav.deviceMemory < 2;
        const estimatedBytes = eligible.reduce(
          (sum, file) => sum + (file.thumbnailSize ?? 15 * 1024),
          0,
        );
        const totalPhotos = categoryTotal ?? eligible.length;
        const fullWarm =
          !saveData &&
          !slowNetwork &&
          !lowMemory &&
          totalPhotos <= 160 &&
          estimatedBytes <= 10 * MIB;
        diag.preloadMode = fullWarm
          ? "full"
          : saveData || slowNetwork || lowMemory
            ? "save-data"
            : "batch";
        // Viewport window in album order (scroll handler keeps
        // it fresh; re-measure at most once a second here).
        if (performance.now() - lastRangeAt > 1000) {
          lastRangeAt = performance.now();
          refreshVisibleRange();
        }
        const scroll = scrollStateRef.current;
        if (performance.now() - scroll.lastAt > 350) scroll.velocity = 0;
        const visibleCount =
          scroll.lastVisible >= scroll.firstVisible && scroll.lastVisible >= 0
            ? scroll.lastVisible - scroll.firstVisible + 1
            : 15;
        const tilesPerScreen = Math.max(6, visibleCount);
        const aheadScreens =
          diag.preloadMode === "save-data"
            ? 2
            : 3 + Math.min(2, Math.floor(scroll.velocity));
        const ahead = tilesPerScreen * aheadScreens;
        const behind = tilesPerScreen;
        const windowStart =
          scroll.direction >= 0
            ? scroll.firstVisible - behind
            : scroll.firstVisible - ahead;
        const windowEnd =
          scroll.direction >= 0
            ? scroll.lastVisible + ahead
            : scroll.lastVisible + behind;
        // Fetch the next list page before scrolling reaches it.
        const paging = categoryPagingRef.current;
        if (
          paging?.hasNextPage &&
          !paging.isFetchingNextPage &&
          scroll.lastVisible >= files.length - tilesPerScreen * 2
        ) {
          void paging.fetchNextPage().catch(() => null);
        }
        // Every atlas batch preloads right after the first
        // screen (slot order = album order), not on scroll: the
        // extraction loop crops each batch into the session cache
        // and mounted tiles render immediately via the
        // cache-ready notification. One request per ~24 photos.
        if (manifest) {
          const notReadyIds = new Set(notReady.map((file) => file.id));
          for (const sheet of manifest.sheets) {
            const sheetKey = spriteKeyOf(sheet);
            if (
              spriteBitmapsRef.current.has(sheetKey) ||
              spriteBitmapPromisesRef.current.has(sheetKey) ||
              spriteFailedRef.current.has(sheetKey) ||
              !sheet.items.some((item) => notReadyIds.has(item.fileId))
            ) {
              continue;
            }
            void ensureSpriteBitmap(sheet).catch(() => {
              spriteFailedRef.current.add(sheetKey);
              clearSpriteBitmap(sheetKey);
            });
          }
        }
        const indexById = new Map(files.map((file, index) => [file.id, index]));
        const distanceOf = (file: FileItem) => {
          const index = indexById.get(file.id) ?? 0;
          if (index > scroll.lastVisible) {
            return (index - scroll.lastVisible) * (scroll.direction >= 0 ? 1 : 3);
          }
          if (index < scroll.firstVisible) {
            return (scroll.firstVisible - index) * (scroll.direction < 0 ? 1 : 3);
          }
          return 0;
        };
        const pending = notReady
          .filter((file) => {
            const key = thumbnailCacheKey(file);
            if (
              preloadInFlightRef.current.has(key) ||
              preloadFailedRef.current.has(key) ||
              thumbnailInFlight.has(key)
            ) {
              return false;
            }
            // Far atlas members wait for the extraction loop;
            // near ones may load directly (bitmap fetch merges).
            const entry = manifest?.itemsById.get(file.id);
            if (
              entry &&
              entry.item.fileSha256 === file.sha256 &&
              !spriteFailedRef.current.has(spriteKeyOf(entry.sheet)) &&
              distanceOf(file) > tilesPerScreen
            ) {
              return false;
            }
            return true;
          })
          .sort((a, b) => distanceOf(a) - distanceOf(b));
        const maxBackground =
          transferActiveRef.current || viewerOpenRef.current
            ? 1
            : diag.preloadMode === "save-data"
              ? 2
              : 3;
        let launched = 0;
        for (const file of pending) {
          if (cancelled) return;
          if (preloadInFlightRef.current.size >= maxBackground) break;
          const index = indexById.get(file.id) ?? 0;
          const inWindow = index >= windowStart && index <= windowEnd;
          if (!fullWarm && !inWindow) continue;
          // Fast scroll: do not spend slots on far tiles being
          // flown past; the landing area wins.
          if (scroll.velocity > 2.5 && !inWindow) continue;
          const nextScreen = distanceOf(file) <= tilesPerScreen;
          // Small album: full warm launches immediately after the
          // first screen (concurrency-capped), never idle-gated,
          // so a few seconds of browsing the first screen is
          // enough for everything below to be ready. Idle gating
          // only paces the beyond-window part of batch mode.
          if (
            !fullWarm &&
            !nextScreen &&
            performance.now() > preloadIdleGrantedUntilRef.current
          ) {
            requestIdleGrant();
            continue;
          }
          const key = thumbnailCacheKey(file);
          preloadInFlightRef.current.add(key);
          launched++;
          void loadThumbnailUrl(file, false, {
            priority: nextScreen ? 2 : 3,
            thumbnailOnly: true,
          })
            .then(() => {
              diagRef.current.prefetched++;
            })
            .catch(() => {
              preloadFailedRef.current.add(key);
            })
            .finally(() => {
              preloadInFlightRef.current.delete(key);
            });
        }
        await sleep(launched > 0 ? 60 : 180);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Scheduler reads refs for live state; deps restart it when
    // the album contents or atlas membership change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, categoryFiles, categoryTotal, forbidden, spriteInfo]);

  // After a successful image upload, generate the 320px thumbnail
  // from the local file (canvas re-encode, no original EXIF) and
  // store it as a linked private object. Best-effort: any failure
  // leaves the uploaded original untouched and thumbnails simply
  // generate in-browser on demand instead.
  // Store an already-generated thumbnail as the linked private
  // cloud thumbnail (best-effort; the original is never touched).
  async function backfillCloudThumbnail(
    file: FileItem,
    thumbnail: { blob: Blob; width: number; height: number },
  ) {
    try {
      if (thumbnail.blob.size > 512 * 1024) return;
      const bytes = new Uint8Array(await thumbnail.blob.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      if (!sha256) return;
      const result = await api.saveThumbnail({
        id: file.id,
        size: bytes.length,
        sha256,
        width: thumbnail.width,
        height: thumbnail.height,
        dataBase64: bytesToBase64(bytes),
      });
      if (result.ok) await invalidate();
    } catch {
      // Derived data only; on-demand generation still works.
    }
  }

  async function saveThumbnailBestEffort(local: File, fileId: string) {
    try {
      if (!isImageCandidate(local.name, local.type)) return;
      const head = new Uint8Array(
        await local.slice(0, 256 * 1024).arrayBuffer(),
      );
      const type = sniffImageType(head);
      if (!type) return;
      const dimensions = parseImageDimensions(head, type);
      if (
        dimensions &&
        dimensions.width * dimensions.height > MAX_DECODE_PIXELS
      ) {
        return;
      }
      const thumbnail = await makeThumbnail(local);
      if (thumbnail.blob.size > 512 * 1024) return;
      const bytes = new Uint8Array(await thumbnail.blob.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      if (!sha256) return;
      const result = await api.saveThumbnail({
        id: fileId,
        size: bytes.length,
        sha256,
        width: thumbnail.width,
        height: thumbnail.height,
        dataBase64: bytesToBase64(bytes),
      });
      if (result.ok) await invalidate();
    } catch {
      // Thumbnail storage is derived data; never fail the upload.
    }
  }

  /* ----- sprite sheet build / compare (v12 batches, v14 whole album) ----- */

  // Every active photo that already has a stored thumbnail, in
  // album order (newest first). Batches of SPRITE_BATCH_SIZE in
  // this order become slots 0, 1, 2, … Photos without a stored
  // thumbnail keep the existing per-photo path.
  function spriteAlbumCandidates(): FileItem[] {
    return allFiles
      .filter(
        (file) =>
          file.deletedAt === null &&
          file.category === "photo" &&
          file.hasThumbnail,
      )
      .slice()
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() ||
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime() ||
          a.name.localeCompare(b.name, "zh-CN"),
      );
  }
  function spriteBatchCandidates(): FileItem[] {
    return spriteAlbumCandidates().slice(0, SPRITE_BATCH_SIZE);
  }

  async function fetchThumbnailInfos(files: FileItem[]) {
    const result = await api.thumbnailFiles({
      ids: files.map((file) => file.id),
    });
    if (!result.ok) throw new StageError(result.stage, result.code, result.error);
    return new Map(result.items.map((item) => [item.id, item.thumbnail]));
  }

  async function fetchVerifiedThumbnailBytes(info: {
    url: string;
    size: number;
    sha256: string;
  }): Promise<Uint8Array> {
    const bytes = await fetchOriginalBytes(info.url, null, "缩略图");
    if (bytes.length !== info.size) {
      throw new StageError("thumbnail", "THUMBNAIL_SIZE_MISMATCH", "缩略图字节数与记录不一致。");
    }
    if ((await sha256Hex(bytes)) !== info.sha256) {
      throw new StageError("thumbnail", "THUMBNAIL_HASH_MISMATCH", "缩略图 SHA-256 与记录不一致。");
    }
    if (sniffImageType(bytes) !== "jpeg") {
      throw new StageError("thumbnail", "CONTENT_TYPE_REJECTED", "缩略图内容不是 JPEG。");
    }
    return bytes;
  }

  // Compose one batch from existing thumbnails and store it as
  // a private atlas in the given slot. Source bytes reuse the
  // session cache when the cached copy is the verified JPEG
  // thumbnail itself (preload already fetched it), so building
  // the follow-on batches costs no duplicate thumbnail requests;
  // atlas crops in cache fail the JPEG/SHA check and fall back
  // to one verified fetch. Never reads originals.
  async function buildSpriteBatch(candidates: FileItem[], batchSlot: number) {
    const infos = await fetchThumbnailInfos(candidates);
    const sources: {
      file: FileItem;
      blob: Blob;
      thumbSha256: string;
    }[] = [];
    let sourceBytes = 0;
    let skipped = 0;
    for (const file of candidates) {
      const info = infos.get(file.id);
      if (!info) {
        skipped++;
        continue;
      }
      let bytes: Uint8Array | null = null;
      const cachedUrl = thumbnailCache.peek(thumbnailCacheKey(file));
      if (cachedUrl) {
        try {
          const cached = new Uint8Array(
            await (await fetch(cachedUrl)).arrayBuffer(),
          );
          if (
            cached.length === info.size &&
            sniffImageType(cached) === "jpeg" &&
            (await sha256Hex(cached)) === info.sha256
          ) {
            bytes = cached;
          }
        } catch {
          bytes = null;
        }
      }
      if (!bytes) bytes = await fetchVerifiedThumbnailBytes(info);
      sourceBytes += bytes.length;
      sources.push({
        file,
        blob: new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }),
        thumbSha256: info.sha256,
      });
    }
    if (sources.length === 0) {
      throw new Error("本批照片的云端缩略图均不可用，未生成图集。");
    }
    const composed = await composeSpriteSheet(
      sources.map((source) => ({ fileId: source.file.id, blob: source.blob })),
    );
    const atlasBytes = new Uint8Array(await composed.blob.arrayBuffer());
    const atlasSha = await sha256Hex(atlasBytes);
    if (!atlasSha) throw new Error("当前浏览器不支持 SHA-256，无法保存图集。");
    const byId = new Map(sources.map((source) => [source.file.id, source]));
    const result = await api.saveSpriteSheet({
      batchSlot,
      format: composed.format,
      size: atlasBytes.length,
      sha256: atlasSha,
      width: composed.width,
      height: composed.height,
      cellSize: composed.cellSize,
      columns: composed.columns,
      rows: composed.rows,
      items: composed.items.map((item) => {
        const source = byId.get(item.fileId);
        return {
          fileId: item.fileId,
          x: item.x,
          y: item.y,
          width: item.width,
          height: item.height,
          aspect: item.aspect,
          fileSha256: source?.file.sha256 ?? "",
          thumbSha256: source?.thumbSha256 ?? "",
        };
      }),
      dataBase64: bytesToBase64(atlasBytes),
    });
    if (!result.ok) throw new StageError(result.stage, result.code, result.error);
    return { result, composed, sourceBytes, skipped };
  }

  // Manual rebuild: re-chunk the whole album into clean batches
  // (slots 0, 1, 2, …), then delete any leftover higher slots
  // from earlier fragmented auto-builds. Each batch switches
  // version only after the new atlas is confirmed server-side.
  async function buildSpriteSheet() {
    if (spriteBusy) return;
    const album = spriteAlbumCandidates().slice(
      0,
      SPRITE_BATCH_SIZE * SPRITE_MAX_AUTO_SHEETS,
    );
    if (album.length === 0) {
      showNotice("warn", "暂无带云端缩略图的照片可合成图集；先打开照片页生成缩略图后再试。");
      return;
    }
    setSpriteBusy("build");
    setSpriteBuildReport(null);
    try {
      const batches: FileItem[][] = [];
      for (let start = 0; start < album.length; start += SPRITE_BATCH_SIZE) {
        batches.push(album.slice(start, start + SPRITE_BATCH_SIZE));
      }
      let covered = 0;
      let totalBytes = 0;
      let sourceBytes = 0;
      let skipped = 0;
      for (let slot = 0; slot < batches.length; slot++) {
        const batch = batches[slot];
        if (!batch) continue;
        const built = await buildSpriteBatch(batch, slot);
        covered += built.result.itemCount;
        totalBytes += built.result.size;
        sourceBytes += built.sourceBytes;
        skipped += built.skipped;
      }
      // Remove leftover fragmented batches beyond the clean set.
      await refreshSpriteManifest();
      for (const sheet of spriteManifestRef.current?.sheets ?? []) {
        if (sheet.batchSlot >= batches.length) {
          await api.deleteSpriteSheet({ batchSlot: sheet.batchSlot });
        }
      }
      clearSpriteBitmap();
      spriteFailedRef.current.clear();
      await invalidate();
      const report =
        `全相册图集已生成：${covered} 张照片合成 ${batches.length} 张图集` +
        `（共 ${formatSize(totalBytes)}，每张 ${SPRITE_BATCH_SIZE} 张、288px 格子）；` +
        `源缩略图共 ${formatSize(sourceBytes)}` +
        `${skipped > 0 ? `，跳过 ${skipped} 张无可用缩略图` : ""}。` +
        `关闭 Space 重开后打开照片页，整册只需 ${batches.length} 次图集图片请求。`;
      setSpriteBuildReport(report);
      setDiagSnapshot(makeDiagSnapshot());
      showNotice("success", report);
    } catch (error) {
      showNotice("warn", `生成图集失败：${describeError(error)}。原件、缩略图与旧图集不受影响，相册继续逐张读取。`);
    } finally {
      setSpriteBusy(null);
    }
  }

  async function deleteSpriteSheet() {
    if (spriteBusy) return;
    setSpriteBusy("delete");
    try {
      const result = await api.deleteSpriteSheet({});
      if (!result.ok) throw new StageError(result.stage, result.code, result.error);
      clearSpriteBitmap();
      spriteFailedRef.current.clear();
      spriteManifestRef.current = null;
      await invalidate();
      showNotice("success", result.message);
    } catch (error) {
      showNotice("warn", `删除图集失败：${describeError(error)}`);
    } finally {
      setSpriteBusy(null);
    }
  }

  // Auto-build follow-on atlas batches (v14): any photo with a
  // stored thumbnail that no active atlas covers (e.g. photos
  // 25–38 behind the old first-batch-only atlas, or newly
  // uploaded photos) is composed into a new batch in the
  // background after the first screen displays, reusing
  // preloaded thumbnail bytes. This session already warms those
  // photos individually; the new atlas makes the NEXT open load
  // the whole album in one request per batch. Skipped on
  // save-data/slow networks (manual rebuild still available),
  // paused while a transfer or the viewer is active, one
  // attempt per uncovered set per session so a failure falls
  // back to individual thumbnails without looping.
  const spriteAutoAttemptedRef = useRef(new Set<string>());
  const spriteAutoRunningRef = useRef(false);
  useEffect(() => {
    if (view !== "photos" || forbidden || spriteBusy) return;
    // Only the full wall in default order defines atlas batches;
    // album/favorites subsets and alternate sorts reuse them.
    if (photoTab !== "all" || selectedAlbumId !== null) return;
    if (photoSortKey !== "upload" || photoSortDir !== -1 || search) return;
    if (!spriteManifestAttemptedRef.current) return;
    if (spriteAutoRunningRef.current) return;
    const manifest = spriteManifestRef.current;
    if ((manifest?.sheets.length ?? 0) >= SPRITE_MAX_AUTO_SHEETS) return;
    const uncovered = categoryFiles.filter(
      (file) =>
        file.deletedAt === null &&
        file.hasThumbnail &&
        manifest?.itemsById.get(file.id)?.item.fileSha256 !== file.sha256,
    );
    if (uncovered.length === 0) return;
    const nav = navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    if (
      nav.connection?.saveData === true ||
      ["slow-2g", "2g"].includes(nav.connection?.effectiveType ?? "")
    ) {
      return;
    }
    const signature = uncovered.map((file) => file.id).join(",");
    if (spriteAutoAttemptedRef.current.has(signature)) return;
    spriteAutoAttemptedRef.current.add(signature);
    spriteAutoRunningRef.current = true;
    const sleep = (ms: number) =>
      new Promise((resolve) => window.setTimeout(resolve, ms));
    void (async () => {
      try {
        const enteredAt = photosEnteredAtRef.current ?? performance.now();
        while (
          diagRef.current.firstScreenMs === null &&
          performance.now() - enteredAt < 2500
        ) {
          await sleep(150);
        }
        while (transferActiveRef.current || viewerOpenRef.current) {
          await sleep(500);
        }
        const usedSlots = new Set(
          (spriteManifestRef.current?.sheets ?? []).map(
            (sheet) => sheet.batchSlot,
          ),
        );
        for (
          let start = 0;
          start < uncovered.length;
          start += SPRITE_BATCH_SIZE
        ) {
          if (viewRef.current !== "photos") {
            // Left the album: allow a retry on return.
            spriteAutoAttemptedRef.current.delete(signature);
            return;
          }
          if (usedSlots.size >= SPRITE_MAX_AUTO_SHEETS) break;
          let slot = 0;
          while (usedSlots.has(slot)) slot++;
          usedSlots.add(slot);
          await buildSpriteBatch(
            uncovered.slice(start, start + SPRITE_BATCH_SIZE),
            slot,
          );
          diagRef.current.spriteAutoBuilt++;
          await refreshSpriteManifest();
          // Preload the new batch immediately so its tiles are
          // ready this session too, not only on the next open.
          const sheet = spriteManifestRef.current?.sheets.find(
            (candidate) => candidate.batchSlot === slot,
          );
          if (sheet) {
            void ensureSpriteBitmap(sheet).catch(() => {
              spriteFailedRef.current.add(spriteKeyOf(sheet));
              clearSpriteBitmap(spriteKeyOf(sheet));
            });
          }
          await sleep(200);
        }
        setDiagSnapshot(makeDiagSnapshot());
      } catch {
        // Fallback is the existing individual-thumbnail preload;
        // the signature guard prevents a retry loop this session.
      } finally {
        spriteAutoRunningRef.current = false;
      }
    })();
    // buildSpriteBatch/refreshSpriteManifest read refs + stable
    // helpers; deps cover album contents and manifest arrivals.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, categoryFiles, spriteInfo, forbidden, spriteBusy]);

  // Controlled old-vs-new comparison over the same batch, bypassing
  // memory/IndexedDB caches: individual thumbnails at the existing
  // concurrency of 2, then one atlas fetch + decode + crop of every
  // tile. This spends real network requests; results are reported
  // separately and do not pollute the live display diagnostics.
  async function runSpriteCompare() {
    if (spriteBusy) return;
    const candidates = spriteBatchCandidates();
    if (candidates.length === 0) {
      showNotice("warn", "暂无带云端缩略图的照片可对照。");
      return;
    }
    setSpriteBusy("compare");
    setSpriteCompareReport(null);
    try {
      const lines: string[] = [
        `对照批次：最新 ${candidates.length} 张带云端缩略图的照片（绕过内存/本机缓存，单次测量）。`,
      ];
      // Old scheme: one private request per thumbnail, max 2 at once.
      const infos = await fetchThumbnailInfos(candidates);
      const available = candidates.filter((file) => infos.get(file.id));
      let individualRequests = 0;
      let individualBytes = 0;
      let individualFirstMs: number | null = null;
      const individualStarted = performance.now();
      let cursor = 0;
      const worker = async () => {
        while (cursor < available.length) {
          const file = available[cursor++];
          if (!file) return;
          const info = infos.get(file.id);
          if (!info) continue;
          individualRequests++;
          const bytes = await fetchVerifiedThumbnailBytes(info);
          individualBytes += bytes.length;
          if (individualFirstMs === null) {
            individualFirstMs = Math.round(performance.now() - individualStarted);
          }
        }
      };
      await Promise.all([worker(), worker()]);
      const individualAllMs = Math.round(performance.now() - individualStarted);
      lines.push(
        `旧方案（逐张缩略图）：首张就绪 ${individualFirstMs ?? "—"} ms，全部就绪 ${individualAllMs} ms，` +
          `图片请求 ${individualRequests} 次，传输 ${formatSize(individualBytes)}。`,
      );
      // New scheme: one atlas request, one decode, crop every tile.
      await refreshSpriteManifest();
      const sheet = spriteManifestRef.current?.sheet;
      if (!sheet) {
        lines.push("新方案（图集）：尚未生成图集，先点「生成全相册图集」再对照。");
      } else {
        const atlasStarted = performance.now();
        const response = await fetch(sheet.url, { cache: "no-store" });
        if (!response.ok) {
          throw new StageError("download", `SPRITE_FETCH_HTTP_${response.status}`, "图集读取失败。");
        }
        const atlasBytes = new Uint8Array(await response.arrayBuffer());
        if (
          atlasBytes.length !== sheet.size ||
          (await sha256Hex(atlasBytes)) !== sheet.sha256 ||
          sniffImageType(atlasBytes) !== sheet.format
        ) {
          throw new StageError("download", "SPRITE_HASH_MISMATCH", "图集校验不一致。");
        }
        const decoded = await decodeSpriteSheet(
          new Blob([new Uint8Array(atlasBytes)], {
            type: sheet.format === "webp" ? "image/webp" : "image/jpeg",
          }),
        );
        try {
          let atlasFirstMs: number | null = null;
          for (const item of sheet.items) {
            await extractSpriteItem(decoded.bitmap, item);
            if (atlasFirstMs === null) {
              atlasFirstMs = Math.round(performance.now() - atlasStarted);
            }
          }
          const atlasAllMs = Math.round(performance.now() - atlasStarted);
          lines.push(
            `新方案（图集 v${sheet.version}）：首张就绪 ${atlasFirstMs ?? "—"} ms，全部就绪 ${atlasAllMs} ms，` +
              `图片请求 1 次，传输 ${formatSize(atlasBytes.length)}，解码 ${decoded.decodeMs} ms，` +
              `覆盖 ${sheet.itemCount} 张。`,
          );
          lines.push(
            `图集额外存储占用：${formatSize(sheet.size)}（单独统计）；` +
              `同批独立缩略图共 ${formatSize(individualBytes)}。`,
          );
        } finally {
          decoded.close();
        }
      }
      setSpriteCompareReport(lines);
    } catch (error) {
      showNotice("warn", `对照测试失败：${describeError(error)}`);
    } finally {
      setSpriteBusy(null);
    }
  }

  async function loadViewerImage(files: FileItem[], index: number) {
    const file = files[index];
    if (!file) return;
    const seq = ++viewerLoadSeqRef.current;
    if (viewerUrlRef.current) {
      URL.revokeObjectURL(viewerUrlRef.current);
      viewerUrlRef.current = null;
    }
    setViewer({
      files,
      index,
      status: "loading",
      url: null,
      error: null,
      progress:
        file.storageKind === "chunked"
          ? "正在逐片读取并校验原件…"
          : "正在读取并校验原件…",
      dimensions: null,
    });
    try {
      diagRef.current.originalRequests++;
      const { blob, dimensions } = await fetchVerifiedImageBlob(file, (text) => {
        if (viewerLoadSeqRef.current === seq) {
          setViewer((prev) =>
            prev && prev.files[prev.index]?.id === file.id
              ? { ...prev, progress: text }
              : prev,
          );
        }
      });
      if (
        dimensions &&
        dimensions.width * dimensions.height > MAX_DECODE_PIXELS
      ) {
        throw new ImagePreviewError(
          "decode",
          "PIXEL_LIMIT",
          `图片为 ${dimensions.width}×${dimensions.height}，像素过大，已停止在线解码以保护内存，可下载原件查看。`,
        );
      }
      const url = URL.createObjectURL(blob);
      if (viewerLoadSeqRef.current !== seq) {
        URL.revokeObjectURL(url);
        return;
      }
      viewerUrlRef.current = url;
      // Old photos without a stored capture time: supplement it
      // from the original the owner just opened (local EXIF read,
      // timestamp only, never GPS; no batch re-download).
      if (!file.capturedAt) {
        void readCaptureTimeIso(blob).then((capturedAt) => {
          if (!capturedAt) return;
          return api
            .setCapturedAt({ id: file.id, capturedAt })
            .then((result) => {
              if (result.ok) void invalidate();
            })
            .catch(() => null);
        });
      }
      setViewer({
        files,
        index,
        status: "ready",
        url,
        error: null,
        progress: null,
        dimensions,
      });
    } catch (error) {
      if (viewerLoadSeqRef.current !== seq) return;
      setViewer({
        files,
        index,
        status: "error",
        url: null,
        error: describeError(error),
        progress: null,
        dimensions: null,
      });
    }
  }

  function openPhotoViewer(file: FileItem) {
    // Paging stays inside the current filter: the album's filtered
    // photos on 照片， otherwise the photos visible in this folder /
    // search / 最近 / 收藏 list.
    const source = view === "photos" ? categoryFiles : visibleFiles;
    const photos = source.filter(
      (item) =>
        item.deletedAt === null &&
        item.category === "photo" &&
        isImageCandidate(item.name, item.mimeType),
    );
    const files = photos.some((item) => item.id === file.id)
      ? photos
      : [file];
    const index = Math.max(
      0,
      files.findIndex((item) => item.id === file.id),
    );
    if (scrollRestoreRef.current === null) {
      scrollRestoreRef.current = window.scrollY;
    }
    if (document.activeElement instanceof HTMLElement) {
      viewerFocusRef.current = document.activeElement;
    }
    void loadViewerImage(files, index);
  }

  function navigateViewer(direction: 1 | -1) {
    if (!viewer) return;
    const nextIndex = viewer.index + direction;
    if (nextIndex < 0 || nextIndex >= viewer.files.length) return;
    void loadViewerImage(viewer.files, nextIndex);
  }

  function closePhotoViewer() {
    viewerLoadSeqRef.current++;
    if (viewerUrlRef.current) {
      URL.revokeObjectURL(viewerUrlRef.current);
      viewerUrlRef.current = null;
    }
    setViewer(null);
    const restoreY = scrollRestoreRef.current;
    scrollRestoreRef.current = null;
    const focusTarget = viewerFocusRef.current;
    viewerFocusRef.current = null;
    window.requestAnimationFrame(() => {
      if (restoreY !== null) window.scrollTo(0, restoreY);
      // Return keyboard focus to the photo that opened the viewer.
      if (focusTarget && document.contains(focusTarget)) {
        focusTarget.focus({ preventScroll: true });
      }
    });
  }

  const previewUrlRef = useRef<string | null>(null);
  previewUrlRef.current = preview?.url ?? null;

  function closePreview() {
    if (previewUrlRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreview(null);
  }

  function previewTextKind(file: FileItem): "plain" | "markdown" | "csv" {
    const mime = (file.mimeType.split(";")[0] ?? "").trim().toLowerCase();
    const dot = file.name.lastIndexOf(".");
    const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : "";
    if (mime === "text/markdown" || ext === "md" || ext === "markdown") {
      return "markdown";
    }
    if (mime === "text/csv" || ext === "csv" || ext === "tsv") return "csv";
    return "plain";
  }

  async function openPreview(file: FileItem) {
    if (isImageCandidate(file.name, file.mimeType)) {
      openPhotoViewer(file);
      return;
    }
    const localKind = fileKind(file);
    if (localKind === "other") {
      // SVG/HTML, Office formats, BIN and other types without a
      // safe local preview are never rendered or executed; offer
      // details + original download instead. No external preview
      // service is ever called.
      setPreview({
        file,
        status: "ready",
        kind: "unsupported",
        textKind: null,
        text: null,
        truncated: false,
        url: null,
        note:
          fileVisualKind(file.name, file.mimeType) === "word" ||
          fileVisualKind(file.name, file.mimeType) === "excel" ||
          fileVisualKind(file.name, file.mimeType) === "ppt"
            ? "此平台没有安全的本地 Office 预览（不调用外部文档预览服务），请下载后在本地查看。"
            : null,
        error: null,
      });
      return;
    }
    setPreview({
      file,
      status: "loading",
      kind: "unsupported",
      textKind: null,
      text: null,
      truncated: false,
      url: null,
      note: null,
      error: null,
    });
    try {
      const result = await api.previewFile({ id: file.id });
      if (!result.ok) throw new StageError(result.stage, result.code, result.error);
      if (result.kind === "unsupported") {
        setPreview({
          file: result.file,
          status: "ready",
          kind: "unsupported",
          textKind: null,
          text: null,
          truncated: false,
          url: null,
          note: null,
          error: null,
        });
        return;
      }
      if (result.parts) {
        // Chunked original: verify every part + whole file while
        // collecting only what the preview needs (text capped,
        // media as Blob parts). Temporary Object URLs are
        // revoked on close.
        const blobParts: Blob[] = [];
        const textChunks: Uint8Array[] = [];
        let textBytes = 0;
        let textTruncated = false;
        const checked = await processParts(result.parts, async (bytes) => {
          if (result.kind === "text") {
            if (textBytes <= 1024 * 1024) {
              textChunks.push(new Uint8Array(bytes));
              textBytes += bytes.length;
            } else {
              textTruncated = true;
            }
          } else {
            blobParts.push(new Blob([new Uint8Array(bytes)]));
          }
        });
        if (checked.size !== result.file.size || checked.sha256 !== result.file.sha256) {
          throw new StageError(
            "download",
            "BROWSER_MISMATCH",
            "逐片读回后整文件字节数或 SHA-256 与基准不一致，已停止预览；原件和基准保留。",
          );
        }
        if (result.kind === "text") {
          const merged = new Uint8Array(textBytes);
          let offset = 0;
          for (const chunk of textChunks) {
            merged.set(chunk, offset);
            offset += chunk.length;
          }
          const full = decodeText(merged);
          const truncated = textTruncated || full.length > 200_000;
          setPreview({
            file: result.file,
            status: "ready",
            kind: "text",
            textKind: previewTextKind(result.file),
            text: truncated ? full.slice(0, 200_000) : full,
            truncated,
            url: null,
            note: null,
            error: null,
          });
          return;
        }
        const objectUrl = URL.createObjectURL(
          new Blob(blobParts, { type: result.file.mimeType }),
        );
        setPreview({
          file: result.file,
          status: "ready",
          kind: result.kind,
          textKind: null,
          text: null,
          truncated: false,
          url: objectUrl,
          note: null,
          error: null,
        });
        return;
      }
      if (result.kind === "text" && result.url) {
        let response: Response;
        try {
          response = await fetch(result.url, { cache: "no-store" });
        } catch {
          throw new StageError("download", "PREVIEW_FETCH_NETWORK", "浏览器读取原件失败（网络错误）。");
        }
        if (!response.ok) {
          throw new StageError(
            "download",
            `PREVIEW_FETCH_HTTP_${response.status}`,
            `浏览器读取原件失败（HTTP ${response.status}）。`,
          );
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const full = decodeText(bytes);
        const truncated = full.length > 200_000;
        setPreview({
          file: result.file,
          status: "ready",
          kind: "text",
          textKind: previewTextKind(result.file),
          text: truncated ? full.slice(0, 200_000) : full,
          truncated,
          url: null,
          note: null,
          error: null,
        });
        return;
      }
      // Single-object PDF/video/audio: stream from the private
      // authenticated URL (browser decoders + range where the
      // platform supports it); never a public or external link.
      setPreview({
        file: result.file,
        status: "ready",
        kind: result.kind,
        textKind: null,
        text: null,
        truncated: false,
        url: result.url,
        note: null,
        error: null,
      });
    } catch (error) {
      setPreview((prev) =>
        prev ? { ...prev, status: "error", error: describeError(error) } : prev,
      );
    }
  }

  async function fetchOriginalBytes(
    url: string,
    part: number | null,
    label = "原件",
  ): Promise<Uint8Array> {
    let response: Response;
    try {
      response = await fetch(url, { cache: "no-store" });
    } catch {
      throw new StageError(
        "download",
        "FETCH_NETWORK",
        `${part !== null ? `第 ${part} 片` : label}浏览器读取失败（网络错误），已停止。`,
        part,
      );
    }
    if (!response.ok) {
      throw new StageError(
        "download",
        `FETCH_HTTP_${response.status}`,
        `${part !== null ? `第 ${part} 片` : label}浏览器读取失败（HTTP ${response.status}），已停止。`,
        part,
      );
    }
    return new Uint8Array(await response.arrayBuffer());
  }

  // Fresh read of every part from private storage, in order, with
  // per-part size + SHA-256 verification and incremental whole-file
  // SHA-256. Never reuses upload cache, never concatenates Base64.
  async function processParts(
    parts: PartItem[],
    sink?: (bytes: Uint8Array, part: PartItem) => Promise<void>,
    onPartRead?: (part: number, total: number) => void,
  ): Promise<{ size: number; sha256: string; partsRead: number; elapsedMs: number }> {
    const startedAt = performance.now();
    const ordered = parts.slice().sort((a, b) => a.idx - b.idx);
    const wholeHash = new Sha256();
    let size = 0;
    for (const part of ordered) {
      const bytes = await fetchOriginalBytes(part.url, part.idx + 1);
      if (bytes.length !== part.size) {
        throw new StageError(
          "download",
          "PART_SIZE_MISMATCH",
          `第 ${part.idx + 1} 片读回 ${bytes.length} 字节，清单基准为 ${part.size} 字节，已停止处理与保存。`,
          part.idx + 1,
        );
      }
      const partSha = await sha256Hex(bytes);
      if (partSha === null) {
        throw new StageError(
          "download",
          "BROWSER_HASH_UNSUPPORTED",
          "当前浏览器不支持 SHA-256 计算，无法校验分片。",
          part.idx + 1,
        );
      }
      if (partSha !== part.sha256) {
        throw new StageError(
          "download",
          "PART_HASH_MISMATCH",
          `第 ${part.idx + 1} 片读回后 SHA-256 与清单基准不一致，已停止处理与保存；原件和基准保留。`,
          part.idx + 1,
        );
      }
      wholeHash.update(bytes);
      size += bytes.length;
      onPartRead?.(part.idx + 1, ordered.length);
      if (sink) await sink(bytes, part);
    }
    return {
      size,
      sha256: wholeHash.digestHex(),
      partsRead: ordered.length,
      elapsedMs: Math.round(performance.now() - startedAt),
    };
  }

  async function handleVerify(file: FileItem) {
    if (verifyingId) return;
    setVerifyingId(file.id);
    const key = `transfer-${++transferKey.current}`;
    upsertTransfer({
      key,
      name: file.name,
      kind: "verify",
      status: "active",
      progress: null,
      detail: "正在逐片读回校验…",
      error: null,
      canPause: false,
      retry: null,
    });
    const startedAt = performance.now();
    try {
      const result = await api.verifyOriginal({ id: file.id });
      if (!result.ok) throw new StageError(result.stage, result.code, result.error);
      if (result.serverStatus === "mismatch") {
        updateAcceptance(file.id, file.name, (record) => ({
          ...record,
          totalSize: file.size,
          chunkCount: file.chunkCount,
          verification: {
            status: "服务端校验不一致，已停止",
            partsVerified: 0,
            elapsedMs: Math.round(performance.now() - startedAt),
            checkedAt: new Date().toISOString(),
            failure: {
              part: null,
              stage: result.stage,
              code: result.code ?? "MISMATCH",
              message: result.message,
              at: new Date().toISOString(),
            },
          },
        }));
        patchTransfer(key, {
          status: "error",
          detail: "校验不一致，已停止。",
          error: result.message,
          retry: () => void handleVerify(file),
        });
        showNotice("error", `「${file.name}」校验不一致，详情见文件详情。`);
        return;
      }
      if (!result.browserCheck) {
        patchTransfer(key, {
          status: "error",
          detail: "浏览器校验未能启动。",
          error: result.message,
          retry: () => void handleVerify(file),
        });
        showNotice("warn", `「${file.name}」浏览器校验未能启动，可重试。`);
        return;
      }
      const { parts, guard } = result.browserCheck;
      let checked: Awaited<ReturnType<typeof processParts>>;
      try {
        checked = await processParts(parts, undefined, (part, total) =>
          patchTransfer(key, {
            progress: total > 0 ? part / total : null,
            detail: `正在逐片读回校验（${part}/${total} 片）…`,
          }),
        );
      } catch (error) {
        const failure = failureRecord(error);
        await api.recordBrowserFailure({ id: file.id, code: failure.code, guard }).catch(() => null);
        updateAcceptance(file.id, file.name, (record) => ({
          ...record,
          totalSize: file.size,
          chunkCount: file.chunkCount,
          verification: {
            status: "浏览器逐片读回失败，已停止",
            partsVerified: 0,
            elapsedMs: Math.round(performance.now() - startedAt),
            checkedAt: new Date().toISOString(),
            failure,
          },
        }));
        throw error;
      }
      const recorded = await api.recordBrowserVerification({
        id: file.id,
        size: checked.size,
        sha256: checked.sha256,
        guard,
      });
      if (!recorded.ok) throw new StageError(recorded.stage, recorded.code, recorded.error);
      updateAcceptance(file.id, file.name, (record) => ({
        ...record,
        totalSize: file.size,
        chunkCount: file.chunkCount,
        verification: {
          status: recorded.matched ? "浏览器逐片读回校验一致" : "浏览器逐片读回校验不一致",
          partsVerified: checked.partsRead,
          elapsedMs: Math.round(performance.now() - startedAt),
          checkedAt: new Date().toISOString(),
          failure: recorded.matched
            ? null
            : {
                part: null,
                stage: "download",
                code: "BROWSER_MISMATCH",
                message: recorded.message,
                at: new Date().toISOString(),
              },
        },
      }));
      patchTransfer(key, {
        status: recorded.matched ? "done" : "error",
        progress: 1,
        detail: recorded.matched
          ? `校验一致（${checked.partsRead} 片，${formatElapsed(Math.round(performance.now() - startedAt))}）。`
          : "校验不一致，原件与基准保留。",
        error: recorded.matched ? null : recorded.message,
        retry: recorded.matched ? null : () => void handleVerify(file),
      });
      showNotice(
        recorded.matched ? "success" : "error",
        recorded.matched
          ? `「${file.name}」校验一致。`
          : `「${file.name}」校验不一致，已保留原件与基准。`,
      );
      if (detailsFile?.id === file.id) setDetailsFile(recorded.file);
    } catch (error) {
      patchTransfer(key, {
        status: "error",
        detail: "复核失败。",
        error: describeError(error),
        retry: () => void handleVerify(file),
      });
      showNotice("error", describeError(error));
    } finally {
      setVerifyingId(null);
      await invalidate();
    }
  }

  // Download = verify every part + whole-file SHA-256, then save one
  // original locally (streaming to a chosen file when supported,
  // otherwise Blob parts handed to the browser download).
  async function handleDownload(file: FileItem, options?: { forceFallback?: boolean }) {
    if (downloadingId) return;
    setLocalSaveFallback(null);
    let pickerPromise: Promise<LocalFileHandle> | null = null;
    if (!options?.forceFallback && typeof window.showSaveFilePicker === "function") {
      try {
        pickerPromise = window.showSaveFilePicker({ suggestedName: file.name });
      } catch {
        pickerPromise = null;
      }
    }
    setDownloadingId(file.id);
    const key = `transfer-${++transferKey.current}`;
    upsertTransfer({
      key,
      name: file.name,
      kind: "download",
      status: "active",
      progress: 0,
      detail: "正在逐片读回、校验并保存…",
      error: null,
      canPause: false,
      retry: null,
    });
    const startedAt = performance.now();
    const method = pickerPromise
      ? "逐片写入所选本机文件（File System Access）"
      : "浏览器下载（Blob 分片，无整文件合并副本）";
    let writable: LocalWritable | null = null;
    let partsRead = 0;
    const saveDownloadRecord = (
      status: string,
      failure: FailureRecord | null,
      finished: boolean,
    ) =>
      updateAcceptance(file.id, file.name, (record) => ({
        ...record,
        totalSize: file.size,
        chunkCount: file.chunkCount,
        download: {
          status,
          method,
          partsRead,
          elapsedMs: Math.round(performance.now() - startedAt),
          finishedAt: finished ? new Date().toISOString() : null,
          failure,
        },
      }));
    try {
      if (pickerPromise) {
        let handle: LocalFileHandle;
        try {
          handle = await pickerPromise;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            patchTransfer(key, { status: "done", detail: "已取消保存。", progress: 0 });
            showNotice("warn", `已取消保存「${file.name}」。`);
            return;
          }
          throw new StageError(
            "download",
            "LOCAL_SAVE_PICKER_FAILED",
            "打开本机保存位置失败，未开始下载。可改用浏览器下载方式重试。",
          );
        }
        try {
          writable = await handle.createWritable();
        } catch {
          throw new StageError(
            "download",
            "LOCAL_SAVE_OPEN_FAILED",
            "无法打开所选本机文件写入（权限或空间受限），已停止，未写入。可换一个保存位置，或改用浏览器下载方式。",
          );
        }
      }
      saveDownloadRecord("正在逐片读回、校验并保存到本机", null, false);
      activeOperationRef.current = {
        recordId: file.id,
        kind: "download",
        armedPausePoint: 0,
        serverConfirmed: [],
        inFlightPart: null,
        manualPauseRequested: false,
      };
      const result = await api.downloadFile({ id: file.id });
      if (!result.ok) throw new StageError(result.stage, result.code, result.error);
      const blobParts: Blob[] = [];
      let checked: Awaited<ReturnType<typeof processParts>>;
      try {
        checked = await processParts(
          result.parts,
          async (bytes, part) => {
            if (writable) {
              try {
                await writable.write(bytes);
              } catch {
                throw new StageError(
                  "download",
                  "LOCAL_SAVE_WRITE_FAILED",
                  `第 ${part.idx + 1} 片写入本机文件失败（空间或权限受限），已停止并丢弃未完成文件；云盘原件保留。`,
                  part.idx + 1,
                );
              }
            } else {
              blobParts.push(new Blob([new Uint8Array(bytes)]));
            }
          },
          (part, total) => {
            partsRead = part;
            if (activeOperationRef.current) {
              activeOperationRef.current.inFlightPart = part;
            }
            patchTransfer(key, {
              progress: total > 0 ? part / total : null,
              detail: `正在逐片读回、校验并保存（${part}/${total} 片）…`,
            });
          },
        );
      } catch (error) {
        const failure = failureRecord(error);
        await api
          .recordBrowserFailure({ id: file.id, code: failure.code, guard: result.guard })
          .catch(() => null);
        throw error;
      }
      partsRead = checked.partsRead;
      const recorded = await api.recordBrowserVerification({
        id: file.id,
        size: checked.size,
        sha256: checked.sha256,
        guard: result.guard,
      });
      if (!recorded.ok) throw new StageError(recorded.stage, recorded.code, recorded.error);
      if (!recorded.matched) {
        throw new StageError("download", "BROWSER_MISMATCH", recorded.message);
      }
      const elapsedMs = Math.round(performance.now() - startedAt);
      if (writable) {
        try {
          await writable.close();
          writable = null;
        } catch {
          throw new StageError(
            "download",
            "LOCAL_SAVE_CLOSE_FAILED",
            "逐片校验一致，但关闭本机文件失败，保存未确认完成；云盘原件保留，可重新下载。",
          );
        }
        saveDownloadRecord("已逐片校验并写入所选本机文件", null, true);
        patchTransfer(key, {
          status: "done",
          progress: 1,
          detail: `已保存到本机（${checked.partsRead} 片校验一致，${formatElapsed(elapsedMs)}）。`,
        });
        showNotice("success", `已下载「${file.name}」，校验一致。`);
      } else {
        saveBlob(new Blob(blobParts, { type: result.file.mimeType }), result.file.name);
        saveDownloadRecord("已逐片校验并交给浏览器下载（落盘未确认）", null, true);
        patchTransfer(key, {
          status: "done",
          progress: 1,
          detail: `已交给浏览器下载（${checked.partsRead} 片校验一致，${formatElapsed(elapsedMs)}）。`,
        });
        showNotice("success", `已下载「${file.name}」，校验一致。`);
      }
    } catch (error) {
      if (writable) {
        await writable.abort().catch(() => null);
        writable = null;
      }
      const failure = failureRecord(error);
      saveDownloadRecord("下载/保存到本机失败，已停止", failure, true);
      patchTransfer(key, {
        status: "error",
        detail: "下载失败，已停止保存。",
        error: describeError(error),
        retry: () => void handleDownload(file, options),
      });
      if (
        error instanceof StageError &&
        (error.code === "LOCAL_SAVE_PICKER_FAILED" ||
          error.code === "LOCAL_SAVE_OPEN_FAILED" ||
          error.code === "LOCAL_SAVE_WRITE_FAILED" ||
          error.code === "LOCAL_SAVE_CLOSE_FAILED")
      ) {
        setLocalSaveFallback(file);
      }
      showNotice("error", describeError(error));
    } finally {
      activeOperationRef.current = null;
      setDownloadingId(null);
      await invalidate();
    }
  }

  // Batch ZIP download (V6): manifest from the backend (safe
  // relative paths, folder structure preserved), then each
  // original is read through the existing authenticated
  // per-file path, verified part by part + whole-file SHA-256,
  // and streamed into the archive. With File System Access the
  // ZIP streams straight to the chosen local file (one file in
  // flight, bounded memory, ZIP64 for large totals); without
  // it, archives are capped by device memory and split into
  // sequential ZIP downloads. A failed/cancelled pack discards
  // the partial archive; cloud files are never affected.
  async function handleZipDownload(request: {
    fileIds?: string[];
    folderIds?: string[];
    albumId?: string | null;
    suggestedName?: string;
  }) {
    if (zipBusy || downloadingId !== null) return;
    // Open the save picker synchronously in the click gesture.
    let pickerPromise: Promise<LocalFileHandle> | null = null;
    if (typeof window.showSaveFilePicker === "function") {
      try {
        pickerPromise = window.showSaveFilePicker({
          suggestedName: `${sanitizeZipSegment(request.suggestedName ?? "云盘文件")}.zip`,
        });
      } catch {
        pickerPromise = null;
      }
    }
    setZipBusy(true);
    zipCancelRef.current = false;
    const key = `transfer-${++transferKey.current}`;
    upsertTransfer({
      key,
      name: `${request.suggestedName ?? "云盘文件"}.zip`,
      kind: "download",
      status: "active",
      progress: 0,
      detail: "正在准备打包清单…",
      error: null,
      canPause: false,
      canCancel: true,
      retry: null,
    });
    const failures: string[] = [];
    try {
      const manifest = await api.downloadManifest({
        fileIds: request.fileIds ?? [],
        folderIds: request.folderIds ?? [],
        albumId: request.albumId ?? null,
      });
      if (!manifest.ok) {
        throw new StageError(manifest.stage, manifest.code, manifest.error);
      }
      const entries = manifest.entries;
      const zipBaseName = sanitizeZipSegment(
        request.suggestedName ?? manifest.label,
      );
      patchTransfer(key, {
        name: `${zipBaseName}.zip`,
        detail: `共 ${entries.length} 个文件（${formatSize(manifest.totalBytes)}），正在逐个校验并打包…`,
      });

      const packBatch = async (
        batch: typeof entries,
        sink: { write: (bytes: Uint8Array) => Promise<void> },
        progressBase: number,
        progressTotal: number,
        doneCountBase: number,
      ): Promise<number> => {
        const writer = new ZipWriter(sink);
        let doneBytes = progressBase;
        let doneCount = doneCountBase;
        for (const entry of batch) {
          if (zipCancelRef.current) {
            throw new StageError("download", "ZIP_CANCELLED", "已取消打包，未保存不完整的 ZIP，云盘文件不受影响。");
          }
          patchTransfer(key, {
            progress: progressTotal > 0 ? doneBytes / progressTotal : null,
            detail: `正在打包 ${doneCount + 1}/${entries.length}：「${entry.file.name}」（逐片校验原件）…`,
          });
          const result = await api.downloadFile({ id: entry.file.id });
          if (!result.ok) {
            failures.push(`「${entry.file.name}」：${result.error}`);
            throw new StageError(result.stage, result.code, result.error);
          }
          let checked: Awaited<ReturnType<typeof processParts>> | null = null;
          await writer.addEntry(
            entry.path,
            entry.file.size,
            new Date(entry.file.updatedAt),
            async (write) => {
              checked = await processParts(result.parts, async (bytes) => {
                if (zipCancelRef.current) {
                  throw new StageError("download", "ZIP_CANCELLED", "已取消打包，未保存不完整的 ZIP，云盘文件不受影响。");
                }
                await write(bytes);
              });
            },
          );
          if (
            !checked ||
            (checked as { sha256: string }).sha256 !== result.sha256 ||
            (checked as { size: number }).size !== result.size
          ) {
            failures.push(`「${entry.file.name}」：整文件校验不一致`);
            throw new StageError(
              "download",
              "BROWSER_MISMATCH",
              `「${entry.file.name}」逐片读回后整文件校验不一致，已停止打包并丢弃不完整的 ZIP；原件与基准保留。`,
            );
          }
          const recorded = await api
            .recordBrowserVerification({
              id: entry.file.id,
              size: (checked as { size: number }).size,
              sha256: (checked as { sha256: string }).sha256,
              guard: result.guard,
            })
            .catch(() => null);
          if (recorded && !recorded.ok) {
            // Verification bookkeeping only; bytes already matched.
          }
          doneBytes += entry.file.size;
          doneCount++;
          patchTransfer(key, {
            progress: progressTotal > 0 ? doneBytes / progressTotal : null,
            detail: `已打包 ${doneCount}/${entries.length} 个文件…`,
          });
        }
        await writer.finish();
        return doneCount;
      };

      if (pickerPromise) {
        let handle: LocalFileHandle;
        try {
          handle = await pickerPromise;
        } catch (error) {
          if (error instanceof DOMException && error.name === "AbortError") {
            patchTransfer(key, { status: "done", detail: "已取消保存。", progress: 0, canCancel: false });
            showNotice("warn", "已取消打包下载。");
            return;
          }
          throw new StageError(
            "download",
            "LOCAL_SAVE_PICKER_FAILED",
            "打开本机保存位置失败，未开始打包。可换一个保存位置重试。",
          );
        }
        const writable = await handle.createWritable();
        try {
          await packBatch(
            entries,
            { write: (bytes) => writable.write(bytes) },
            0,
            manifest.totalBytes,
            0,
          );
          await writable.close();
        } catch (error) {
          await writable.abort().catch(() => null);
          throw error;
        }
        patchTransfer(key, {
          status: "done",
          progress: 1,
          canCancel: false,
          detail: `打包完成：${entries.length} 个文件（${formatSize(manifest.totalBytes)}）已流式写入本机 ZIP，逐个校验一致。`,
        });
        showNotice("success", `已打包下载 ${entries.length} 个文件，校验一致。`);
      } else {
        // Blob fallback: cap each archive by device memory and
        // split sequentially; each ZIP is handed to the browser
        // download as soon as it is complete.
        const deviceMemory =
          (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
        const cap = Math.min(
          512 * MIB,
          Math.max(128 * MIB, deviceMemory * 128 * MIB),
        );
        const batches: (typeof entries)[] = [];
        let current: typeof entries = [];
        let currentBytes = 0;
        for (const entry of entries) {
          if (
            current.length > 0 &&
            currentBytes + entry.file.size > cap
          ) {
            batches.push(current);
            current = [];
            currentBytes = 0;
          }
          current.push(entry);
          currentBytes += entry.file.size;
        }
        if (current.length > 0) batches.push(current);
        let doneCount = 0;
        let doneBytes = 0;
        for (let index = 0; index < batches.length; index++) {
          const batch = batches[index];
          if (!batch) continue;
          const parts: Blob[] = [];
          doneCount = await packBatch(
            batch,
            {
              write: async (bytes) => {
                parts.push(new Blob([new Uint8Array(bytes)]));
              },
            },
            doneBytes,
            manifest.totalBytes,
            doneCount,
          );
          doneBytes += batch.reduce((sum, entry) => sum + entry.file.size, 0);
          const suffix = batches.length > 1 ? ` (${index + 1})` : "";
          saveBlob(
            new Blob(parts, { type: "application/zip" }),
            `${zipBaseName}${suffix}.zip`,
          );
          if (batches.length > 1) {
            patchTransfer(key, {
              detail: `第 ${index + 1}/${batches.length} 个 ZIP 已交给浏览器下载（本机不支持流式写入，按内存分批），继续打包…`,
            });
          }
        }
        patchTransfer(key, {
          status: "done",
          progress: 1,
          canCancel: false,
          detail:
            batches.length > 1
              ? `打包完成：${entries.length} 个文件分为 ${batches.length} 个 ZIP 交给浏览器下载（逐个校验一致）。`
              : `打包完成：${entries.length} 个文件已交给浏览器下载为 ZIP，逐个校验一致。`,
        });
        showNotice("success", `已打包下载 ${entries.length} 个文件，校验一致。`);
      }
    } catch (error) {
      const cancelled =
        error instanceof StageError && error.code === "ZIP_CANCELLED";
      patchTransfer(key, {
        status: cancelled ? "done" : "error",
        canCancel: false,
        detail: cancelled
          ? "已取消打包，未保存不完整的 ZIP。"
          : `打包失败，已丢弃不完整的 ZIP${failures.length > 0 ? `；失败项：${failures.join("；")}` : ""}。云盘文件不受影响。`,
        error: cancelled ? null : describeError(error),
        retry: cancelled ? null : () => void handleZipDownload(request),
      });
      showNotice(cancelled ? "warn" : "error", describeError(error));
    } finally {
      setZipBusy(false);
      zipCancelRef.current = false;
      await invalidate();
    }
  }

  /* ---------- file management actions ---------- */

  async function runBatch(
    action: () => Promise<{ ok: boolean; message?: string; error?: string; code?: string; stage?: string }>,
    clearSelection = true,
  ): Promise<boolean> {
    if (busyAction) return false;
    setBusyAction(true);
    try {
      const result = await action();
      if (!result.ok) {
        throw new StageError(result.stage ?? "backend", result.code ?? "ERROR", result.error ?? "操作失败。");
      }
      if (result.message) showNotice("success", result.message);
      if (clearSelection) {
        setSelectedFiles(new Set());
        setSelectedFolders(new Set());
      }
      await invalidate();
      return true;
    } catch (error) {
      showNotice("error", describeError(error));
      await invalidate();
      return false;
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateFolder() {
    const name = newFolderName.trim();
    if (!name) {
      showNotice("warn", "请输入文件夹名。");
      return;
    }
    const ok = await runBatch(
      () =>
        api.createFolder({
          name,
          parentId: view === "all" && !searching ? currentFolderId : null,
        }),
      false,
    );
    if (ok) {
      setNewFolderOpen(false);
      setNewFolderName("");
    }
  }

  async function handleRename(onConflict: "fail" | "keep_both") {
    if (!renameTarget) return;
    const name = renameValue.trim();
    if (!name) {
      showNotice("warn", "请输入新名称。");
      return;
    }
    setBusyAction(true);
    try {
      const result =
        renameTarget.kind === "file"
          ? await api.renameFile({ id: renameTarget.id, name, onConflict })
          : await api.renameFolder({ id: renameTarget.id, name });
      if (!result.ok) {
        if (result.code === "DUPLICATE_NAME" && renameTarget.kind === "file") {
          setRenameConflict(result.error);
          return;
        }
        throw new StageError(result.stage, result.code, result.error);
      }
      showNotice("success", result.message);
      setRenameTarget(null);
      setRenameConflict(null);
      await invalidate();
    } catch (error) {
      showNotice("error", describeError(error));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleMove(folderId: string | null) {
    if (!moveTarget) return;
    const { fileIds, folderId: movingFolderId } = moveTarget;
    setMoveTarget(null);
    if (movingFolderId) {
      await runBatch(() => api.moveFolder({ id: movingFolderId, parentId: folderId }));
    }
    if (fileIds.length > 0) {
      await runBatch(() => api.moveFiles({ ids: fileIds, folderId }));
    }
  }

  async function openDetails(file: FileItem) {
    setDetailsFile(file);
    setDetailsChunks(null);
    try {
      const result = await api.getFileDetails({ id: file.id });
      if (result.ok) {
        setDetailsFile(result.file);
        setDetailsChunks(result.chunks);
      }
    } catch {
      // Details still show list-level info; chunk list stays loading.
    }
  }

  async function handlePurge() {
    if (!purgeTarget) return;
    const target = purgeTarget;
    setPurgeTarget(null);
    if (target.kind === "files") {
      await runBatch(() => api.purgeFiles({ ids: target.ids }));
    } else if (target.kind === "folder") {
      await runBatch(() => api.purgeFolder({ id: target.id }));
    } else {
      await runBatch(() => api.emptyTrash({ confirm: true }));
    }
  }

  async function handleRestoreFolder(folder: FolderItem) {
    setBusyAction(true);
    try {
      let result = await api.restoreFolder({ id: folder.id, onConflict: "fail" });
      if (!result.ok && result.code === "DUPLICATE_NAME") {
        const choice = await askDuplicate(folder.name);
        if (choice === "cancel") {
          showNotice("warn", "已取消还原，未覆盖同名文件夹。");
          return;
        }
        result = await api.restoreFolder({ id: folder.id, onConflict: "keep_both" });
      }
      if (!result.ok) throw new StageError(result.stage, result.code, result.error);
      showNotice("success", result.message);
      setSelectedFolders(new Set());
      await invalidate();
    } catch (error) {
      showNotice("error", describeError(error));
    } finally {
      setBusyAction(false);
    }
  }

  async function copyHash(sha256: string) {
    try {
      await navigator.clipboard.writeText(sha256);
      showNotice("success", "SHA-256 已复制。");
    } catch {
      showNotice("warn", "复制失败，请长按或选中哈希文本手动复制。");
    }
  }

  /* ---------- V6 custom albums ---------- */

  function switchPhotoTab(tab: "all" | "albums" | "favorites") {
    setPhotoTab(tab);
    if (tab !== "albums") setSelectedAlbumId(null);
    setSelectedFiles(new Set());
    setPhotoSelectMode(false);
    setMenu(null);
  }

  function openAlbum(albumId: string) {
    setPhotoTab("albums");
    setSelectedAlbumId(albumId);
    setSelectedFiles(new Set());
    setPhotoSelectMode(false);
    setSearch("");
    window.scrollTo(0, 0);
  }

  async function handleAlbumNameSubmit() {
    if (!albumNameTarget) return;
    const name = albumNameValue.trim();
    if (!name) {
      showNotice("warn", "请输入相册名。");
      return;
    }
    setBusyAction(true);
    try {
      if (albumNameTarget.kind === "create") {
        const result = await api.createAlbum({ name });
        if (!result.ok) throw new StageError(result.stage, result.code, result.error);
        const pending = pendingAlbumAddRef.current;
        pendingAlbumAddRef.current = [];
        if (pending.length > 0) {
          const added = await api.addPhotosToAlbum({
            albumId: result.album.id,
            fileIds: pending,
          });
          if (!added.ok) throw new StageError(added.stage, added.code, added.error);
          showNotice("success", `相册「${name}」已创建，${added.message}`);
          setPhotoSelectMode(false);
        } else {
          showNotice("success", result.message);
        }
        setAlbumNameTarget(null);
        await invalidate();
        openAlbum(result.album.id);
      } else {
        const result = await api.renameAlbum({ id: albumNameTarget.id, name });
        if (!result.ok) throw new StageError(result.stage, result.code, result.error);
        showNotice("success", result.message);
        setAlbumNameTarget(null);
        await invalidate();
      }
    } catch (error) {
      showNotice("error", describeError(error));
    } finally {
      setBusyAction(false);
    }
  }

  async function handleDeleteAlbum() {
    if (!albumDeleteTarget) return;
    const target = albumDeleteTarget;
    setAlbumDeleteTarget(null);
    const ok = await runBatch(() => api.deleteAlbum({ id: target.id }), false);
    if (ok && selectedAlbumId === target.id) {
      setSelectedAlbumId(null);
      setSelectedFiles(new Set());
      setPhotoSelectMode(false);
    }
  }

  async function handleAddSelectedToAlbum(albumId: string) {
    const ids = [...selectedFiles];
    if (ids.length === 0) return;
    setAddToAlbumOpen(false);
    await runBatch(() => api.addPhotosToAlbum({ albumId, fileIds: ids }));
    setPhotoSelectMode(false);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((dir) => (dir === 1 ? -1 : 1));
    } else {
      setSortKey(key);
      setSortDir(key === "name" ? 1 : -1);
    }
  }

  function openFolder(folder: FolderItem) {
    setView("all");
    setSearch("");
    setCurrentFolderId(folder.id);
    setSelectedFiles(new Set());
    setSelectedFolders(new Set());
    setPhotoSelectMode(false);
    setMenu(null);
    window.scrollTo(0, 0);
  }

  function switchView(next: View) {
    if (next === view) return;
    // Remember where we were; 文件 also keeps its folder, so
    // returning restores the original directory + scroll position.
    scrollPositionsRef.current[view] = window.scrollY;
    pendingScrollRestoreRef.current = next;
    setView(next);
    // Search and selection belong to one category only.
    setSearch("");
    setSelectedFiles(new Set());
    setSelectedFolders(new Set());
    setPhotoSelectMode(false);
    setMenu(null);
  }

  const selectionCount = selectedFiles.size + selectedFolders.size;
  const activeTransfers = transfers.filter(
    (item) => item.status === "active" || item.status === "paused" || item.status === "error",
  );
  const doneTransfers = transfers.filter((item) => item.status === "done");
  const transferPanelOpen =
    transferOpen ?? (activeTransfers.length > 0 || tasks.length > 0);
  const isEmptyArea =
    inAlbumList
      ? false
      : category !== null
      ? list.data?.ok &&
        !categoryQuery.isPending &&
        !categoryError &&
        categoryFiles.length === 0
      : view === "all"
        ? list.data?.ok &&
          !filePageQuery.isPending &&
          !filePageError &&
          filePageFiles.length === 0 &&
          visibleFolders.length === 0
        : list.data?.ok &&
          visibleFiles.length === 0 &&
          visibleFolders.length === 0;

  // Album groups by local date (upload date by default, EXIF
  // capture date when sorting by capture time; name sort is one
  // ungrouped wall). Server order is preserved within groups.
  const photoGroups = useMemo(() => {
    if (view !== "photos" || inAlbumList) return [];
    if (photoSortKey === "name") {
      return categoryFiles.length > 0
        ? [{ key: "by-name", iso: categoryFiles[0]?.createdAt ?? "", files: categoryFiles }]
        : [];
    }
    const groups: { key: string; iso: string; files: FileItem[] }[] = [];
    for (const file of categoryFiles) {
      const iso =
        photoSortKey === "captured"
          ? file.capturedAt ?? file.createdAt
          : file.createdAt;
      const key = localDateKey(iso);
      const last = groups[groups.length - 1];
      if (last && last.key === key) last.files.push(file);
      else groups.push({ key, iso, files: [file] });
    }
    return groups;
  }, [view, inAlbumList, categoryFiles, photoSortKey]);

  /* ----- appearance actions ----- */
  // First-run picker only for a brand-new deployment: no saved
  // choice, an empty drive, never seen on this device. The in-use
  // drive (files present) is never forced into a popup.
  const firstRunSeen = (() => {
    try {
      return window.localStorage.getItem(APPEARANCE_SEEN_KEY) === "1";
    } catch {
      return false;
    }
  })();
  const showFirstRun =
    !firstRunDismissed &&
    !firstRunSeen &&
    appearanceSaved === false &&
    !forbidden &&
    list.data?.ok === true &&
    list.data.count === 0 &&
    tasks.length === 0;
  useEffect(() => {
    if (list.data?.ok && list.data.count > 0) {
      try {
        window.localStorage.setItem(APPEARANCE_SEEN_KEY, "1");
      } catch {
        // The empty-drive condition still guards the picker.
      }
    }
  }, [list.data]);

  const finishFirstRun = (choice: Appearance) => {
    try {
      window.localStorage.setItem(APPEARANCE_SEEN_KEY, "1");
    } catch {
      // Saving the choice itself still prevents a repeat.
    }
    setFirstRunDismissed(true);
    persistAppearance(choice);
  };

  const openSettings = () => {
    settingsSnapshotRef.current = appearanceRef.current;
    setDiagSnapshot(makeDiagSnapshot());
    refreshCacheUsage();
    setSettingsOpen(true);
    window.requestAnimationFrame(() =>
      settingsScrollRef.current?.scrollTo(0, 0),
    );
  };
  // Keep preload diagnostics live while settings are open, so
  // ready/total and completion time can be watched directly.
  useEffect(() => {
    if (!settingsOpen) return;
    const timer = window.setInterval(
      () => setDiagSnapshot(makeDiagSnapshot()),
      1000,
    );
    return () => window.clearInterval(timer);
    // makeDiagSnapshot reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settingsOpen]);
  const cancelSettings = () => {
    // Cancel restores the appearance from before the live preview.
    if (settingsSnapshotRef.current) {
      setAppearance(settingsSnapshotRef.current);
    }
    settingsSnapshotRef.current = null;
    setSettingsOpen(false);
  };
  const cancelSettingsRef = useRef(cancelSettings);
  cancelSettingsRef.current = cancelSettings;
  const saveSettingsAppearance = () => {
    settingsSnapshotRef.current = null;
    setSettingsOpen(false);
    persistAppearance(appearanceRef.current);
    showNotice("success", "外观已保存。");
  };

  // Switching 大图/小图 keeps the first visible photo in place and
  // never touches selection, search or transfers.
  const albumAnchorRef = useRef<{ id: string; top: number } | null>(null);
  const changeAlbumSize = (next: AlbumSize) => {
    if (next === appearance.album) return;
    const tiles = Array.from(document.querySelectorAll<HTMLElement>("[data-photo-id]"));
    for (const tile of tiles) {
      const rect = tile.getBoundingClientRect();
      if (rect.bottom > 120) {
        albumAnchorRef.current = {
          id: tile.dataset.photoId ?? "",
          top: rect.top,
        };
        break;
      }
    }
    persistAppearance({ ...appearance, album: next });
  };
  useEffect(() => {
    const anchor = albumAnchorRef.current;
    if (!anchor || view !== "photos") return;
    albumAnchorRef.current = null;
    const tile = document.querySelector<HTMLElement>(
      `[data-photo-id="${CSS.escape(anchor.id)}"]`,
    );
    if (tile) {
      const delta = tile.getBoundingClientRect().top - anchor.top;
      if (Math.abs(delta) > 1) window.scrollBy(0, delta);
    }
  }, [appearance.album, view]);

  const uploadTargetLabel =
    view === "photos" || view === "documents"
      ? "根目录"
      : view === "all" && !searching
        ? folderPath(currentFolderId)
        : "根目录";

  function renderAlbumTile(file: FileItem) {
    const selected = selectedFiles.has(file.id);
    return (
      <>
        <PhotoThumb
          file={file}
          variant="album"
          selectMode={photoSelectMode}
          selected={selected}
          onAspect={reportAspect}
          onDisplayed={noteTileDisplayed}
          onVisible={noteTileVisible}
          onOpen={(item) =>
            photoSelectMode
              ? toggleFileSelection(item.id)
              : openPhotoViewer(item)
          }
          loadThumbnail={loadThumbnailUrl}
        />
        {photoSelectMode && (
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute right-1.5 top-1.5 z-10 grid h-6 w-6 place-items-center rounded-full border-2 ${
              selected
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                : "border-white/90 bg-black/25 text-transparent shadow-sm"
            }`}
          >
            <CheckIcon size={13} />
          </span>
        )}
        {file.favorite && !photoSelectMode && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-1.5 right-1.5 z-10 text-amber-400 drop-shadow"
            title="已收藏"
          >
            <StarIcon size={15} filled />
          </span>
        )}
      </>
    );
  }

  /* ---------- row menus ---------- */

  function menuButtonClass() {
    return "flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--hover)] disabled:opacity-50";
  }

  function renderFileMenu(file: FileItem) {
    const inTrash = file.deletedAt !== null;
    return (
      <div
        role="menu"
        aria-label={`${file.name} 的更多操作`}
        className="absolute right-0 top-full z-30 mt-1 w-44 overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        {!inTrash && (
          <>
            <button type="button" className={menuButtonClass()} onClick={() => { setMenu(null); void openPreview(file); }}>
              预览
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              disabled={downloadingId !== null}
              onClick={() => { setMenu(null); void handleDownload(file); }}
            >
              下载
            </button>
            <button type="button" className={menuButtonClass()} onClick={() => { setMenu(null); void openDetails(file); }}>
              详情
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              onClick={() => {
                setMenu(null);
                setRenameTarget({ kind: "file", id: file.id, name: file.name });
                setRenameValue(file.name);
                setRenameConflict(null);
              }}
            >
              重命名
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              onClick={() => { setMenu(null); setMoveTarget({ fileIds: [file.id], folderId: null }); }}
            >
              移动到…
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              onClick={() => {
                setMenu(null);
                void runBatch(() => api.setFavorite({ ids: [file.id], favorite: !file.favorite }), false);
              }}
            >
              {file.favorite ? "取消收藏" : "收藏"}
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              disabled={verifyingId !== null}
              onClick={() => { setMenu(null); void handleVerify(file); }}
            >
              复核原件
            </button>
            {file.category === "photo" && (
              <button
                type="button"
                className={menuButtonClass()}
                onClick={() => {
                  setMenu(null);
                  setSelectedFiles(new Set([file.id]));
                  setAddToAlbumOpen(true);
                }}
              >
                加入相册…
              </button>
            )}
            <button
              type="button"
              className={`${menuButtonClass()} text-[var(--danger)]`}
              onClick={() => {
                setMenu(null);
                void runBatch(() => api.trashFiles({ ids: [file.id] }), false);
              }}
            >
              删除（移到回收站）
            </button>
          </>
        )}
        {inTrash && (
          <>
            <button type="button" className={menuButtonClass()} onClick={() => { setMenu(null); void openDetails(file); }}>
              详情
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              onClick={() => {
                setMenu(null);
                void runBatch(() => api.restoreFiles({ ids: [file.id] }), false);
              }}
            >
              还原
            </button>
            <button
              type="button"
              className={`${menuButtonClass()} text-[var(--danger)]`}
              onClick={() => {
                setMenu(null);
                setPurgeTarget({ kind: "files", ids: [file.id], label: `「${file.name}」` });
              }}
            >
              永久删除
            </button>
          </>
        )}
      </div>
    );
  }

  function renderFolderMenu(folder: FolderItem) {
    const inTrash = folder.deletedAt !== null;
    return (
      <div
        role="menu"
        aria-label={`${folder.name} 的更多操作`}
        className="absolute right-0 top-full z-30 mt-1 w-44 overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
        onClick={(event) => event.stopPropagation()}
      >
        {!inTrash && (
          <>
            <button type="button" className={menuButtonClass()} onClick={() => openFolder(folder)}>
              打开
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              onClick={() => {
                setMenu(null);
                setRenameTarget({ kind: "folder", id: folder.id, name: folder.name });
                setRenameValue(folder.name);
                setRenameConflict(null);
              }}
            >
              重命名
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              onClick={() => { setMenu(null); setMoveTarget({ fileIds: [], folderId: folder.id }); }}
            >
              移动到…
            </button>
            <button
              type="button"
              className={menuButtonClass()}
              disabled={zipBusy}
              onClick={() => {
                setMenu(null);
                void handleZipDownload({
                  folderIds: [folder.id],
                  suggestedName: folder.name,
                });
              }}
            >
              打包下载（ZIP）
            </button>
            <button
              type="button"
              className={`${menuButtonClass()} text-[var(--danger)]`}
              onClick={() => {
                setMenu(null);
                void runBatch(() => api.trashFolder({ id: folder.id }), false);
              }}
            >
              删除（移到回收站）
            </button>
          </>
        )}
        {inTrash && (
          <>
            <button
              type="button"
              className={menuButtonClass()}
              onClick={() => { setMenu(null); void handleRestoreFolder(folder); }}
            >
              还原
            </button>
            <button
              type="button"
              className={`${menuButtonClass()} text-[var(--danger)]`}
              onClick={() => {
                setMenu(null);
                setPurgeTarget({ kind: "folder", id: folder.id, label: `文件夹「${folder.name}」及其内容` });
              }}
            >
              永久删除
            </button>
          </>
        )}
      </div>
    );
  }

  function fileIcon(file: FileItem, size = 20) {
    const kind = fileVisualKind(file.name, file.mimeType);
    return (
      <span
        aria-hidden="true"
        className={`grid h-10 w-10 shrink-0 place-items-center rounded-[10px] ${FILE_KIND_CHIP[kind]}`}
      >
        {kind === "image" ? (
          <ImageIcon size={size} />
        ) : kind === "archive" ? (
          <ArchiveIcon size={size} />
        ) : kind === "video" ? (
          <VideoIcon size={size} />
        ) : kind === "audio" ? (
          <AudioIcon size={size} />
        ) : kind === "text" || kind === "word" || kind === "excel" || kind === "ppt" || kind === "pdf" ? (
          <FileTextIcon size={size} />
        ) : (
          <FileIcon size={size} />
        )}
      </span>
    );
  }

  function verifyBadge(file: FileItem) {
    const status = shortVerifyStatus(file);
    if (status.tone === "red") {
      return (
        <span
          className="shrink-0 rounded-full border border-[var(--err-border)] bg-[var(--err-bg)] px-1.5 py-px text-[11px] font-medium text-[var(--err)]"
          title={`${browserStatusText(file)}；${serverStatusText(file)}`}
        >
          {status.text}
        </span>
      );
    }
    if (status.tone === "green") {
      return (
        <span
          role="img"
          aria-label="已校验"
          title={`已校验：${browserStatusText(file)}`}
          className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-[var(--ok-bg)] text-[var(--ok)]"
        >
          <CheckIcon size={11} />
        </span>
      );
    }
    return (
      <span
        role="img"
        aria-label="未校验"
        title="未校验：点文件菜单「复核原件」可逐片读回比对"
        className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-[var(--panel)] text-[var(--dim-2)]"
      >
        <ClockIcon size={11} />
      </span>
    );
  }

  function toggleFileSelection(id: string) {
    setSelectedFiles((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleFolderSelection(id: string) {
    setSelectedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const gridCols =
    "grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(0,1fr)_128px_168px_84px]";

  return (
    <div
      data-template={appearance.template}
      data-mode={darkMode ? "dark" : "light"}
      className="yd-root flex min-h-screen flex-col text-sm"
    >
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--bg-95)] pt-safe backdrop-blur">
        <div className="mx-auto max-w-6xl px-3 sm:px-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
            <h1 className="yd-brand order-1 flex items-center gap-2 text-lg font-semibold leading-6">
              <span className="text-[var(--accent)]">
                <CloudIcon />
              </span>
              我的云盘
              <span className="text-[var(--dim)]" title="仅所有者可见">
                <LockIcon />
              </span>
            </h1>
            <div className="relative order-3 w-full sm:order-2 sm:ml-auto sm:w-64 lg:w-80">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]">
                <SearchIcon size={18} />
              </span>
              <input
                {...FIELDS.listCategoryFiles.search}
                aria-label={
                  inAlbumListEarly
                    ? "搜索相册"
                    : view === "photos"
                      ? "搜索照片"
                      : view === "documents"
                        ? "搜索文档"
                        : "搜索文件"
                }
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={
                  inAlbumListEarly
                    ? "搜索相册名称"
                    : view === "photos"
                      ? "搜索照片名称"
                      : view === "documents"
                        ? "搜索文档名称"
                        : "搜索文件名称"
                }
                className="h-10 w-full rounded-[var(--radius)] border border-[var(--border)] bg-[var(--panel)] pl-9 pr-8 text-base outline-none focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:ring-2 focus:ring-[var(--ring)]"
              />
              {search && (
                <button
                  type="button"
                  aria-label="清除搜索"
                  onClick={() => setSearch("")}
                  className="absolute right-1 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-md text-[var(--dim)] hover:bg-[var(--panel-2)]"
                >
                  <XIcon size={14} />
                </button>
              )}
            </div>
            <span className="order-2 ml-auto flex items-center gap-2 sm:order-3 sm:ml-0">
              {view !== "photos" && view !== "documents" && (
                <button
                  type="button"
                  onClick={() => { setNewFolderName(""); setNewFolderOpen(true); }}
                  disabled={forbidden || view === "trash"}
                  className="flex h-10 items-center gap-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium hover:bg-[var(--hover)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <PlusIcon size={18} />
                  <span className="hidden min-[420px]:inline">新建文件夹</span>
                  <span className="min-[420px]:hidden">新建</span>
                </button>
              )}
              <span className="relative">
                <button
                  type="button"
                  aria-label={`显示模式：${MODE_OPTIONS.find((o) => o.id === appearance.mode)?.label ?? ""}，点击切换`}
                  aria-haspopup="menu"
                  aria-expanded={modeMenuOpen}
                  title={`${MODE_OPTIONS.find((o) => o.id === appearance.mode)?.label ?? ""} · 点击切换模式`}
                  onClick={(event) => {
                    event.stopPropagation();
                    setModeMenuOpen((open) => !open);
                  }}
                  className="grid h-10 w-10 place-items-center rounded-[var(--radius)] text-[var(--text-2)] hover:bg-[var(--hover)] hover:text-[var(--accent)]"
                >
                  {appearance.mode === "light" ? (
                    <SunIcon />
                  ) : appearance.mode === "dark" ? (
                    <MoonIcon />
                  ) : (
                    <AutoModeIcon />
                  )}
                </button>
                {modeMenuOpen && (
                  <span
                    role="menu"
                    aria-label="选择显示模式"
                    className="absolute right-0 top-full z-30 mt-1 block w-40 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
                    onClick={(event) => event.stopPropagation()}
                  >
                    {MODE_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={appearance.mode === option.id}
                        className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--hover)] ${
                          appearance.mode === option.id
                            ? "font-medium text-[var(--accent)]"
                            : ""
                        }`}
                        onClick={() => {
                          setModeMenuOpen(false);
                          persistAppearance({ ...appearance, mode: option.id });
                        }}
                      >
                        {option.id === "light" ? (
                          <SunIcon />
                        ) : option.id === "dark" ? (
                          <MoonIcon />
                        ) : (
                          <AutoModeIcon />
                        )}
                        {option.label}
                        {appearance.mode === option.id && (
                          <span className="ml-auto">
                            <CheckIcon size={15} />
                          </span>
                        )}
                      </button>
                    ))}
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => setUploadConfirmOpen(true)}
                disabled={uploading || forbidden || view === "trash"}
                title={`上传到${uploadTargetLabel}`}
                className="flex h-10 items-center gap-1.5 rounded-[var(--radius)] bg-[var(--accent)] px-3.5 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <UploadIcon size={18} />
                {uploading ? "上传中…" : "上传"}
              </button>
            </span>
            <input
              ref={inputRef}
              aria-label="选择要上传的文件"
              type="file"
              multiple
              className="hidden"
              onChange={(event) => {
                const picked = Array.from(event.target.files ?? []);
                event.target.value = "";
                void handleUpload(picked);
              }}
            />
            <input
              ref={resumeInputRef}
              aria-label="选择同一个本地文件续传"
              type="file"
              className="hidden"
              onChange={(event) => {
                const picked = Array.from(event.target.files ?? []);
                event.target.value = "";
                const task = resumeTaskRef.current;
                if (task) void handleResumePick(task, picked);
              }}
            />
          </div>
          <div className="flex flex-wrap items-center gap-1 border-t border-[var(--border)] py-1">
            <nav
              aria-label="分类导航"
              className="yd-nav flex min-w-0 basis-full flex-wrap items-center gap-0.5 sm:basis-auto sm:flex-1 sm:gap-1"
            >
              {VIEW_ORDER.map((item) => {
                const count =
                  item === "photos" && list.data?.ok
                    ? list.data.photoCount
                    : item === "documents" && list.data?.ok
                      ? list.data.documentCount
                      : item === "trash" && list.data?.ok
                        ? list.data.trashCount
                        : null;
                return (
                  <span key={item} className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                    {item === "recent" && appearance.template !== "mist" && appearance.template !== "pro" && (
                      <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-[var(--border)]" />
                    )}
                    <button
                      type="button"
                      aria-pressed={view === item}
                      onClick={() => switchView(item)}
                      className="shrink-0"
                    >
                      {item === "all" ? (
                        <FolderIcon size={18} />
                      ) : item === "photos" ? (
                        <ImageIcon size={18} />
                      ) : item === "documents" ? (
                        <FileTextIcon size={18} />
                      ) : item === "recent" ? (
                        <ClockIcon size={18} />
                      ) : item === "favorites" ? (
                        <StarIcon size={18} />
                      ) : (
                        <TrashIcon size={18} />
                      )}
                      {VIEW_LABELS[item]}
                      {count !== null && count > 0 && <sup>{count}</sup>}
                    </button>
                  </span>
                );
              })}
            </nav>
            <span className="ml-auto flex shrink-0 items-center gap-1">
              {view !== "photos" && (
                <>
              <label className="sr-only" htmlFor="sort-select">排序方式</label>
              <select
                id="sort-select"
                aria-label="排序方式"
                value={`${sortKey}:${sortDir}`}
                onChange={(event) => {
                  const [key, dir] = event.target.value.split(":");
                  setSortKey(key as SortKey);
                  setSortDir(dir === "1" ? 1 : -1);
                }}
                className="h-10 w-[104px] shrink-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-1 text-sm text-[var(--dim)] md:hidden"
              >
                <option value="modified:-1">修改时间 ↓</option>
                <option value="modified:1">修改时间 ↑</option>
                <option value="name:1">名称 ↑</option>
                <option value="name:-1">名称 ↓</option>
                <option value="size:-1">大小 ↓</option>
                <option value="size:1">大小 ↑</option>
              </select>
                </>
              )}
              {view !== "photos" && view !== "documents" && (
                <>
              <button
                type="button"
                aria-label="列表视图"
                aria-pressed={layout === "list"}
                onClick={() => changeLayout("list")}
                className={`grid h-10 w-10 place-items-center rounded-[var(--radius)] ${
                  layout === "list" ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--dim)] hover:bg-[var(--hover)]"
                }`}
              >
                <ListIcon />
              </button>
              <button
                type="button"
                aria-label="网格视图"
                aria-pressed={layout === "grid"}
                onClick={() => changeLayout("grid")}
                className={`grid h-10 w-10 place-items-center rounded-[var(--radius)] ${
                  layout === "grid" ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--dim)] hover:bg-[var(--hover)]"
                }`}
              >
                <GridIcon />
              </button>
                </>
              )}
            </span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 pb-10 sm:px-4">
        <div className="flex flex-wrap items-center gap-x-1 gap-y-1 py-2 text-sm text-[var(--dim)]">
          {searching ? (
            <>
              <span>
                在「{VIEW_LABELS[view]}」中搜索「{search.trim()}」的结果
                {category !== null && categoryTotal !== null
                  ? `（共 ${categoryTotal} ${view === "photos" ? "张" : "份"}）`
                  : ""}
              </span>
              <button
                type="button"
                onClick={() => setSearch("")}
                className="ml-2 rounded-md px-1.5 py-0.5 text-[var(--text-2)] hover:bg-[var(--hover)]"
              >
                清除搜索
              </button>
            </>
          ) : view === "all" ? (
            <>
              <button
                type="button"
                onClick={() => { setCurrentFolderId(null); setSelectedFiles(new Set()); setSelectedFolders(new Set()); }}
                className={`rounded-md px-1.5 py-0.5 hover:bg-[var(--hover)] ${currentFolderId === null ? "font-medium text-[var(--text)]" : ""}`}
              >
                全部文件
              </button>
              {breadcrumb.map((folder) => (
                <span key={folder.id} className="flex items-center gap-1">
                  <ChevronRightIcon />
                  <button
                    type="button"
                    onClick={() => openFolder(folder)}
                    className={`rounded-md px-1.5 py-0.5 hover:bg-[var(--hover)] ${folder.id === currentFolderId ? "font-medium text-[var(--text)]" : ""}`}
                  >
                    {folder.name}
                  </button>
                </span>
              ))}
            </>
          ) : view === "photos" ? (
            <span className="yd-seg" role="group" aria-label="照片分类">
              {(
                [
                  ["all", "全部照片"],
                  ["albums", "我的相册"],
                  ["favorites", "收藏照片"],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={photoTab === tab}
                  onClick={() => switchPhotoTab(tab)}
                >
                  {label}
                </button>
              ))}
            </span>
          ) : view === "documents" ? (
            <span className="px-1.5 text-[13px]">跨文件夹汇总</span>
          ) : (
            <span className="px-1.5 font-medium text-[var(--text)]">{VIEW_LABELS[view]}</span>
          )}
          {view === "photos" && !inAlbumList && categoryFiles.length > 0 && (
            <button
              type="button"
              aria-pressed={photoSelectMode}
              onClick={() => {
                setPhotoSelectMode((mode) => !mode);
                setSelectedFiles(new Set());
              }}
              className={`ml-2 rounded-md px-2 py-0.5 font-medium ${
                photoSelectMode
                  ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                  : "text-[var(--text-2)] hover:bg-[var(--hover)]"
              }`}
            >
              {photoSelectMode
                ? `完成${selectedFiles.size > 0 ? ` (${selectedFiles.size})` : ""}`
                : "选择"}
            </button>
          )}
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {view === "photos" && inAlbumList && (
              <button
                type="button"
                onClick={() => {
                  setAlbumNameValue("");
                  setAlbumNameTarget({ kind: "create" });
                }}
                disabled={forbidden}
                className="flex h-10 items-center gap-1 rounded-[var(--radius)] bg-[var(--accent)] px-3 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                <PlusIcon size={16} />
                新建相册
              </button>
            )}
            {view === "photos" && !inAlbumList && (
              <>
                <label className="sr-only" htmlFor="photo-sort-select">照片排序</label>
                <select
                  id="photo-sort-select"
                  aria-label="照片排序"
                  value={`${photoSortKey}:${photoSortDir}`}
                  onChange={(event) => {
                    const [key, dir] = event.target.value.split(":");
                    setPhotoSortKey(key as "upload" | "captured" | "name");
                    setPhotoSortDir(dir === "1" ? 1 : -1);
                  }}
                  className="h-10 shrink-0 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-1.5 text-sm text-[var(--dim)]"
                >
                  <option value="upload:-1">上传时间 ↓</option>
                  <option value="upload:1">上传时间 ↑</option>
                  <option value="captured:-1">拍摄时间 ↓</option>
                  <option value="captured:1">拍摄时间 ↑</option>
                  <option value="name:1">文件名称 ↑</option>
                  <option value="name:-1">文件名称 ↓</option>
                </select>
              </>
            )}
            {view === "photos" && !inAlbumList && (
              <span className="yd-seg" role="group" aria-label="照片布局">
                {ALBUM_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={appearance.album === option.id}
                    onClick={() => changeAlbumSize(option.id)}
                  >
                    {option.id === "large" ? <BigGridIcon /> : <SmallGridIcon />}
                    {option.label}
                  </button>
                ))}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                void list.refetch();
                if (category !== null) void categoryQuery.refetch();
              }}
              disabled={list.isFetching || categoryQuery.isFetching}
              className="flex h-10 items-center gap-1 rounded-[var(--radius)] px-2 text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50"
            >
              <RefreshIcon size={18} />
              {list.isFetching || categoryQuery.isFetching ? "刷新中…" : "刷新"}
            </button>
          </span>
          {view === "trash" && list.data?.ok && (list.data.trashCount > 0 || visibleFolders.length > 0) && (
            <button
              type="button"
              onClick={() => setPurgeTarget({ kind: "emptyTrash", label: "回收站中的全部内容" })}
              className="rounded-md px-1.5 py-0.5 text-[var(--danger)] hover:bg-[var(--err-bg)]"
            >
              清空回收站
            </button>
          )}
        </div>

        {view === "photos" && photoTab === "albums" && selectedAlbum && (
          <div className="flex flex-wrap items-center gap-2 pb-1 pt-1">
            <button
              type="button"
              onClick={() => {
                setSelectedAlbumId(null);
                setSelectedFiles(new Set());
                setPhotoSelectMode(false);
              }}
              className="h-9 rounded-[var(--radius)] px-2 text-sm text-[var(--text-2)] hover:bg-[var(--hover)]"
            >
              ← 我的相册
            </button>
            <h2 className="min-w-0 truncate text-lg font-semibold" title={selectedAlbum.name}>
              {selectedAlbum.name}
            </h2>
            <span className="text-[13px] text-[var(--dim)]">
              {selectedAlbum.photoCount} 张照片
            </span>
            <span className="ml-auto flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setAlbumNameValue(selectedAlbum.name);
                  setAlbumNameTarget({
                    kind: "rename",
                    id: selectedAlbum.id,
                    name: selectedAlbum.name,
                  });
                }}
                className="h-9 rounded-[var(--radius)] border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)]"
              >
                重命名
              </button>
              <button
                type="button"
                disabled={zipBusy || selectedAlbum.photoCount === 0}
                onClick={() =>
                  void handleZipDownload({
                    albumId: selectedAlbum.id,
                    suggestedName: selectedAlbum.name,
                  })
                }
                className="flex h-9 items-center gap-1.5 rounded-[var(--radius)] border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
              >
                <DownloadIcon size={15} />
                下载相册
              </button>
              <button
                type="button"
                onClick={() =>
                  setAlbumDeleteTarget({
                    id: selectedAlbum.id,
                    name: selectedAlbum.name,
                    photoCount: selectedAlbum.photoCount,
                  })
                }
                className="h-9 rounded-[var(--radius)] border border-[var(--border)] px-3 text-sm text-[var(--danger)] hover:bg-[var(--err-bg)]"
              >
                删除相册
              </button>
            </span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            className={`mb-2 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
              notice.type === "success"
                ? "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)]"
                : notice.type === "warn"
                  ? "border-[var(--warn-border)] bg-[var(--warn-bg)] text-[var(--warn)]"
                  : "border-[var(--err-border)] bg-[var(--err-bg)] text-[var(--err)]"
            }`}
          >
            <span className="flex-1">{notice.text}</span>
            <button
              type="button"
              aria-label="关闭提示"
              onClick={() => setNotice(null)}
              className="grid h-6 w-6 shrink-0 place-items-center rounded-md hover:bg-[var(--panel-2)]"
            >
              <XIcon size={13} />
            </button>
          </div>
        )}

        {localSaveFallback && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span className="flex-1">
              「{localSaveFallback.name}」逐片写入本机未完成，云盘原件保留。可改用浏览器下载（保存前仍逐片校验）。
            </span>
            <button
              type="button"
              onClick={() => void handleDownload(localSaveFallback, { forceFallback: true })}
              disabled={downloadingId !== null}
              className="h-8 rounded-lg border border-[var(--warn-border)] bg-[var(--surface)] px-3 font-medium hover:bg-[var(--warn-bg)] disabled:opacity-50"
            >
              改用浏览器下载
            </button>
          </div>
        )}

        {(transfers.length > 0 || tasks.length > 0) && (
          <section aria-label="传输" className="mb-2 rounded-xl border border-[var(--border)]">
            <button
              type="button"
              aria-expanded={transferPanelOpen}
              onClick={() => setTransferOpen(!transferPanelOpen)}
              className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium"
            >
              传输
              {activeTransfers.length > 0 && (
                <span className="text-xs font-normal text-[var(--dim)]">
                  {activeTransfers.length} 个进行中/待处理
                </span>
              )}
              {tasks.length > 0 && (
                <span className="text-xs font-normal text-[var(--warn)]">
                  {tasks.length} 个未完成分片任务
                </span>
              )}
              <span className="ml-auto text-[var(--dim)]">{transferPanelOpen ? "收起" : "展开"}</span>
            </button>
            {transferPanelOpen && (
              <div className="border-t border-[var(--border)] px-3 py-1">
                <ul className="divide-y divide-[var(--border)]">
                  {tasks.map((task) => (
                    <li key={`task-${task.id}`} className="py-2">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate font-medium" title={task.name}>
                          {task.name}
                        </span>
                        <span className="shrink-0 text-xs text-[var(--warn)]">
                          未完成 · 已确认 {task.received.length}/{task.chunkCount} 片
                        </span>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => {
                            resumeTaskRef.current = task;
                            resumeInputRef.current?.click();
                          }}
                          aria-label={`选择同一文件续传 ${task.name}`}
                          className="h-8 shrink-0 rounded-lg bg-[var(--accent)] px-2.5 text-sm font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                        >
                          续传
                        </button>
                        <button
                          type="button"
                          disabled={uploading || cancellingTaskId !== null}
                          onClick={() => setCancelTaskTarget(task)}
                          aria-label={`取消分片任务 ${task.name}`}
                          className="h-8 shrink-0 rounded-lg border border-[var(--border)] px-2.5 text-sm text-[var(--danger)] hover:bg-[var(--err-bg)] disabled:opacity-50"
                        >
                          取消任务
                        </button>
                      </div>
                      <div
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--panel-2)]"
                        role="progressbar"
                        aria-label={`${task.name} 已确认进度`}
                        aria-valuemin={0}
                        aria-valuemax={task.totalSize}
                        aria-valuenow={task.receivedBytes}
                      >
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${task.totalSize > 0 ? (task.receivedBytes / task.totalSize) * 100 : 0}%` }}
                        />
                      </div>
                      <p className="mt-1 text-xs text-[var(--dim)]">
                        待传 {partList(
                          Array.from({ length: task.chunkCount }, (_, idx) => idx + 1).filter(
                            (part) => !task.received.some((chunk) => chunk.idx === part - 1),
                          ),
                        )} · {formatSize(task.receivedBytes)} / {formatSize(task.totalSize)} ·
                        重新选择同一文件（整文件 SHA-256 一致）只补缺片
                      </p>
                    </li>
                  ))}
                  {activeTransfers.map((transfer) => (
                    <li key={transfer.key} className="py-2">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate font-medium" title={transfer.name}>
                          {transfer.name}
                        </span>
                        <span className="shrink-0 text-xs text-[var(--dim)]">
                          {transfer.kind === "upload" ? "上传" : transfer.kind === "download" ? "下载" : "复核"}
                          {transfer.status === "paused" ? " · 已暂停" : transfer.status === "error" ? " · 失败" : ""}
                        </span>
                        {transfer.canPause && transfer.status === "active" && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                pauseRequestedRef.current = true;
                                if (activeOperationRef.current) {
                                  activeOperationRef.current.manualPauseRequested = true;
                                }
                                showNotice("warn", "已请求暂停：当前片确认后、下一片发送前暂停。");
                              }}
                              className="h-8 shrink-0 rounded-lg border border-[var(--border-strong)] px-2.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--hover)]"
                            >
                              暂停
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                cancelRequestedRef.current = true;
                                showNotice("warn", "将在当前片发送完成后取消任务并清理临时分片。");
                              }}
                              className="h-8 shrink-0 rounded-lg border border-[var(--border)] px-2.5 text-sm text-[var(--danger)] hover:bg-[var(--err-bg)]"
                            >
                              取消
                            </button>
                          </>
                        )}
                        {transfer.canCancel && transfer.status === "active" && (
                          <button
                            type="button"
                            onClick={() => {
                              zipCancelRef.current = true;
                              showNotice("warn", "已请求取消打包：当前文件读回停止后丢弃不完整的 ZIP。");
                            }}
                            className="h-8 shrink-0 rounded-lg border border-[var(--border)] px-2.5 text-sm text-[var(--danger)] hover:bg-[var(--err-bg)]"
                          >
                            取消打包
                          </button>
                        )}
                        {transfer.status === "error" && transfer.retry && (
                          <button
                            type="button"
                            onClick={transfer.retry}
                            className="h-8 shrink-0 rounded-lg border border-[var(--border-strong)] px-2.5 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--hover)]"
                          >
                            重试
                          </button>
                        )}
                      </div>
                      <div
                        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--panel-2)]"
                        role="progressbar"
                        aria-label={`${transfer.name} 进度`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={transfer.progress === null ? undefined : Math.round(transfer.progress * 100)}
                      >
                        <div
                          className={`h-full rounded-full transition-all ${
                            transfer.status === "error" ? "bg-[var(--danger)]" : "bg-[var(--ink)]"
                          } ${transfer.progress === null ? "w-1/3 animate-pulse" : ""}`}
                          style={
                            transfer.progress === null
                              ? undefined
                              : { width: `${Math.min(100, transfer.progress * 100)}%` }
                          }
                        />
                      </div>
                      <p className={`mt-1 text-xs ${transfer.status === "error" ? "text-[var(--danger)]" : "text-[var(--dim)]"}`}>
                        {transfer.detail}
                      </p>
                      {transfer.error && (
                        <details className="mt-1 text-xs text-[var(--dim)]">
                          <summary className="cursor-pointer text-[var(--text-2)]">失败详情（阶段与脱敏错误）</summary>
                          <p className="mt-1 break-words leading-5">{transfer.error}</p>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
                {doneTransfers.length > 0 && (
                  <details className="py-2 text-sm">
                    <summary className="cursor-pointer text-[var(--dim)]">
                      已完成 {doneTransfers.length} 个
                    </summary>
                    <ul className="mt-1 divide-y divide-[var(--border)]">
                      {doneTransfers.map((transfer) => (
                        <li key={transfer.key} className="flex items-center gap-2 py-1.5 text-sm">
                          <span className="min-w-0 flex-1 truncate" title={transfer.name}>{transfer.name}</span>
                          <span className="shrink-0 text-xs text-green-700">{transfer.detail}</span>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => setTransfers((prev) => prev.filter((item) => item.status !== "done"))}
                      className="mt-1 rounded-md px-1.5 py-0.5 text-sm text-[var(--text-2)] hover:bg-[var(--hover)]"
                    >
                      清除已完成
                    </button>
                  </details>
                )}
                {acceptanceRecords.length > 0 && (
                  <details className="border-t border-[var(--border)] py-2 text-sm">
                    <summary className="cursor-pointer text-[var(--dim)]">
                      验收记录（片号、重试、耗时）
                    </summary>
                    <ul className="mt-1 divide-y divide-[var(--border)]">
                      {acceptanceRecords.map((record) => (
                        <li key={record.id} className="py-2 text-xs leading-5 text-[var(--dim)]">
                          <p className="text-sm font-medium text-[var(--text)]">
                            {record.name}
                            {record.totalSize !== null ? ` · ${formatSize(record.totalSize)}` : ""}
                            {record.chunkCount !== null ? ` · ${record.chunkCount} 片` : ""}
                            <span className="ml-2 font-normal text-[var(--dim)]">
                              {formatTime(record.updatedAt)}
                            </span>
                          </p>
                          {record.upload && (
                            <p>
                              上传：{record.upload.status}；重开确认 {record.upload.reopenConfirmed.length} 片；
                              本次发送 {partList(record.upload.sent)}；跳过 {record.upload.skipped.length} 片；
                              重试 {record.upload.retries.length > 0
                                ? record.upload.retries.map((item) => `第 ${item.part} 片共 ${item.attempts} 次`).join("、")
                                : "无"}；耗时 {formatElapsed(record.upload.elapsedMs)}。
                              {record.upload.pauseDetail ? `暂停判定：${record.upload.pauseDetail}` : ""}
                              {record.upload.failure ? `失败：${failureText(record.upload.failure)}` : ""}
                            </p>
                          )}
                          {record.verification && (
                            <p>
                              校验：{record.verification.status}；{record.verification.partsVerified} 片；
                              耗时 {formatElapsed(record.verification.elapsedMs)}。
                              {record.verification.failure ? `失败：${failureText(record.verification.failure)}` : ""}
                            </p>
                          )}
                          {record.download && (
                            <p>
                              下载：{record.download.status}；{record.download.method}；
                              已读 {record.download.partsRead} 片；耗时 {formatElapsed(record.download.elapsedMs)}。
                              {record.download.failure ? `失败：${failureText(record.download.failure)}` : ""}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => {
                        acceptanceRecordsRef.current = [];
                        setAcceptanceRecords([]);
                        persistAcceptanceRecords([]);
                        try {
                          window.localStorage.removeItem(LEGACY_ACCEPTANCE_KEY);
                        } catch {
                          // ignore
                        }
                      }}
                      className="mt-1 rounded-md px-1.5 py-0.5 text-sm text-[var(--text-2)] hover:bg-[var(--hover)]"
                    >
                      清除验收记录
                    </button>
                  </details>
                )}
              </div>
            )}
          </section>
        )}

        <section
          aria-label="文件区"
          onDragOver={(event) => {
            event.preventDefault();
            if (view !== "trash") setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={`yd-filearea rounded-xl ${dragOver ? "outline-2 outline-dashed outline-[var(--accent)] outline-offset-2 bg-[var(--accent-soft)]" : ""}`}
        >
          {list.isPending ||
          (category !== null && categoryQuery.isPending) ||
          (view === "all" && filePageQuery.isPending) ? (
            <p className="py-14 text-center text-[var(--dim)]">
              {view === "photos"
                ? "正在读取照片…"
                : view === "documents"
                  ? "正在读取文档…"
                  : "正在读取文件列表…"}
            </p>
          ) : forbidden ? (
            <div className="py-14 text-center">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--panel)] text-[var(--dim)]">
                <LockIcon size={20} />
              </span>
              <p className="mt-3 font-medium">无权访问</p>
              <p className="mt-1 text-sm text-[var(--dim)]">
                此云盘仅限所有者本人使用，后端已拒绝本次请求。
              </p>
            </div>
          ) : listError ||
            (category !== null && categoryError) ||
            (view === "all" && filePageError) ? (
            <div className="py-14 text-center">
              <p className="font-medium text-[var(--danger)]">
                {view === "photos"
                  ? "照片读取失败"
                  : view === "documents"
                    ? "文档读取失败"
                    : "文件列表读取失败"}
              </p>
              <p className="mx-auto mt-1 max-w-md text-sm text-[var(--dim)]">
                {category !== null && categoryError
                  ? categoryError
                  : view === "all" && filePageError
                    ? filePageError
                    : listError}
              </p>
              <button
                type="button"
                onClick={() => {
                  void list.refetch();
                  if (category !== null) void categoryQuery.refetch();
                }}
                className="mt-4 h-10 rounded-lg bg-[var(--ink)] px-4 font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)]"
              >
                重试
              </button>
            </div>
          ) : inAlbumList ? (
            albumsQuery.isPending ? (
              <p className="py-14 text-center text-[var(--dim)]">正在读取相册…</p>
            ) : albums.length === 0 ? (
              <div className="py-14 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--panel)] text-[var(--dim)]">
                  <AlbumIcon size={22} />
                </span>
                <p className="mt-3 font-medium">还没有相册</p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  新建相册后，在全部照片中多选照片加入；相册只是逻辑关联，不复制原件。
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setAlbumNameValue("");
                    setAlbumNameTarget({ kind: "create" });
                  }}
                  className="mt-4 h-10 rounded-lg bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                >
                  新建相册
                </button>
              </div>
            ) : (
              visibleAlbums.length === 0 ? (
                <p className="py-14 text-center text-[var(--dim)]">
                  没有名称包含「{search.trim()}」的相册。
                </p>
              ) : (
              <ul className="grid grid-cols-2 gap-4 py-3 sm:grid-cols-3 lg:grid-cols-4">
                {visibleAlbums.map((album) => (
                  <li key={album.id} className="min-w-0">
                    <div className="yd-album-cover relative aspect-[4/3] overflow-hidden bg-[var(--panel-2)]">
                      {album.cover ? (
                        <PhotoThumb
                          file={album.cover}
                          variant="album"
                          onOpen={() => openAlbum(album.id)}
                          loadThumbnail={loadThumbnailUrl}
                        />
                      ) : (
                        <span className="grid h-full w-full place-items-center text-[var(--dim-2)]">
                          <AlbumIcon size={36} />
                        </span>
                      )}
                      <button
                        type="button"
                        aria-label={`打开相册 ${album.name}（${album.photoCount} 张）`}
                        onClick={() => openAlbum(album.id)}
                        className="absolute inset-0 z-10 h-full w-full"
                      />
                    </div>
                    <div className="mt-2 flex items-start gap-1">
                      <span className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openAlbum(album.id)}
                          title={album.name}
                          className="block max-w-full truncate text-left font-medium hover:underline"
                        >
                          {album.name}
                        </button>
                        <span className="block text-xs text-[var(--dim)]">
                          {album.photoCount} 张照片
                        </span>
                      </span>
                      <span className="relative">
                        <button
                          type="button"
                          aria-label={`更多操作 相册 ${album.name}`}
                          aria-haspopup="menu"
                          onClick={(event) => {
                            event.stopPropagation();
                            setMenu(
                              menu?.kind === "album" && menu.id === album.id
                                ? null
                                : { kind: "album", id: album.id },
                            );
                          }}
                          className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
                        >
                          <MoreIcon />
                        </button>
                        {menu?.kind === "album" && menu.id === album.id && (
                          <div
                            role="menu"
                            aria-label={`相册 ${album.name} 的更多操作`}
                            className="absolute right-0 top-full z-30 mt-1 w-44 overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg"
                            onClick={(event) => event.stopPropagation()}
                          >
                            <button
                              type="button"
                              className={menuButtonClass()}
                              onClick={() => openAlbum(album.id)}
                            >
                              打开
                            </button>
                            <button
                              type="button"
                              className={menuButtonClass()}
                              onClick={() => {
                                setMenu(null);
                                setAlbumNameValue(album.name);
                                setAlbumNameTarget({
                                  kind: "rename",
                                  id: album.id,
                                  name: album.name,
                                });
                              }}
                            >
                              重命名
                            </button>
                            <button
                              type="button"
                              className={menuButtonClass()}
                              disabled={zipBusy || album.photoCount === 0}
                              onClick={() => {
                                setMenu(null);
                                void handleZipDownload({
                                  albumId: album.id,
                                  suggestedName: album.name,
                                });
                              }}
                            >
                              下载相册（ZIP）
                            </button>
                            <button
                              type="button"
                              className={`${menuButtonClass()} text-[var(--danger)]`}
                              onClick={() => {
                                setMenu(null);
                                setAlbumDeleteTarget({
                                  id: album.id,
                                  name: album.name,
                                  photoCount: album.photoCount,
                                });
                              }}
                            >
                              删除相册
                            </button>
                          </div>
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              )
            )
          ) : isEmptyArea ? (
            searching ? (
              <div className="py-14 text-center">
                <p className="font-medium">
                  在「{VIEW_LABELS[view]}」中没有找到包含「{search.trim()}」的
                  {view === "photos" ? "照片" : view === "documents" ? "文档" : "文件"}
                </p>
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="mt-4 h-10 rounded-lg border border-[var(--border-strong)] px-4 font-medium text-[var(--text-2)] hover:bg-[var(--hover)]"
                >
                  清除搜索
                </button>
              </div>
            ) : view === "trash" ? (
              <div className="py-14 text-center">
                <p className="font-medium">回收站是空的</p>
                <p className="mt-1 text-sm text-[var(--dim)]">删除的文件先到这里，可还原；不会自动清空。</p>
              </div>
            ) : view === "favorites" ? (
              <div className="py-14 text-center">
                <p className="font-medium">暂无收藏</p>
                <p className="mt-1 text-sm text-[var(--dim)]">在文件菜单中点「收藏」即可添加。</p>
              </div>
            ) : view === "photos" ? (
              <div className="py-14 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--panel)] text-[var(--dim)]">
                  <ImageIcon size={22} />
                </span>
                <p className="mt-3 font-medium">
                  {photoTab === "favorites"
                    ? "还没有收藏照片"
                    : photoTab === "albums"
                      ? "这个相册还没有照片"
                      : "还没有照片"}
                </p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {photoTab === "favorites"
                    ? "在照片选择模式中点「收藏」，或在文件菜单中收藏照片。"
                    : photoTab === "albums"
                      ? "回到全部照片，多选照片后点「加入相册」。"
                      : "上传的照片会出现在这里，文件保存在根目录。"}
                </p>
                <button
                  type="button"
                  onClick={() => setUploadConfirmOpen(true)}
                  disabled={uploading || forbidden}
                  className="mt-4 h-10 rounded-lg bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  上传照片
                </button>
              </div>
            ) : view === "documents" ? (
              <div className="py-14 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--panel)] text-[var(--dim)]">
                  <FileTextIcon size={22} />
                </span>
                <p className="mt-3 font-medium">还没有文档</p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  PDF、Word、Excel、PPT、TXT 等文档会跨文件夹汇总到这里，上传保存在根目录。
                </p>
                <button
                  type="button"
                  onClick={() => setUploadConfirmOpen(true)}
                  disabled={uploading || forbidden}
                  className="mt-4 h-10 rounded-lg bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  上传文档
                </button>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                aria-label="拖放区：把文件拖到这里，或按回车选择文件上传"
                onClick={() => setUploadConfirmOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setUploadConfirmOpen(true);
                  }
                }}
                className={`my-3 cursor-pointer rounded-2xl border-2 border-dashed px-4 py-10 text-center transition-colors ${
                  dragOver
                    ? "border-[var(--border-strong)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-strong)] bg-[var(--panel)]"
                }`}
              >
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[var(--surface)] text-[var(--dim)]">
                  <UploadIcon size={22} />
                </span>
                <p className="mt-3 font-medium">
                  {currentFolder ? `「${currentFolder.name}」是空的，拖放文件到这里` : "拖放文件到这里，或点击选择"}
                </p>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  单文件最大 100 MiB（本应用限制）· 同名不覆盖 · 仅你可见 · 照片上传后在「照片」页查看
                </p>
              </div>
            )
          ) : view === "photos" ? (
            <div ref={albumRef} className="pb-2">
              {photoGroups.map((group) => {
                const dateParts = albumDateParts(group.iso, appearance.template);
                const ratioOf = (file: FileItem) =>
                  aspectRatios[file.id] ??
                  (file.thumbnailWidth && file.thumbnailHeight
                    ? file.thumbnailWidth / file.thumbnailHeight
                    : 1);
                return (
                  <section
                    key={group.key}
                    aria-label={`${localDateLabel(group.iso)}的照片`}
                  >
                    <h2 className="yd-date mb-3 mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 first:mt-2">
                      <span className="yd-date-title text-lg font-semibold">
                        {photoSortKey === "name" ? "全部照片" : dateParts.title}
                      </span>
                      <span className="yd-date-count text-[13px] text-[var(--dim)]">
                        {photoSortKey !== "name" && dateParts.suffix
                          ? `${dateParts.suffix} · `
                          : ""}
                        {group.files.length} 张
                        {photoSortKey === "captured" ? " · 按拍摄时间" : ""}
                      </span>
                    </h2>
                    {appearance.album === "large" ? (
                      <ul
                        className="grid gap-1"
                        style={{
                          gridTemplateColumns: `repeat(${albumColumns(albumWidth)}, minmax(0, 1fr))`,
                        }}
                      >
                        {group.files.map((file) => (
                          <li
                            key={file.id}
                            data-photo-id={file.id}
                            className="relative aspect-square"
                          >
                            {renderAlbumTile(file)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div>
                        {justifiedRows(
                          group.files,
                          ratioOf,
                          albumWidth,
                          albumWidth < 550 ? 100 : 140,
                        ).map((row, rowIndex) => (
                          <ul
                            key={`${group.key}-${rowIndex}`}
                            className="mb-1 flex gap-1 last:mb-0"
                          >
                            {row.items.map(({ file, width }) => (
                              <li
                                key={file.id}
                                data-photo-id={file.id}
                                className="relative shrink-0"
                                style={{
                                  width: `${width}px`,
                                  height: `${row.height}px`,
                                }}
                              >
                                {renderAlbumTile(file)}
                              </li>
                            ))}
                          </ul>
                        ))}
                      </div>
                    )}
                  </section>
                );
              })}
              <div ref={categorySentinelRef} aria-hidden="true" />
              {categoryQuery.hasNextPage && (
                <div className="py-4 text-center">
                  <button
                    type="button"
                    onClick={() => void categoryQuery.fetchNextPage()}
                    disabled={categoryQuery.isFetchingNextPage}
                    className="h-10 rounded-lg border border-[var(--border-strong)] px-4 font-medium text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50"
                  >
                    {categoryQuery.isFetchingNextPage
                      ? "正在加载…"
                      : `加载更多照片（已显示 ${categoryFiles.length} / 共 ${categoryTotal ?? categoryFiles.length} 张）`}
                  </button>
                </div>
              )}
            </div>
          ) : view === "documents" ? (
            <>
              <div
                className={`hidden ${gridCols} items-center gap-x-3 border-b border-[var(--border)] px-2 py-1.5 text-xs text-[var(--dim)] md:grid`}
              >
                <span className="flex items-center gap-2 pl-[72px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    aria-label="按名称排序"
                    className="rounded px-1 py-0.5 hover:bg-[var(--hover)]"
                  >
                    名称{sortKey === "name" ? (sortDir === 1 ? " ↑" : " ↓") : ""}
                  </button>
                </span>
                <button
                  type="button"
                  onClick={() => toggleSort("size")}
                  aria-label="按大小排序"
                  className="rounded px-1 py-0.5 text-right hover:bg-[var(--hover)]"
                >
                  大小{sortKey === "size" ? (sortDir === 1 ? " ↑" : " ↓") : ""}
                </button>
                <button
                  type="button"
                  onClick={() => toggleSort("modified")}
                  aria-label="按修改时间排序"
                  className="rounded px-1 py-0.5 text-right hover:bg-[var(--hover)]"
                >
                  修改时间{sortKey === "modified" ? (sortDir === 1 ? " ↑" : " ↓") : ""}
                </button>
                <span className="text-right">操作</span>
              </div>
              <ul>
                {categoryFiles.map((file) => {
                  const label = documentTypeLabel(file);
                  return (
                    <li
                      key={file.id}
                      className={`yd-row grid ${gridCols} items-center gap-x-3 border-b border-[var(--border)] px-2 hover:bg-[var(--hover)]`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={`选择文件 ${file.name}`}
                          checked={selectedFiles.has(file.id)}
                          onChange={() => toggleFileSelection(file.id)}
                          className="yd-check"
                        />
                        <span
                          aria-hidden="true"
                          className={`grid h-10 w-10 shrink-0 place-items-center rounded-[10px] px-0.5 text-center text-[11px] font-semibold leading-tight ${FILE_KIND_CHIP[fileVisualKind(file.name, file.mimeType)]}`}
                        >
                          {label}
                        </span>
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void openPreview(file)}
                              title={file.name}
                              aria-label={`预览 ${file.name}`}
                              className="min-w-0 truncate text-left font-medium hover:underline"
                            >
                              {file.name}
                            </button>
                            {file.favorite && (
                              <span className="shrink-0 text-amber-500" title="已收藏">
                                <StarIcon filled />
                              </span>
                            )}
                            {verifyBadge(file)}
                          </span>
                          <span className="block truncate text-xs text-[var(--dim)]">
                            {folderPath(file.folderId)}
                            <span className="md:hidden">
                              {" "}· {formatSize(file.size)} · {formatTime(file.updatedAt)}
                            </span>
                          </span>
                        </span>
                      </div>
                      <span className="yd-num hidden text-right text-[13px] text-[var(--dim)] md:block">
                        {formatSize(file.size)}
                      </span>
                      <span className="yd-num hidden text-right text-[13px] text-[var(--dim)] md:block">
                        {formatTime(file.updatedAt)}
                      </span>
                      <span className="relative flex items-center justify-end gap-0.5">
                        <button
                          type="button"
                          onClick={() => void handleDownload(file)}
                          disabled={downloadingId !== null}
                          aria-label={`下载 ${file.name}`}
                          title="下载"
                          className="hidden h-9 w-9 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50 sm:grid"
                        >
                          <DownloadIcon size={17} />
                        </button>
                        <button
                          type="button"
                          aria-label={`更多操作 ${file.name}`}
                          aria-haspopup="menu"
                          onClick={(event) => {
                            event.stopPropagation();
                            setMenu(
                              menu?.kind === "file" && menu.id === file.id
                                ? null
                                : { kind: "file", id: file.id },
                            );
                          }}
                          className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
                        >
                          <MoreIcon />
                        </button>
                        {menu?.kind === "file" && menu.id === file.id && renderFileMenu(file)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div ref={categorySentinelRef} aria-hidden="true" />
              {categoryQuery.hasNextPage && (
                <div className="py-4 text-center">
                  <button
                    type="button"
                    onClick={() => void categoryQuery.fetchNextPage()}
                    disabled={categoryQuery.isFetchingNextPage}
                    className="h-10 rounded-lg border border-[var(--border-strong)] px-4 font-medium text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50"
                  >
                    {categoryQuery.isFetchingNextPage
                      ? "正在加载…"
                      : `加载更多文档（已显示 ${categoryFiles.length} / 共 ${categoryTotal ?? categoryFiles.length} 份）`}
                  </button>
                </div>
              )}
            </>
          ) : layout === "list" ? (
            <>
              <div
                className={`hidden ${gridCols} items-center gap-x-3 border-b border-[var(--border)] px-2 py-1.5 text-xs text-[var(--dim)] md:grid`}
              >
                <span className="flex items-center gap-2 pl-[72px]">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    aria-label="按名称排序"
                    className="rounded px-1 py-0.5 hover:bg-[var(--hover)]"
                  >
                    名称{sortKey === "name" ? (sortDir === 1 ? " ↑" : " ↓") : ""}
                  </button>
                </span>
                <button
                  type="button"
                  onClick={() => toggleSort("size")}
                  aria-label="按大小排序"
                  className="rounded px-1 py-0.5 text-right hover:bg-[var(--hover)]"
                >
                  大小{sortKey === "size" ? (sortDir === 1 ? " ↑" : " ↓") : ""}
                </button>
                <button
                  type="button"
                  onClick={() => toggleSort("modified")}
                  aria-label="按修改时间排序"
                  className="rounded px-1 py-0.5 text-right hover:bg-[var(--hover)]"
                >
                  修改时间{sortKey === "modified" ? (sortDir === 1 ? " ↑" : " ↓") : ""}
                </button>
                <span className="text-right">操作</span>
              </div>
              <ul>
                {visibleFolders.map((folder) => {
                  const stats = folderStats(folder);
                  const inTrash = folder.deletedAt !== null;
                  return (
                    <li
                      key={folder.id}
                      className={`yd-row grid ${gridCols} items-center gap-x-3 border-b border-[var(--border)] px-2 hover:bg-[var(--hover)]`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={`选择文件夹 ${folder.name}`}
                          checked={selectedFolders.has(folder.id)}
                          onChange={() => toggleFolderSelection(folder.id)}
                          className="yd-check"
                        />
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-[var(--chip-folder-bg)] text-[var(--chip-folder-fg)]">
                          <FolderIcon />
                        </span>
                        <span className="min-w-0">
                          <button
                            type="button"
                            disabled={inTrash}
                            onClick={() => openFolder(folder)}
                            title={folder.name}
                            aria-label={inTrash ? `文件夹 ${folder.name}（回收站）` : `打开文件夹 ${folder.name}`}
                            className="block max-w-full truncate text-left font-medium hover:underline disabled:cursor-default disabled:hover:text-inherit"
                          >
                            {folder.name}
                          </button>
                          <span className="block truncate text-xs text-[var(--dim)] md:hidden">
                            {stats.count} 个文件 · {formatSize(stats.bytes)} · {formatTime(folder.updatedAt)}
                          </span>
                          {searching && !inTrash && (
                            <span className="hidden truncate text-xs text-[var(--dim)] md:block">
                              {folderPath(folder.parentId)}
                            </span>
                          )}
                        </span>
                      </div>
                      <span className="yd-num hidden text-right text-[13px] text-[var(--dim)] md:block">
                        {stats.count} 个文件 · {formatSize(stats.bytes)}
                      </span>
                      <span className="yd-num hidden text-right text-[13px] text-[var(--dim)] md:block">
                        {formatTime(folder.updatedAt)}
                      </span>
                      <span className="relative flex items-center justify-end">
                        <button
                          type="button"
                          aria-label={`更多操作 ${folder.name}`}
                          aria-haspopup="menu"
                          onClick={(event) => {
                            event.stopPropagation();
                            setMenu(
                              menu?.kind === "folder" && menu.id === folder.id
                                ? null
                                : { kind: "folder", id: folder.id },
                            );
                          }}
                          className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
                        >
                          <MoreIcon />
                        </button>
                        {menu?.kind === "folder" && menu.id === folder.id && renderFolderMenu(folder)}
                      </span>
                    </li>
                  );
                })}
                {visibleFiles.map((file) => {
                  const inTrash = file.deletedAt !== null;
                  return (
                    <li
                      key={file.id}
                      className={`yd-row grid ${gridCols} items-center gap-x-3 border-b border-[var(--border)] px-2 hover:bg-[var(--hover)]`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={`选择文件 ${file.name}`}
                          checked={selectedFiles.has(file.id)}
                          onChange={() => toggleFileSelection(file.id)}
                          className="yd-check"
                        />
                        {isImageCandidate(file.name, file.mimeType) ? (
                          <PhotoThumb
                            file={file}
                            variant="list"
                            onOpen={(item) =>
                              inTrash
                                ? void openDetails(item)
                                : void openPreview(item)
                            }
                            loadThumbnail={loadThumbnailUrl}
                          />
                        ) : (
                          fileIcon(file)
                        )}
                        <span className="min-w-0">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => (inTrash ? void openDetails(file) : void openPreview(file))}
                              title={file.name}
                              aria-label={inTrash ? `详情 ${file.name}` : `预览 ${file.name}`}
                              className="min-w-0 truncate text-left font-medium hover:underline"
                            >
                              {file.name}
                            </button>
                            {file.favorite && (
                              <span className="shrink-0 text-amber-500" title="已收藏">
                                <StarIcon filled />
                              </span>
                            )}
                            {verifyBadge(file)}
                          </span>
                          <span className="block truncate text-xs text-[var(--dim)] md:hidden">
                            {formatSize(file.size)} · {formatTime(file.updatedAt)}
                          </span>
                          {searching && view !== "trash" && (
                            <span className="hidden truncate text-xs text-[var(--dim)] md:block">
                              {folderPath(file.folderId)}
                            </span>
                          )}
                          {(view === "recent" || view === "favorites") && !searching && file.folderId && (
                            <span className="hidden truncate text-xs text-[var(--dim)] md:block">
                              {folderPath(file.folderId)}
                            </span>
                          )}
                        </span>
                      </div>
                      <span className="yd-num hidden text-right text-[13px] text-[var(--dim)] md:block">{formatSize(file.size)}</span>
                      <span className="yd-num hidden text-right text-[13px] text-[var(--dim)] md:block">
                        {formatTime(file.updatedAt)}
                      </span>
                      <span className="relative flex items-center justify-end gap-0.5">
                        {!inTrash && (
                          <button
                            type="button"
                            onClick={() => void handleDownload(file)}
                            disabled={downloadingId !== null}
                            aria-label={`下载 ${file.name}`}
                            title="下载"
                            className="hidden h-9 w-9 place-items-center rounded-lg text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50 sm:grid"
                          >
                            <DownloadIcon size={17} />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`更多操作 ${file.name}`}
                          aria-haspopup="menu"
                          onClick={(event) => {
                            event.stopPropagation();
                            setMenu(
                              menu?.kind === "file" && menu.id === file.id
                                ? null
                                : { kind: "file", id: file.id },
                            );
                          }}
                          className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
                        >
                          <MoreIcon />
                        </button>
                        {menu?.kind === "file" && menu.id === file.id && renderFileMenu(file)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <ul className="grid grid-cols-2 gap-3 py-3 sm:grid-cols-3 lg:grid-cols-4">
              {visibleFolders.map((folder) => {
                const stats = folderStats(folder);
                const inTrash = folder.deletedAt !== null;
                return (
                  <li
                    key={folder.id}
                    className="relative rounded-2xl p-1.5 hover:bg-[var(--hover)]"
                  >
                    <div className="relative">
                      <button
                        type="button"
                        disabled={inTrash}
                        onClick={() => openFolder(folder)}
                        aria-label={inTrash ? `文件夹 ${folder.name}（回收站）` : `打开文件夹 ${folder.name}`}
                        className="grid aspect-square w-full place-items-center rounded-xl bg-[var(--chip-folder-bg)] text-[var(--chip-folder-fg)] disabled:cursor-default"
                      >
                        <FolderIcon size={52} />
                      </button>
                      <span className="absolute right-1.5 top-1.5 z-10 flex items-center gap-1">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/88 shadow-sm">
                          <input
                            type="checkbox"
                            aria-label={`选择文件夹 ${folder.name}`}
                            checked={selectedFolders.has(folder.id)}
                            onChange={() => toggleFolderSelection(folder.id)}
                            className="yd-check"
                          />
                        </span>
                        <button
                          type="button"
                          aria-label={`更多操作 ${folder.name}`}
                          aria-haspopup="menu"
                          onClick={(event) => {
                            event.stopPropagation();
                            setMenu(
                              menu?.kind === "folder" && menu.id === folder.id
                                ? null
                                : { kind: "folder", id: folder.id },
                            );
                          }}
                          className="grid h-8 w-8 place-items-center rounded-lg bg-white/88 text-[var(--dim)] shadow-sm hover:bg-[var(--surface)]"
                        >
                          <MoreIcon />
                        </button>
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={inTrash}
                      onClick={() => openFolder(folder)}
                      title={folder.name}
                      aria-label={inTrash ? `文件夹 ${folder.name}（回收站）` : `打开文件夹 ${folder.name}`}
                      className="mt-1.5 block w-full truncate px-0.5 text-left text-sm font-medium hover:underline disabled:cursor-default"
                    >
                      {folder.name}
                    </button>
                    <p className="mt-0.5 px-0.5 text-xs text-[var(--dim)]">
                      {stats.count} 个文件 · {formatSize(stats.bytes)}
                    </p>
                    <p className="px-0.5 text-xs text-[var(--dim)]">{formatTime(folder.updatedAt)}</p>
                    {menu?.kind === "folder" && menu.id === folder.id && renderFolderMenu(folder)}
                  </li>
                );
              })}
              {visibleFiles.map((file) => {
                const inTrash = file.deletedAt !== null;
                const isPhoto = isImageCandidate(file.name, file.mimeType);
                return (
                  <li
                    key={file.id}
                    className="relative rounded-2xl p-1.5 hover:bg-[var(--hover)]"
                  >
                    <div className="relative">
                      {isPhoto ? (
                        <PhotoThumb
                          file={file}
                          variant="grid"
                          onOpen={(item) =>
                            inTrash
                              ? void openDetails(item)
                              : void openPreview(item)
                          }
                          loadThumbnail={loadThumbnailUrl}
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => (inTrash ? void openDetails(file) : void openPreview(file))}
                          aria-label={inTrash ? `详情 ${file.name}` : `预览 ${file.name}`}
                          className={`grid aspect-square w-full place-items-center rounded-xl ${FILE_KIND_CHIP[fileVisualKind(file.name, file.mimeType)]}`}
                        >
                          {fileVisualKind(file.name, file.mimeType) === "archive" ? (
                            <ArchiveIcon size={44} />
                          ) : fileVisualKind(file.name, file.mimeType) === "video" ? (
                            <VideoIcon size={44} />
                          ) : fileVisualKind(file.name, file.mimeType) === "audio" ? (
                            <AudioIcon size={44} />
                          ) : fileKind(file) === "other" ? (
                            <FileIcon size={44} />
                          ) : (
                            <FileTextIcon size={44} />
                          )}
                        </button>
                      )}
                      <span className="absolute right-1.5 top-1.5 z-10 flex items-center gap-1">
                        <span className="grid h-8 w-8 place-items-center rounded-lg bg-white/88 shadow-sm">
                          <input
                            type="checkbox"
                            aria-label={`选择文件 ${file.name}`}
                            checked={selectedFiles.has(file.id)}
                            onChange={() => toggleFileSelection(file.id)}
                            className="yd-check"
                          />
                        </span>
                        {!inTrash && (
                          <button
                            type="button"
                            onClick={() => void handleDownload(file)}
                            disabled={downloadingId !== null}
                            aria-label={`下载 ${file.name}`}
                            title="下载"
                            className="hidden h-8 w-8 place-items-center rounded-lg bg-white/88 text-[var(--text-2)] shadow-sm hover:bg-[var(--surface)] disabled:opacity-50 sm:grid"
                          >
                            <DownloadIcon size={16} />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`更多操作 ${file.name}`}
                          aria-haspopup="menu"
                          onClick={(event) => {
                            event.stopPropagation();
                            setMenu(
                              menu?.kind === "file" && menu.id === file.id
                                ? null
                                : { kind: "file", id: file.id },
                            );
                          }}
                          className="grid h-8 w-8 place-items-center rounded-lg bg-white/88 text-[var(--dim)] shadow-sm hover:bg-[var(--surface)]"
                        >
                          <MoreIcon />
                        </button>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => (inTrash ? void openDetails(file) : void openPreview(file))}
                      title={file.name}
                      aria-label={inTrash ? `详情 ${file.name}` : isPhoto ? `查看大图 ${file.name}` : `预览 ${file.name}`}
                      className="mt-1.5 block w-full truncate px-0.5 text-left text-sm font-medium hover:underline"
                    >
                      {file.name}
                    </button>
                    <p className="mt-0.5 flex items-center gap-1.5 px-0.5 text-xs text-[var(--dim)]">
                      {formatSize(file.size)}
                      {file.favorite && (
                        <span className="text-amber-500" title="已收藏">
                          <StarIcon filled />
                        </span>
                      )}
                      {verifyBadge(file)}
                    </p>
                    <p className="px-0.5 text-xs text-[var(--dim)]">{formatTime(file.updatedAt)}</p>
                    {menu?.kind === "file" && menu.id === file.id && renderFileMenu(file)}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>

      {view === "all" && filePageQuery.hasNextPage && (
        <div className="mx-auto w-full max-w-6xl px-3 pb-4 text-center sm:px-4">
          <div ref={categorySentinelRef} aria-hidden="true" />
          <button
            type="button"
            onClick={() => void filePageQuery.fetchNextPage()}
            disabled={filePageQuery.isFetchingNextPage}
            className="h-10 rounded-[var(--radius)] border border-[var(--border-strong)] px-4 font-medium text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50"
          >
            {filePageQuery.isFetchingNextPage
              ? "正在加载…"
              : `加载更多文件（已显示 ${filePageFiles.length} / 共 ${filePageTotal ?? filePageFiles.length} 个）`}
          </button>
        </div>
      )}

      {selectionCount > 0 && (
        <div className="sticky bottom-12 z-20 mx-auto w-full max-w-6xl px-3 sm:px-4">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 shadow-lg">
            <span className="text-sm font-medium">已选 {selectionCount} 项</span>
            {view !== "trash" ? (
              <>
                {view !== "photos" && (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() =>
                    setMoveTarget({
                      fileIds: [...selectedFiles],
                      folderId: selectedFolders.size === 1 ? [...selectedFolders][0] ?? null : null,
                    })
                  }
                  className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                >
                  移动到…
                </button>
                )}
                {selectedFiles.size > 0 && (
                  <>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() =>
                        void runBatch(() =>
                          api.setFavorite({ ids: [...selectedFiles], favorite: true }),
                        )
                      }
                      className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                    >
                      收藏
                    </button>
                    <button
                      type="button"
                      disabled={downloadingId !== null || zipBusy}
                      onClick={() => {
                        if (selectedFiles.size === 1 && selectedFolders.size === 0) {
                          const byId = new Map(
                            [...activeFiles, ...categoryFiles].map((file) => [file.id, file]),
                          );
                          const onlyId = [...selectedFiles][0];
                          const file = onlyId ? byId.get(onlyId) : undefined;
                          if (file) void handleDownload(file);
                          return;
                        }
                        void handleZipDownload({
                          fileIds: [...selectedFiles],
                          folderIds: [...selectedFolders],
                          suggestedName:
                            view === "photos" && selectedAlbum
                              ? selectedAlbum.name
                              : "云盘文件",
                        });
                      }}
                      className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                    >
                      {selectedFiles.size + selectedFolders.size > 1
                        ? "打包下载"
                        : "下载"}
                    </button>
                    {view === "photos" && (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => setAddToAlbumOpen(true)}
                        className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                      >
                        加入相册
                      </button>
                    )}
                    {view === "photos" &&
                      photoTab === "albums" &&
                      selectedAlbum && (
                        <>
                          {selectedFiles.size === 1 && (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => {
                                const fileId = [...selectedFiles][0];
                                if (!fileId) return;
                                void runBatch(
                                  () =>
                                    api.setAlbumCover({
                                      albumId: selectedAlbum.id,
                                      fileId,
                                    }),
                                  false,
                                );
                              }}
                              className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                            >
                              设为封面
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() =>
                              void runBatch(() =>
                                api.removePhotosFromAlbum({
                                  albumId: selectedAlbum.id,
                                  fileIds: [...selectedFiles],
                                }),
                              )
                            }
                            className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                          >
                            移出相册
                          </button>
                        </>
                      )}
                  </>
                )}
                {selectedFiles.size === 0 && selectedFolders.size > 0 && (
                  <button
                    type="button"
                    disabled={zipBusy}
                    onClick={() =>
                      void handleZipDownload({
                        folderIds: [...selectedFolders],
                        suggestedName:
                          selectedFolders.size === 1
                            ? folderById.get([...selectedFolders][0] ?? "")?.name ?? "云盘文件"
                            : "云盘文件",
                      })
                    }
                    className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                  >
                    打包下载
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => {
                    void (async () => {
                      if (selectedFiles.size > 0) {
                        await runBatch(() => api.trashFiles({ ids: [...selectedFiles] }), false);
                      }
                      for (const folderId of selectedFolders) {
                        await runBatch(() => api.trashFolder({ id: folderId }), false);
                      }
                      setSelectedFiles(new Set());
                      setSelectedFolders(new Set());
                    })();
                  }}
                  className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--danger)] hover:bg-[var(--err-bg)] disabled:opacity-50"
                >
                  删除
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => {
                    void (async () => {
                      if (selectedFiles.size > 0) {
                        await runBatch(() => api.restoreFiles({ ids: [...selectedFiles] }), false);
                      }
                      for (const folderId of selectedFolders) {
                        const folder = folderById.get(folderId);
                        if (folder) await handleRestoreFolder(folder);
                      }
                      setSelectedFiles(new Set());
                      setSelectedFolders(new Set());
                    })();
                  }}
                  className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)] disabled:opacity-50"
                >
                  还原
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => {
                    if (selectedFolders.size === 1 && selectedFiles.size === 0) {
                      const folderId = [...selectedFolders][0];
                      const folder = folderId ? folderById.get(folderId) : undefined;
                      if (folder) {
                        setPurgeTarget({
                          kind: "folder",
                          id: folder.id,
                          label: `文件夹「${folder.name}」及其内容`,
                        });
                      }
                    } else if (selectedFiles.size > 0 && selectedFolders.size === 0) {
                      setPurgeTarget({
                        kind: "files",
                        ids: [...selectedFiles],
                        label: `所选 ${selectedFiles.size} 个文件`,
                      });
                    } else {
                      showNotice("warn", "请分别永久删除文件和文件夹。");
                    }
                  }}
                  className="h-8 rounded-lg border border-[var(--border)] px-3 text-sm text-[var(--danger)] hover:bg-[var(--err-bg)] disabled:opacity-50"
                >
                  永久删除
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedFiles(new Set());
                setSelectedFolders(new Set());
              }}
              className="ml-auto h-8 rounded-lg px-3 text-sm text-[var(--dim)] hover:bg-[var(--hover)]"
            >
              取消选择
            </button>
          </div>
        </div>
      )}

      <footer className="sticky bottom-0 z-10 border-t border-[var(--border)] bg-[var(--bg-95)] backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 pb-safe text-xs text-[var(--dim)] sm:px-4">
          {list.data?.ok ? (
            <>
              <button
                type="button"
                onClick={() => {
                  refreshCacheUsage();
                  setStorageOpen(true);
                }}
                aria-label="打开存储管理中心"
                className="yd-num rounded-md px-1.5 py-1 text-left hover:bg-[var(--hover)]"
              >
                {list.data.count} 个文件 · 已用 {formatSize(list.data.totalBytes)}
              </button>
              <span className="hidden sm:inline">Space 独立存储 · 配额未知</span>
              <button
                type="button"
                onClick={() => {
                  refreshCacheUsage();
                  setStorageOpen(true);
                }}
                aria-label="存储详情"
                className="rounded-md px-1.5 py-1 hover:bg-[var(--hover)]"
              >
                详情
              </button>
            </>
          ) : (
            <span>Space 独立存储 · 配额未知</span>
          )}
          <button
            type="button"
            onClick={openSettings}
            aria-label={`外观设置，当前模板${templateName(appearance.template)}`}
            className="ml-auto flex h-9 items-center gap-1.5 rounded-[var(--radius)] px-2 text-[13px] text-[var(--text-2)] hover:bg-[var(--hover)]"
          >
            <SlidersIcon size={16} />
            {templateName(appearance.template)} · 外观
          </button>
        </div>
      </footer>

      {newFolderOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setNewFolderOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="新建文件夹"
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">新建文件夹</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              位置：{view === "all" && !searching ? folderPath(currentFolderId) : "全部文件"}
            </p>
            <input
              {...FIELDS.createFolder.name}
              aria-label="文件夹名"
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleCreateFolder();
              }}
              placeholder="文件夹名"
              autoFocus
              className="mt-3 h-10 w-full rounded-lg border border-[var(--border)] px-3 text-base outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--ring)]"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewFolderOpen(false)}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleCreateFolder()}
                disabled={busyAction || !newFolderName.trim()}
                className="h-10 rounded-lg bg-[var(--ink)] px-4 font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)] disabled:opacity-50"
              >
                创建
              </button>
            </div>
          </div>
        </div>
      )}

      {renameTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => { setRenameTarget(null); setRenameConflict(null); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`重命名 ${renameTarget.name}`}
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">重命名</h2>
            <input
              {...FIELDS.renameFile.name}
              aria-label="新名称"
              value={renameValue}
              onChange={(event) => { setRenameValue(event.target.value); setRenameConflict(null); }}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleRename("fail");
              }}
              autoFocus
              className="mt-3 h-10 w-full rounded-lg border border-[var(--border)] px-3 text-base outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--ring)]"
            />
            {renameConflict && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                <p>{renameConflict}</p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleRename("keep_both")}
                    disabled={busyAction}
                    className="h-8 rounded-lg bg-[var(--ink)] px-3 font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)] disabled:opacity-50"
                  >
                    保留两份
                  </button>
                  <button
                    type="button"
                    onClick={() => { setRenameTarget(null); setRenameConflict(null); }}
                    className="h-8 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 hover:bg-[var(--hover)]"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setRenameTarget(null); setRenameConflict(null); }}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleRename("fail")}
                disabled={busyAction || !renameValue.trim()}
                className="h-10 rounded-lg bg-[var(--ink)] px-4 font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)] disabled:opacity-50"
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}

      {moveTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setMoveTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="移动到文件夹"
            className="flex max-h-[80dvh] w-full max-w-sm flex-col rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">移动到…</h2>
            <div className="mt-3 overflow-auto">
              <button
                type="button"
                onClick={() => void handleMove(null)}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--hover)]"
              >
                <FolderIcon size={18} />
                全部文件（根目录）
              </button>
              {activeFolders
                .filter((folder) => {
                  if (!moveTarget.folderId) return true;
                  return !descendantFolderIds(moveTarget.folderId).has(folder.id);
                })
                .sort((a, b) => folderPath(a.id).localeCompare(folderPath(b.id), "zh-CN"))
                .map((folder) => (
                  <button
                    key={folder.id}
                    type="button"
                    onClick={() => void handleMove(folder.id)}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-[var(--hover)]"
                    style={{ paddingLeft: `${12 + (folderPath(folder.id).split(" / ").length - 1) * 16}px` }}
                  >
                    <FolderIcon size={18} />
                    <span className="truncate">{folder.name}</span>
                  </button>
                ))}
              {activeFolders.length === 0 && (
                <p className="px-3 py-2 text-sm text-[var(--dim)]">暂无文件夹，可先新建。</p>
              )}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setMoveTarget(null)}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
            </div>
          </div>
        </div>
      )}

      {contentDuplicatePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="已存在相同内容的文件"
            className="w-full max-w-md rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
          >
            <h2 className="font-semibold">已存在相同内容的文件</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
              「{contentDuplicatePrompt.fileName}」与已有文件「
              {contentDuplicatePrompt.existingName}」内容完全相同（SHA-256
              与大小一致）。
            </p>
            <dl className="mt-3 grid grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg bg-[var(--panel)] px-3 py-2 text-sm leading-6">
              <dt className="text-[var(--dim)]">已有文件</dt>
              <dd className="truncate" title={contentDuplicatePrompt.existingName}>
                {contentDuplicatePrompt.existingName}
              </dd>
              <dt className="text-[var(--dim)]">所在位置</dt>
              <dd className="truncate" title={contentDuplicatePrompt.folderPath}>
                {contentDuplicatePrompt.folderPath}
              </dd>
              <dt className="text-[var(--dim)]">大小</dt>
              <dd>{formatSize(contentDuplicatePrompt.size)}</dd>
            </dl>
            {contentDuplicatePrompt.remaining > 0 && (
              <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  id="duplicate-apply-all"
                  className="yd-check"
                />
                对后续 {contentDuplicatePrompt.remaining} 个文件中的重复项应用相同选择
              </label>
            )}
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() =>
                  resolveContentDuplicate({ action: "view", applyAll: false })
                }
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                查看已有文件
              </button>
              <button
                type="button"
                onClick={() =>
                  resolveContentDuplicate({
                    action: "keep",
                    applyAll:
                      (
                        document.getElementById(
                          "duplicate-apply-all",
                        ) as HTMLInputElement | null
                      )?.checked ?? false,
                  })
                }
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                保留两份
              </button>
              <button
                type="button"
                autoFocus
                onClick={() =>
                  resolveContentDuplicate({
                    action: "skip",
                    applyAll:
                      (
                        document.getElementById(
                          "duplicate-apply-all",
                        ) as HTMLInputElement | null
                      )?.checked ?? false,
                  })
                }
                className="h-10 rounded-lg bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
              >
                跳过上传（推荐）
              </button>
            </div>
          </div>
        </div>
      )}

      {albumNameTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setAlbumNameTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={albumNameTarget.kind === "create" ? "新建相册" : "重命名相册"}
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">
              {albumNameTarget.kind === "create" ? "新建相册" : "重命名相册"}
            </h2>
            <input
              {...FIELDS.createAlbum.name}
              aria-label="相册名"
              value={albumNameValue}
              onChange={(event) => setAlbumNameValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void handleAlbumNameSubmit();
              }}
              placeholder="相册名"
              autoFocus
              className="mt-3 h-10 w-full rounded-lg border border-[var(--border)] px-3 text-base outline-none focus:border-[var(--border-strong)] focus:ring-2 focus:ring-[var(--ring)]"
            />
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAlbumNameTarget(null)}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleAlbumNameSubmit()}
                disabled={busyAction || albumNameValue.trim().length === 0}
                className="h-10 rounded-lg bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {albumNameTarget.kind === "create" ? "创建" : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}

      {albumDeleteTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setAlbumDeleteTarget(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="确认删除相册"
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">删除相册</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
              确认删除相册「{albumDeleteTarget.name}」？只会移除{" "}
              {albumDeleteTarget.photoCount} 张照片与相册的关联，照片原件不会删除。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAlbumDeleteTarget(null)}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteAlbum()}
                disabled={busyAction}
                className="h-10 rounded-lg bg-[var(--danger)] px-4 font-medium text-[var(--on-danger)] hover:opacity-90 disabled:opacity-50"
              >
                删除相册
              </button>
            </div>
          </div>
        </div>
      )}

      {addToAlbumOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
          onClick={() => setAddToAlbumOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="加入相册"
            className="flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
              <h2 className="flex-1 font-semibold">
                加入相册（已选 {selectedFiles.size} 张）
              </h2>
              <button
                type="button"
                aria-label="关闭加入相册"
                onClick={() => setAddToAlbumOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
              >
                <XIcon />
              </button>
            </div>
            <div className="overflow-auto px-2 py-2 pb-safe">
              {albumsQuery.isPending ? (
                <p className="py-8 text-center text-[var(--dim)]">正在读取相册…</p>
              ) : albums.length === 0 ? (
                <p className="px-2 py-4 text-sm text-[var(--dim)]">
                  还没有相册，先新建一个。
                </p>
              ) : (
                <ul>
                  {albums.map((album) => (
                    <li key={album.id}>
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleAddSelectedToAlbum(album.id)}
                        className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-[var(--hover)] disabled:opacity-50"
                      >
                        <span className="relative h-11 w-14 shrink-0 overflow-hidden rounded-md bg-[var(--panel-2)]">
                          {album.cover ? (
                            <PhotoThumb
                              file={album.cover}
                              variant="album"
                              onOpen={() => void handleAddSelectedToAlbum(album.id)}
                              loadThumbnail={loadThumbnailUrl}
                            />
                          ) : (
                            <span className="grid h-full w-full place-items-center text-[var(--dim-2)]">
                              <AlbumIcon size={20} />
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium">{album.name}</span>
                          <span className="block text-xs text-[var(--dim)]">
                            {album.photoCount} 张照片
                          </span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                onClick={() => {
                  pendingAlbumAddRef.current = [...selectedFiles];
                  setAddToAlbumOpen(false);
                  setAlbumNameValue("");
                  setAlbumNameTarget({ kind: "create" });
                }}
                className="mt-1 flex w-full items-center gap-2 rounded-lg px-2 py-2.5 text-left font-medium text-[var(--accent)] hover:bg-[var(--hover)]"
              >
                <PlusIcon size={16} />
                新建相册
              </button>
            </div>
          </div>
        </div>
      )}

      {storageOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
          onClick={() => setStorageOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="存储管理中心"
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">存储管理</h2>
                <p className="text-xs text-[var(--dim)]">
                  Space 独立存储 · 配额未知（比例图只表示已用空间组成）
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭存储管理"
                onClick={() => setStorageOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
              >
                <XIcon />
              </button>
            </div>
            <div className="overflow-auto px-4 py-3 pb-safe text-sm">
              {storageQuery.isPending ? (
                <p className="py-10 text-center text-[var(--dim)]">正在统计…</p>
              ) : !storageQuery.data?.ok ? (
                <div className="py-10 text-center">
                  <p className="text-[var(--danger)]">存储统计读取失败。</p>
                  <button
                    type="button"
                    onClick={() => void storageQuery.refetch()}
                    className="mt-3 h-10 rounded-lg border border-[var(--border-strong)] px-4 font-medium hover:bg-[var(--hover)]"
                  >
                    重试
                  </button>
                </div>
              ) : (
                <>
                  {(() => {
                    const stats = storageQuery.data;
                    const labels: Record<string, string> = {
                      photo: "照片",
                      document: "文档",
                      video: "视频",
                      audio: "音频",
                      other: "其他文件",
                    };
                    const colors: Record<string, string> = {
                      photo: "#175fe4",
                      document: "#f79009",
                      video: "#9333ea",
                      audio: "#db2777",
                      other: "#98a2b3",
                      trash: "#b42318",
                      thumb: "#12b76a",
                      sprite: "#06aed4",
                      pending: "#eaaa08",
                    };
                    const segments = [
                      ...stats.categories.map((category) => ({
                        key: category.key,
                        label: labels[category.key] ?? category.key,
                        count: category.count,
                        bytes: category.bytes,
                      })),
                      { key: "trash", label: "回收站", count: stats.trashCount, bytes: stats.trashBytes },
                      { key: "thumb", label: "缩略图", count: stats.thumbnailCount, bytes: stats.thumbnailBytes },
                      { key: "sprite", label: "图集", count: stats.spriteCount, bytes: stats.spriteBytes },
                      { key: "pending", label: "未完成上传", count: stats.pendingTaskCount, bytes: stats.pendingBytes },
                    ].filter((segment) => segment.bytes > 0 || segment.count > 0);
                    const usedTotal = segments.reduce(
                      (sum, segment) => sum + segment.bytes,
                      0,
                    );
                    return (
                      <>
                        <p className="yd-num font-medium">
                          共 {stats.totalCount} 个文件 · 原件已用{" "}
                          {formatSize(stats.totalBytes)}
                        </p>
                        {usedTotal > 0 && (
                          <div
                            className="mt-3 flex h-3 overflow-hidden rounded-full bg-[var(--panel-2)]"
                            role="img"
                            aria-label="已用空间组成比例"
                          >
                            {segments
                              .filter((segment) => segment.bytes > 0)
                              .map((segment) => (
                                <span
                                  key={segment.key}
                                  style={{
                                    width: `${Math.max(0.6, (segment.bytes / usedTotal) * 100)}%`,
                                    background: colors[segment.key] ?? "#98a2b3",
                                  }}
                                  title={`${segment.label} ${formatSize(segment.bytes)}`}
                                />
                              ))}
                          </div>
                        )}
                        <ul className="mt-3 divide-y divide-[var(--border)]">
                          {segments.map((segment) => (
                            <li
                              key={segment.key}
                              className="flex items-center gap-2 py-2"
                            >
                              <span
                                aria-hidden="true"
                                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                                style={{ background: colors[segment.key] ?? "#98a2b3" }}
                              />
                              <span className="flex-1">{segment.label}</span>
                              <span className="text-[var(--dim)]">
                                {segment.count} {segment.key === "photo" || segment.key === "thumb" ? "张" : segment.key === "sprite" ? "张图集" : segment.key === "pending" ? "个任务" : "个"}
                              </span>
                              <span className="yd-num w-24 text-right font-medium">
                                {formatSize(segment.bytes)}
                              </span>
                            </li>
                          ))}
                          <li className="flex items-center gap-2 py-2 text-[var(--dim)]">
                            <span className="flex-1">本机缓存（单独统计，不占云盘）</span>
                            <span>
                              {cacheUsage === null
                                ? "读取中…"
                                : cacheUsage.available
                                  ? `${formatSize(cacheUsage.bytes)}（${cacheUsage.count} 张）`
                                  : "此客户端不可用"}
                            </span>
                          </li>
                        </ul>
                        {stats.duplicateGroupCount > 0 && (
                          <p className="mt-2 rounded-lg bg-[var(--warn-bg)] px-3 py-2 text-[13px] text-[var(--warn)]">
                            发现 {stats.duplicateGroupCount} 组重复文件，可释放约{" "}
                            {formatSize(stats.duplicateReclaimableBytes)}（需你逐个确认，不会自动删除）。
                          </p>
                        )}
                      </>
                    );
                  })()}
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setStorageOpen(false);
                        setDuplicateTrashSelection(new Set());
                        setDuplicateTrashConfirm(false);
                        setDuplicatesOpen(true);
                      }}
                      className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-3 font-medium hover:bg-[var(--hover)]"
                    >
                      查找重复文件
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStorageOpen(false);
                        switchView("all");
                        setSortKey("size");
                        setSortDir(-1);
                      }}
                      className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-3 font-medium hover:bg-[var(--hover)]"
                    >
                      按文件大小排序
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStorageOpen(false);
                        setTransferOpen(true);
                        if (tasks.length === 0) {
                          showNotice("success", "没有未完成上传任务。");
                        }
                      }}
                      className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-3 font-medium hover:bg-[var(--hover)]"
                    >
                      管理未完成任务
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStorageOpen(false);
                        openSettings();
                      }}
                      className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-3 font-medium hover:bg-[var(--hover)]"
                    >
                      管理本机缓存
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStorageOpen(false);
                        switchView("trash");
                      }}
                      className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-3 font-medium hover:bg-[var(--hover)]"
                    >
                      查看回收站
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStorageOpen(false);
                        setBackupOpen(true);
                      }}
                      className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-3 font-medium hover:bg-[var(--hover)]"
                    >
                      备份与恢复
                    </button>
                  </div>
                  <h3 className="mt-5 font-medium">大文件</h3>
                  {storageQuery.data.largest.length === 0 ? (
                    <p className="mt-1 text-[var(--dim)]">暂无文件。</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-[var(--border)]">
                      {storageQuery.data.largest.map(({ file, folderPath }) => (
                        <li key={file.id} className="flex items-center gap-2 py-2">
                          {fileIcon(file, 18)}
                          <span className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() => {
                                setStorageOpen(false);
                                void openPreview(file);
                              }}
                              title={file.name}
                              className="block max-w-full truncate text-left font-medium hover:underline"
                            >
                              {file.name}
                            </button>
                            <span className="block truncate text-xs text-[var(--dim)]">
                              {folderPath}
                            </span>
                          </span>
                          <span className="yd-num shrink-0 text-[13px] text-[var(--dim)]">
                            {formatSize(file.size)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {backupOpen && (
        <BackupPanel
          folders={activeFolders}
          folderPath={folderPath}
          initialFolderId={currentFolderId}
          onClose={() => setBackupOpen(false)}
          showNotice={showNotice}
          onDataChanged={invalidate}
        />
      )}

      {duplicatesOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
          onClick={() => setDuplicatesOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="查找重复文件"
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold">重复文件</h2>
                <p className="text-xs text-[var(--dim)]">
                  按完整 SHA-256 与大小分组；勾选要移入回收站的副本，不会自动删除。
                </p>
              </div>
              <button
                type="button"
                aria-label="关闭重复文件"
                onClick={() => setDuplicatesOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
              >
                <XIcon />
              </button>
            </div>
            <div className="overflow-auto px-4 py-3 pb-safe text-sm">
              {duplicatesQuery.isPending ? (
                <p className="py-10 text-center text-[var(--dim)]">正在查找…</p>
              ) : !duplicatesQuery.data?.ok ? (
                <div className="py-10 text-center">
                  <p className="text-[var(--danger)]">重复文件查找失败。</p>
                  <button
                    type="button"
                    onClick={() => void duplicatesQuery.refetch()}
                    className="mt-3 h-10 rounded-lg border border-[var(--border-strong)] px-4 font-medium hover:bg-[var(--hover)]"
                  >
                    重试
                  </button>
                </div>
              ) : duplicatesQuery.data.groups.length === 0 ? (
                <p className="py-10 text-center text-[var(--dim)]">
                  没有发现内容完全相同的文件。
                </p>
              ) : (
                <>
                  <p className="text-[13px] text-[var(--dim)]">
                    共 {duplicatesQuery.data.groupCount} 组，可释放约{" "}
                    {formatSize(duplicatesQuery.data.reclaimableBytes)}。
                  </p>
                  {duplicatesQuery.data.groups.map((group) => (
                    <section
                      key={`${group.sha256}:${group.size}`}
                      className="mt-4 rounded-xl border border-[var(--border)] p-3"
                      aria-label={`重复组 ${formatSize(group.size)}`}
                    >
                      <h3 className="font-medium">
                        {group.files.length} 份相同内容 · 每份 {formatSize(group.size)}
                      </h3>
                      <ul className="mt-2 divide-y divide-[var(--border)]">
                        {group.files.map(({ file, folderPath }) => (
                          <li key={file.id} className="flex items-center gap-2 py-2">
                            <input
                              type="checkbox"
                              aria-label={`选择将 ${file.name} 移入回收站`}
                              checked={duplicateTrashSelection.has(file.id)}
                              onChange={() =>
                                setDuplicateTrashSelection((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(file.id)) next.delete(file.id);
                                  else next.add(file.id);
                                  return next;
                                })
                              }
                              className="yd-check"
                            />
                            {fileIcon(file, 18)}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium" title={file.name}>
                                {file.name}
                              </span>
                              <span className="block truncate text-xs text-[var(--dim)]">
                                {folderPath} · {formatTime(file.createdAt)}
                              </span>
                            </span>
                            {verifyBadge(file)}
                          </li>
                        ))}
                      </ul>
                    </section>
                  ))}
                  {duplicateTrashConfirm ? (
                    <div className="mt-4 rounded-lg border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-3 text-sm text-[var(--warn)]">
                      <p>
                        确认将所选 {duplicateTrashSelection.size} 个副本移入回收站？
                        原件保留在回收站中，可还原；不会永久删除。
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => {
                            const ids = [...duplicateTrashSelection];
                            setDuplicateTrashConfirm(false);
                            void runBatch(
                              () => api.trashFiles({ ids }),
                              false,
                            ).then((ok) => {
                              if (ok) {
                                setDuplicateTrashSelection(new Set());
                                void duplicatesQuery.refetch();
                              }
                            });
                          }}
                          className="h-9 rounded-lg bg-[var(--danger)] px-3 font-medium text-[var(--on-danger)] hover:opacity-90 disabled:opacity-50"
                        >
                          确认移入回收站
                        </button>
                        <button
                          type="button"
                          onClick={() => setDuplicateTrashConfirm(false)}
                          className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--text-2)] hover:bg-[var(--hover)]"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={duplicateTrashSelection.size === 0 || busyAction}
                      onClick={() => setDuplicateTrashConfirm(true)}
                      className="mt-4 h-10 w-full rounded-[var(--radius)] bg-[var(--danger)] px-4 font-medium text-[var(--on-danger)] hover:opacity-90 disabled:opacity-50"
                    >
                      将所选 {duplicateTrashSelection.size} 个副本移入回收站
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {duplicatePrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`同名文件 ${duplicatePrompt.name}`}
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
          >
            <h2 className="font-semibold">同名文件已存在</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
              「{duplicatePrompt.name}」已存在，不会覆盖。保留两份将自动加后缀（如「
              {duplicatePrompt.name.replace(/(\.[^.]+)?$/, " (1)$1")}」）。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => resolveDuplicate("cancel")}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => resolveDuplicate("keep_both")}
                className="h-10 rounded-lg bg-[var(--ink)] px-4 font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)]"
              >
                保留两份
              </button>
            </div>
          </div>
        </div>
      )}

      {purgeTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setPurgeTarget(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="确认永久删除"
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">永久删除</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
              确认永久删除{purgeTarget.label}？原件和记录都会删除，此操作不可恢复。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPurgeTarget(null)}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void handlePurge()}
                disabled={busyAction}
                className="h-10 rounded-lg bg-[var(--danger)] px-4 font-medium text-[var(--on-danger)] hover:opacity-90 disabled:opacity-50"
              >
                确认永久删除
              </button>
            </div>
          </div>
        </div>
      )}

      {cancelTaskTarget && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => cancellingTaskId === null && setCancelTaskTarget(null)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`确认取消分片任务 ${cancelTaskTarget.name}`}
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">取消分片任务</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
              确认取消「{cancelTaskTarget.name}」的未完成分片任务？只会删除该任务已收的{" "}
              {cancelTaskTarget.received.length} 片临时原件（{formatSize(cancelTaskTarget.receivedBytes)}），
              已提交文件和其他任务不受影响，此操作不可恢复。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelTaskTarget(null)}
                disabled={cancellingTaskId !== null}
                className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)] disabled:opacity-50"
              >
                保留任务
              </button>
              <button
                type="button"
                onClick={() => void handleCancelTask(cancelTaskTarget)}
                disabled={cancellingTaskId !== null}
                className="h-10 rounded-lg bg-[var(--danger)] px-4 font-medium text-[var(--on-danger)] hover:opacity-90 disabled:opacity-50"
              >
                {cancellingTaskId !== null ? "清理中…" : "确认取消并清理"}
              </button>
            </div>
          </div>
        </div>
      )}

      {detailsFile && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
          onClick={() => setDetailsFile(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`详情 ${detailsFile.name}`}
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3 border-b border-[var(--border)] px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-semibold" title={detailsFile.name}>
                  {detailsFile.name}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--dim)]">
                  {folderPath(detailsFile.folderId)}
                  {detailsFile.deletedAt ? ` · 回收站（${formatTime(detailsFile.deletedAt)} 删除）` : ""}
                </p>
              </div>
              {detailsFile.deletedAt === null && (
                <button
                  type="button"
                  onClick={() => void handleDownload(detailsFile)}
                  disabled={downloadingId !== null}
                  className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--ink)] px-3 text-sm font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)] disabled:opacity-50"
                >
                  <DownloadIcon />
                  下载
                </button>
              )}
              <button
                type="button"
                aria-label="关闭详情"
                onClick={() => setDetailsFile(null)}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
              >
                <XIcon />
              </button>
            </div>
            <div className="overflow-auto px-4 py-3 pb-safe text-sm leading-6">
              <dl className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
                <dt className="text-[var(--dim)]">大小</dt>
                <dd>
                  {formatSize(detailsFile.size)}（{detailsFile.size.toLocaleString("en-US")} 字节）
                </dd>
                <dt className="text-[var(--dim)]">类型</dt>
                <dd className="break-all">{detailsFile.mimeType}</dd>
                <dt className="text-[var(--dim)]">存储</dt>
                <dd>
                  {detailsFile.storageKind === "chunked"
                    ? `分片存储 · ${detailsFile.chunkCount ?? "?"} 片（4 MiB/片）`
                    : "单对象存储"}
                </dd>
                {isImageCandidate(detailsFile.name, detailsFile.mimeType) && (
                  <>
                    <dt className="text-[var(--dim)]">缩略图</dt>
                    <dd>
                      {detailsFile.hasThumbnail && detailsFile.thumbnailSize !== null
                        ? `已保存关联私有缩略图 · ${formatSize(detailsFile.thumbnailSize)}（单独统计，随原件进回收站/永久删除）`
                        : detailsFile.storageKind === "chunked"
                          ? "无存量缩略图，列表中显示「点击加载」，点击后逐片读回校验并在本机生成"
                          : "无存量缩略图，打开列表时在本机生成并缓存"}
                    </dd>
                  </>
                )}
                {detailsFile.category === "photo" && (
                  <>
                    <dt className="text-[var(--dim)]">拍摄时间</dt>
                    <dd>
                      {detailsFile.capturedAt
                        ? formatTime(detailsFile.capturedAt)
                        : "未记录（按上传时间排列；查看原图时自动补充）"}
                    </dd>
                  </>
                )}
                <dt className="text-[var(--dim)]">修改时间</dt>
                <dd>{formatTime(detailsFile.updatedAt)}</dd>
                <dt className="text-[var(--dim)]">创建时间</dt>
                <dd>{formatTime(detailsFile.createdAt)}</dd>
                <dt className="text-[var(--dim)]">SHA-256</dt>
                <dd className="break-all font-mono text-xs leading-5">
                  {detailsFile.sha256}{" "}
                  <button
                    type="button"
                    onClick={() => void copyHash(detailsFile.sha256)}
                    className="rounded-md px-1.5 py-0.5 font-sans text-sm text-[var(--text-2)] hover:bg-[var(--hover)]"
                  >
                    复制
                  </button>
                </dd>
                <dt className="text-[var(--dim)]">浏览器校验</dt>
                <dd>{browserStatusText(detailsFile)}</dd>
                <dt className="text-[var(--dim)]">服务端复核</dt>
                <dd>{serverStatusText(detailsFile)}</dd>
                {detailsFile.browserCheckedAt && (
                  <>
                    <dt className="text-[var(--dim)]">校验时间</dt>
                    <dd>{formatTime(detailsFile.browserCheckedAt)}</dd>
                  </>
                )}
              </dl>
              {(detailsFile.verifyStatus === "mismatch" ||
                detailsFile.browserStatus === "mismatch") && (
                <p
                  role="alert"
                  className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-800"
                >
                  校验不一致告警：原件与上传基准不符。已保留原件和原始基准，未自动覆盖或清理。
                </p>
              )}
              {detailsFile.storageKind === "chunked" && (
                <div className="mt-3">
                  <h3 className="font-medium">分片清单</h3>
                  {detailsChunks === null ? (
                    <p className="mt-1 text-[var(--dim)]">正在读取清单…</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-[var(--border)] font-mono text-xs leading-5">
                      {detailsChunks.map((chunk) => (
                        <li key={chunk.idx} className="flex flex-wrap gap-x-3 py-1">
                          <span>第 {chunk.idx + 1} 片</span>
                          <span>{chunk.size.toLocaleString("en-US")} 字节</span>
                          <span className="break-all text-[var(--dim)]">{chunk.sha256}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {detailsFile.deletedAt === null && (
                <button
                  type="button"
                  onClick={() => void handleVerify(detailsFile)}
                  disabled={verifyingId !== null}
                  className="mt-4 h-9 rounded-lg border border-[var(--border-strong)] px-3 text-sm font-medium text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50"
                >
                  {verifyingId === detailsFile.id ? "复核中…" : "复核原件"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {settingsOpen && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
          onClick={cancelSettings}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="设置"
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3">
              <h2 className="flex-1 font-semibold">外观设置</h2>
              <button
                type="button"
                autoFocus
                onClick={cancelSettings}
                className="h-9 shrink-0 rounded-[var(--radius)] px-2 text-sm text-[var(--dim)] hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                aria-label="关闭设置"
                onClick={cancelSettings}
                className="grid h-9 w-9 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
              >
                <XIcon />
              </button>
            </div>
            <div ref={settingsScrollRef} className="min-h-0 overflow-auto px-4 py-3 text-sm leading-6">
              <AppearancePicker value={appearance} onChange={setAppearance} />
              <div className="mt-5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAppearance(DEPLOYMENT_DEFAULTS)}
                  className="h-10 rounded-[var(--radius)] px-3 text-sm text-[var(--text-2)] hover:bg-[var(--hover)]"
                >
                  恢复默认
                </button>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={cancelSettings}
                  className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={saveSettingsAppearance}
                  className="h-10 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                >
                  保存外观
                </button>
              </div>
              <p className="mt-3 text-xs leading-5 text-[var(--dim)]">
                点选即时预览，保存后记住；取消恢复打开设置前的外观。偏好保存在此 Space 中（仅本人），换设备打开同一云盘会同步；本机另有缓存用于快速呈现。
              </p>
              <details className="mt-4">
                <summary className="cursor-pointer font-medium">
                  部署说明（新建自己的云盘时）
                </summary>
                <p className="mt-1 text-[var(--dim)]">{DEPLOYMENT_GUIDE}</p>
              </details>
              <h3 className="mt-6 border-t border-[var(--border)] pt-4 font-medium">缓存</h3>
              <div className="mt-2 flex items-center gap-3">
                <span className="flex-1">
                  在此设备缓存照片缩略图
                  <span className="block text-xs leading-5 text-[var(--dim)]">
                    默认关闭。开启后，已验证的 320px 缩略图会保存在此设备的浏览器存储中（上限 50 MiB，自动淘汰最久未用）；不保存原图、凭据或私有链接，不计入网盘用量。第三轮实测已确认：此客户端关闭 Space 后会重置本机存储（启动缓存 0 张、探针不存在），跨重开无法命中，现已暂停优化跨会话缓存，保留会话内存缓存，改用下方云端图集减少请求。
                  </span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={effectiveThumbCacheEnabled}
                  aria-label="在此设备缓存照片缩略图"
                  onClick={() => {
                    if (effectiveThumbCacheEnabled) {
                      persistThumbCacheEnabled(false);
                      diagRef.current.clearedEvents++;
                      void thumbCacheClearAll().then(refreshCacheUsage);
                      showNotice("success", "已关闭本机缩略图缓存并清除持久副本，云盘文件与云端缩略图不受影响。");
                    } else {
                      setCacheEnableConfirm(true);
                    }
                  }}
                  className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${
                    effectiveThumbCacheEnabled ? "bg-[var(--accent)]" : "bg-[var(--panel-2)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute top-1 h-6 w-6 rounded-full bg-white shadow transition-all ${
                      effectiveThumbCacheEnabled ? "left-7" : "left-1"
                    }`}
                  />
                </button>
              </div>
              {cacheEnableConfirm && !effectiveThumbCacheEnabled && (
                <div className="mt-2 rounded-[var(--radius)] border border-[var(--warn-border)] bg-[var(--warn-bg)] px-3 py-2 text-sm text-[var(--warn)]">
                  <p>
                    仅建议在私人设备上开启：缩略图可能在关闭云盘后仍保留在此设备上。每次打开都先由后端确认本人身份才读取缓存；鉴权失败时会自动清理，其他账号的缓存不会被读取显示。
                  </p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCacheEnableConfirm(false);
                        persistThumbCacheEnabled(true);
                        // Write already-viewed thumbnails now, so
                        // closing right after enabling still leaves
                        // a populated on-device cache.
                        void backfillThumbCacheFromMemory().then(
                          (written) => {
                            refreshCacheUsage();
                            showNotice(
                              "success",
                              written > 0
                                ? `已开启本机缩略图缓存，并写入已加载的 ${written} 张缩略图；开关状态已保存在云盘，重开不会自动关闭。`
                                : "已开启本机缩略图缓存，浏览照片时将写入；开关状态已保存在云盘，重开不会自动关闭。",
                            );
                          },
                        );
                      }}
                      className="h-9 rounded-[var(--radius)] bg-[var(--accent)] px-3 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
                    >
                      确认开启
                    </button>
                    <button
                      type="button"
                      onClick={() => setCacheEnableConfirm(false)}
                      className="h-9 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 text-[var(--text-2)] hover:bg-[var(--hover)]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-[var(--dim)]">
                <span>
                  本机占用：
                  {cacheUsage === null
                    ? "读取中…"
                    : cacheUsage.available
                      ? `${formatSize(cacheUsage.bytes)}（${cacheUsage.count} 张）`
                      : "此客户端存储不可用，已退回会话内存缓存"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    diagRef.current.clearedEvents++;
                    void thumbCacheClearAll().then(() => {
                      refreshCacheUsage();
                      showNotice("success", "本机缩略图缓存已清空，不影响云盘文件与云端缩略图。");
                    });
                  }}
                  className="h-9 rounded-[var(--radius)] border border-[var(--border)] px-3 text-[var(--text-2)] hover:bg-[var(--hover)]"
                >
                  清空本机缓存
                </button>
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-[13px] text-[var(--dim)]">
                  缓存诊断（本次打开）
                </summary>
                <p className="mt-2 text-[13px] font-medium text-[var(--text-2)]">
                  启动快照（任何缩略图请求与缓存写入之前）
                </p>
                {startupSnapshot === null ? (
                  <p className="text-[13px] leading-6 text-[var(--dim)]">读取中…</p>
                ) : (
                  <ul className="mt-1 text-[13px] leading-6 text-[var(--dim)]">
                    <li>
                      启动时已有记录：{startupSnapshot.recordCount} 张（
                      {formatSize(startupSnapshot.bytes)}），作用域{" "}
                      {startupSnapshot.distinctScopes} 个
                    </li>
                    <li>
                      数据库：{THUMB_CACHE_DB_NAME} v{THUMB_CACHE_DB_VERSION}
                      {startupSnapshot.dbAvailable
                        ? `（实际打开 v${startupSnapshot.dbVersion ?? "?"}）`
                        : `（不可用：${startupSnapshot.dbErrorName ?? "未知错误"}）`}
                      ；打开前已存在：
                      {startupSnapshot.dbExistedBefore === null
                        ? "无法确认"
                        : startupSnapshot.dbExistedBefore
                          ? "是"
                          : "否（本次新建）"}
                      ；与上次记录一致：
                      {startupSnapshot.dbIdentitySameAsPrev === null
                        ? "无上次记录"
                        : startupSnapshot.dbIdentitySameAsPrev
                          ? "是"
                          : "否"}
                    </li>
                    <li>
                      上一次会话探针：
                      {startupSnapshot.prevProbePresent
                        ? `存在（${new Date(startupSnapshot.prevSessionStartedAt ?? 0).toLocaleString("zh-CN")}，当时记录 ${startupSnapshot.prevSessionRecordCount ?? "?"} 张）`
                        : "不存在"}
                      ；localStorage 探针：
                      {startupSnapshot.localStorageProbePresent ? "存在" : "不存在"}
                    </li>
                    <li>
                      存储来源与上次：
                      {startupSnapshot.originSameAsPrev === null
                        ? "无上次记录，无法比较"
                        : startupSnapshot.originSameAsPrev
                          ? "一致"
                          : "不一致"}
                      ；缓存作用域与上次：
                      {startupSnapshot.scopeSameAsPrev === null
                        ? "无上次记录或身份未确认"
                        : startupSnapshot.scopeSameAsPrev
                          ? "一致"
                          : "不一致"}
                      {startupSnapshot.identitySource
                        ? `（身份来源：${startupSnapshot.identitySource}）`
                        : ""}
                    </li>
                    <li>
                      启动时当前作用域记录：
                      {startupSnapshot.currentScopeRecordsAtStartup === null
                        ? "身份未确认"
                        : `${startupSnapshot.currentScopeRecordsAtStartup} 张`}
                      ；其他作用域残留：
                      {startupSnapshot.otherScopeRecordsAtStartup === null
                        ? "身份未确认"
                        : `${startupSnapshot.otherScopeRecordsAtStartup} 张`}
                    </li>
                    <li>
                      缓存开关初始化：
                      {startupSnapshot.enabledInitMs === null
                        ? "尚未完成"
                        : `打开后 ${startupSnapshot.enabledInitMs} ms 完成（${startupSnapshot.enabledAtInit ? "开启" : "关闭"}）`}
                    </li>
                    {startupSnapshot.clearedSuspected && (
                      <li>
                        上次会话留有记录但启动时为 0 张：本机缓存疑似被客户端清理或重置。
                      </li>
                    )}
                  </ul>
                )}
                <p className="mt-2 text-[13px] font-medium text-[var(--text-2)]">
                  本次命中与未命中
                </p>
                <ul className="mt-1 text-[13px] leading-6 text-[var(--dim)]">
                  <li>内存命中：{diagSnapshot.memoryHits} 次</li>
                  <li>
                    本机持久命中：{diagSnapshot.persistentHits} 次（其中复用上次缓存{" "}
                    {diagSnapshot.reusedFromPrevious} 次，旧作用域键迁移复用{" "}
                    {diagSnapshot.adoptedFromOtherScope} 次）
                  </li>
                  <li>未命中·缓存记录不存在：{diagSnapshot.missNotFound} 次</li>
                  <li>未命中·缓存键不匹配：{diagSnapshot.missKeyMismatch} 次</li>
                  <li>未命中·内容版本变化：{diagSnapshot.missContentChanged} 次</li>
                  <li>未命中·数据库不可用：{diagSnapshot.missDbUnavailable} 次</li>
                  <li>未命中·缓存尚未初始化：{diagSnapshot.missNotInitialized} 次</li>
                  <li>未命中·缓存读取异常：{diagSnapshot.missReadError} 次</li>
                  <li>未命中·缓存记录损坏：{diagSnapshot.missCorrupt} 次</li>
                  <li>未命中·缓存被清理：{diagSnapshot.missCleared} 次</li>
                  <li>
                    本次新写入：{diagSnapshot.writes} 张；清理动作：
                    {diagSnapshot.clearedEvents} 次；空闲预取：
                    {diagSnapshot.prefetched} 张
                  </li>
                  <li>
                    缩略图网络请求：{diagSnapshot.thumbNetwork} 次（地址批量请求{" "}
                    {diagSnapshot.thumbUrlRequests} 次，覆盖{" "}
                    {diagSnapshot.thumbUrlItems} 张）
                  </li>
                  <li>原图请求（生成缩略图/看大图）：{diagSnapshot.originalRequests} 次</li>
                  <li>
                    首次照片列表耗时：
                    {diagSnapshot.firstPhotosMs === null
                      ? "尚未打开照片页"
                      : `${diagSnapshot.firstPhotosMs} ms`}
                  </li>
                </ul>
                <p className="mt-2 text-[13px] font-medium text-[var(--text-2)]">
                  跨重开持久化测试
                </p>
                <p className="text-[13px] leading-6 text-[var(--dim)]">
                  {startupSnapshot === null
                    ? "读取中…"
                    : startupSnapshot.testMarkerPresentAtStartup
                      ? `启动时测试标记存在（写入于 ${new Date(startupSnapshot.testMarkerWrittenAt ?? 0).toLocaleString("zh-CN")}，已跨越 ${startupSnapshot.testMarkerSessionsSurvived ?? 0} 次重开）；localStorage 标记${startupSnapshot.localStorageMarkerPresentAtStartup ? "存在" : "不存在"}。`
                      : `启动时测试标记不存在；localStorage 标记${startupSnapshot.localStorageMarkerPresentAtStartup ? "存在" : "不存在"}。若此前写入过标记，说明客户端在关闭后重置了本机存储。`}
                </p>
                {markerNotice && (
                  <p className="text-[13px] leading-6 text-[var(--dim)]">{markerNotice}</p>
                )}
                <div className="mt-1 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void writeThumbCacheTestMarker().then((result) => {
                        setMarkerNotice(
                          result.stored
                            ? `测试标记已写入（${new Date(result.writtenAt).toLocaleString("zh-CN")}）。请关闭 Space 后重新打开，再回到这里查看标记是否还在。`
                            : "测试标记写入失败：此客户端 IndexedDB 不可用。",
                        );
                      });
                    }}
                    className="h-8 rounded-md border border-[var(--border)] px-2 text-[13px] text-[var(--text-2)] hover:bg-[var(--hover)]"
                  >
                    写入跨重开持久化测试标记
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiagSnapshot(makeDiagSnapshot());
                      const snap = getThumbCacheStartupSnapshot();
                      if (snap) setStartupSnapshot({ ...snap });
                      refreshCacheUsage();
                    }}
                    className="h-8 rounded-md px-2 text-[13px] text-[var(--text-2)] hover:bg-[var(--hover)]"
                  >
                    刷新诊断
                  </button>
                </div>
              </details>
              <h3 className="mt-6 border-t border-[var(--border)] pt-4 font-medium">
                后续照片预加载（本次打开）
              </h3>
              <p className="mt-1 text-[13px] leading-6 text-[var(--dim)]">
                首屏显示后立即预加载下一屏并继续预热其余照片（不等待空闲）；
                小型相册全量预热，照片增多或省流量/慢网络/低内存时自动改为按滚动方向分批预加载下方约
                3 屏。预加载完成的照片格会提前渲染解码，滚动到时直接显示。
                只预加载缩略图与图集，绝不预加载原图；当前可见照片始终优先。
              </p>
              <ul className="mt-1 text-[13px] leading-6 text-[var(--dim)]">
                <li>
                  预加载模式：
                  {diagSnapshot.preloadMode === "full"
                    ? "小型相册全量预热"
                    : diagSnapshot.preloadMode === "batch"
                      ? "分批预加载（滚动方向窗口）"
                      : diagSnapshot.preloadMode === "save-data"
                        ? "省流量/慢网络/低内存分批预加载"
                        : "尚未打开照片页"}
                </li>
                <li>
                  首屏完成耗时（进入照片页至首屏全部显示）：
                  {diagSnapshot.firstScreenMs === null
                    ? "尚未全部显示"
                    : `${diagSnapshot.firstScreenMs} ms`}
                </li>
                <li>
                  全部缩略图预加载完成耗时（进入照片页起）：
                  {diagSnapshot.preloadCompleteMs === null
                    ? diagSnapshot.preloadMode === "batch" ||
                      diagSnapshot.preloadMode === "save-data"
                      ? "分批模式不全量预热，随滚动推进"
                      : "尚未全部完成"
                    : `${diagSnapshot.preloadCompleteMs} ms`}
                </li>
                <li>
                  已预加载：{diagSnapshot.preloadReady} /{" "}
                  {diagSnapshot.preloadTotal} 张（当前清单内带云端缩略图或图集的照片）
                </li>
                <li>
                  滚动时缓存命中率：
                  {diagSnapshot.scrollVisibleTiles === 0
                    ? "尚未滚动到后续照片"
                    : `${diagSnapshot.scrollCacheHits} / ${diagSnapshot.scrollVisibleTiles} 张（${Math.round(
                        (diagSnapshot.scrollCacheHits /
                          diagSnapshot.scrollVisibleTiles) *
                          100,
                      )}%）`}
                </li>
                <li>
                  重复网络请求：{diagSnapshot.duplicateNetwork} 次（并发重复调用合并{" "}
                  {diagSnapshot.mergedRequests} 次，未产生额外请求）
                </li>
                <li>
                  图集覆盖：{diagSnapshot.spriteSheetCount} 张图集覆盖{" "}
                  {diagSnapshot.spriteCovered} 张照片（每张图集约{" "}
                  {SPRITE_BATCH_SIZE} 张、1 次图片请求；本次自动补建{" "}
                  {diagSnapshot.spriteAutoBuilt} 张）
                </li>
                <li>
                  当前图片缓存内存占用：约{" "}
                  {formatSize(
                    diagSnapshot.cacheBytes + diagSnapshot.spriteBitmapBytes,
                  )}
                  （缩略图 {diagSnapshot.cacheEntries} 张 ·{" "}
                  {formatSize(diagSnapshot.cacheBytes)}，上限 360 张 / 32 MiB
                  LRU；图集解码约 {formatSize(diagSnapshot.spriteBitmapBytes)}）
                </li>
              </ul>
              <h3 className="mt-6 border-t border-[var(--border)] pt-4 font-medium">
                云端缩略图图集（全相册）
              </h3>
              <p className="mt-1 text-[13px] leading-6 text-[var(--dim)]">
                带云端缩略图的照片按每 {SPRITE_BATCH_SIZE} 张一批在本机浏览器合成图集
                （288px 格子，优先 WebP），存入 Space 私有存储，与原件同一本人鉴权、无公开链接。
                相册打开时首屏图集先行、其余图集紧随预加载，整册只需每批 1 次图片请求
                （如 38 张照片 = 2 张图集 = 2 次请求），解码后在内存裁切显示，保留原始比例与大小图排版；
                点击照片仍按原逻辑读高清原件。未被图集覆盖的照片会在首屏显示后后台自动补建新批次
                （复用已预加载的缩略图，不读原图，省流量时跳过）；
                删除、移入回收站或替换缩略图会立即失效所在批次，更新时新版本确认后才切换，失败自动回退逐张读取。
                平台 blob 接口没有私有 HTTP 缓存控制（链接每次新签发、60 秒过期），无法靠浏览器缓存跨重开复用，图集即官方能力内的批量读取方案。
              </p>
              <p className="mt-1 text-[13px] leading-6 text-[var(--dim)]">
                {spriteInfo === null
                  ? spriteInfoUnavailable
                    ? "图集状态不可用（无权访问或读取失败），相册逐张读取缩略图。"
                    : "图集状态读取中…"
                  : spriteInfo.sheets.length > 0
                    ? `当前 ${spriteInfo.sheets.length} 张图集覆盖 ` +
                      `${spriteInfo.sheets.reduce((sum, sheet) => sum + sheet.itemCount, 0)} 张照片` +
                      `（${spriteInfo.sheets
                        .map(
                          (sheet) =>
                            `批次 ${sheet.batchSlot + 1} v${sheet.version} ${sheet.itemCount} 张 ${formatSize(sheet.size)}`,
                        )
                        .join("；")}；单独占用 ${formatSize(spriteInfo.spriteBytes)}）` +
                      `${spriteInfo.staleCount > 0 ? ` · ${spriteInfo.staleCount} 张失效图集待清理` : ""}。`
                    : `尚未生成图集${spriteInfo.spriteBytes > 0 ? `（失效图集占用 ${formatSize(spriteInfo.spriteBytes)}，待清理）` : ""}。打开照片页后会自动补建，也可点下方按钮立即生成。`}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={spriteBusy !== null || forbidden}
                  onClick={() => void buildSpriteSheet()}
                  className="h-9 rounded-[var(--radius)] bg-[var(--accent)] px-3 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  {spriteBusy === "build"
                    ? "正在生成图集…"
                    : spriteInfo && spriteInfo.sheets.length > 0
                      ? "更新全相册图集"
                      : "生成全相册图集"}
                </button>
                <button
                  type="button"
                  disabled={spriteBusy !== null || forbidden}
                  onClick={() => void runSpriteCompare()}
                  className="h-9 rounded-[var(--radius)] border border-[var(--border)] px-3 text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50"
                >
                  {spriteBusy === "compare" ? "对照测试中…" : "运行新旧对照测试"}
                </button>
                {spriteInfo && spriteInfo.sheets.length > 0 && (
                  <button
                    type="button"
                    disabled={spriteBusy !== null || forbidden}
                    onClick={() => void deleteSpriteSheet()}
                    className="h-9 rounded-[var(--radius)] border border-[var(--border)] px-3 text-[var(--text-2)] hover:bg-[var(--hover)] disabled:opacity-50"
                  >
                    {spriteBusy === "delete" ? "删除中…" : "删除全部图集（可重建）"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void refreshSpriteManifest().then(() =>
                      setDiagSnapshot(makeDiagSnapshot()),
                    );
                  }}
                  className="h-9 rounded-[var(--radius)] px-3 text-[var(--text-2)] hover:bg-[var(--hover)]"
                >
                  刷新图集诊断
                </button>
              </div>
              {spriteBuildReport && (
                <p className="mt-2 text-[13px] leading-6 text-[var(--dim)]">
                  {spriteBuildReport}
                </p>
              )}
              {spriteCompareReport && (
                <ul className="mt-2 text-[13px] leading-6 text-[var(--dim)]">
                  {spriteCompareReport.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-[13px] font-medium text-[var(--text-2)]">
                本次打开实测（进入照片页起）
              </p>
              <ul className="mt-1 text-[13px] leading-6 text-[var(--dim)]">
                <li>
                  首屏第一张照片显示：
                  {diagSnapshot.firstTileMs === null
                    ? "尚未打开照片页"
                    : `${diagSnapshot.firstTileMs} ms`}
                  ；首屏全部显示
                  {diagSnapshot.firstScreenCount > 0
                    ? `（进入时视口内 ${diagSnapshot.firstScreenCount} 张，实际显示完成）`
                    : ""}
                  ：
                  {diagSnapshot.firstScreenMs === null
                    ? "尚未全部显示"
                    : `${diagSnapshot.firstScreenMs} ms`}
                  ；首批图集全部就绪（最新一批加载/裁切入内存缓存）：
                  {diagSnapshot.batchReadyMs === null
                    ? "尚未全部就绪（后台预加载进行中）"
                    : `${diagSnapshot.batchReadyMs} ms`}
                </li>
                <li>
                  图集图片请求：{diagSnapshot.spriteNetwork} 次（清单请求{" "}
                  {diagSnapshot.spriteManifestRequests} 次）；独立缩略图请求：
                  {diagSnapshot.thumbNetwork} 次；图集命中 {diagSnapshot.spriteHits}{" "}
                  张，回退 {diagSnapshot.spriteFallbacks} 次
                </li>
                <li>
                  实际传输（图片字节）：图集 {formatSize(diagSnapshot.spriteBytes)}
                  ，独立缩略图 {formatSize(diagSnapshot.thumbBytes)}，合计{" "}
                  {formatSize(diagSnapshot.spriteBytes + diagSnapshot.thumbBytes)}
                </li>
                <li>
                  图集解码：
                  {diagSnapshot.spriteDecodeMs === null
                    ? "本次尚未解码"
                    : `${diagSnapshot.spriteDecodeMs} ms`}
                  ；图集额外存储占用：
                  {spriteInfo
                    ? formatSize(spriteInfo.spriteBytes)
                    : spriteInfoUnavailable
                      ? "不可用"
                      : "读取中…"}
                </li>
                <li>
                  图集响应头：Cache-Control{" "}
                  {diagSnapshot.spriteCacheControl ?? "本次尚未请求"}，ETag{" "}
                  {diagSnapshot.spriteEtagPresent === null
                    ? "本次尚未请求"
                    : diagSnapshot.spriteEtagPresent
                      ? "有"
                      : "无"}
                  （链接每次新签发，仍按无-store 读取保隐私）
                </li>
              </ul>
              <h3 className="mt-6 border-t border-[var(--border)] pt-4 font-medium">单文件上限</h3>
              <p className="mt-1 text-[var(--dim)]">
                100 MiB（104,857,600 字节，含边界），这是本应用限制，不是平台上限。
                不超过 8 MiB 整包上传；超过 8 MiB 按 4 MiB/片串行分片（最大 25 片），
                可暂停、关闭重开后重新选择同一文件续传。下载与复核会逐片读回并校验整文件 SHA-256。
              </p>
              <h3 className="mt-4 font-medium">存储</h3>
              <p className="mt-1 text-[var(--dim)]">
                原件保存在 Space 独立存储中（配额未知），不占用云电脑磁盘。
                {list.data?.ok
                  ? `当前 ${list.data.count} 个文件，已用 ${formatSize(list.data.totalBytes)}，回收站 ${formatSize(list.data.trashBytes)}${pendingBytes > 0 ? `，未完成任务 ${formatSize(pendingBytes)}` : ""}${list.data.thumbnailBytes > 0 ? `，缩略图 ${formatSize(list.data.thumbnailBytes)}（${list.data.thumbnailCount} 张，单独统计）` : ""}${list.data.spriteBytes > 0 ? `，图集 ${formatSize(list.data.spriteBytes)}（覆盖 ${list.data.spriteItemCount} 张，单独统计）` : ""}。`
                  : ""}
              </p>
              <p className="mt-1 text-[var(--dim)]">
                同一批文件按分类筛选，不复制原件、不重复占用空间：文件页只显示文件夹、文档与非照片文件，照片只在照片页展示；最近、收藏、回收站可包含照片。照片与文档页上传的文件保存到根目录。
              </p>
              <p className="mt-1 text-[var(--dim)]">
                {supportsFileSystemSave
                  ? "下载时逐片写入你选择的本机文件，校验失败会丢弃未完成文件。"
                  : "当前环境不支持逐片写入所选文件，下载逐片校验后交给浏览器保存；浏览器可能占用约文件大小的内存/磁盘。"}
              </p>
              <h3 className="mt-4 font-medium">分片自动暂停点</h3>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <label htmlFor="pause-point">上传时</label>
                <select
                  id="pause-point"
                  aria-label="自动暂停点"
                  value={pausePoint}
                  onChange={(event) => setPausePoint(Number(event.target.value))}
                  className="h-9 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm"
                >
                  <option value={0}>不自动暂停</option>
                  <option value={2}>第 2 片确认后暂停一次</option>
                  <option value={4}>第 4 片确认后暂停一次</option>
                  <option value={8}>第 8 片确认后暂停一次</option>
                  <option value={13}>第 13 片确认后暂停一次</option>
                </select>
              </div>
              <p className="mt-1 text-xs text-[var(--dim)]">
                只在本次实际发送并确认该片时触发；续传跳过已确认片时不重复暂停。手动暂停与关闭页面分别记录在验收记录中。
              </p>
              <h3 className="mt-4 font-medium">校验说明</h3>
              <p className="mt-1 text-[var(--dim)]">
                平台 blob 接口没有服务端读字节的方法，服务端无法直接重读原件；
                「复核原件」由你的浏览器逐片读回、重算字节数与 SHA-256 后由后端与上传基准比对。
                预览/下载链接只在点击时按需签发，不显示在界面文本中；当前未发布状态下每次读取都校验本人身份。
              </p>
            </div>
          </div>
        </div>
      )}

      {showFirstRun && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-6">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="选择外观"
            className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
          >
            <div className="border-b border-[var(--border)] px-4 py-3">
              <h2 className="font-semibold">选择外观</h2>
              <p className="mt-0.5 text-[13px] text-[var(--dim)]">
                点选即时预览，确认后进入云盘；之后可在右下角「外观」随时更换。
              </p>
            </div>
            <div ref={settingsScrollRef} className="min-h-0 overflow-auto px-4 py-3 text-sm leading-6">
              <AppearancePicker value={appearance} onChange={setAppearance} />
            </div>
            <div className="flex items-center gap-2 border-t border-[var(--border)] px-4 py-3 pb-safe">
              <button
                type="button"
                onClick={() => finishFirstRun(DEPLOYMENT_DEFAULTS)}
                className="h-10 rounded-[var(--radius)] px-3 text-sm text-[var(--text-2)] hover:bg-[var(--hover)]"
              >
                跳过（晴空极简 · 跟随系统 · 大图）
              </button>
              <span className="flex-1" />
              <button
                type="button"
                onClick={() => finishFirstRun(appearance)}
                className="h-10 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
              >
                确认进入
              </button>
            </div>
          </div>
        </div>
      )}

      {uploadConfirmOpen && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onClick={() => setUploadConfirmOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="确认上传位置"
            className="w-full max-w-sm rounded-2xl bg-[var(--surface)] p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="font-semibold">上传文件</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--dim)]">
              将保存到：<span className="font-medium text-[var(--text)]">{uploadTargetLabel}</span>
              {view === "photos" || view === "documents"
                ? "（在此页上传统一保存到根目录）"
                : ""}
              。单文件最大 100 MiB，同名不覆盖。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadConfirmOpen(false)}
                className="h-10 rounded-[var(--radius)] border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
              >
                取消
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => {
                  setUploadConfirmOpen(false);
                  inputRef.current?.click();
                }}
                className="flex h-10 items-center gap-1.5 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-medium text-[var(--on-accent)] hover:bg-[var(--accent-hover)]"
              >
                <UploadIcon size={18} />
                选择文件
              </button>
            </div>
          </div>
        </div>
      )}

      {viewer && (
        <PhotoViewer
          viewer={viewer}
          downloading={downloadingId !== null}
          folderPathOf={(file) => folderPath(file.folderId)}
          onClose={closePhotoViewer}
          onNavigate={navigateViewer}
          onDownload={(file) => void handleDownload(file)}
          onRetry={() => void loadViewerImage(viewer.files, viewer.index)}
        />
      )}

      {preview && (
        <div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 sm:items-center sm:p-6"
          onClick={() => closePreview()}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`预览 ${preview.file.name}`}
            className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-t-2xl bg-[var(--surface)] shadow-xl sm:rounded-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-start gap-3 border-b border-[var(--border)] px-4 py-3">
              <div className="min-w-0 flex-1">
                <h2 className="truncate font-semibold" title={preview.file.name}>
                  {preview.file.name}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--dim)]">
                  {formatSize(preview.file.size)} · {formatTime(preview.file.updatedAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => { closePreview(); void openDetails(preview.file); }}
                className="h-9 shrink-0 rounded-lg border border-[var(--border)] px-3 text-sm hover:bg-[var(--hover)]"
              >
                详情
              </button>
              <button
                type="button"
                onClick={() => void handleDownload(preview.file)}
                disabled={downloadingId !== null}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--ink)] px-3 text-sm font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)] disabled:opacity-50"
              >
                <DownloadIcon />
                下载
              </button>
              <button
                type="button"
                aria-label="关闭预览"
                onClick={() => closePreview()}
                className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[var(--dim)] hover:bg-[var(--panel-2)]"
              >
                <XIcon />
              </button>
            </div>
            <div className="overflow-auto px-4 py-4 pb-safe">
              {preview.status === "loading" ? (
                <p className="py-14 text-center text-[var(--dim)]">正在读取原件…</p>
              ) : preview.status === "error" ? (
                <div className="py-10 text-center">
                  <p className="font-medium text-[var(--danger)]">预览失败</p>
                  <p className="mx-auto mt-1 max-w-md text-sm text-[var(--dim)]">{preview.error}</p>
                  <button
                    type="button"
                    onClick={() => void openPreview(preview.file)}
                    className="mt-4 h-10 rounded-lg border border-[var(--border-strong)] px-4 font-medium text-[var(--text-2)] hover:bg-[var(--hover)]"
                  >
                    重试预览
                  </button>
                </div>
              ) : preview.kind === "text" ? (
                <>
                  {preview.truncated && (
                    <p className="mb-3 rounded-lg border border-[var(--border)] bg-[var(--panel)] px-3 py-2 text-sm text-[var(--dim)]">
                      内容较长，仅显示前 200,000 个字符，完整内容请下载查看。
                    </p>
                  )}
                  {preview.textKind === "markdown" ? (
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2">
                      <MarkdownPreview text={preview.text ?? ""} />
                    </div>
                  ) : preview.textKind === "csv" ? (
                    <CsvPreview text={preview.text ?? ""} />
                  ) : (
                    <pre className="whitespace-pre-wrap break-words rounded-lg border border-[var(--border)] bg-[var(--panel)] p-4 font-mono text-[13px] leading-6">
                      {preview.text ?? ""}
                    </pre>
                  )}
                </>
              ) : preview.kind === "video" && preview.url ? (
                <div>
                  <video
                    src={preview.url}
                    controls
                    playsInline
                    preload="metadata"
                    aria-label={`${preview.file.name} 视频预览`}
                    className="max-h-[70dvh] w-full rounded-lg bg-black"
                  />
                  <p className="mt-2 text-xs text-[var(--dim)]">
                    使用本机浏览器解码播放；若格式不受支持，请下载原件查看。
                  </p>
                </div>
              ) : preview.kind === "audio" && preview.url ? (
                <div className="py-8">
                  <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[var(--chip-audio-bg)] text-[var(--chip-audio-fg)]">
                    <AudioIcon size={30} />
                  </span>
                  <audio
                    src={preview.url}
                    controls
                    preload="metadata"
                    aria-label={`${preview.file.name} 音频预览`}
                    className="mt-5 w-full"
                  />
                  <p className="mt-2 text-center text-xs text-[var(--dim)]">
                    使用本机浏览器解码播放；若格式不受支持，请下载原件查看。
                  </p>
                </div>
              ) : preview.kind === "pdf" && preview.url ? (
                <PdfViewer
                  src={preview.url}
                  ariaLabel={`${preview.file.name} 预览`}
                  className="h-[70dvh] w-full"
                  labels={{
                    loading: "正在加载 PDF…",
                    loadError: "PDF 加载失败，请下载后查看。",
                    pageError: "这一页渲染失败。",
                    previousPage: "上一页",
                    nextPage: "下一页",
                    pageIndicator: (page, total) => `第 ${page} 页 / 共 ${total} 页`,
                    navigationAriaLabel: "PDF 翻页",
                    pageAriaLabel: (page, total) => `第 ${page} 页，共 ${total} 页`,
                  }}
                />
              ) : (
                <div className="py-10 text-center">
                  <p className="font-medium">此文件类型暂不支持在线预览</p>
                  <p className="mx-auto mt-1 max-w-md text-sm text-[var(--dim)]">
                    {preview.note ?? "可下载后在本地查看，或打开详情核对校验状态。"}
                  </p>
                  <dl className="mx-auto mt-4 grid max-w-sm grid-cols-[72px_minmax(0,1fr)] gap-x-3 gap-y-1 text-left text-sm leading-6">
                    <dt className="text-[var(--dim)]">大小</dt>
                    <dd>{formatSize(preview.file.size)}</dd>
                    <dt className="text-[var(--dim)]">类型</dt>
                    <dd className="break-all">{preview.file.mimeType}</dd>
                    <dt className="text-[var(--dim)]">位置</dt>
                    <dd className="truncate">{folderPath(preview.file.folderId)}</dd>
                  </dl>
                  <div className="mt-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDownload(preview.file)}
                      disabled={downloadingId !== null}
                      className="h-10 rounded-lg bg-[var(--ink)] px-4 font-medium text-[var(--on-ink)] hover:bg-[var(--text-2)] disabled:opacity-50"
                    >
                      下载
                    </button>
                    <button
                      type="button"
                      onClick={() => { closePreview(); void openDetails(preview.file); }}
                      className="h-10 rounded-lg border border-[var(--border)] px-4 hover:bg-[var(--hover)]"
                    >
                      详情
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
