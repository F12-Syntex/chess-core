import { Chess } from "chess.js";
import type { Color, LensId, Moment, MotifId, ReviewedMove, Uci } from "../types";
import { PIECE_NAME, VALUE, applyUci, fileOf, flip, idxToSq, isAttacked, kingSquare, parseFen, sqToIdx, type Board } from "../vision/board";
import { captures, kingZone, looseness, lossOn, outposts, sliderLines } from "../vision/facts";
import { THRESHOLDS } from "./maths";

export type Classify = (fen: string, line: Uci[]) => MotifId | null;

interface LineFacts {
  /** Pawn units the side that starts the line ends up winning. */
  net: number;
  /** Where the most valuable captured piece stood at the start, or -1. */
  target: number;
  promotes: boolean;
  mates: boolean;
}

/** Follows an engine line and counts what it wins. */
export function readLine(fen: string, line: Uci[]): LineFacts {
  let board = parseFen(fen);
  const me = board.turn;
  let origin = board.cells.map((_, i) => i);
  const facts: LineFacts = { net: 0, target: -1, promotes: false, mates: false };
  let top = 0;
  const steps = line.slice(0, 9);
  steps.forEach((uci, i) => {
    const from = sqToIdx(uci.slice(0, 2));
    const to = sqToIdx(uci.slice(2, 4));
    const p = board.cells[from];
    if (!p) return;
    const ep = p.type === "p" && !board.cells[to] && fileOf(from) !== fileOf(to);
    const victimSq = ep ? to + (p.color === "w" ? 8 : -8) : to;
    const victim = board.cells[victimSq];
    const sign = p.color === me ? 1 : -1;
    if (victim) {
      facts.net += sign * VALUE[victim.type];
      if (sign > 0 && VALUE[victim.type] > top) {
        top = VALUE[victim.type];
        facts.target = origin[victimSq];
      }
    }
    if (uci[4]) {
      facts.net += sign * (VALUE[uci[4] as "q"] - 1);
      if (sign > 0) facts.promotes = true;
    }
    board = applyUci(board, uci);
    const next = origin.slice();
    next[to] = origin[from];
    origin = next;
    // The line may stop in the middle of an exchange, so settle that square before counting.
    if (i === steps.length - 1 && victim && sign > 0) facts.net -= lossOn(board, to);
  });
  try {
    const chess = new Chess(fen);
    for (const uci of line) chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    facts.mates = chess.isCheckmate() && chess.turn() !== me;
  } catch {
    facts.mates = false;
  }
  return facts;
}

/** The lens that would have shown this chance on the board as it stood, checked against what the lens really draws. */
export function lensFor(fen: string, line: Uci[], facts: LineFacts = readLine(fen, line), mate = facts.mates): LensId {
  const board = parseFen(fen);
  const me = board.turn;
  if (mate) return "king";
  if (facts.target >= 0 && facts.net > 0) {
    if (looseness(board).some((l) => l.sq === facts.target)) return "loose";
    const touches = (b: Board) =>
      sliderLines(b).some((l) => l.kind !== "hit" && b.cells[l.from]!.color === me && (l.first === facts.target || l.behind === facts.target));
    if (touches(board) || (line[0] && touches(applyUci(board, line[0])))) return "lines";
    if (line[0] && captures(board, me).some((c) => idxToSq(c.from) + idxToSq(c.to) === line[0].slice(0, 4))) return "tension";
  }
  if (facts.promotes) return "skeleton";
  if (!line[0]) return "control";
  const after = applyUci(board, line[0]);
  const to = sqToIdx(line[0].slice(2, 4));
  if (outposts(board, me).some((o) => o.sq === to)) return "holes";
  const k = kingSquare(after, flip(me));
  if ((k >= 0 && isAttacked(after.cells, k, me)) || kingZone(board, flip(me)).attackers.length >= 3) return "king";
  if (after.cells[to]?.type === "p") return "skeleton";
  return "control";
}

const sanOf = (fen: string, uci?: Uci): string | null => {
  if (!uci) return null;
  try {
    return new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;
  } catch {
    return null;
  }
};

/** The few turning points worth training on, in game order. Bigger swings and nameable ideas come first. */
export function findMoments(moves: ReviewedMove[], userColor: Color, classify: Classify, max = 5): Moment[] {
  const pov = (win: number) => (userColor === "w" ? win : 100 - win);
  const found = moves.flatMap((m, i) => {
    const swing = pov(m.winBefore) - pov(m.winAfter);
    if (m.color !== userColor || m.verdict === "best" || swing < THRESHOLDS.mistake) return [];
    const had = readLine(m.fenBefore, m.bestLine);
    const gave = readLine(m.fenAfter, m.punish);
    const hadMate = had.mates || pov(m.winBefore) === 100;
    const gaveMate = gave.mates || pov(m.winAfter) === 0;
    // Did the chance come from the opponent's last move, or did the user hand one over?
    const gift = i > 0 ? pov(m.winBefore) - pov(moves[i - 1].winBefore) : 0;
    let missed: boolean;
    if (gaveMate !== hadMate) missed = hadMate;
    else if ((had.net > 0) !== (gave.net > 0)) missed = had.net > 0;
    else missed = gift >= THRESHOLDS.mistake || (pov(m.winBefore) >= 65 && pov(m.winAfter) >= 45);
    const fen = missed ? m.fenBefore : m.fenAfter;
    const line = missed ? m.bestLine : m.punish;
    const facts = missed ? had : gave;
    const mate = missed ? hadMate : gaveMate;
    const motif = line.length ? classify(fen, line) : null;
    const moment: Moment = {
      ply: m.ply, kind: missed ? "missed" : "allowed", motif, lens: lensFor(fen, line, facts, mate), swing: Math.round(swing * 10) / 10,
      text: say(missed, m, sanOf(fen, line[0]), fen, facts, mate),
    };
    return [{ moment, weight: swing + (motif ? 10 : 0) + (facts.net > 0 || mate ? 5 : 0) }];
  });
  return found.sort((a, b) => b.weight - a.weight).slice(0, max).map((f) => f.moment).sort((a, b) => a.ply - b.ply);
}

function say(missed: boolean, m: ReviewedMove, san: string | null, fen: string, facts: LineFacts, mate: boolean): string {
  if (!san) return missed ? "There was a stronger move here." : `${m.san} gave away part of your position.`;
  const piece = facts.target >= 0 && facts.net > 0 ? parseFen(fen).cells[facts.target] : null;
  const what = piece ? `the ${PIECE_NAME[piece.type]} on ${idxToSq(facts.target)}` : "";
  if (missed) {
    if (mate) return `You had a forced mate starting with ${san}.`;
    if (piece) return `You could have won ${what}, starting with ${san}.`;
    if (facts.promotes) return `You could have made a new queen, starting with ${san}.`;
    return `${san} would have kept your advantage, and ${m.san} let it go.`;
  }
  if (mate) return `After ${m.san}, they have a forced mate starting with ${san}.`;
  if (piece) return `After ${m.san}, they can win your ${what.slice(4)}, starting with ${san}.`;
  if (facts.promotes) return `After ${m.san}, they can make a new queen, starting with ${san}.`;
  return `After ${m.san}, ${san} gives them the better position.`;
}
