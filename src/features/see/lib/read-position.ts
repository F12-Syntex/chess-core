import { DEFAULT_POSITION, validateFen } from "chess.js";
import type { Uci } from "@/core/types";
import { importPgn } from "@/platform/pgn";

export interface Opened { fen: string; moves: Uci[]; name?: string }

const REST = ["w", "-", "-", "0", "1"];

/** Reads a FEN, even one that stops early, or the first game of a PGN. */
export function readPosition(text: string): Opened | { error: string } {
  const t = text.trim();
  if (!t) return { error: "There is nothing to read yet." };
  const parts = t.replace(/^\[FEN\s+"|"\]$/g, "").split(/\s+/);
  if ((parts[0].match(/\//g) ?? []).length === 7) {
    const fen = [...parts.slice(0, 6), ...REST.slice(Math.min(parts.length, 6) - 1)].join(" ");
    const v = validateFen(fen);
    if (v.ok) return { fen, moves: [] };
    return { error: `That looks like a FEN, but it cannot be used. ${(v.error ?? "").replace(/^Invalid FEN: /, "").replace(/^./, (c) => c.toUpperCase())}.` };
  }
  const { games, errors } = importPgn(t);
  const game = games.find((g) => g.moves.length || g.startFen);
  // Plain text also reads as a game whose first move fails, so only trust that message when it looks like a game.
  if (!game) return { error: (/^\s*(\[|1\s*\.)/.test(t) && errors[0]?.message) || "That is neither a FEN nor a PGN." };
  const { White, Black } = game.headers;
  return { fen: game.startFen ?? DEFAULT_POSITION, moves: game.moves.map((m) => m.uci), name: White && Black && White !== "?" ? `${White} against ${Black}` : undefined };
}
