// Local EXIF capture-time reader (V6 photo sorting).
//
// Reads only DateTimeOriginal / CreateDate / DateTime (and their
// UTC-offset companions) from JPEG APP1, PNG eXIf and WebP EXIF
// segments, entirely in the owner's browser. GPS and every other
// EXIF field are never extracted, stored or sent. The original
// file is only read (first ~1 MiB), never modified.

const MAX_HEAD_BYTES = 1024 * 1024;

function parseExifDateTime(
  text: string,
  offsetText: string | null,
): Date | null {
  const match =
    /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(
      text.trim(),
    );
  if (!match) return null;
  const [, y, mo, d, h, mi, sec] = match;
  const year = Number(y);
  const month = Number(mo);
  const day = Number(d);
  const hour = Number(h);
  const minute = Number(mi);
  const second = Number(sec);
  if (
    year < 1970 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 60
  ) {
    return null;
  }
  const offsetMatch = offsetText
    ? /^([+-])(\d{2}):(\d{2})$/.exec(offsetText.trim())
    : null;
  if (offsetMatch) {
    const sign = offsetMatch[1] === "-" ? -1 : 1;
    const offsetMinutes =
      sign * (Number(offsetMatch[2]) * 60 + Number(offsetMatch[3]));
    const utc = Date.UTC(year, month - 1, day, hour, minute, second);
    return new Date(utc - offsetMinutes * 60_000);
  }
  // No offset recorded: interpret in the viewer's local timezone,
  // matching how phone galleries display capture dates.
  return new Date(year, month - 1, day, hour, minute, second);
}

// Parse a TIFF block (the payload after "Exif\0\0" in JPEG, or
// the raw eXIf/EXIF chunk content in PNG/WebP).
function parseTiffCaptureTime(bytes: Uint8Array, start: number): Date | null {
  if (start + 8 > bytes.length) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const byteOrder =
    bytes[start] === 0x49 && bytes[start + 1] === 0x49
      ? true
      : bytes[start] === 0x4d && bytes[start + 1] === 0x4d
        ? false
        : null;
  if (byteOrder === null) return null;
  const u16 = (offset: number) =>
    offset + 2 <= bytes.length ? view.getUint16(offset, byteOrder) : 0;
  const u32 = (offset: number) =>
    offset + 4 <= bytes.length ? view.getUint32(offset, byteOrder) : 0;
  if (u16(start + 2) !== 42) return null;

  const readAscii = (
    entryOffset: number,
    type: number,
    count: number,
  ): string | null => {
    if (type !== 2 || count === 0 || count > 64) return null;
    const valueOffset =
      count <= 4 ? entryOffset + 8 : start + u32(entryOffset + 8);
    if (valueOffset < 0 || valueOffset + count > bytes.length) return null;
    let text = "";
    for (let i = 0; i < count; i++) {
      const code = bytes[valueOffset + i] ?? 0;
      if (code === 0) break;
      text += String.fromCharCode(code);
    }
    return text;
  };

  const scanIfd = (
    ifdOffset: number,
    depth: number,
  ): Map<number, string> => {
    const found = new Map<number, string>();
    if (depth > 3 || ifdOffset <= 0 || start + ifdOffset + 2 > bytes.length) {
      return found;
    }
    const base = start + ifdOffset;
    const count = Math.min(u16(base), 256);
    for (let i = 0; i < count; i++) {
      const entry = base + 2 + i * 12;
      if (entry + 12 > bytes.length) break;
      const tag = u16(entry);
      const type = u16(entry + 2);
      const valueCount = u32(entry + 4);
      if (tag === 0x8769) {
        // ExifIFD pointer.
        const sub = scanIfd(u32(entry + 8), depth + 1);
        for (const [subTag, value] of sub) {
          if (!found.has(subTag)) found.set(subTag, value);
        }
        continue;
      }
      if (
        tag === 0x9003 || // DateTimeOriginal
        tag === 0x9004 || // CreateDate
        tag === 0x0132 || // DateTime
        tag === 0x9011 || // OffsetTimeOriginal
        tag === 0x9012 || // OffsetTimeDigitized
        tag === 0x9010 // OffsetTime
      ) {
        const text = readAscii(entry, type, valueCount);
        if (text && !found.has(tag)) found.set(tag, text);
      }
    }
    return found;
  };

  const tags = scanIfd(u32(start + 4), 0);
  const candidates: [number, number][] = [
    [0x9003, 0x9011],
    [0x9004, 0x9012],
    [0x0132, 0x9010],
  ];
  for (const [tag, offsetTag] of candidates) {
    const text = tags.get(tag);
    if (!text) continue;
    const parsed = parseExifDateTime(text, tags.get(offsetTag) ?? null);
    if (parsed) return parsed;
  }
  return null;
}

export function captureTimeFromBytes(bytes: Uint8Array): Date | null {
  try {
    // JPEG: scan APPn segments for APP1 "Exif\0\0".
    if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
      let offset = 2;
      while (offset + 4 <= bytes.length) {
        if (bytes[offset] !== 0xff) break;
        const marker = bytes[offset + 1] ?? 0;
        if (marker === 0xda || marker === 0xd9) break; // SOS / EOI
        const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
        if (length < 2) break;
        if (
          marker === 0xe1 &&
          offset + 10 <= bytes.length &&
          bytes[offset + 4] === 0x45 && // E
          bytes[offset + 5] === 0x78 && // x
          bytes[offset + 6] === 0x69 && // i
          bytes[offset + 7] === 0x66 && // f
          bytes[offset + 8] === 0 &&
          bytes[offset + 9] === 0
        ) {
          return parseTiffCaptureTime(bytes, offset + 10);
        }
        offset += 2 + length;
      }
      return null;
    }
    // PNG: walk chunks looking for eXIf (raw TIFF payload).
    if (
      bytes.length > 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47
    ) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let offset = 8;
      while (offset + 12 <= bytes.length) {
        const length = view.getUint32(offset, false);
        const type = String.fromCharCode(
          bytes[offset + 4] ?? 0,
          bytes[offset + 5] ?? 0,
          bytes[offset + 6] ?? 0,
          bytes[offset + 7] ?? 0,
        );
        if (type === "eXIf") {
          return parseTiffCaptureTime(bytes, offset + 8);
        }
        if (type === "IEND" || length > bytes.length) break;
        offset += 12 + length;
      }
      return null;
    }
    // WebP: RIFF chunks, EXIF payload is raw TIFF.
    if (
      bytes.length > 20 &&
      bytes[0] === 0x52 && // R
      bytes[1] === 0x49 && // I
      bytes[2] === 0x46 && // F
      bytes[3] === 0x46 && // F
      bytes[8] === 0x57 && // W
      bytes[9] === 0x45 && // E
      bytes[10] === 0x42 && // B
      bytes[11] === 0x50 // P
    ) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      let offset = 12;
      while (offset + 8 <= bytes.length) {
        const type = String.fromCharCode(
          bytes[offset] ?? 0,
          bytes[offset + 1] ?? 0,
          bytes[offset + 2] ?? 0,
          bytes[offset + 3] ?? 0,
        );
        const length = view.getUint32(offset + 4, true);
        if (type === "EXIF") {
          return parseTiffCaptureTime(bytes, offset + 8);
        }
        if (length > bytes.length) break;
        offset += 8 + length + (length % 2);
      }
      return null;
    }
  } catch {
    return null;
  }
  return null;
}

// Read capture time from a local File/Blob head without loading
// the whole original. Returns ISO string or null.
export async function readCaptureTimeIso(
  source: Blob,
): Promise<string | null> {
  try {
    const head = source.slice(0, Math.min(source.size, MAX_HEAD_BYTES));
    const bytes = new Uint8Array(await head.arrayBuffer());
    const date = captureTimeFromBytes(bytes);
    return date ? date.toISOString() : null;
  } catch {
    return null;
  }
}
