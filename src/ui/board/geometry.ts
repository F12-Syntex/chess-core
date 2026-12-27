import type { Color, PieceSymbol, Square } from "@/core/types";

export const FILES = "abcdefgh";

export function toIdx(sq: Square): number {
  return (8 - Number(sq[1])) * 8 + FILES.indexOf(sq[0]);
}
export function toSq(i: number): Square {
  return (FILES[i % 8] + String(8 - Math.floor(i / 8))) as Square;
}
/** Column and row on screen, 0..7, for the given orientation. */
export function toXY(sq: Square, orientation: Color): { x: number; y: number } {
  const i = toIdx(sq);
  const x = i % 8;
  const y = Math.floor(i / 8);
  return orientation === "w" ? { x, y } : { x: 7 - x, y: 7 - y };
}
export function fromXY(x: number, y: number, orientation: Color): Square {
  return orientation === "w" ? toSq(y * 8 + x) : toSq((7 - y) * 8 + (7 - x));
}

export interface PlacedPiece {
  type: PieceSymbol;
  color: Color;
  square: Square;
}

/** Reads the placement field only, so partial positions (no kings) work. */
export function readPieces(fen: string): PlacedPiece[] {
  const out: PlacedPiece[] = [];
  let i = 0;
  for (const c of fen.split(" ")[0]) {
    if (c === "/") continue;
    if (c >= "1" && c <= "8") { i += Number(c); continue; }
    const lower = c.toLowerCase();
    out.push({ type: lower as PieceSymbol, color: c === lower ? "b" : "w", square: toSq(i) });
    i++;
  }
  return out;
}

const NAMES: Record<PieceSymbol, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
export function pieceName(type: PieceSymbol): string {
  return NAMES[type];
}
