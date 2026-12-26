// Cloud thumbnail sprite sheet helpers for 我的云盘 (v12).
//
// The owner's browser composes existing verified 320px thumbnails
// into one atlas (288px cells, 5 columns, WebP preferred with JPEG
// fallback) and uploads it to the Space's private blob storage via
// the owner-only saveSpriteSheet action. On album open the atlas
// is fetched once through its short-lived private URL, decoded
// once, and each tile is cropped from the decoded bitmap in
// memory — preserving the thumbnail's native aspect ratio, so the
// existing large (square) and small (justified) layouts render
// exactly as before via object-cover. No public link, no
// third-party service, originals and thumbnails untouched; any
// failure falls back to the per-photo thumbnail path.

export const SPRITE_CELL_SIZE = 288;
export const SPRITE_COLUMNS = 5;
export const SPRITE_BATCH_SIZE = 24;
export const SPRITE_MAX_ITEMS = 25;

export type SpriteItemPlacement = {
  fileId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  aspect: number;
};

export type ComposedSpriteSheet = {
  blob: Blob;
  format: "webp" | "jpeg";
  width: number;
  height: number;
  cellSize: number;
  columns: number;
  rows: number;
  items: SpriteItemPlacement[];
  decodeMs: number;
  encodeMs: number;
};

type DecodedSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};

async function decodeSource(blob: Blob): Promise<DecodedSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob, {
        imageOrientation: "from-image",
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Fall through to <img> decoding.
    }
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
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Compose verified thumbnail blobs into one atlas. Each thumbnail
// is fitted inside its 288px cell preserving aspect ratio and
// centered; the stored placement is the exact drawn rectangle.
export async function composeSpriteSheet(
  sources: { fileId: string; blob: Blob }[],
): Promise<ComposedSpriteSheet> {
  if (sources.length === 0 || sources.length > SPRITE_MAX_ITEMS) {
    throw new Error(`图集照片数必须在 1–${SPRITE_MAX_ITEMS} 张之间。`);
  }
  const columns = Math.min(SPRITE_COLUMNS, sources.length);
  const rows = Math.ceil(sources.length / columns);
  const width = columns * SPRITE_CELL_SIZE;
  const height = rows * SPRITE_CELL_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器不支持 Canvas，无法生成图集。");
  // Opaque background: JPEG has no alpha, and a defined backdrop
  // keeps transparent thumbnails predictable in both formats.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";

  const items: SpriteItemPlacement[] = [];
  const decodeStarted = performance.now();
  for (let index = 0; index < sources.length; index++) {
    const entry = sources[index];
    if (!entry) continue;
    const decoded = await decodeSource(entry.blob);
    try {
      const scale = Math.min(
        1,
        SPRITE_CELL_SIZE / Math.max(decoded.width, decoded.height),
      );
      const drawnWidth = Math.max(1, Math.round(decoded.width * scale));
      const drawnHeight = Math.max(1, Math.round(decoded.height * scale));
      const cellX = (index % columns) * SPRITE_CELL_SIZE;
      const cellY = Math.floor(index / columns) * SPRITE_CELL_SIZE;
      const x = cellX + Math.round((SPRITE_CELL_SIZE - drawnWidth) / 2);
      const y = cellY + Math.round((SPRITE_CELL_SIZE - drawnHeight) / 2);
      context.drawImage(decoded.source, x, y, drawnWidth, drawnHeight);
      items.push({
        fileId: entry.fileId,
        x,
        y,
        width: drawnWidth,
        height: drawnHeight,
        aspect: decoded.width / decoded.height,
      });
    } finally {
      decoded.close();
    }
  }
  const decodeMs = Math.round(performance.now() - decodeStarted);

  const encodeStarted = performance.now();
  let blob = await canvasToBlob(canvas, "image/webp", 0.82);
  let format: "webp" | "jpeg" = "webp";
  if (!blob || blob.type !== "image/webp") {
    // Some browsers (notably Safari) cannot encode WebP from
    // canvas; JPEG at similar quality is the fallback.
    blob = await canvasToBlob(canvas, "image/jpeg", 0.85);
    format = "jpeg";
  }
  if (!blob) throw new Error("图集编码失败。");
  return {
    blob,
    format,
    width,
    height,
    cellSize: SPRITE_CELL_SIZE,
    columns,
    rows,
    items,
    decodeMs,
    encodeMs: Math.round(performance.now() - encodeStarted),
  };
}

// Decode a fetched atlas once; the bitmap is reused for every
// tile crop this session (1440×1440 ≈ 8 MiB decoded).
export async function decodeSpriteSheet(
  blob: Blob,
): Promise<{ bitmap: ImageBitmap | HTMLImageElement; width: number; height: number; decodeMs: number; close: () => void }> {
  const started = performance.now();
  const decoded = await decodeSource(blob);
  return {
    bitmap: decoded.source as ImageBitmap | HTMLImageElement,
    width: decoded.width,
    height: decoded.height,
    decodeMs: Math.round(performance.now() - started),
    close: decoded.close,
  };
}

// Crop one photo's exact rectangle out of the decoded atlas into
// a standalone thumbnail blob (native aspect preserved).
export async function extractSpriteItem(
  bitmap: CanvasImageSource,
  item: { x: number; y: number; width: number; height: number },
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = item.width;
  canvas.height = item.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器不支持 Canvas，无法裁切图集。");
  context.drawImage(
    bitmap,
    item.x,
    item.y,
    item.width,
    item.height,
    0,
    0,
    item.width,
    item.height,
  );
  let blob = await canvasToBlob(canvas, "image/webp", 0.9);
  if (!blob || blob.type !== "image/webp") {
    blob = await canvasToBlob(canvas, "image/jpeg", 0.9);
  }
  if (!blob) throw new Error("图集裁切失败。");
  return blob;
}
