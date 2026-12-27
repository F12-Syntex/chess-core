import { Chess } from "chess.js";
import { pickUnseen } from "@/core/learn";
import type { Color, Line, Scene, Square, Structure, StructureQuestion } from "@/core/types";
import { isEngine } from "./words";

/** New positions first, and no idea asked twice in a row while others are left. */
export function pickQuestions(all: StructureQuestion[], seen: string[], count: number): StructureQuestion[] {
  const out: StructureQuestion[] = [];
  const idea = (q: StructureQuestion) => `${q.side}${q.squares.join()}${q.prompt}`;
  // When everything has been asked, the ones asked longest ago come back.
  const old = [...all].sort((a, b) => seen.lastIndexOf(a.id) - seen.lastIndexOf(b.id));
  while (out.length < Math.min(count, all.length)) {
    const left = all.filter((q) => !out.includes(q));
    const other = left.filter((q) => !out.some((o) => idea(o) === idea(q)));
    const next = pickUnseen(other, seen, 0, Math.random) ?? pickUnseen(left, seen, 0, Math.random) ?? old.find((q) => !out.includes(q));
    if (!next) break;
    out.push(next);
  }
  return out;
}

/** People before engines, since their names and games mean something. */
export const pickGames = (s: Structure, count: number) =>
  [...s.games].sort((a, b) => Number(isEngine(a.white) || isEngine(a.black)) - Number(isEngine(b.white) || isEngine(b.black))).slice(0, count);

const WORD = { pawn: "p", knight: "n", bishop: "b", rook: "r", queen: "q" } as const;

/** The answer drawn on the board: the square, and the piece that goes there when it can go at once. */
export function answerScene(q: StructureQuestion): Scene {
  const lines: Line[] = [];
  const word = (Object.keys(WORD) as (keyof typeof WORD)[]).find((w) => new RegExp(`\\b${w}\\b|-${w}\\b`).test(q.prompt.toLowerCase()));
  try {
    const f = q.fen.split(" ");
    const chess = new Chess([f[0], q.side, f[2] ?? "-", "-", "0", "1"].join(" "));
    for (const to of q.squares) {
      const fits = chess.moves({ verbose: true }).filter((m) => m.to === to && (!word || m.piece === WORD[word]));
      const file = /\b([a-h])-pawn/.exec(q.prompt.toLowerCase())?.[1];
      const m = fits.find((x) => !file || x.from[0] === file);
      if (m) lines.push({ from: m.from as Square, to, tone: "mine", kind: "arrow" });
    }
  } catch { /* The square alone says enough. */ }
  return { marks: q.squares.map((square) => ({ square, tone: "key", kind: "fill" })), lines };
}

export function squaresOfPieces(fen: string): Square[] {
  const out: Square[] = [];
  fen.split(" ")[0].split("/").forEach((row, r) => {
    let f = 0;
    for (const c of row) {
      if (c >= "1" && c <= "8") { f += +c; continue; }
      if (c.toLowerCase() !== "p") out.push(`${"abcdefgh"[f]}${8 - r}` as Square);
      f++;
    }
  });
  return out;
}

