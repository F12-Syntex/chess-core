import { Chess } from "chess.js";
import type { Color, LensId, Moment, MotifId, ReviewedMove, Uci } from "../types";
import { applyUci, flip, idxToSq, isAttacked, kingSquare, parseFen, sqToIdx, type Board } from "../vision/board";
import { captures, kingZone, looseness, outposts, sliderLines } from "../vision/facts";
import { prizeOf } from "./explain";
import { readLine, type LineFacts } from "./line";
import { THRESHOLDS } from "./maths";

export type Classify = (fen: string, line: Uci[], setup?: { fenBefore: string; uci: Uci }) => MotifId | null;

/** The idea that wins something first. A tactic at the far end of a long line is not why the move was good. */
function nameIdea(classify: Classify, fen: string, line: Uci[], setup?: { fenBefore: string; uci: Uci }): MotifId | null {
  for (const n of [1, 3, 5]) {
    const motif = n <= line.length ? classify(fen, line.slice(0, n), setup) : null;
    if (motif) return motif;
  }
  return null;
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
    const led = missed ? moves[i - 1] : m;
    const motif = nameIdea(classify, fen, line, led && { fenBefore: led.fenBefore, uci: led.uci });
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
  const prize = prizeOf(fen, facts, missed ? "their" : "your");
  if (missed) {
    if (mate) return `You had a forced mate starting with ${san}.`;
    if (prize) return `You could have won ${prize}, starting with ${san}.`;
    if (facts.promotes) return `You could have made a new queen, starting with ${san}.`;
    return `${san} would have kept your advantage, and ${m.san} let it go.`;
  }
  if (mate) return `After ${m.san}, they have a forced mate starting with ${san}.`;
  if (prize) return `After ${m.san}, they can win ${prize}, starting with ${san}.`;
  if (facts.promotes) return `After ${m.san}, they can make a new queen, starting with ${san}.`;
  return `After ${m.san}, ${san} gives them the better position.`;
}
