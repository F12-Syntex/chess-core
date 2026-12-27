import { MOTIF_BY_ID } from "@/core/motifs/content";
import type { Exercise, MotifId, MotifRole, Square } from "@/core/types";
import { readPieces, toIdx } from "@/ui/board";

export type Side = 0 | 1;
export interface Pair { role: string; at: [Square, Square] }

/** Roles that exist in both positions, in the order they are asked. */
export const sharedRoles = (motif: MotifId, pair: [Exercise, Exercise]): MotifRole[] =>
  MOTIF_BY_ID[motif].roles.filter((r) => pair.every((e) => e.roles[r.id]?.length));

/** One or two pieces are matched one by one. A crowd, such as three pawns, counts as one part: match one and the rest join. */
export function needed(role: string, pair: [Exercise, Exercise]): number {
  const [a, b] = pair.map((e) => e.roles[role].length);
  return Math.max(a, b) > 2 ? 1 : Math.min(a, b);
}

/** Pairs worked out for the learner: like with like first, then in order. */
export function autoPairs(role: string, pair: [Exercise, Exercise], fens: [string, string], have: Pair[]): Pair[] {
  const kind = (side: Side, s: Square) => readPieces(fens[side]).find((p) => p.square === s)?.type ?? "";
  const mine = have.filter((p) => p.role === role);
  const left = pair[0].roles[role].filter((s) => !mine.some((p) => p.at[0] === s));
  const right = pair[1].roles[role].filter((s) => !mine.some((p) => p.at[1] === s));
  const out: Pair[] = [];
  const row = (s: Square) => Math.floor(toIdx(s) / 8);
  for (let i = mine.length; i < needed(role, pair) && left.length && right.length; i++) {
    let best = { a: 0, b: 0, d: Infinity };
    left.forEach((a, x) => right.forEach((b, y) => {
      const d = (kind(0, a) === kind(1, b) ? 0 : 10) + Math.abs(row(a) - row(b)) + x * 0.1 + y * 0.1;
      if (d < best.d) best = { a: x, b: y, d };
    }));
    out.push({ role, at: [left.splice(best.a, 1)[0], right.splice(best.b, 1)[0]] });
  }
  return out;
}

/** Parts that stand on one row would share a line. Each gets its own height at the edge of its square, fixed from the start so nothing shifts later. */
export function lifts(roles: MotifRole[], pair: [Exercise, Exercise]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const side of [0, 1] as const) {
    const all = roles.flatMap((r) => pair[side].roles[r.id].map((square) => ({ key: `${side}${r.id}${square}`, row: square[1] })));
    for (const one of all) {
      const row = all.filter((o) => o.row === one.row);
      out[one.key] = (row.indexOf(one) - (row.length - 1) / 2) * Math.min(24, 60 / row.length);
    }
  }
  return out;
}
