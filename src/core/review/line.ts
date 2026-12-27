/** Follows an engine line and settles what it really wins. */
import { Chess, type PieceSymbol } from "chess.js";
import type { Uci } from "../types";
import { VALUE, applyUci, fileOf, parseFen, sqToIdx } from "../vision/board";
import { lossOn } from "../vision/facts";

export interface LineFacts {
  /** Pawn units the side that starts the line ends up winning. */
  net: number;
  /** Where the most valuable piece that is really won stood at the start, or -1. */
  target: number;
  /** What each side is down once equal trades are taken off, most valuable first. */
  won: { type: PieceSymbol; sq: number }[];
  lost: PieceSymbol[];
  promotes: boolean;
  mates: boolean;
}

/** Follows an engine line and counts what it wins. */
export function readLine(fen: string, line: Uci[]): LineFacts {
  let board = parseFen(fen);
  const me = board.turn;
  let origin = board.cells.map((_, i) => i);
  const facts: LineFacts = { net: 0, target: -1, won: [], lost: [], promotes: false, mates: false };
  const steps = line.slice(0, 9);
  steps.forEach((uci, i) => {
    const from = sqToIdx(uci.slice(0, 2));
    const to = sqToIdx(uci.slice(2, 4));
    const p = board.cells[from];
    if (!p) return;
    const ep = p.type === "p" && !board.cells[to] && fileOf(from) !== fileOf(to);
    const victimSq = ep ? to + (p.color === "w" ? 8 : -8) : to;
    const victim = board.cells[victimSq];
    const sign = p.color === me ? 1 : -1;
    if (victim) {
      facts.net += sign * VALUE[victim.type];
      if (sign > 0) facts.won.push({ type: victim.type, sq: origin[victimSq] });
      else facts.lost.push(victim.type);
    }
    if (uci[4]) {
      facts.net += sign * (VALUE[uci[4] as "q"] - 1);
      if (sign > 0) facts.promotes = true;
    }
    board = applyUci(board, uci);
    const next = origin.slice();
    next[to] = origin[from];
    origin = next;
    // The line may stop in the middle of an exchange, so settle that square before counting.
    if (i === steps.length - 1 && victim && sign > 0) {
      const back = lossOn(board, to);
      facts.net -= back;
      if (back > 0) facts.lost.push(board.cells[to]!.type);
    }
  });
  try {
    const chess = new Chess(fen);
    for (const uci of line) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    facts.mates = chess.isCheckmate() && chess.turn() !== me;
  } catch {
    facts.mates = false;
  }
  settle(facts);
  return facts;
}

/** Takes equal trades off both lists, the same kind of piece first, so that a queen swap never reads as a won queen. */
function settle(f: LineFacts) {
  for (const same of [(a: PieceSymbol, b: PieceSymbol) => a === b, (a: PieceSymbol, b: PieceSymbol) => VALUE[a] === VALUE[b]]) {
    f.lost = f.lost.filter((l) => {
      const i = f.won.findIndex((w) => same(w.type, l));
      if (i >= 0) f.won.splice(i, 1);
      return i < 0;
    });
  }
  f.won.sort((a, b) => VALUE[b.type] - VALUE[a.type]);
  f.lost.sort((a, b) => VALUE[b] - VALUE[a]);
  f.target = f.net > 0 && f.won.length ? f.won[0].sq : -1;
}
