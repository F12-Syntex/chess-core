import { Chess } from "chess.js";
import type { Color, PieceSymbol, Square, Uci } from "@/core/types";
import type { SoundName } from "@/platform/sound";
import { readPieces, toIdx, type PlacedPiece } from "@/ui/board";

export const turnOf = (fen: string): Color => (fen.split(" ")[1] === "b" ? "b" : "w");
export const flip = (c: Color): Color => (c === "w" ? "b" : "w");
export const sideName = (c: Color) => (c === "w" ? "White" : "Black");
export const from = (uci: Uci) => uci.slice(0, 2) as Square;
export const to = (uci: Uci) => uci.slice(2, 4) as Square;

export interface Played { fen: string; uci: Uci; san: string; sound: SoundName; mate: boolean }

/** Plays one move. Null when it is not legal. */
export function playUci(fen: string, uci: Uci): Played | null {
  try {
    const c = new Chess(fen);
    const m = c.move({ from: from(uci), to: to(uci), promotion: uci[4] });
    return { fen: c.fen(), uci: m.lan, san: m.san, mate: c.isCheckmate(), sound: c.isCheck() ? "check" : m.captured ? "capture" : "move" };
  } catch {
    return null;
  }
}

export const sanOf = (fen: string, uci: Uci) => playUci(fen, uci)?.san ?? uci;

/** Position after the first `n` moves. */
export const after = (fen: string, line: Uci[], n = line.length) => line.slice(0, n).reduce((f, u) => playUci(f, u)?.fen ?? f, fen);

export function sansOf(fen: string, line: Uci[]): string[] {
  let at = fen;
  return line.flatMap((u) => { const p = playUci(at, u); if (!p) return []; at = p.fen; return [p.san]; });
}

/** "14. Nf3 Nc6 15. d4", starting from the right move number. */
export function numbered(fen: string, sans: string[]): { text: string; san: string }[] {
  let n = Number(fen.split(" ")[5]) || 1;
  let white = turnOf(fen) === "w";
  return sans.map((san, i) => {
    const text = white ? `${n}. ${san}` : i === 0 ? `${n}… ${san}` : san;
    if (!white) n++;
    white = !white;
    return { text, san };
  });
}

/** The same position with some pieces added. Returns only the placement part of a FEN. */
export function withPieces(fen: string, extra: { square: Square; type: PieceSymbol; color: Color }[]): string {
  const cells = new Array<string | null>(64).fill(null);
  for (const p of [...readPieces(fen), ...extra] as PlacedPiece[]) cells[toIdx(p.square)] = p.color === "w" ? p.type.toUpperCase() : p.type;
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = "", gap = 0;
    for (const c of cells.slice(r * 8, r * 8 + 8)) {
      if (!c) { gap++; continue; }
      row += (gap || "") + c;
      gap = 0;
    }
    rows.push(row + (gap || ""));
  }
  return rows.join("/");
}
