/**
 * Runs the built app in a real Electron window and checks the platform layer.
 *   npm run build && npm run e2e
 * On a server without a display: xvfb-run -a npm run e2e
 */
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron } from "@playwright/test";

const require = createRequire(import.meta.url);
// No trailing slash: on Windows a closing backslash escapes the quote after it and swallows the next argument.
const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const profile = await mkdtemp(path.join(os.tmpdir(), "chess-core-smoke-"));
// Chromium's sandbox cannot start as root in a container. The app itself never turns it off.
const asRoot = process.getuid?.() === 0;
const app = await _electron.launch({
  executablePath: require("electron"),
  // Playwright pins the colour scheme to light otherwise.
  colorScheme: null,
  args: [root, `--user-data-dir=${profile}`, ...(asRoot ? ["--no-sandbox"] : [])],
});

let failed = false;
async function check(name, run) {
  try {
    const detail = await run();
    console.log(`ok    ${name}${detail === undefined ? "" : `: ${detail}`}`);
  } catch (error) {
    failed = true;
    console.log(`FAIL  ${name}: ${error.message.split("\n")[0]}`);
  }
}

try {
  const page = await app.firstWindow();
  const problems = [];
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
  page.on("pageerror", (e) => problems.push(e.message));
  await page.waitForLoadState("load");

  await check("app protocol", async () => {
    assert.equal(await page.evaluate(() => location.origin), "app://chess-core");
    const r = await page.evaluate(async () => {
      const get = async (u) => {
        const res = await fetch(u);
        return [res.status, res.headers.get("content-type")];
      };
      return {
        wasm: await get("/engine/stockfish-19-lite.wasm"),
        prefetch: await get("/see/drill/__next.see.drill.__PAGE__.txt"),
        missing: await get("/nope.json"),
        outside: await get("/..%2fpackage.json"),
      };
    });
    assert.deepEqual(r.wasm, [200, "application/wasm"]);
    assert.equal(r.prefetch[0], 200);
    assert.equal(r.missing[0], 404);
    assert.equal(r.outside[0], 404);
  });

  await check("cross origin isolated", async () => {
    assert.equal(await page.evaluate(() => crossOriginIsolated), true);
    assert.equal(await page.evaluate(() => typeof SharedArrayBuffer), "function");
  });

  await check("content security policy", async () => {
    const r = await page.evaluate(async () => {
      const script = document.createElement("script");
      script.textContent = "window.__injected = true";
      document.head.append(script);
      script.remove();
      return {
        inline: window.__injected === undefined,
        remote: await fetch("https://lichess.org").then(() => false, () => true),
      };
    });
    assert.deepEqual(r, { inline: true, remote: true });
  });

  await check("desktop bridge", async () => {
    const d = await page.evaluate(async () => {
      const b = window.desktop;
      return {
        keys: Object.keys(b).length,
        platform: b.platform,
        controls: b.controls,
        version: b.version,
        maximised: await b.isMaximised(),
        node: typeof window.require + typeof window.process,
      };
    });
    const controls = { win32: "native-overlay", darwin: "native-inset", linux: "custom" };
    assert.equal(d.controls, controls[d.platform]);
    assert.equal(d.maximised, false);
    assert.equal(d.node, "undefinedundefined");
    if (d.platform === "win32") {
      // The system draws the buttons over our title bar, at our height.
      const overlay = await page.evaluate(() => {
        const o = navigator.windowControlsOverlay;
        return [o.visible, o.getTitlebarAreaRect().height];
      });
      assert.deepEqual(overlay, [true, 44]);
    }
    assert.match(d.version, /^\d+\.\d+\.\d+$/);
    return `${d.platform}, ${d.controls}, ${d.version}`;
  });

  await check("theme reaches the window", async () => {
    // The app applies its saved theme once its settings are read. Switching before that is a race.
    await page.waitForFunction(() => localStorage.getItem("theme") !== null);
    const dark = () => page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
    await page.evaluate(() => window.desktop.setTheme("dark"));
    await page.waitForFunction(() => matchMedia("(prefers-color-scheme: dark)").matches);
    await page.evaluate(() => window.desktop.setTheme("light"));
    await page.waitForFunction(() => !matchMedia("(prefers-color-scheme: dark)").matches);
    assert.equal(await dark(), false);
    await page.evaluate(() => window.desktop.setTheme("system"));
  });

  await check("automation", async () => {
    const r = await page.evaluate(async (json) => {
      const b = window.desktop;
      const message = (p) => p.then(() => "no error", (e) => e.message);
      return {
        update: await new Promise((resolve) => b.onUpdate(resolve)),
        backup: [await b.autoBackup(json), await b.autoBackup("junk")],
        // Refused before any request is made.
        user: await message(b.fetchGames({ site: "lichess", user: "../admin" })),
        site: await message(b.fetchGames({ site: "example.com", user: "abc" })),
      };
    }, JSON.stringify({ format: "chess-core", version: 1, attempts: [{}], games: [] }));
    assert.deepEqual(r, {
      update: { status: "unsupported" },
      backup: [true, false],
      user: "That is not a valid Lichess name.",
      site: "Unknown site.",
    });
    assert.equal((await readdir(path.join(profile, "backups"))).length, 1);
  });

  await check("stays on the app", async () => {
    await page.evaluate(() => {
      location.href = "https://example.com/";
    });
    await page.waitForTimeout(300);
    const popup = await page.evaluate(() => window.open("https://example.com/") === null);
    assert.equal(popup, true);
    assert.equal(await page.evaluate(() => location.origin), "app://chess-core");
    assert.equal((await app.windows()).length, 1);
  });

  for (const build of ["lite", "lite-single"]) {
    await check(`engine, ${build}`, () =>
      page.evaluate(
        ([fen, name]) =>
          new Promise((resolve, reject) => {
            const w = new Worker(`/engine/stockfish-19-${name}.js`);
            const begun = performance.now();
            let depth = 0;
            let stopSent = 0;
            const timer = setTimeout(() => reject(new Error(`no answer, depth ${depth}`)), 60_000);
            const phases = ["search", "stop"];
            w.onerror = (e) => reject(new Error(e.message || "worker error"));
            w.onmessage = ({ data }) => {
              const line = String(data);
              if (line.startsWith("uciok")) {
                if (name === "lite") w.postMessage("setoption name Threads value 2");
                w.postMessage("isready");
              } else if (line.startsWith("readyok")) {
                w.postMessage(`position fen ${fen}`);
                w.postMessage("go depth 12");
              } else if (line.startsWith("bestmove") && phases[0] === "search") {
                phases.shift();
                w.first = `${line.split(" ")[1]} at depth ${depth} in ${Math.round(performance.now() - begun)} ms`;
                w.postMessage("go infinite");
                setTimeout(() => {
                  stopSent = performance.now();
                  w.postMessage("stop");
                }, 400);
              } else if (line.startsWith("bestmove")) {
                clearTimeout(timer);
                w.terminate();
                if (depth < 12) reject(new Error(`only depth ${depth}`));
                resolve(`${w.first}, stops in ${Math.round(performance.now() - stopSent)} ms`);
              } else {
                const m = /^info depth (\d+)/.exec(line);
                if (m) depth = Math.max(depth, Number(m[1]));
              }
            };
            w.postMessage("uci");
          }),
        [START, build],
      ),
    );
  }

  await check("storage works here", () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const open = indexedDB.open("smoke");
          open.onsuccess = () => {
            open.result.close();
            indexedDB.deleteDatabase("smoke");
            resolve(undefined);
          };
          open.onerror = () => reject(open.error);
        }),
    ),
  );

  await check("no errors in the page", () => {
    // Our own probes above cause these on purpose.
    const real = problems.filter((p) => !/nope\.json|package\.json|lichess\.org|example\.com|404|Content Security Policy|ERR_BLOCKED_BY_CLIENT/.test(p));
    assert.deepEqual(real, []);
  });

  if (process.env.SMOKE_SCREENSHOT) {
    await mkdir(path.dirname(process.env.SMOKE_SCREENSHOT), { recursive: true });
    await page.screenshot({ path: process.env.SMOKE_SCREENSHOT });
  }
} finally {
  await app.close();
  await rm(profile, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
