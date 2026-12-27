import type { Color, MotifId, StructureId, Uci } from "@/core/types";
import { replay } from "./chess";

/** A game in progress. Kept so that leaving the screen, or the app, never loses it. */
export interface LiveGame {
  id: string;
  startFen: string;
  side: Color;
  rating: number;
  structure?: StructureId;
  /** Tactics the opponent leaves chances for. */
  aims?: MotifId[];
  moves: Uci[];
  blinks: number;
  at: number;
}

const KEY = "live-game";

export function readLive(): LiveGame | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? "null") as LiveGame | null;
    if (!g || typeof g.startFen !== "string" || !Array.isArray(g.moves) || (g.side !== "w" && g.side !== "b")) return null;
    const r = replay(g.startFen, g.moves);
    return r.ending || r.sans.length !== g.moves.length ? null : g;
  } catch { return null; }
}
export function writeLive(g: LiveGame | null) {
  try {
    if (g) localStorage.setItem(KEY, JSON.stringify(g));
    else localStorage.removeItem(KEY);
  } catch { /* A full disk only costs the resume. */ }
}
