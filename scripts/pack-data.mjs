// Rebuilds public/pack: runs the numbered steps in scripts/pack in order, then checks the result.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const tsx = fileURLToPath(new URL("../node_modules/tsx/dist/cli.mjs", import.meta.url));
const steps = readdirSync(`${root}scripts/pack`)
  .filter((f) => /^\d+-.*\.ts$/.test(f))
  .sort((a, b) => Number.parseInt(a) - Number.parseInt(b));

for (const step of [...steps, "verify.ts"]) {
  console.log(`\n${step}`);
  const { status } = spawnSync(process.execPath, [tsx, `scripts/pack/${step}`], {
    cwd: root,
    stdio: "inherit",
  });
  if (status !== 0) process.exit(status ?? 1);
}
