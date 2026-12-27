// Copies the two lite Stockfish 19 builds and their licence into public/engine.
import { copyFile, mkdir, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const source = path.dirname(require.resolve("stockfish/package.json"));
const { version } = require("stockfish/package.json");
const target = fileURLToPath(new URL("../public/engine/", import.meta.url));

const files = [
  ["bin/stockfish-19-lite.js", "stockfish-19-lite.js"],
  ["bin/stockfish-19-lite.wasm", "stockfish-19-lite.wasm"],
  ["bin/stockfish-19-lite-single.js", "stockfish-19-lite-single.js"],
  ["bin/stockfish-19-lite-single.wasm", "stockfish-19-lite-single.wasm"],
  ["Copying.txt", "LICENSE.txt"],
];

await mkdir(target, { recursive: true });
let copied = 0;
for (const [from, to] of files) {
  const a = await stat(path.join(source, from));
  const b = await stat(path.join(target, to)).catch(() => null);
  if (b && b.size === a.size && b.mtimeMs >= a.mtimeMs) continue;
  await copyFile(path.join(source, from), path.join(target, to));
  copied++;
}
await writeFile(
  path.join(target, "NOTICE.txt"),
  `Stockfish.js ${version}, lite builds, unmodified.
Copyright the Stockfish developers and Chess.com, LLC.
Licensed under the GNU General Public License, version 3. See LICENSE.txt.
Source: https://github.com/nmrugg/stockfish.js and https://github.com/official-stockfish/Stockfish
`,
);
await writeFile(path.join(target, ".gitignore"), "*\n!.gitignore\n");
console.log(copied ? `Engine ready, ${copied} files copied` : "Engine ready");
