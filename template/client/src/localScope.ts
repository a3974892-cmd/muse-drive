// Per-instance scope for on-device storage keys (localStorage and
// IndexedDB). The scope is derived at runtime from this instance's
// own URL path, so two deployments of muse-drive opened in the same
// browser never share local keys. Thumbnail cache entries are
// additionally isolated by the server-issued cache scope (a hash of
// the instance + owner identity, see the listFiles action), so
// entries never cross instances or owners even inside one database.

function hashScope(input: string): string {
  // FNV-1a 32-bit, hex. Only used to namespace local keys.
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

let cachedScope: string | null = null;

/** Stable scope for this deployment instance in this browser. */
export function instanceScope(): string {
  if (cachedScope !== null) return cachedScope;
  let basis = "muse-drive";
  try {
    if (typeof window !== "undefined" && window.location?.pathname) {
      basis = window.location.pathname;
    }
  } catch {
    // Non-browser or restricted context: fall back to the generic name.
  }
  cachedScope = hashScope(basis);
  return cachedScope;
}

/** Namespaced localStorage key for this instance. */
export function localKey(suffix: string): string {
  return `muse-drive-${instanceScope()}-${suffix}`;
}

/** Namespaced IndexedDB database name for this instance. */
export function localDbName(suffix: string): string {
  return `muse-drive-${instanceScope()}-${suffix}`;
}
