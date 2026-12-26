// Unified file-type classification for icons/colors (V6 UI).
// A specific recorded MIME type wins; generic/missing types fall
// back to the filename extension — same rule as the backend
// category classification, so icons never contradict listings.

export type FileVisualKind =
  | "pdf"
  | "word"
  | "excel"
  | "ppt"
  | "archive"
  | "video"
  | "audio"
  | "image"
  | "text"
  | "other";

const GENERIC_MIME = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
  "application/x-unknown",
  "application/unknown",
]);

export function fileVisualKind(name: string, mimeType: string): FileVisualKind {
  const mime = (mimeType.split(";")[0] ?? "").trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
  const generic = GENERIC_MIME.has(mime);
  const byExt = (exts: string[]) => generic && exts.includes(ext);
  if (mime === "application/pdf" || byExt(["pdf"])) return "pdf";
  if (mime.includes("word") || byExt(["doc", "docx", "odt", "rtf"])) return "word";
  if (
    mime.includes("excel") ||
    mime.includes("spreadsheet") ||
    byExt(["xls", "xlsx", "ods", "csv", "tsv"])
  ) {
    return "excel";
  }
  if (
    mime.includes("powerpoint") ||
    mime.includes("presentation") ||
    byExt(["ppt", "pptx", "odp"])
  ) {
    return "ppt";
  }
  if (
    mime.includes("zip") ||
    mime.includes("compressed") ||
    mime.includes("tar") ||
    byExt(["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz"])
  ) {
    return "archive";
  }
  if (mime.startsWith("video/") || byExt(["mp4", "webm", "mov", "mkv", "avi", "m4v"])) {
    return "video";
  }
  if (mime.startsWith("audio/") || byExt(["mp3", "wav", "m4a", "ogg", "flac", "aac"])) {
    return "audio";
  }
  if (
    mime.startsWith("image/") &&
    mime !== "image/svg+xml" &&
    !byExt(["svg"])
  ) {
    return "image";
  }
  if (byExt(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "avif", "bmp"])) {
    return "image";
  }
  if (
    mime.startsWith("text/") ||
    mime === "application/json" ||
    byExt(["txt", "md", "markdown", "log", "json", "xml", "yaml", "yml", "text"])
  ) {
    return "text";
  }
  return "other";
}

// CSS variable pair per kind (defined in theme.css for both
// light and dark modes across all four templates).
export const FILE_KIND_CHIP: Record<FileVisualKind, string> = {
  pdf: "bg-[var(--chip-pdf-bg)] text-[var(--chip-pdf-fg)]",
  word: "bg-[var(--chip-word-bg)] text-[var(--chip-word-fg)]",
  excel: "bg-[var(--chip-excel-bg)] text-[var(--chip-excel-fg)]",
  ppt: "bg-[var(--chip-ppt-bg)] text-[var(--chip-ppt-fg)]",
  archive: "bg-[var(--chip-archive-bg)] text-[var(--chip-archive-fg)]",
  video: "bg-[var(--chip-video-bg)] text-[var(--chip-video-fg)]",
  audio: "bg-[var(--chip-audio-bg)] text-[var(--chip-audio-fg)]",
  image: "bg-[var(--panel)] text-[var(--dim-2)]",
  text: "bg-[var(--panel)] text-[var(--text-2)]",
  other: "bg-[var(--panel-2)] text-[var(--dim)]",
};
