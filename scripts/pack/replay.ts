/** Walks stored games and hands out positions. */
import type { Color, StructureId } from "../../src/core/types";
import { type Pos, parseFen, play } from "../../src/core/motifs/board";
import { type StructureHit, structureHit } from "../../src/core/structures/classify";
import { type Game, START } from "./2-games";

/** Placement field only, which is all the classifier needs. Much cheaper than a full FEN. */
export const placement = (p: Pos): string => {
  let out = "";
  for (let i = 0; i < 64; i++) out += (p.b[i] || "1") + (i % 8 === 7 && i < 63 ? "/" : "");
  return out;
};

export interface Ply {
  /** Position after this move. */
  pos: Pos;
  before: Pos;
  uci: string;
  san: string;
  /** Eval after this move, White's view. */
  cp: number | null;
  hit: StructureHit | null;
}

export function replay(g: Game): Ply[] {
  const uci = g.uci.split(" ");
  const san = g.san.split(" ");
  let pos = parseFen(START);
  let last = "";
  let hit: StructureHit | null = null;
  return uci.map((u, i) => {
    const before = pos;
    const pawnMove = before.b[(u.charCodeAt(0) - 97) + (8 - +u[1]) * 8].toLowerCase() === "p" || san[i].includes("x");
    pos = play(before, u);
    if (pawnMove || !last) {
      last = placement(pos);
      hit = structureHit(`${last} w - - 0 1`);
    }
    return { pos, before, uci: u, san: san[i], cp: g.cp[i], hit };
  });
}

export type { Color, StructureId };
