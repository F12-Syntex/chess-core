import { Chess } from "chess.js";
import type { Analysis, Color, ReviewedMove, Uci } from "../types";
import { moveAccuracy, verdictFor, winPct } from "./maths";

export interface PlayedMove {
  san: string;
  uci: Uci;
  fenBefore: string;
  fenAfter: string;
}

/** Moves of the main line of a PGN, ready for `buildReview`. Throws when the PGN cannot be read. */
export function movesFromPgn(pgn: string): PlayedMove[] {
  const chess = new Chess();
  chess.loadPgn(pgn);
  return chess.history({ verbose: true }).map((m) => ({ san: m.san, uci: m.lan, fenBefore: m.before, fenAfter: m.after }));
}

/** Win percentage of a finished position, or null when the game goes on. */
function finished(fen: string): number | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return chess.turn() === "w" ? 0 : 100;
  return chess.isStalemate() || chess.isInsufficientMaterial() ? 50 : null;
}

/**
 * `analyses[i]` is the position before move i. One more entry for the final position is welcome but optional.
 * Plies are numbered from 1. `cp` and `mate` on a move describe the position after it.
 */
export function buildReview(moves: PlayedMove[], analyses: (Analysis | null | undefined)[]): ReviewedMove[] {
  let carried = 50;
  const evals = Array.from({ length: moves.length + 1 }, (_, i) => {
    const top = analyses[i]?.lines[0];
    const over = i === moves.length && moves.length ? finished(moves[i - 1].fenAfter) : null;
    if (over !== null) return { win: over, cp: undefined, mate: undefined, pv: [] as Uci[] };
    if (top) carried = winPct(top.cp, top.mate);
    return { win: carried, cp: top?.cp, mate: top?.mate, pv: top?.pv ?? [] };
  });
  return moves.map((m, i) => {
    const color = (m.fenBefore.split(" ")[1] === "b" ? "b" : "w") as Color;
    const a = evals[i];
    const z = evals[i + 1];
    const before = color === "w" ? a.win : 100 - a.win;
    const after = color === "w" ? z.win : 100 - z.win;
    const best = a.pv[0] ?? m.uci;
    // A move the engine itself picked is never marked down for noise between two searches.
    const playedBest = a.pv.length > 0 && best === m.uci;
    return {
      ply: i + 1, san: m.san, uci: m.uci, fenBefore: m.fenBefore, fenAfter: m.fenAfter, color,
      winBefore: a.win, winAfter: z.win, cp: z.cp, mate: z.mate,
      best, bestLine: a.pv, punish: z.pv,
      verdict: verdictFor(before - after, playedBest),
      accuracy: playedBest ? 100 : moveAccuracy(before, after),
    };
  });
}

/**
 * Accuracy per side, 0..100. As on Lichess: the mean of a weighted average, where moves in sharp stretches
 * count more, and a harmonic mean, which bad moves pull down hard.
 */
export function gameAccuracy(moves: ReviewedMove[]): { w: number; b: number } {
  const wins = [moves[0]?.winBefore ?? 50, ...moves.map((m) => m.winAfter)];
  const size = Math.max(2, Math.min(8, Math.floor(moves.length / 10)));
  const weight = moves.map((_, i) => {
    const from = Math.max(0, Math.min(i + 1 - size + 1, wins.length - size));
    const w = wins.slice(from, from + size);
    const mean = w.reduce((a, b) => a + b, 0) / w.length;
    return Math.max(0.5, Math.min(12, Math.sqrt(w.reduce((a, b) => a + (b - mean) ** 2, 0) / w.length)));
  });
  const side = (c: Color) => {
    const own = moves.map((m, i) => ({ a: m.accuracy, w: weight[i], c: m.color })).filter((x) => x.c === c);
    if (!own.length) return 100;
    const weighted = own.reduce((n, x) => n + x.a * x.w, 0) / own.reduce((n, x) => n + x.w, 0);
    const harmonic = own.length / own.reduce((n, x) => n + 1 / Math.max(1, x.a), 0);
    return Math.round(((weighted + harmonic) / 2) * 10) / 10;
  };
  return { w: side("w"), b: side("b") };
}
