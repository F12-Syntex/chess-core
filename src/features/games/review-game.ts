import { classifyMotif } from "@/core/motifs/detect";
import { buildReview, findMoments, gameAccuracy, movesFromPgn, type PlayedMove } from "@/core/review";
import type { Analysis, EngineClient, GameRecord } from "@/core/types";
import { updateGame } from "@/platform/db";
import { analyseGame } from "@/platform/engine";
import { structureOf } from "../play/chess";

/** Positions already analysed, so stopping in the middle costs nothing while the app is open. */
const partial = new Map<string, { depth: number; done: Analysis[] }>();

/** The moves, or null when the game cannot be read or has none. */
export function movesOf(pgn: string): PlayedMove[] | null {
  try { const m = movesFromPgn(pgn); return m.length ? m : null; } catch { return null; }
}

export interface ReviewOptions {
  depth: number;
  signal: AbortSignal;
  engine?: EngineClient;
  /** Everything analysed so far. Called at once, then after every position. */
  onProgress?: (done: Analysis[]) => void;
}

/** Analyses a game and saves the review with it. Goes on where an earlier try was stopped. */
export async function reviewGame(game: GameRecord, moves: PlayedMove[], { depth, signal, engine, onProgress }: ReviewOptions): Promise<void> {
  const fens = [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)];
  const before = partial.get(game.id);
  const done = before?.depth === depth ? before.done : [];
  partial.set(game.id, { depth, done });
  onProgress?.(done);
  await analyseGame(fens.slice(done.length), {
    depth, signal, engine,
    onProgress: (_n, _total, latest) => { done.push(latest); onProgress?.(done); },
  });
  signal.throwIfAborted();
  const reviewed = buildReview(moves, done);
  const structure = game.structure ?? structureOf(fens);
  await updateGame(game.id, {
    ...(structure ? { structure } : {}),
    review: { moves: reviewed, moments: findMoments(reviewed, game.userColor, classifyMotif), accuracy: gameAccuracy(reviewed) },
  });
  partial.delete(game.id);
}
