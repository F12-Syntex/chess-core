/**
 * Names the pawn structure of a position.
 * Every rule is written once, from the point of view of the side that has White's pawns in the
 * skeleton. Positions with colours reversed are mirrored first, and the side is reported.
 */
import type { Color, Square, StructureId } from "../types";

interface Pawns {
  /** Ranks of the pawns on each file a..h, for the side that plays "White" in the skeleton. */
  w: number[][];
  b: number[][];
}

function pawnsOf(fen: string, flip: boolean): Pawns {
  const w: number[][] = Array.from({ length: 8 }, () => []);
  const b: number[][] = Array.from({ length: 8 }, () => []);
  fen
    .split(" ")[0]
    .split("/")
    .forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (ch >= "1" && ch <= "8") {
          f += Number(ch);
          continue;
        }
        const rank = 8 - r;
        if (ch === "P") (flip ? b : w)[f].push(flip ? 9 - rank : rank);
        if (ch === "p") (flip ? w : b)[f].push(flip ? 9 - rank : rank);
        f++;
      }
    });
  return { w, b };
}

const file = (sq: string) => sq.charCodeAt(0) - 97;

function test(p: Pawns): Record<StructureId, () => boolean> {
  const W = (...list: string[]) => list.every((s) => p.w[file(s)].includes(+s[1]));
  const B = (...list: string[]) => list.every((s) => p.b[file(s)].includes(+s[1]));
  const anyW = (...list: string[]) => list.some((s) => W(s));
  const anyB = (...list: string[]) => list.some((s) => B(s));
  const noW = (files: string) => [...files].every((f) => !p.w[file(f)].length);
  const noB = (files: string) => [...files].every((f) => !p.b[file(f)].length);
  return {
    stonewall: () => W("d4") && B("d5", "e6", "f5") && !W("e5") && !noW("e"),
    "french-chain": () => W("d4", "e5") && B("d5", "e6"),
    "kings-indian": () => W("d5", "e4") && B("d6", "e5") && !B("c5") && !noW("c"),
    benoni: () => W("d5") && noW("c") && B("c5", "d6") && noB("e"),
    carlsbad: () => W("d4") && noW("c") && anyW("e2", "e3") && B("d5") && noB("e") && anyB("c6", "c7") && !noW("b"),
    iqp: () => W("d4") && noW("ce") && noB("d") && anyB("e6", "e7", "c6", "c7"),
    "hanging-pawns": () => W("c4", "d4") && noW("be") && noB("cd") && anyB("e6", "e7"),
    maroczy: () => W("c4", "e4") && noW("d") && anyB("d6", "d7") && noB("c") && !B("e5"),
    scheveningen: () => W("e4") && noW("d") && !W("c4") && B("d6", "e6") && noB("c"),
    "caro-slav": () =>
      W("d4") &&
      B("c6", "e6") &&
      noB("d") &&
      ((noW("e") && anyW("c2", "c3", "c4")) || (noW("c") && anyW("e2", "e3", "e4"))),
    "symmetric-e5": () => W("e4") && B("e5") && anyW("d2", "d3") && anyB("d6", "d7"),
    "open-centre": () => noW("de") && noB("de"),
  };
}

export interface StructureHit {
  id: StructureId;
  /** The colour that has White's pawns in the skeleton. "b" means the picture is upside down. */
  side: Color;
}

const SYMMETRIC: StructureId[] = ["symmetric-e5", "open-centre"];

export function structureHit(fen: string): StructureHit | null {
  const normal = pawnsOf(fen, false);
  const total = [...normal.w, ...normal.b].reduce((n, l) => n + l.length, 0);
  if (total < 8) return null;
  const a = test(normal);
  const z = test(pawnsOf(fen, true));
  for (const id of Object.keys(a) as StructureId[]) {
    if (a[id]()) return { id, side: "w" };
    if (!SYMMETRIC.includes(id) && z[id]()) return { id, side: "b" };
  }
  return null;
}

export const classifyStructure = (fen: string): StructureId | null => structureHit(fen)?.id ?? null;

/** Mirror a square top to bottom, to read a plan for the side with reversed colours. */
export const flipSquare = (s: Square): Square => (s[0] + (9 - Number(s[1]))) as Square;
