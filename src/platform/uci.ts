/** Pure UCI parsing and position checks. */
import { Chess } from "chess.js";
import type { Color, EngineLine, Uci } from "@/core/types";

export interface UciInfo {
  depth: number;
  multipv: number;
  /** From the side to move, as Stockfish sends it. */
  cp?: number;
  mate?: number;
  pv: Uci[];
}

/** Null for anything that is not a full, exact score line. */
export function parseInfo(line: string): UciInfo | null {
  if (!line.startsWith("info ")) return null;
  const words = line.split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let cp: number | undefined;
  let mate: number | undefined;
  for (let i = 1; i < words.length; i++) {
    switch (words[i]) {
      case "string":
      case "lowerbound":
      case "upperbound":
        return null;
      case "depth":
        depth = Number(words[++i]);
        break;
      case "multipv":
        multipv = Number(words[++i]);
        break;
      case "score": {
        const kind = words[++i];
        const value = Number(words[++i]);
        if (kind === "mate") mate = value;
        else cp = value;
        break;
      }
      case "pv": {
        const pv = words.slice(i + 1).filter(Boolean);
        if (pv.length === 0 || (cp === undefined && mate === undefined)) return null;
        return { depth, multipv, cp, mate, pv };
      }
    }
  }
  return null;
}

export function toWhiteView(info: Pick<UciInfo, "cp" | "mate" | "pv">, turn: Color): EngineLine {
  const sign = turn === "w" ? 1 : -1;
  // The "|| 0" keeps -0 out of the data.
  if (info.mate !== undefined) return { mate: info.mate * sign || 0, pv: info.pv };
  return { cp: (info.cp ?? 0) * sign || 0, pv: info.pv };
}

export interface PositionInfo {
  turn: Color;
  legal: number;
  /** Set when the game is over here, so there is nothing to search. */
  terminal: EngineLine | null;
}

/** Throws on positions that would crash the engine. */
export function inspectPosition(fen: string): PositionInfo {
  const chess = new Chess(fen);
  const turn = chess.turn();
  const waiting = turn === "w" ? "b" : "w";
  const king = chess.findPiece({ type: "k", color: waiting })[0];
  if (king && chess.isAttacked(king, turn)) {
    throw new Error("That position is not legal: the side that just moved is in check.");
  }
  const legal = chess.moves().length;
  let terminal: EngineLine | null = null;
  if (legal === 0) terminal = chess.inCheck() ? { mate: 0, pv: [] } : { cp: 0, pv: [] };
  else if (chess.isInsufficientMaterial()) terminal = { cp: 0, pv: [] };
  return { turn, legal, terminal };
}
