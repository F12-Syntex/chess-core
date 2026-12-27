// Bundles the Electron main process and preload into electron/dist.
import { build } from "esbuild";
import { rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
await rm(`${root}electron/dist`, { recursive: true, force: true });

const shared = {
  absWorkingDir: root,
  bundle: true,
  format: "cjs",
  target: "node24",
  external: ["electron"],
  minifySyntax: true,
  legalComments: "none",
  logLevel: "warning",
};

await Promise.all([
  build({
    ...shared,
    platform: "node",
    entryPoints: ["electron/main.ts"],
    outfile: "electron/dist/main.js",
  }),
  // Sandboxed preloads only get "electron", so nothing from Node may slip in.
  build({
    ...shared,
    platform: "browser",
    target: "chrome140",
    entryPoints: ["electron/preload.ts"],
    outfile: "electron/dist/preload.cjs",
  }),
]);
console.log("electron/dist ready");
