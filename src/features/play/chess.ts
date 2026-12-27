/** Small pure helpers on top of chess.js, shared by play, structures and games. */
import { Chess } from "chess.js";
import type { Color, EngineLine, StructureId, Uci } from "@/core/types";
import { winPct } from "@/core/review";
import { classifyStructure } from "@/core/structures/classify";

export type Result = "1-0" | "0-1" | "1/2-1/2" | "*";
export type EndReason =
  | "checkmate" | "stalemate" | "material" | "repetition" | "fifty" | "resign" | "agreed" | "stopped";
export interface Ending { result: Result; reason: EndReason }

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const other = (c: Color): Color => (c === "w" ? "b" : "w");
export const sideName = (c: Color) => (c === "w" ? "White" : "Black");
export const turnOf = (fen: string): Color => (fen.split(" ")[1] === "b" ? "b" : "w");

export const parts = (uci: Uci) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

export interface Replay { fens: string[]; sans: string[]; captures: boolean[]; ending: Ending | null }

/** Plays the moves from the start, so that repetition is counted. Stops at the first move that is not legal. */
export function replay(startFen: string, moves: Uci[]): Replay {
  const chess = new Chess(startFen);
  const out: Replay = { fens: [startFen], sans: [], captures: [], ending: null };
  for (const uci of moves) {
    try {
      const m = chess.move(parts(uci));
      out.sans.push(m.san);
      out.captures.push(!!m.captured);
      out.fens.push(chess.fen());
    } catch { break; }
  }
  out.ending = endingOf(chess);
  return out;
}

function endingOf(chess: Chess): Ending | null {
  if (chess.isCheckmate()) return { result: chess.turn() === "w" ? "0-1" : "1-0", reason: "checkmate" };
  if (chess.isStalemate()) return { result: "1/2-1/2", reason: "stalemate" };
  if (chess.isInsufficientMaterial()) return { result: "1/2-1/2", reason: "material" };
  if (chess.isThreefoldRepetition()) return { result: "1/2-1/2", reason: "repetition" };
  if (chess.isDrawByFiftyMoves()) return { result: "1/2-1/2", reason: "fifty" };
  return null;
}

/** The position after one move, or null when it is not legal. */
export function after(fen: string, uci: Uci): { fen: string; san: string; capture: boolean; check: boolean; mate: boolean } | null {
  try {
    const chess = new Chess(fen);
    const m = chess.move(parts(uci));
    return { fen: chess.fen(), san: m.san, capture: !!m.captured, check: chess.inCheck(), mate: chess.isCheckmate() };
  } catch { return null; }
}

/** An engine line as positions and SAN, cut at the first move that does not fit. */
export function followLine(fen: string, line: Uci[], max = 8): { fens: string[]; sans: string[]; ucis: Uci[] } {
  const out = { fens: [fen], sans: [] as string[], ucis: [] as Uci[] };
  for (const uci of line.slice(0, max)) {
    const next = after(out.fens.at(-1)!, uci);
    if (!next) break;
    out.fens.push(next.fen);
    out.sans.push(next.san);
    out.ucis.push(uci);
  }
  return out;
}

export function followSan(fen: string, sans: string[]): { fens: string[]; ucis: Uci[]; sans: string[] } {
  const chess = new Chess(fen);
  const out = { fens: [fen], ucis: [] as Uci[], sans: [] as string[] };
  for (const san of sans) {
    try { const m = chess.move(san); out.ucis.push(m.lan); out.sans.push(m.san); out.fens.push(chess.fen()); } catch { break; }
  }
  return out;
}

/** "12." or "12..." for the side to move in this position. */
export const moveNumber = (fen: string) => `${fen.split(" ")[5] ?? 1}${turnOf(fen) === "w" ? "." : "..."}`;

/** "14. Nf3 Nc6 15. d4" */
export function lineText(fen: string, sans: string[]): string {
  let n = Number(fen.split(" ")[5]) || 1;
  let white = turnOf(fen) === "w";
  return sans.map((san, i) => {
    const text = white ? `${n}. ${san}` : i === 0 ? `${n}... ${san}` : san;
    if (!white) n++;
    white = !white;
    return text;
  }).join(" ");
}

/** Winning chances from one side's point of view, 0..100. */
export function winFor(line: EngineLine | undefined, side: Color, fen: string): number {
  // A mated side reports mate in 0, which has no sign of its own.
  const white = line?.mate === 0 ? (turnOf(fen) === "w" ? 0 : 100) : winPct(line?.cp, line?.mate);
  return side === "w" ? white : 100 - white;
}

/** The structure a game spent most of its middlegame in. */
export function structureOf(fens: string[]): StructureId | undefined {
  const count = new Map<StructureId, number>();
  for (const fen of fens.slice(14, 60)) {
    const id = classifyStructure(fen);
    if (id) count.set(id, (count.get(id) ?? 0) + 1);
  }
  const [top] = [...count].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= 6 ? top[0] : undefined;
}
