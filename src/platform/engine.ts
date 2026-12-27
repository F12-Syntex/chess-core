import { Chess } from "chess.js";
import type { Analysis, AnalyseOptions, EngineClient, EngineLine, MotifId, Uci } from "@/core/types";
import { classifyMotif } from "@/core/motifs/detect";
import { positionKey } from "./openings";
import {
  chanceRating,
  chooseBookMove,
  chooseMove,
  moveFeatures,
  scoreToNumber,
  searchFor,
  slips,
  type Candidate,
} from "./policy";
import { inspectPosition, parseInfo, toWhiteView } from "./uci";

const THREADED = "/engine/stockfish-19-lite.js";
const SINGLE = "/engine/stockfish-19-lite-single.js";

const BOOT_TIMEOUT = 20_000;
/** Stockfish reports at least every few seconds while it searches. Longer silence means it hangs. */
const SILENCE_TIMEOUT = 45_000;
const STOP_TIMEOUT = 5_000;

/** The part of Worker this client uses. Tests pass a fake. */
export interface WorkerLike {
  postMessage(message: string): void;
  terminate(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}

export interface EngineConfig {
  threads: number;
  /** Megabytes. */
  hash: number;
  threaded: boolean;
  createWorker: (url: string) => WorkerLike;
}

interface SearchRequest {
  fen: string;
  depth?: number;
  movetime?: number;
  multipv: number;
  signal?: AbortSignal;
  onInfo?: (a: Analysis) => void;
}

interface SearchResult {
  analysis: Analysis;
  /** History by depth: byDepth[depth - 1][multipv - 1]. */
  byDepth: EngineLine[][];
}

interface Job {
  start(): Promise<void>;
}

interface Running {
  onLine(line: string): void;
  onCrash(error: Error): void;
}

function abortError(): DOMException {
  return new DOMException("The search was cancelled.", "AbortError");
}

class EngineCrash extends Error {}

export class StockfishEngine implements EngineClient {
  private worker: WorkerLike | null = null;
  private boot: Promise<void> | null = null;
  private running: Running | null = null;
  private queue: Job[] = [];
  private busy = false;
  private disposed = false;
  private threaded: boolean;
  private multipv = 1;
  /** Positions this engine left recently while playing, so it does not shuffle back and forth. */
  private recent: string[] = [];
  private lastAfter: string | null = null;

  constructor(private readonly config: EngineConfig) {
    this.threaded = config.threaded;
  }

  ready(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error("The engine is closed."));
    this.boot ??= this.start().catch((error: unknown) => {
      this.kill();
      throw error;
    });
    return this.boot;
  }

  async analyse(fen: string, opts: AnalyseOptions = {}): Promise<Analysis> {
    const result = await this.search({
      fen,
      depth: opts.depth ?? (opts.movetime === undefined ? 16 : undefined),
      movetime: opts.movetime,
      multipv: opts.multipv ?? 1,
      signal: opts.signal,
      onInfo: opts.onInfo,
    });
    return result.analysis;
  }

  /** `aims`: tactics the other side is practising. Among the mistakes this level makes, those are made more often. */
  async play(fen: string, rating: number, signal?: AbortSignal, aims: readonly MotifId[] = []): Promise<Uci> {
    if (signal?.aborted) throw abortError();
    const chess = new Chess(fen);
    const position = chess.fen();
    const moves = chess.moves({ verbose: true });
    if (moves.length === 0) throw new Error("The game is over, there is no move to play.");
    const capturedOn = this.noticeReply(position);

    let uci: Uci | null = moves.length === 1 ? moves[0].lan : chooseBookMove(position, rating);
    if (!uci) {
      const { depth, multipv } = searchFor(rating);
      const { byDepth, analysis } = await this.search({ fen: position, depth, multipv, signal });
      if (signal?.aborted) throw abortError();
      const candidates = this.candidates(position, byDepth, capturedOn);
      if (aims.length) {
        const last = byDepth.at(-1) ?? [];
        for (const c of slips(candidates, rating)) {
          const reply = last.find((l) => l?.pv[0] === c.uci)?.pv.slice(1) ?? [];
          const left = moves.find((m) => m.lan === c.uci)?.after;
          const motif = left && reply.length ? classifyMotif(left, reply, { fenBefore: position, uci: c.uci }) : null;
          c.chance = motif !== null && aims.includes(motif);
        }
      }
      uci = candidates.length ? chooseMove(candidates, aims.length ? chanceRating(rating) : rating) : (analysis.lines[0]?.pv[0] ?? null);
      uci ??= moves[0].lan;
    }

    const played = moves.find((m) => m.lan === uci) ?? moves[0];
    this.lastAfter = played.after;
    this.recent = [...this.recent, positionKey(played.after)].slice(-8);
    return played.lan;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const running = this.running;
    this.kill();
    running?.onCrash(new Error("The engine is closed."));
    const waiting = this.queue;
    this.queue = [];
    for (const job of waiting) void job.start();
  }

  /** Where the opponent just captured, by comparing with the position after our last move. */
  private noticeReply(fen: string): string | undefined {
    if (!this.lastAfter) return undefined;
    const key = positionKey(fen);
    const reply = new Chess(this.lastAfter)
      .moves({ verbose: true })
      .find((m) => positionKey(m.after) === key);
    if (!reply) {
      // Not the same game any more.
      this.lastAfter = null;
      this.recent = [];
      return undefined;
    }
    return reply.captured ? reply.to : undefined;
  }

  private candidates(fen: string, byDepth: EngineLine[][], capturedOn?: string): Candidate[] {
    const sign = fen.split(" ")[1] === "w" ? 1 : -1;
    const features = moveFeatures(fen, { capturedOn, recent: new Set(this.recent) });
    const scores = new Map<Uci, (number | undefined)[]>();
    byDepth.forEach((lines, d) => {
      for (const line of lines ?? []) {
        if (!line) continue;
        const row = scores.get(line.pv[0]) ?? new Array<number | undefined>(byDepth.length).fill(undefined);
        row[d] = scoreToNumber({
          cp: line.cp === undefined ? undefined : line.cp * sign,
          mate: line.mate === undefined ? undefined : line.mate * sign,
        });
        scores.set(line.pv[0], row);
      }
    });
    const out: Candidate[] = [];
    for (const [uci, row] of scores) {
      const f = features.get(uci);
      if (f) out.push({ uci, byDepth: row, features: f });
    }
    return out;
  }

  /* ---------------------------- searching ---------------------------- */

  private search(req: SearchRequest): Promise<SearchResult> {
    if (this.disposed) return Promise.reject(new Error("The engine is closed."));
    if (req.signal?.aborted) return Promise.reject(abortError());
    let info: ReturnType<typeof inspectPosition>;
    try {
      info = inspectPosition(req.fen);
    } catch (error) {
      return Promise.reject(error);
    }
    if (info.terminal) {
      const analysis: Analysis = { fen: req.fen, depth: 0, lines: [info.terminal], final: true };
      req.onInfo?.(analysis);
      return Promise.resolve({ analysis, byDepth: [] });
    }

    return new Promise<SearchResult>((resolve, reject) => {
      const job: Job = {
        start: async () => {
          req.signal?.removeEventListener("abort", dropFromQueue);
          for (let attempt = 0; ; attempt++) {
            try {
              if (req.signal?.aborted) throw abortError();
              await this.ready();
              if (req.signal?.aborted) throw abortError();
              resolve(await this.run(req, info));
              return;
            } catch (error) {
              // A crash gets one fresh engine. Anything else is the caller's to know.
              if (error instanceof EngineCrash && attempt === 0 && !this.disposed) continue;
              reject(error);
              return;
            }
          }
        },
      };
      const dropFromQueue = () => {
        const i = this.queue.indexOf(job);
        if (i < 0) return;
        this.queue.splice(i, 1);
        reject(abortError());
      };
      req.signal?.addEventListener("abort", dropFromQueue, { once: true });
      this.queue.push(job);
      void this.pump();
    });
  }

  private async pump(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    for (let job = this.queue.shift(); job; job = this.queue.shift()) await job.start();
    this.busy = false;
  }

  private run(req: SearchRequest, info: { turn: "w" | "b"; legal: number }): Promise<SearchResult> {
    return new Promise((resolve, reject) => {
      const lineCount = Math.min(req.multipv, info.legal);
      const byDepth: EngineLine[][] = [];
      const latest: EngineLine[] = [];
      let depth = 0;
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const watch = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          this.kill();
          finish(new EngineCrash("The engine stopped answering."));
        }, ms);
      };
      const stop = () => {
        if (stopped) return;
        stopped = true;
        this.send("stop");
        watch(STOP_TIMEOUT);
      };
      const snapshot = (final: boolean): Analysis => ({
        fen: req.fen,
        depth,
        lines: latest.filter(Boolean),
        final,
      });
      const finish = (error: Error | null) => {
        clearTimeout(timer);
        req.signal?.removeEventListener("abort", stop);
        this.running = null;
        if (stopped && latest.length === 0) reject(abortError());
        // A cancelled search keeps what it had, even if the engine had to be restarted.
        else if (error && !stopped) reject(error);
        else resolve({ analysis: snapshot(!stopped), byDepth });
      };

      this.running = {
        onLine: (line) => {
          if (line.startsWith("bestmove")) {
            finish(null);
            return;
          }
          const parsed = parseInfo(line);
          if (!stopped) watch(SILENCE_TIMEOUT);
          if (!parsed) return;
          const view = toWhiteView(parsed, info.turn);
          (byDepth[parsed.depth - 1] ??= [])[parsed.multipv - 1] = view;
          latest[parsed.multipv - 1] = view;
          if (parsed.multipv === 1) depth = parsed.depth;
          // Stockfish prints all lines of a depth together. Report once per full set.
          if (parsed.multipv === lineCount) req.onInfo?.(snapshot(false));
        },
        onCrash: (error) => finish(error),
      };

      req.signal?.addEventListener("abort", stop, { once: true });
      if (lineCount !== this.multipv) {
        this.send(`setoption name MultiPV value ${lineCount}`);
        this.multipv = lineCount;
      }
      this.send(`position fen ${req.fen}`);
      const limits = [
        req.depth === undefined ? "" : ` depth ${Math.max(1, Math.round(req.depth))}`,
        req.movetime === undefined ? "" : ` movetime ${Math.max(10, Math.round(req.movetime))}`,
      ].join("");
      this.send(`go${limits}`);
      watch(SILENCE_TIMEOUT + (req.movetime ?? 0));
    });
  }

  /* ----------------------------- lifecycle ---------------------------- */

  private async start(): Promise<void> {
    try {
      await this.handshake();
    } catch (error) {
      if (!this.threaded || this.disposed) throw error;
      // Shared memory can be refused on small machines. The single build still works.
      this.kill();
      this.threaded = false;
      await this.handshake();
    }
  }

  private handshake(): Promise<void> {
    return new Promise((resolve, reject) => {
      const worker = this.config.createWorker(this.threaded ? THREADED : SINGLE);
      this.worker = worker;
      this.multipv = 1;
      const timer = setTimeout(
        () => fail(new EngineCrash("The engine did not start.")),
        BOOT_TIMEOUT,
      );
      const fail = (error: Error) => {
        clearTimeout(timer);
        this.running = null;
        reject(error);
      };
      this.running = {
        onLine: (line) => {
          if (line.startsWith("uciok")) {
            if (this.threaded) this.send(`setoption name Threads value ${this.config.threads}`);
            this.send(`setoption name Hash value ${this.config.hash}`);
            this.send("isready");
          } else if (line.startsWith("readyok")) {
            clearTimeout(timer);
            this.running = null;
            resolve();
          }
        },
        onCrash: fail,
      };
      worker.onmessage = (event) => {
        if (worker !== this.worker || typeof event.data !== "string") return;
        for (const line of event.data.split("\n")) if (line) this.running?.onLine(line);
      };
      worker.onerror = (event) => {
        if (worker !== this.worker) return;
        const running = this.running;
        this.kill();
        running?.onCrash(new EngineCrash(event.message || "The engine crashed."));
      };
      this.send("uci");
    });
  }

  private send(command: string): void {
    this.worker?.postMessage(command);
  }

  private kill(): void {
    this.worker?.terminate();
    this.worker = null;
    this.boot = null;
    this.running = null;
  }
}

/* ------------------------------- shared ------------------------------- */

type Role = "play" | "analysis" | "background";
const engines = new Map<Role, StockfishEngine>();

function shared(role: Role): StockfishEngine {
  let engine = engines.get(role);
  if (!engine) {
    const cores = typeof navigator === "undefined" ? 1 : (navigator.hardwareConcurrency ?? 2);
    // Two cores stay free for the interface. Both engines may run at once.
    const free = Math.max(1, cores - 2);
    engine = new StockfishEngine({
      threads: role === "background" ? 1 : Math.min(role === "play" ? 4 : 6, Math.max(1, Math.floor(free / 2))),
      hash: role === "analysis" ? 64 : 32,
      threaded: typeof crossOriginIsolated !== "undefined" && crossOriginIsolated,
      createWorker: (url) => new Worker(url, { name: `stockfish-${role}` }) as WorkerLike,
    });
    engines.set(role, engine);
  }
  return engine;
}

/** For the board the user is looking at: hints, live analysis, the opponent. Starts on first use. */
export function getEngine(): EngineClient {
  return shared("play");
}

/** For a review the user is waiting for. */
export function getAnalysisEngine(): EngineClient {
  return shared("analysis");
}

/** For work nobody is waiting for. One core, and never the engine a screen is using. */
export function getBackgroundEngine(): EngineClient {
  return shared("background");
}

/** Ends background work at once and gives its memory back. The next call to `getBackgroundEngine` starts afresh. */
export function releaseBackgroundEngine(): void {
  engines.get("background")?.dispose();
  engines.delete("background");
}

export interface AnalyseGameOptions {
  depth?: number;
  multipv?: number;
  /** `done` positions of `total` are ready. */
  onProgress?: (done: number, total: number, latest: Analysis) => void;
  signal?: AbortSignal;
  engine?: EngineClient;
}

/**
 * Analyses every position of a game in order. Pass the start position first, so a game of
 * n moves gives n + 1 positions. Rejects with AbortError when cancelled.
 */
export async function analyseGame(
  fens: string[],
  { depth = 16, multipv = 1, onProgress, signal, engine = getAnalysisEngine() }: AnalyseGameOptions = {},
): Promise<Analysis[]> {
  const out: Analysis[] = [];
  for (const fen of fens) {
    if (signal?.aborted) throw abortError();
    const analysis = await engine.analyse(fen, { depth, multipv, signal });
    if (signal?.aborted) throw abortError();
    out.push(analysis);
    onProgress?.(out.length, fens.length, analysis);
  }
  return out;
}
