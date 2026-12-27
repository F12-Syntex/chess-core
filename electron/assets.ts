/** Pure helpers for the app:// protocol. No Electron imports, so they can be unit tested. */
import { createHash } from "node:crypto";
import path from "node:path";

export const APP_SCHEME = "app";
export const APP_HOST = "chess-core";
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`;

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".pgn": "application/x-chess-pgn; charset=utf-8",
};

export function mimeType(file: string): string {
  return MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream";
}

/**
 * Files to try, in order, for a request path. Empty when the path tries to leave `root`.
 * Next exports `/play/` as `play/index.html`, so a path without an extension is a directory first.
 */
export function assetCandidates(root: string, pathname: string): string[] {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return [];
  }
  if (decoded.includes("\0") || decoded.includes("\\")) return [];
  const base = path.resolve(root);
  const file = path.resolve(base, `.${decoded.startsWith("/") ? "" : "/"}${decoded}`);
  if (file !== base && !file.startsWith(base + path.sep)) return [];
  if (decoded === "" || decoded.endsWith("/")) return [path.join(file, "index.html")];
  // Next asks for `__next.see.drill.__PAGE__.txt`, but a build on Windows writes `__next.see/drill/__PAGE__.txt`.
  const prefetch = /^(__next\.[^.]+)\.(.+)\.txt$/.exec(path.basename(file));
  if (prefetch) {
    const nested = path.join(path.dirname(file), prefetch[1], ...prefetch[2].split("."));
    return [file, `${nested}.txt`];
  }
  if (path.extname(file)) return [file];
  return [path.join(file, "index.html"), `${file}.html`, file];
}

/** CSP hashes for the inline scripts Next puts into every exported page. */
export function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\ssrc\s*=/i.test(m[1]) || !m[2]) continue;
    // The browser hashes the text after newline normalisation.
    const text = m[2].replace(/\r\n?/g, "\n");
    hashes.add(`'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`);
  }
  return [...hashes];
}

export function contentSecurityPolicy(scriptHashes: string[] = []): string {
  return [
    "default-src 'none'",
    // Stockfish is WebAssembly, which needs wasm-unsafe-eval. Plain eval stays blocked.
    ["script-src 'self' 'wasm-unsafe-eval'", ...scriptHashes].join(" "),
    "worker-src 'self' blob:",
    // Motion and Radix set inline styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const EXTERNAL_HOSTS = [
  "lichess.org",
  "database.lichess.org",
  "github.com",
  "stockfishchess.org",
  "creativecommons.org",
];

export function isAllowedExternal(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  return EXTERNAL_HOSTS.some((h) => u.hostname === h || u.hostname === `www.${h}`);
}
