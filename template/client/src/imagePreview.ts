// Photo thumbnail / viewer helpers for 我的云盘 (v7).
//
// Everything here runs in the owner's browser. Original bytes are
// fetched through the existing authenticated private read path by
// the caller (App.tsx), size + SHA-256 verified against the upload
// baseline, then content-sniffed here before any decoding: the
// declared MIME type and filename are never trusted, and HTML, SVG
// or disguised content is rejected instead of rendered. Decoded
// images are shown from Blob + temporary Object URLs only — no
// third-party image service, no public link, no chat round-trip.

export type SniffedImageType =
  | "jpeg"
  | "png"
  | "webp"
  | "gif"
  | "avif"
  | "heic"
  | "bmp"
  | "tiff";

export const SNIFFED_MIME: Record<SniffedImageType, string> = {
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  heic: "image/heic",
  bmp: "image/bmp",
  tiff: "image/tiff",
};

const CANDIDATE_MIME_TYPES = new Set([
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
const CANDIDATE_EXTENSIONS = new Set([
  "jpg",
  "jpeg",
  "jfif",
  "png",
  "webp",
  "gif",
  "avif",
  "heic",
  "heif",
  "bmp",
  "tif",
  "tiff",
]);

// Recorded types that carry no information (old records may have an
// empty or generic type): only then does the filename extension
// decide. Mirrors the server classification in actions.ts.
const GENERIC_MIME_TYPES = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
  "application/x-unknown",
  "application/unknown",
]);

// Whether a file should get a thumbnail / open in the photo viewer.
// A specific recorded MIME type wins over the filename in both
// directions (a PDF named .png is not a photo); SVG and other
// image/* types are deliberately excluded (download instead); a
// generic/missing MIME type with a photo extension is included and
// the actual bytes are sniffed before decoding either way.
export function isImageCandidate(name: string, mimeType: string): boolean {
  const mime = (mimeType.split(";")[0] ?? "").trim().toLowerCase();
  if (CANDIDATE_MIME_TYPES.has(mime)) return true;
  if (!GENERIC_MIME_TYPES.has(mime)) return false;
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return CANDIDATE_EXTENSIONS.has(ext);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  let text = "";
  for (let i = start; i < start + length && i < bytes.length; i++) {
    text += String.fromCharCode(bytes[i] ?? 0);
  }
  return text;
}

// Identify the real image format from magic bytes. Returns null for
// anything else — including HTML and SVG, however they are named.
export function sniffImageType(bytes: Uint8Array): SniffedImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }
  if (bytes.length >= 6 && (ascii(bytes, 0, 6) === "GIF87a" || ascii(bytes, 0, 6) === "GIF89a")) {
    return "gif";
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return "webp";
  }
  if (bytes.length >= 26 && ascii(bytes, 0, 2) === "BM") {
    return "bmp";
  }
  if (
    bytes.length >= 4 &&
    ((bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a))
  ) {
    return "tiff";
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    const brand = ascii(bytes, 8, 4);
    if (brand === "avif" || brand === "avis") return "avif";
    if (
      ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"].includes(
        brand,
      )
    ) {
      return "heic";
    }
  }
  return null;
}

// Best-effort pixel dimensions from the image header, used to cap
// decode memory before handing bytes to the browser decoder.
// Returns null when the header does not carry them cheaply
// (AVIF/HEIC, or a JPEG whose frame header is beyond the head).
export function parseImageDimensions(
  bytes: Uint8Array,
  type: SniffedImageType,
): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (type === "png" && bytes.length >= 24) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
    if (type === "gif" && bytes.length >= 10) {
      return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
    }
    if (type === "bmp" && bytes.length >= 26) {
      return {
        width: Math.abs(view.getInt32(18, true)),
        height: Math.abs(view.getInt32(22, true)),
      };
    }
    if (type === "webp" && bytes.length >= 30) {
      const chunk = ascii(bytes, 12, 4);
      if (chunk === "VP8X") {
        const width = 1 + ((bytes[24] ?? 0) | ((bytes[25] ?? 0) << 8) | ((bytes[26] ?? 0) << 16));
        const height = 1 + ((bytes[27] ?? 0) | ((bytes[28] ?? 0) << 8) | ((bytes[29] ?? 0) << 16));
        return { width, height };
      }
      if (chunk === "VP8L" && bytes.length >= 25) {
        const bits =
          (bytes[21] ?? 0) |
          ((bytes[22] ?? 0) << 8) |
          ((bytes[23] ?? 0) << 16) |
          ((bytes[24] ?? 0) << 24);
        return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
      }
      if (chunk === "VP8 " && bytes.length >= 30) {
        return {
          width: view.getUint16(26, true) & 0x3fff,
          height: view.getUint16(28, true) & 0x3fff,
        };
      }
      return null;
    }
    if (type === "jpeg") {
      let offset = 2;
      while (offset + 9 <= bytes.length) {
        if (bytes[offset] !== 0xff) return null;
        const marker = bytes[offset + 1] ?? 0;
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += 2;
          continue;
        }
        const length = view.getUint16(offset + 2);
        if (length < 2) return null;
        // Start-of-frame markers carry height then width.
        if (
          (marker >= 0xc0 && marker <= 0xc3) ||
          (marker >= 0xc5 && marker <= 0xc7) ||
          (marker >= 0xc9 && marker <= 0xcb) ||
          (marker >= 0xcd && marker <= 0xcf)
        ) {
          return {
            height: view.getUint16(offset + 5),
            width: view.getUint16(offset + 7),
          };
        }
        if (marker === 0xda) return null; // scan data before frame header
        offset += 2 + length;
      }
      return null;
    }
  } catch {
    return null;
  }
  return null;
}

// Decode-pixel ceiling for thumbnails and the viewer (~64 MP).
// Beyond this the UI offers the original download instead of
// risking a multi-hundred-megabyte bitmap in the tab.
export const MAX_DECODE_PIXELS = 64 * 1024 * 1024;

export const THUMBNAIL_MAX_EDGE = 320;

export class ImagePreviewError extends Error {
  stage: string;
  code: string;
  constructor(stage: string, code: string, message: string) {
    super(message);
    this.stage = stage;
    this.code = code;
  }
}

// Decode an image blob honoring EXIF orientation, preferring a
// downscaling decode so a huge original is not fully materialized
// just to make a 320px thumbnail. GIF yields its first frame.
// Throws ImagePreviewError(DECODE_UNSUPPORTED) when this browser
// cannot decode the format (common for HEIC/AVIF).
async function decodeBitmap(
  blob: Blob,
  maxEdge: number | null,
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    const attempts: ImageBitmapOptions[] = [];
    if (maxEdge !== null) {
      attempts.push({
        imageOrientation: "from-image",
        resizeWidth: maxEdge,
        resizeQuality: "high",
      });
    }
    attempts.push({ imageOrientation: "from-image" });
    attempts.push({});
    let lastError: unknown = null;
    for (const options of attempts) {
      try {
        const bitmap = await createImageBitmap(blob, options);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          close: () => bitmap.close(),
        };
      } catch (error) {
        lastError = error;
      }
    }
    void lastError;
    // Fall through to <img> decoding, which supports some formats
    // createImageBitmap does not on certain browsers.
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("image decode failed"));
      image.src = url;
    });
    if (image.naturalWidth === 0 || image.naturalHeight === 0) {
      throw new Error("image decode failed");
    }
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      close: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new ImagePreviewError(
      "decode",
      "DECODE_UNSUPPORTED",
      "当前浏览器无法解码这张图片（HEIC/AVIF 等格式取决于客户端支持），可下载原件查看。",
    );
  }
}

// Generate a 320px (long edge) JPEG thumbnail in the browser.
// Canvas re-encoding strips the original EXIF by construction.
export async function makeThumbnail(
  blob: Blob,
): Promise<{ blob: Blob; width: number; height: number }> {
  const decoded = await decodeBitmap(blob, THUMBNAIL_MAX_EDGE);
  try {
    if (decoded.width * decoded.height > MAX_DECODE_PIXELS && decoded.width > THUMBNAIL_MAX_EDGE) {
      throw new ImagePreviewError(
        "decode",
        "PIXEL_LIMIT",
        "图片像素过大，已停止生成缩略图以保护内存，可下载原件查看。",
      );
    }
    const scale = Math.min(
      1,
      THUMBNAIL_MAX_EDGE / Math.max(decoded.width, decoded.height),
    );
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new ImagePreviewError(
        "decode",
        "CANVAS_UNSUPPORTED",
        "当前浏览器不支持生成缩略图，可下载原件查看。",
      );
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(decoded.source, 0, 0, width, height);
    const thumbnail = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!thumbnail) {
      throw new ImagePreviewError(
        "decode",
        "THUMBNAIL_ENCODE_FAILED",
        "缩略图生成失败，可下载原件查看。",
      );
    }
    return { blob: thumbnail, width, height };
  } finally {
    decoded.close();
  }
}

// Capped LRU cache of thumbnail Object URLs. Eviction revokes the
// URL so leaving the view releases the underlying Blob.
export class ObjectUrlCache {
  private entries = new Map<string, { url: string; bytes: number }>();
  private totalBytes = 0;
  private readonly maxEntries: number;
  private readonly maxBytes: number;
  private readonly onEvict: (url: string) => void;

  constructor(options: {
    maxEntries: number;
    maxBytes: number;
    onEvict?: (url: string) => void;
  }) {
    this.maxEntries = options.maxEntries;
    this.maxBytes = options.maxBytes;
    this.onEvict = options.onEvict ?? ((url) => URL.revokeObjectURL(url));
  }

  peek(key: string): string | null {
    return this.entries.get(key)?.url ?? null;
  }

  get(key: string): string | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.url;
  }

  set(key: string, url: string, bytes: number): void {
    const existing = this.entries.get(key);
    if (existing) {
      this.totalBytes -= existing.bytes;
      if (existing.url !== url) this.onEvict(existing.url);
      this.entries.delete(key);
    }
    this.entries.set(key, { url, bytes });
    this.totalBytes += bytes;
    while (
      this.entries.size > this.maxEntries ||
      (this.totalBytes > this.maxBytes && this.entries.size > 1)
    ) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      const entry = this.entries.get(oldest.value);
      if (!entry) break;
      this.entries.delete(oldest.value);
      this.totalBytes -= entry.bytes;
      this.onEvict(entry.url);
    }
  }

  get size(): number {
    return this.entries.size;
  }

  // Compressed bytes currently retained (diagnostics / memory cap).
  get bytes(): number {
    return this.totalBytes;
  }

  delete(key: string): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    this.entries.delete(key);
    this.totalBytes -= entry.bytes;
    this.onEvict(entry.url);
  }

  clear(): void {
    for (const entry of this.entries.values()) this.onEvict(entry.url);
    this.entries.clear();
    this.totalBytes = 0;
  }
}

// At most N thumbnail jobs (fetch + verify + decode) at once, so
// opening a folder of photos does not flood the private read path
// or decode everything simultaneously.
export class TaskQueue {
  private active = 0;
  private pending: Array<() => void> = [];
  private readonly concurrency: number;

  constructor(concurrency: number) {
    this.concurrency = concurrency;
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const run = () => {
        this.active++;
        task().then(
          (value) => {
            this.active--;
            this.pump();
            resolve(value);
          },
          (error: unknown) => {
            this.active--;
            this.pump();
            reject(error instanceof Error ? error : new Error(String(error)));
          },
        );
      };
      if (this.active < this.concurrency) run();
      else this.pending.push(run);
    });
  }

  private pump(): void {
    while (this.active < this.concurrency && this.pending.length > 0) {
      const next = this.pending.shift();
      if (next) next();
    }
  }

  get pendingCount(): number {
    return this.pending.length;
  }
}

// Priority variant for thumbnail network jobs (v13 preload):
// lower priority number runs first (0 = currently visible,
// 1 = within ~1500px, 2 = next screen, 3 = idle background),
// FIFO within a level. A queued background job can be boosted
// by key when its tile scrolls into view, so visible photos
// always jump ahead of preload work that has not started yet.
export class PriorityTaskQueue {
  private active = 0;
  private seq = 0;
  private pending: Array<{
    key: string | null;
    priority: number;
    seq: number;
    run: () => void;
  }> = [];
  private readonly concurrency: number;

  constructor(concurrency: number) {
    this.concurrency = concurrency;
  }

  enqueue<T>(
    task: () => Promise<T>,
    options?: { priority?: number; key?: string },
  ): Promise<T> {
    const priority = options?.priority ?? 0;
    return new Promise<T>((resolve, reject) => {
      const entry = {
        key: options?.key ?? null,
        priority,
        seq: this.seq++,
        run: () => {
          this.active++;
          task().then(
            (value) => {
              this.active--;
              this.pump();
              resolve(value);
            },
            (error: unknown) => {
              this.active--;
              this.pump();
              reject(
                error instanceof Error ? error : new Error(String(error)),
              );
            },
          );
        },
      };
      if (this.active < this.concurrency) entry.run();
      else this.pending.push(entry);
    });
  }

  // Raise a still-queued job's priority (never lowers it).
  reprioritize(key: string, priority: number): void {
    for (const entry of this.pending) {
      if (entry.key === key && priority < entry.priority) {
        entry.priority = priority;
      }
    }
  }

  private pump(): void {
    while (this.active < this.concurrency && this.pending.length > 0) {
      let best = 0;
      for (let i = 1; i < this.pending.length; i++) {
        const candidate = this.pending[i];
        const current = this.pending[best];
        if (
          candidate &&
          current &&
          (candidate.priority < current.priority ||
            (candidate.priority === current.priority &&
              candidate.seq < current.seq))
        ) {
          best = i;
        }
      }
      const [next] = this.pending.splice(best, 1);
      if (next) next.run();
    }
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  get activeCount(): number {
    return this.active;
  }
}
