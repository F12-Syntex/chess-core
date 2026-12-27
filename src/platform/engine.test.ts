import { afterAll, describe, expect, it, vi } from "vitest";
import type { Analysis } from "@/core/types";
import { analyseGame, StockfishEngine, type WorkerLike } from "./engine";
import { nodeEngine } from "./testing/node-engine";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

/** Answers the handshake, and leaves searches to the test. */
class FakeWorker implements WorkerLike {
  onmessage: WorkerLike["onmessage"] = null;
  onerror: WorkerLike["onerror"] = null;
  sent: string[] = [];
  terminated = false;
  constructor(
    readonly url: string,
    private readonly onGo: (w: FakeWorker) => void = () => {},
  ) {}
  say(...lines: string[]) {
    for (const data of lines) this.onmessage?.({ data });
  }
  postMessage(m: string) {
    this.sent.push(m);
    if (m === "uci") queueMicrotask(() => this.say("uciok"));
    if (m === "isready") queueMicrotask(() => this.say("readyok"));
    if (m.startsWith("go")) queueMicrotask(() => this.onGo(this));
  }
  terminate() {
    this.terminated = true;
  }
}

function fakeEngine(onGo: (w: FakeWorker, search: number) => void, threaded = false) {
  const workers: FakeWorker[] = [];
  let searches = 0;
  const engine = new StockfishEngine({
    threads: 3,
    hash: 32,
    threaded,
    createWorker: (url) => {
      const w = new FakeWorker(url, (me) => onGo(me, searches++));
      workers.push(w);
      return w;
    },
  });
  return { engine, workers };
}

const info = (depth: number, score: string, pv: string, multipv = 1) =>
  `info depth ${depth} seldepth 9 multipv ${multipv} score ${score} nodes 1 nps 1 time 1 pv ${pv}`;

describe("StockfishEngine protocol", () => {
  it("shakes hands, sets options and gives White's view for Black to move", async () => {
    const { engine, workers } = fakeEngine((w) =>
      w.say(info(1, "cp -30", "e7e5"), info(2, "cp -25", "c7c5"), "bestmove c7c5"),
    );
    const seen: number[] = [];
    const a = await engine.analyse(AFTER_E4, { depth: 2, onInfo: (x) => seen.push(x.depth) });
    expect(a).toEqual({ fen: AFTER_E4, depth: 2, lines: [{ cp: 25, pv: ["c7c5"] }], final: true });
    expect(seen).toEqual([1, 2]);
    expect(workers[0].url).toContain("single");
    expect(workers[0].sent).toEqual([
      "uci",
      "setoption name Hash value 32",
      "isready",
      `position fen ${AFTER_E4}`,
      "go depth 2",
    ]);
  });

  it("uses the threaded build and its threads when allowed", async () => {
    const { engine, workers } = fakeEngine(() => {}, true);
    await engine.ready();
    expect(workers[0].url).toBe("/engine/stockfish-19-lite.js");
    expect(workers[0].sent).toContain("setoption name Threads value 3");
  });

  it("falls back to the single build when the threaded one cannot start", async () => {
    const urls: string[] = [];
    const engine = new StockfishEngine({
      threads: 2,
      hash: 16,
      threaded: true,
      createWorker: (url) => {
        urls.push(url);
        const w = new FakeWorker(url);
        if (!url.includes("single")) w.postMessage = () => w.onerror?.({ message: "no memory" });
        return w;
      },
    });
    await engine.ready();
    expect(urls.map((u) => u.includes("single"))).toEqual([false, true]);
  });

  it("runs one search at a time, in order", async () => {
    const order: string[] = [];
    const { engine } = fakeEngine((w) => {
      order.push("go");
      setTimeout(() => {
        order.push("done");
        w.say(info(1, "cp 1", "e2e4"), "bestmove e2e4");
      }, 5);
    });
    await Promise.all([engine.analyse(START, { depth: 1 }), engine.analyse(START, { depth: 1 })]);
    expect(order).toEqual(["go", "done", "go", "done"]);
  });

  it("keeps the best so far when cancelled, after the engine confirms", async () => {
    const { engine, workers } = fakeEngine((w) => w.say(info(7, "cp 40", "d2d4")));
    const stop = new AbortController();
    const search = engine.analyse(START, { depth: 30, signal: stop.signal });
    await vi.waitFor(() => expect(workers[0]?.sent.at(-1)).toBe("go depth 30"));
    await Promise.resolve();
    stop.abort();
    expect(workers[0].sent.at(-1)).toBe("stop");
    workers[0].say("bestmove d2d4");
    expect(await search).toMatchObject({ depth: 7, final: false, lines: [{ cp: 40 }] });
  });

  it("rejects when cancelled with nothing to show, running or waiting", async () => {
    const { engine, workers } = fakeEngine(() => {});
    const a = new AbortController();
    const b = new AbortController();
    const first = engine.analyse(START, { signal: a.signal });
    const second = engine.analyse(START, { signal: b.signal });
    await vi.waitFor(() => expect(workers[0]?.sent.at(-1)).toMatch(/^go/));
    b.abort();
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    a.abort();
    workers[0].say("bestmove e2e4");
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    await expect(engine.analyse(START, { signal: a.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
  });

  it("starts a new engine after a crash and repeats the search", async () => {
    const { engine, workers } = fakeEngine((w, search) => {
      if (search === 0) w.onerror?.({ message: "unreachable" });
      else w.say(info(3, "cp 12", "g1f3"), "bestmove g1f3");
    });
    expect((await engine.analyse(START, { depth: 3 })).lines[0].cp).toBe(12);
    expect(workers).toHaveLength(2);
    expect(workers[0].terminated).toBe(true);
  });

  it("gives up after a second crash but stays usable", async () => {
    const { engine } = fakeEngine((w, search) => {
      if (search < 2) w.onerror?.({ message: "unreachable" });
      else w.say(info(1, "cp 5", "e2e4"), "bestmove e2e4");
    });
    await expect(engine.analyse(START, { depth: 1 })).rejects.toThrow("unreachable");
    expect((await engine.analyse(START, { depth: 1 })).final).toBe(true);
  });

  it("answers finished positions without the engine", async () => {
    const { engine, workers } = fakeEngine(() => {});
    const mate = await engine.analyse(
      "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3",
      { depth: 10 },
    );
    const stalemate = await engine.analyse("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1", { depth: 10 });
    expect(mate).toMatchObject({ final: true, lines: [{ mate: 0, pv: [] }] });
    expect(stalemate).toMatchObject({ final: true, lines: [{ cp: 0, pv: [] }] });
    expect(workers).toHaveLength(0);
  });

  it("refuses positions that would crash the engine", async () => {
    const { engine } = fakeEngine(() => {});
    await expect(engine.analyse("8/8/8/8/8/8/8/8 w - - 0 1", {})).rejects.toThrow();
    // White to move while the black king is already in check.
    await expect(engine.analyse("4k3/8/8/8/8/8/4R3/4K3 w - - 0 1", {})).rejects.toThrow("not legal");
  });

  it("rejects everything once disposed", async () => {
    const { engine, workers } = fakeEngine(() => {});
    const a = engine.analyse(START, {});
    const b = engine.analyse(START, {});
    const settled = Promise.allSettled([a, b]);
    await vi.waitFor(() => expect(workers[0]?.sent.at(-1)).toMatch(/^go/));
    engine.dispose();
    expect((await settled).map((r) => r.status)).toEqual(["rejected", "rejected"]);
    expect(workers[0].terminated).toBe(true);
  });
});

describe("with the real engine", () => {
  const engine = nodeEngine();
  afterAll(() => engine.dispose());

  it("finds a mate and counts it for the side that has it", async () => {
    const a = await engine.analyse("6k1/5ppp/8/8/8/8/5PPP/3r2K1 w - - 0 1", { depth: 6 });
    expect(a.lines[0].mate).toBe(0);
    const b = await engine.analyse("3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1", { depth: 6 });
    expect(b.lines[0]).toEqual({ mate: -1, pv: ["d8d1"] });
  });

  it("returns as many lines as asked, or as many as exist", async () => {
    expect((await engine.analyse(START, { depth: 6, multipv: 3 })).lines).toHaveLength(3);
    const few = await engine.analyse("7k/8/8/8/8/8/8/K6R b - - 0 1", { depth: 6, multipv: 5 });
    expect(few.lines).toHaveLength(2);
  });

  it("walks through a game", async () => {
    const seen: number[] = [];
    const out: Analysis[] = await analyseGame([START, AFTER_E4], {
      depth: 5,
      engine,
      onProgress: (done, total) => seen.push(done / total),
    });
    expect(out.map((a) => a.fen)).toEqual([START, AFTER_E4]);
    expect(seen).toEqual([0.5, 1]);
  });

  it("plays legal moves at every level and takes a free queen", async () => {
    // Black just left the queen on d4 where the knight takes it.
    const fen = "rnb1kbnr/pppp1ppp/8/4p3/3qP3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 0 4";
    let taken = 0;
    for (let i = 0; i < 12; i++) if ((await engine.play(fen, 600)) === "f3d4") taken++;
    expect(taken).toBeGreaterThanOrEqual(10);
    for (const rating of [600, 1200, 1800, 2600]) {
      expect(await engine.play(START, rating)).toMatch(/^[a-h][12][a-h][34]$/);
    }
  });
});
