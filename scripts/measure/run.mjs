// Bundles the measurement next to node_modules, because the engine is loaded from there, and runs it.
import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
const out = `${root}node_modules/.cache/measure-opponent-${process.pid}.mjs`;
await build({ entryPoints: [`${root}scripts/measure/opponent.ts`], outfile: out, bundle: true, platform: "node", format: "esm", external: ["stockfish"], alias: { "@": `${root}src` }, logLevel: "error" });
process.exit(spawnSync(process.execPath, [out, ...process.argv.slice(2)], { stdio: "inherit" }).status ?? 1);
