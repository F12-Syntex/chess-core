/**
 * Stockfish over stdin and stdout behind the app's EngineClient, plus a worker pool.
 * Every search starts from an empty table and answers are kept on disk, so a build gives the same
 * result with any number of processes, and a build that was cut short picks up where it stopped.
 */
import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Analysis, AnalyseOptions, EngineClient, EngineLine } from "../../src/core/types";
import { data } from "./env";

const BINARY = path.resolve("node_modules/stockfish/bin/stockfish-19-lite-single.js");
const SIZE = Math.max(1, Number(process.env.PACK_ENGINES) || 2);
const SILENCE = 180_000;

let store: Map<string, EngineLine[]> | null = null;
let file = -1;

function cache(): Map<string, EngineLine[]> {
  if (store) return store;
  store = new Map();
  const { version } = JSON.parse(fs.readFileSync(path.resolve("node_modules/stockfish/package.json"), "utf8")) as { version: string };
  const name = data(`engine-${version}.jsonl`);
  if (fs.existsSync(name))
    for (const l of fs.readFileSync(name, "utf8").split("\n")) {
      try {
        const [key, lines] = JSON.parse(l) as [string, EngineLine[]];
        store.set(key, lines);
      } catch {
        // The last line of a build that was cut short.
      }
    }
  file = fs.openSync(name, "a");
  fs.writeSync(file, "\n");
  return store;
}

export class Engine implements EngineClient {
  private p: ChildProcessWithoutNullStreams | null = null;
  private buf = "";
  private onLine: (l: string) => void = () => {};
  private onFail: (e: Error) => void = () => {};

  async ready(): Promise<void> {
    if (this.p) return;
    const p = spawn(process.execPath, [BINARY]);
    this.p = p;
    p.stdout.on("data", (d: Buffer) => {
      this.buf += d.toString();
      const lines = this.buf.split("\n");
      this.buf = lines.pop() ?? "";
      for (const l of lines) this.onLine(l.trim());
    });
    p.on("exit", () => this.p === p && this.onFail(new Error("Stockfish stopped")));
    await this.until((l) => l === "uciok", "uci\nsetoption name Hash value 16\n");
  }

  private until(done: (l: string) => boolean, command: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Stockfish does not answer")), SILENCE);
      this.onFail = (e) => (clearTimeout(timer), reject(e));
      this.onLine = (l) => {
        if (!done(l)) return;
        clearTimeout(timer);
        resolve();
      };
      this.p!.stdin.write(command);
    });
  }

  async analyse(fen: string, { depth = 16, multipv = 1 }: AnalyseOptions): Promise<Analysis> {
    const key = `${depth}|${multipv}|${fen}`;
    let lines = cache().get(key);
    if (!lines) {
      await this.ready();
      const sign = fen.split(" ")[1] === "w" ? 1 : -1;
      const out: EngineLine[] = [];
      await this.until((l) => {
        if (l.startsWith("bestmove")) return true;
        const m = /^info depth \d+ .*?multipv (\d+) score (cp|mate) (-?\d+) .*?pv (.+)$/.exec(l);
        if (m && !/(lower|upper)bound/.test(l)) out[+m[1] - 1] = { [m[2]]: +m[3] * sign, pv: m[4].split(" ") };
        return false;
      }, `ucinewgame\nsetoption name MultiPV value ${multipv}\nposition fen ${fen}\ngo depth ${depth}\n`);
      lines = out.filter(Boolean);
      cache().set(key, lines);
      fs.writeSync(file, `${JSON.stringify([key, lines])}\n`);
    }
    return { fen, depth, lines, final: true };
  }

  play(): Promise<string> {
    return Promise.reject(new Error("Not used here"));
  }

  dispose(): void {
    const p = this.p;
    this.p = null;
    p?.kill();
  }
}

const BATCH = 24;

/**
 * Runs `work` on several engines and hands the results to `commit` in the order of the items.
 * `want` and `commit` may look at what was kept so far, `work` may not. `commit` returns true to stop.
 */
export async function pool<T, R>(
  items: Iterable<T>,
  { want = () => true, work, commit }: { want?: (item: T) => boolean; work: (item: T, e: EngineClient) => Promise<R>; commit: (result: R, item: T) => boolean | void },
): Promise<void> {
  const it = items[Symbol.iterator]();
  const engines = Array.from({ length: SIZE }, () => new Engine());
  try {
    for (let more = true; more; ) {
      const batch: T[] = [];
      while (batch.length < BATCH) {
        const n = it.next();
        if (n.done) {
          more = false;
          break;
        }
        if (want(n.value)) batch.push(n.value);
      }
      const results: R[] = [];
      let next = 0;
      await Promise.all(
        engines.map(async (e) => {
          while (next < batch.length) {
            const i = next++;
            results[i] = await work(batch[i], e);
          }
        }),
      );
      for (const [i, r] of results.entries()) if (commit(r, batch[i])) return;
    }
  } finally {
    for (const e of engines) e.dispose();
  }
}
