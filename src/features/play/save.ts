import type { Color, GameRecord, StructureId } from "@/core/types";
import { exportPgn, pgnDate } from "@/platform/pgn";
import { saveGame } from "@/platform/db";
import { START_FEN, structureOf, type Result } from "./chess";

export interface Finished {
  id: string;
  source: "played" | "playout";
  startFen: string;
  side: Color;
  rating: number;
  sans: string[];
  fens: string[];
  result: Result;
  blinks: number;
  structure?: StructureId;
  name?: string;
  at: number;
}

/** Puts a finished game in the list, ready for review. Nothing to keep when no move was made. */
export async function keepGame(g: Finished): Promise<string | null> {
  if (!g.sans.length) return null;
  const me = g.name?.trim() || "You";
  const [white, black] = g.side === "w" ? [me, "Stockfish"] : ["Stockfish", me];
  const structure = g.structure ?? structureOf(g.fens);
  const record: GameRecord = {
    id: g.id, createdAt: g.at, source: g.source, white, black, userColor: g.side, result: g.result, opponentRating: g.rating, blinks: g.blinks,
    pgn: exportPgn({
      headers: { Event: g.source === "played" ? "Game" : "Played out", Site: "Chess Core", Date: pgnDate(g.at), White: white, Black: black, [g.side === "w" ? "BlackElo" : "WhiteElo"]: g.rating },
      startFen: g.startFen, moves: g.sans, result: g.result,
    }),
    ...(g.startFen !== START_FEN ? { startFen: g.startFen } : {}),
    ...(structure ? { structure } : {}),
  };
  await saveGame(record);
  return g.id;
}

export const newGameId = () => `game-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
