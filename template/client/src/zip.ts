// Client-side streaming ZIP writer (V6 batch download).
//
// Entries are written one at a time from verified original bytes
// fetched through the existing authenticated private read; the
// writer never holds a whole file (let alone the whole archive)
// in memory when the sink streams to a chosen local file. With
// the Blob fallback the caller caps each archive's total size
// and splits into multiple ZIPs instead.
//
// Already-compressed media (images/video/audio/archives/Office)
// is stored as-is; text-like entries use raw DEFLATE via
// CompressionStream when the browser offers it, else stored.
// ZIP64 extras are emitted when sizes/offsets/count overflow
// 32-bit fields. Filenames are UTF-8 (flag 0x800) so Chinese
// names survive; paths are sanitized against traversal and
// same-name collisions get " (1)" suffixes.

export type ZipSink = {
  write: (bytes: Uint8Array) => Promise<void>;
};

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export class Crc32 {
  private crc = 0xffffffff;
  update(bytes: Uint8Array) {
    let crc = this.crc;
    for (let i = 0; i < bytes.length; i++) {
      crc = (CRC_TABLE[(crc ^ (bytes[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
    }
    this.crc = crc;
  }
  digest(): number {
    return (this.crc ^ 0xffffffff) >>> 0;
  }
}

const STORE_EXTENSIONS = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "avif", "heic", "heif", "bmp",
  "mp4", "webm", "mov", "mkv", "avi", "m4v", "mp3", "wav", "m4a",
  "ogg", "flac", "aac", "zip", "rar", "7z", "gz", "tgz", "bz2", "xz",
  "pdf", "docx", "xlsx", "pptx", "odt", "ods", "odp", "epub",
  "bin", "dmg", "iso", "apk",
]);

export function shouldStoreInZip(name: string): boolean {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  return STORE_EXTENSIONS.has(ext);
}

// One path segment: strip separators/control chars and leading
// dots so a stored name can never traverse out of the archive.
export function sanitizeZipSegment(segment: string): string {
  const cleaned = segment
    .normalize("NFC")
    .replace(/[/\\\u0000-\u001f\u007f]/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return cleaned.length > 0 ? cleaned : "未命名";
}

export function sanitizeZipPath(path: string): string {
  return path
    .split("/")
    .filter((segment) => segment.length > 0 && segment !== "." && segment !== "..")
    .map(sanitizeZipSegment)
    .join("/");
}

function dosDateTime(date: Date): { time: number; day: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const day =
    ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const time =
    (date.getHours() << 11) |
    (date.getMinutes() << 5) |
    Math.floor(date.getSeconds() / 2);
  return { time, day };
}

type CentralEntry = {
  nameBytes: Uint8Array;
  method: number;
  crc: number;
  compressedSize: number;
  size: number;
  offset: number;
  time: number;
  day: number;
  zip64: boolean;
};

const U32_MAX = 0xffffffff;

export class ZipWriter {
  private sink: ZipSink;
  private offset = 0;
  private entries: CentralEntry[] = [];
  private usedPaths = new Set<string>();

  constructor(sink: ZipSink) {
    this.sink = sink;
  }

  private async write(bytes: Uint8Array) {
    await this.sink.write(bytes);
    this.offset += bytes.length;
  }

  private uniquePath(path: string): string {
    const clean = sanitizeZipPath(path) || "未命名";
    const key = clean.toLowerCase();
    if (!this.usedPaths.has(key)) {
      this.usedPaths.add(key);
      return clean;
    }
    const slash = clean.lastIndexOf("/");
    const dir = slash >= 0 ? clean.slice(0, slash + 1) : "";
    const base = slash >= 0 ? clean.slice(slash + 1) : clean;
    const dot = base.lastIndexOf(".");
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const ext = dot > 0 ? base.slice(dot) : "";
    for (let n = 1; n < 10000; n++) {
      const candidate = `${dir}${stem} (${n})${ext}`;
      if (!this.usedPaths.has(candidate.toLowerCase())) {
        this.usedPaths.add(candidate.toLowerCase());
        return candidate;
      }
    }
    const fallback = `${dir}${stem} (${Date.now()})${ext}`;
    this.usedPaths.add(fallback.toLowerCase());
    return fallback;
  }

  // Stream one entry. `feed` receives a writer for the original
  // bytes (already verified chunk by chunk by the caller) and
  // must deliver exactly `size` bytes; a mismatch or a throw
  // aborts the whole archive (the caller discards the partial
  // file) rather than producing a corrupt ZIP silently.
  async addEntry(
    path: string,
    size: number,
    modifiedAt: Date,
    feed: (write: (bytes: Uint8Array) => Promise<void>) => Promise<void>,
    options?: { store?: boolean },
  ): Promise<{ path: string; compressedSize: number }> {
    const finalPath = this.uniquePath(path);
    const nameBytes = new TextEncoder().encode(finalPath);
    const { time, day } = dosDateTime(modifiedAt);
    const entryOffset = this.offset;
    const zip64 = size >= U32_MAX || entryOffset >= U32_MAX;
    const compress =
      options?.store !== true &&
      !shouldStoreInZip(finalPath) &&
      size > 0 &&
      typeof CompressionStream === "function";
    const method = compress ? 8 : 0;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, zip64 ? 45 : 20, true);
    local.setUint16(6, 0x0808, true); // UTF-8 + data descriptor
    local.setUint16(8, method, true);
    local.setUint16(10, time, true);
    local.setUint16(12, day, true);
    local.setUint32(14, 0, true); // crc in descriptor
    local.setUint32(18, zip64 ? U32_MAX : 0, true);
    local.setUint32(22, zip64 ? U32_MAX : 0, true);
    local.setUint16(26, nameBytes.length, true);
    const extra = zip64 ? new Uint8Array(20) : new Uint8Array(0);
    if (zip64) {
      const view = new DataView(extra.buffer);
      view.setUint16(0, 0x0001, true);
      view.setUint16(2, 16, true);
      view.setBigUint64(4, BigInt(size), true);
      view.setBigUint64(12, BigInt(0), true); // patched via descriptor/central
    }
    local.setUint16(28, extra.length, true);
    await this.write(new Uint8Array(local.buffer));
    await this.write(nameBytes);
    if (extra.length > 0) await this.write(extra);

    const crc = new Crc32();
    let written = 0;
    let compressedSize = 0;

    if (compress) {
      const stream = new CompressionStream("deflate-raw");
      const writer = stream.writable.getWriter();
      const reader = stream.readable.getReader();
      const pump = (async () => {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            compressedSize += value.length;
            await this.write(value);
          }
        }
      })();
      try {
        await feed(async (bytes) => {
          crc.update(bytes);
          written += bytes.length;
          await writer.write(new Uint8Array(bytes));
        });
        await writer.close();
        await pump;
      } catch (error) {
        await writer.abort().catch(() => null);
        await pump.catch(() => null);
        throw error;
      }
    } else {
      await feed(async (bytes) => {
        crc.update(bytes);
        written += bytes.length;
        compressedSize += bytes.length;
        await this.write(bytes);
      });
    }
    if (written !== size) {
      throw new Error(
        `ZIP 打包字节数不一致：「${finalPath}」应为 ${size} 字节，实际写入 ${written} 字节，已停止打包。`,
      );
    }

    const descriptor = new DataView(new ArrayBuffer(zip64 ? 24 : 16));
    descriptor.setUint32(0, 0x08074b50, true);
    descriptor.setUint32(4, crc.digest(), true);
    if (zip64) {
      descriptor.setBigUint64(8, BigInt(compressedSize), true);
      descriptor.setBigUint64(16, BigInt(size), true);
    } else {
      descriptor.setUint32(8, compressedSize, true);
      descriptor.setUint32(12, size, true);
    }
    await this.write(new Uint8Array(descriptor.buffer));

    this.entries.push({
      nameBytes,
      method,
      crc: crc.digest(),
      compressedSize,
      size,
      offset: entryOffset,
      time,
      day,
      zip64: zip64 || compressedSize >= U32_MAX,
    });
    return { path: finalPath, compressedSize };
  }

  async finish(): Promise<{ entries: number; bytes: number }> {
    const centralStart = this.offset;
    for (const entry of this.entries) {
      const needs64 =
        entry.zip64 ||
        entry.size >= U32_MAX ||
        entry.compressedSize >= U32_MAX ||
        entry.offset >= U32_MAX;
      const extraValues: bigint[] = [];
      if (entry.size >= U32_MAX || needs64) extraValues.push(BigInt(entry.size));
      if (entry.compressedSize >= U32_MAX || needs64) {
        extraValues.push(BigInt(entry.compressedSize));
      }
      if (entry.offset >= U32_MAX) extraValues.push(BigInt(entry.offset));
      const extra = new Uint8Array(
        needs64 ? 4 + extraValues.length * 8 : 0,
      );
      if (needs64) {
        const view = new DataView(extra.buffer);
        view.setUint16(0, 0x0001, true);
        view.setUint16(2, extraValues.length * 8, true);
        extraValues.forEach((value, index) => {
          view.setBigUint64(4 + index * 8, value, true);
        });
      }
      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, needs64 ? 45 : 20, true);
      central.setUint16(6, needs64 ? 45 : 20, true);
      central.setUint16(8, 0x0808, true);
      central.setUint16(10, entry.method, true);
      central.setUint16(12, entry.time, true);
      central.setUint16(14, entry.day, true);
      central.setUint32(16, entry.crc, true);
      central.setUint32(
        20,
        entry.compressedSize >= U32_MAX || needs64 ? U32_MAX : entry.compressedSize,
        true,
      );
      central.setUint32(
        24,
        entry.size >= U32_MAX || needs64 ? U32_MAX : entry.size,
        true,
      );
      central.setUint16(28, entry.nameBytes.length, true);
      central.setUint16(30, extra.length, true);
      central.setUint16(32, 0, true); // comment
      central.setUint16(34, 0, true); // disk start
      central.setUint16(36, 0, true); // internal attrs
      central.setUint32(38, 0o100644 << 16, true);
      central.setUint32(
        42,
        entry.offset >= U32_MAX ? U32_MAX : entry.offset,
        true,
      );
      await this.write(new Uint8Array(central.buffer));
      await this.write(entry.nameBytes);
      if (extra.length > 0) await this.write(extra);
    }
    const centralSize = this.offset - centralStart;
    const count = this.entries.length;
    const needs64 =
      count >= 0xffff || centralStart >= U32_MAX || centralSize >= U32_MAX;
    if (needs64) {
      const eocd64 = new DataView(new ArrayBuffer(56));
      eocd64.setUint32(0, 0x06064b50, true);
      eocd64.setBigUint64(4, BigInt(44), true);
      eocd64.setUint16(12, 45, true);
      eocd64.setUint16(14, 45, true);
      eocd64.setUint32(16, 0, true);
      eocd64.setUint32(20, 0, true);
      eocd64.setBigUint64(24, BigInt(count), true);
      eocd64.setBigUint64(32, BigInt(count), true);
      eocd64.setBigUint64(40, BigInt(centralSize), true);
      eocd64.setBigUint64(48, BigInt(centralStart), true);
      const eocd64Offset = this.offset;
      await this.write(new Uint8Array(eocd64.buffer));
      const locator = new DataView(new ArrayBuffer(20));
      locator.setUint32(0, 0x07064b50, true);
      locator.setUint32(4, 0, true);
      locator.setBigUint64(8, BigInt(eocd64Offset), true);
      locator.setUint32(16, 1, true);
      await this.write(new Uint8Array(locator.buffer));
    }
    const eocd = new DataView(new ArrayBuffer(22));
    eocd.setUint32(0, 0x06054b50, true);
    eocd.setUint16(4, 0, true);
    eocd.setUint16(6, 0, true);
    eocd.setUint16(8, Math.min(count, 0xffff), true);
    eocd.setUint16(10, Math.min(count, 0xffff), true);
    eocd.setUint32(12, Math.min(centralSize, U32_MAX), true);
    eocd.setUint32(16, Math.min(centralStart, U32_MAX), true);
    eocd.setUint16(20, 0, true);
    await this.write(new Uint8Array(eocd.buffer));
    return { entries: count, bytes: this.offset };
  }
}
