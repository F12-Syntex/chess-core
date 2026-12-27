/** Pure parts of the Electron shell. They live in electron/, the tests run with the rest. */
import { createHash } from "node:crypto";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  assetCandidates,
  contentSecurityPolicy,
  inlineScriptHashes,
  isAllowedExternal,
  mimeType,
} from "../../electron/assets";
import { fitBounds } from "../../electron/window-state";

const ROOT = path.resolve("/app/out");
const under = (...p: string[]) => path.join(ROOT, ...p);

describe("app protocol", () => {
  it("maps pages, directories and files", () => {
    expect(assetCandidates(ROOT, "/")).toEqual([under("index.html")]);
    expect(assetCandidates(ROOT, "/play/")).toEqual([under("play", "index.html")]);
    expect(assetCandidates(ROOT, "/play")[0]).toBe(under("play", "index.html"));
    expect(assetCandidates(ROOT, "/engine/a.wasm")).toEqual([under("engine", "a.wasm")]);
    expect(assetCandidates(ROOT, "/a%20b.png")).toEqual([under("a b.png")]);
  });

  it("finds prefetch files that a Windows build puts in folders", () => {
    expect(assetCandidates(ROOT, "/patterns/motif/__next.patterns.motif.__PAGE__.txt")).toEqual([
      under("patterns", "motif", "__next.patterns.motif.__PAGE__.txt"),
      under("patterns", "motif", "__next.patterns", "motif", "__PAGE__.txt"),
    ]);
    expect(assetCandidates(ROOT, "/see/__next._tree.txt")).toEqual([under("see", "__next._tree.txt")]);
  });

  it.each(["/../secret.txt", "/%2e%2e/secret.txt", "/a/..%2f..%2f..%2fetc/passwd", "/..%5c..%5cx", "/%00", "/%zz", "/../out-other/x.js"])(
    "refuses %s",
    (p) => expect(assetCandidates(ROOT, p)).toEqual([]),
  );

  it("serves WebAssembly with the type streaming compile needs", () => {
    expect(mimeType("a/b.WASM")).toBe("application/wasm");
    expect(mimeType("x.unknown")).toBe("application/octet-stream");
  });

  it("allows only the inline scripts that are in the page", () => {
    const hash = `'sha256-${createHash("sha256").update("a()\nb()").digest("base64")}'`;
    const html = `<script src="/x.js"></script><script>a()\r\nb()</script><script id="z">a()\nb()</script>`;
    expect(inlineScriptHashes(html)).toEqual([hash]);
    const csp = contentSecurityPolicy([hash]);
    expect(csp).toContain(`'wasm-unsafe-eval' ${hash};`);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-(inline|eval)'/);
  });
});

describe("external links", () => {
  it.each([
    ["https://lichess.org/training", true],
    ["https://www.github.com/x", true],
    ["https://database.lichess.org/#puzzles", true],
    ["https://creativecommons.org/licenses/by-sa/4.0/", true],
    ["https://api.lichess.org/", false],
    ["http://lichess.org", false],
    ["https://lichess.org.evil.com", false],
    ["https://evil.com/?lichess.org", false],
    ["https://user@lichess.org", false],
    ["file:///etc/passwd", false],
    ["nonsense", false],
  ])("%s: %s", (url, ok) => expect(isAllowedExternal(url)).toBe(ok));
});

describe("window placement", () => {
  const main = { x: 0, y: 0, width: 1920, height: 1040 };
  const second = { x: 1920, y: 0, width: 2560, height: 1400 };

  it("centres the first time", () => {
    expect(fitBounds(undefined, [main])).toEqual({ x: 280, y: 80, width: 1360, height: 880 });
  });
  it("keeps a good place on a second display", () => {
    const b = { x: 2000, y: 100, width: 1400, height: 900 };
    expect(fitBounds(b, [main, second])).toEqual(b);
  });
  it("comes back when that display is gone", () => {
    const b = fitBounds({ x: 2000, y: 100, width: 1400, height: 900 }, [main]);
    expect(b).toEqual({ x: 260, y: 70, width: 1400, height: 900 });
  });
  it("shrinks to a smaller screen and pulls stray edges in", () => {
    expect(fitBounds({ x: -300, y: -50, width: 3000, height: 2000 }, [main])).toEqual(main);
  });
  it("survives junk", () => {
    expect(fitBounds({ x: NaN, width: "a" as never }, [main]).width).toBe(1360);
  });
});
