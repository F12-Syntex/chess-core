/** Runs the real single threaded Stockfish build inside Node, behind the Worker interface. Tests only. */
import { createRequire } from "node:module";
import { StockfishEngine, type WorkerLike } from "../engine";

interface NodeStockfish {
  processCommand(command: string): void;
  terminate(): void;
}

interface LoadStockfish {
  (kind: string, onLine: (line: string) => void): NodeStockfish;
  findEngine(kind: string): string;
}

export function nodeWorker(): WorkerLike {
  const require = createRequire(import.meta.url);
  const load = require("stockfish") as LoadStockfish;
  // The engine file keeps its state in the module, so every engine needs a fresh copy.
  delete require.cache[load.findEngine("lite-single")];
  const worker: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage: (message) => engine.processCommand(message),
    terminate: () => engine.terminate(),
  };
  const engine = load("lite-single", (line) => {
    setImmediate(() => worker.onmessage?.({ data: line }));
  });
  return worker;
}

export function nodeEngine(): StockfishEngine {
  return new StockfishEngine({ threads: 1, hash: 16, threaded: false, createWorker: nodeWorker });
}
