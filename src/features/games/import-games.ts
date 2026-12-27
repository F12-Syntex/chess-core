import type { Color, GameRecord } from "@/core/types";
import { importPgn, sideOf, toGameRecord, type ImportedGame } from "@/platform/pgn";
import { START_FEN, replay, structureOf } from "../play/chess";

export interface ReadPgn {
  games: ImportedGame[];
  errors: string[];
  /** Names found in the file, the most frequent first. */
  names: { name: string; count: number }[];
}

export function readPgn(text: string): ReadPgn {
  const { games, errors } = importPgn(text);
  const count = new Map<string, number>();
  for (const g of games)
    for (const n of new Set([g.headers.White, g.headers.Black])) if (n && n !== "?") count.set(n, (count.get(n) ?? 0) + 1);
  return {
    games,
    errors: !games.length && errors.length === 1 && /^Move 1\. /.test(errors[0].message) ? ["That does not read as a PGN."] : errors.map((e) => (games.length + errors.length > 1 ? `Game ${e.game}: ${lower(e.message)}` : e.message)),
    names: [...count].map(([name, n]) => ({ name, count: n })).sort((a, b) => b.count - a.count),
  };
}
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** Games where this name does not say which side was the user's. */
export const unsettled = (games: ImportedGame[], name: string) => games.filter((g) => !sideOf(g, name));

export function toRecords(games: ImportedGame[], name: string, rest: Color | null): GameRecord[] {
  return games.flatMap((g) => {
    const side = sideOf(g, name) ?? rest;
    if (!side) return [];
    const record = toGameRecord(g, side);
    const structure = structureOf(replay(g.startFen ?? START_FEN, g.moves.map((m) => m.uci)).fens);
    return [{ ...record, ...(structure ? { structure } : {}) }];
  });
}
