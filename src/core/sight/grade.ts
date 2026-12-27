import type { Color, PieceSymbol, SightGrade, SightItem, Square } from "../types";

export type SightResponse =
  | { kind: "squares"; squares: Square[] }
  | { kind: "choice"; choice: number }
  | { kind: "rebuild"; pieces: { square: Square; type: PieceSymbol; color: Color }[] };

/** Share of right taps among everything that was right or tapped. Passing needs three quarters. */
export function gradeSight(item: SightItem, response: SightResponse): SightGrade {
  const { answer } = item;
  if (answer.kind !== response.kind) throw new Error(`Expected a ${answer.kind} response`);
  if (answer.kind === "choice" && response.kind === "choice") {
    const passed = response.choice === answer.correct;
    return { score: passed ? 1 : 0, hits: [], missed: [], wrong: [], passed };
  }
  const key = (p: { square: Square; type: PieceSymbol; color: Color }) => `${p.square}${p.color}${p.type}`;
  let hits: Square[] = [];
  let missed: Square[] = [];
  let wrong: Square[] = [];
  if (answer.kind === "squares" && response.kind === "squares") {
    const given = new Set(response.squares);
    hits = answer.squares.filter((s) => given.has(s));
    missed = answer.squares.filter((s) => !given.has(s));
    wrong = [...given].filter((s) => !answer.squares.includes(s));
  } else if (answer.kind === "rebuild" && response.kind === "rebuild") {
    const given = new Map(response.pieces.map((p) => [p.square, key(p)]));
    hits = answer.pieces.filter((p) => given.get(p.square) === key(p)).map((p) => p.square);
    missed = answer.pieces.filter((p) => given.get(p.square) !== key(p)).map((p) => p.square);
    // A wrong piece on a right square is one mistake, not two.
    wrong = [...given.keys()].filter((s) => !answer.pieces.some((p) => p.square === s));
  }
  const all = hits.length + missed.length + wrong.length;
  const score = all === 0 ? 1 : hits.length / all;
  return { score, hits, missed, wrong, passed: score >= 0.75 };
}
