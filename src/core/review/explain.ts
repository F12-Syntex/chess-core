/** Says why a turning point happened: what is won, why it could be won, and what to check next time. */
import { Chess } from "chess.js";
import type { Color, Moment, ReviewedMove, Scene, Square, Uci } from "../types";
import { PIECE_NAME, VALUE, applyUci, attackers, attacksFrom, flip, idxToSq, isAttacked, kingSquare, legalAttackers, parseFen, sqToIdx, type Board } from "../vision/board";
import { between, defenders, lossOn } from "../vision/facts";
import { listOf } from "../vision/lenses";
import { readLine, type LineFacts } from "./line";

export type Habit = "count" | "guard" | "behind" | "threat" | "checks" | "captures" | "double" | "plan";

/** One thing to do at the board next time. */
export const HABITS: Record<Habit, string> = {
  count: "Before you put a piece on a square, count who can take it there.",
  guard: "Before you move a piece, ask what it is guarding.",
  behind: "Before you move a piece, look at what stands behind it.",
  threat: "After each of their moves, ask what it attacks.",
  checks: "Look at every check first, yours and theirs.",
  captures: "Before a quiet move, look at every capture you have.",
  double: "Look for one move that attacks two things.",
  plan: "When nothing is under attack, find your least useful piece and improve it.",
};

export interface Explanation {
  /** What the line wins, or null when it only improves the position. */
  prize: string | null;
  /** Why it could happen. Null when there is nothing certain to say. */
  why: string | null;
  habit: Habit;
  /** The user's winning chances before and after, 0 to 100. */
  chances: [number, number];
  /** Only the pieces the explanation talks about. */
  scene: Scene;
}

/** "your rook on a8 for a knight". Null when the line wins no material. */
export function prizeOf(fen: string, facts: LineFacts, owner: "your" | "their"): string | null {
  if (facts.net <= 0 || !facts.won.length) return null;
  const cells = parseFen(fen).cells;
  const things = facts.won.slice(0, 2).map((w) => (cells[w.sq] ? `${owner} ${PIECE_NAME[w.type]} on ${idxToSq(w.sq)}` : `a ${PIECE_NAME[w.type]}`));
  // A pawn on the side of something bigger only blurs the picture.
  const main = facts.won.length > 1 && VALUE[facts.won[1].type] < 3 ? things.slice(0, 1) : things;
  return listOf(main) + (facts.lost.length ? ` for ${listOf(facts.lost.slice(0, 2).map((t) => `a ${PIECE_NAME[t]}`))}` : "");
}

const sanOf = (fen: string, uci: Uci): string => {
  try { return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san; } catch { return uci; }
};
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);

export function explainMoment(m: ReviewedMove, kind: Moment["kind"]): Explanation {
  const missed = kind === "missed";
  const fen = missed ? m.fenBefore : m.fenAfter;
  const line = missed ? m.bestLine : m.punish;
  const pov = (w: number) => Math.round(m.color === "w" ? w : 100 - w);
  const out: Explanation = { prize: null, why: null, habit: "plan", chances: [pov(m.winBefore), pov(m.winAfter)], scene: { marks: [], lines: [] } };
  const first = line[0];
  if (!first) return out;

  const board = parseFen(fen);
  /** The side that wins something here, and the side that loses it. */
  const winner: Color = missed ? m.color : flip(m.color);
  const loser = flip(winner);
  const owner = missed ? "their" : "your";
  const their = missed ? "your" : "their";
  const facts = readLine(fen, line);
  const [from, to] = [sqToIdx(first.slice(0, 2)), sqToIdx(first.slice(2, 4))];
  out.scene.lines.push({ from: idxToSq(from), to: idxToSq(to), tone: missed ? "mine" : "theirs", kind: "arrow" });
  const ring = (sq: number, tone: "mine" | "theirs" | "key") => out.scene.marks.push({ square: idxToSq(sq), tone, kind: "ring" });
  const lost = missed ? "theirs" : "mine";

  if (facts.mates || pov(m.winBefore) === 100 && missed || pov(m.winAfter) === 0 && !missed) {
    const k = kingSquare(board, loser);
    if (k >= 0) ring(k, lost);
    out.why = `${cap(owner)} king had no safe way out.`;
    out.habit = "checks";
    return out;
  }
  if (facts.promotes) {
    out.why = `${cap(owner)} pieces could not stop ${their} pawn in time.`;
    return out;
  }
  out.prize = prizeOf(fen, facts, owner);
  if (!out.prize || facts.target < 0 || !board.cells[facts.target]) return out;

  const t = facts.target;
  const name = (sq: number, b: Board = board) => `${b.cells[sq]!.color === m.color ? "your" : "their"} ${PIECE_NAME[b.cells[sq]!.type]} on ${idxToSq(sq)}`;
  ring(t, lost);
  const san = sanOf(fen, first);

  if (to === t && lossOn(board, t) > 0) {
    const guards = defenders(board, t);
    const hitters = legalAttackers(board, t, winner);
    const state = !guards.length ? `Nothing defends ${name(t)}.`
      : VALUE[board.cells[from]!.type] < VALUE[board.cells[t]!.type] ? `${cap(name(t))} is worth more than ${name(from)}, so a defender does not help.`
      : `${cap(name(t))} is attacked ${times(hitters.length)} and defended ${times(guards.length)}.`;
    out.why = state;
    out.habit = missed ? "captures" : "threat";
    if (missed) return out;
    const old = parseFen(m.fenBefore);
    const [a, b] = [sqToIdx(m.uci.slice(0, 2)), sqToIdx(m.uci.slice(2, 4))];
    if (b === t) { out.habit = "count"; return out; }
    if (lossOn(old, t) > 0) { out.why = `${cap(name(t))} was already in danger, and ${m.san} did not deal with it. ${state}`; return out; }
    if (defenders(old, t).includes(a) && !guards.includes(b)) {
      out.why = `${cap(name(a, old))} was guarding ${name(t)}, and ${m.san} took that guard away.`;
      out.habit = "guard";
      out.scene.lines.push({ from: idxToSq(a), to: idxToSq(t), tone: "neutral", kind: "link" });
    } else if (hitters.some((h) => between(h, t).includes(a))) {
      const h = hitters.find((x) => between(x, t).includes(a))!;
      out.why = `${m.san} opened the line from ${name(h)} to ${name(t)}.`;
      out.habit = "behind";
    }
    return out;
  }

  // The first move does not take the prize yet. Say what it attacks.
  const next = applyUci(board, first);
  const k = kingSquare(next, loser);
  const check = k >= 0 && isAttacked(next.cells, k, winner);
  const hit = attacksFrom(next, to).filter((s) => next.cells[s]?.color === loser && next.cells[s]!.type !== "k"
    && (VALUE[next.cells[s]!.type] > VALUE[next.cells[to]!.type] || !attackers(next, s, loser).length) && VALUE[next.cells[s]!.type] >= 3);
  if (check && hit.includes(t)) {
    out.why = `${san} gives check and attacks ${name(t)} at the same time.`;
    out.habit = "checks";
    out.scene.lines.push({ from: idxToSq(to) as Square, to: idxToSq(t), tone: missed ? "mine" : "theirs", kind: "ray" });
  } else if (hit.length > 1 && hit.includes(t)) {
    out.why = `${san} attacks ${listOf(hit.slice(0, 3).map((s) => name(s, next)))} at the same time.`;
    out.habit = "double";
    for (const s of hit) out.scene.lines.push({ from: idxToSq(to), to: idxToSq(s), tone: missed ? "mine" : "theirs", kind: "ray" });
  } else if (check) {
    out.why = `${san} is check, and answering it costs ${missed ? "them" : "you"} ${name(t)}.`;
    out.habit = "checks";
  } else if (attacksFrom(next, to).includes(t)) {
    out.why = `${san} attacks ${name(t)}, and there is no good answer.`;
    out.habit = missed ? "double" : "threat";
  } else out.habit = missed ? "captures" : "threat";
  // They took the very piece that just moved, however the line got there.
  if (!missed && sqToIdx(m.uci.slice(2, 4)) === t) out.habit = "count";
  return out;
}
