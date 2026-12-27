/** Reads an engine's answer from the side to move, and refuses anything that was cut short. */
import type { EngineClient, Uci } from "../types";
import { type Pos, isMate, legalMoves, play, toFen } from "../motifs/board";

export interface Look {
  /** From the side to move. Mate scores become +-(10000 - moves). */
  cp: number;
  /** Positive when the side to move gives mate. */
  mate?: number;
  pv: Uci[];
}

/** The search was cancelled. Nothing read from it may be kept. */
export class Stopped extends Error {
  constructor() {
    super("Stopped");
    this.name = "AbortError";
  }
}

export async function look(engine: EngineClient, fen: string, depth: number, multipv = 1, signal?: AbortSignal): Promise<Look[]> {
  if (signal?.aborted) throw new Stopped();
  const a = await engine.analyse(fen, { depth, multipv, signal });
  // A cancelled search answers with what it had so far, which is not good enough here.
  if (signal?.aborted || !a.final) throw new Stopped();
  const sign = fen.split(" ")[1] === "w" ? 1 : -1;
  return a.lines
    .filter((l) => l && l.pv.length && (l.cp !== undefined || l.mate !== undefined))
    .map((l) => {
      if (l.mate === undefined) return { cp: l.cp! * sign, pv: l.pv };
      const mate = l.mate * sign;
      return { cp: mate > 0 ? 10000 - mate : -10000 - mate, mate, pv: l.pv };
    });
}

/** The same for one given move, seen by the side that plays it. */
export async function lookAfter(engine: EngineClient, pos: Pos, uci: Uci, depth: number, signal?: AbortSignal): Promise<Look | null> {
  const after = play(pos, uci);
  if (!legalMoves(after).length) return isMate(after) ? { cp: 9999, mate: 1, pv: [uci] } : { cp: 0, pv: [uci] };
  const [l] = await look(engine, toFen(after), depth, 1, signal);
  if (!l) return null;
  return { cp: -l.cp, ...(l.mate === undefined ? {} : { mate: -l.mate }), pv: [uci, ...l.pv] };
}

/** Chance to win in percent, the curve Lichess uses. */
export const winChance = (cp: number): number => 100 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp))));

