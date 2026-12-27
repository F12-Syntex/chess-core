/** Picks moves that look like something a person would play. One ply deep, no engine. */
import { Chess, type Move } from "chess.js";
import { VALUE, applyUci, parseFen, relRank, sqToIdx } from "../vision/board";
import { lossOn } from "../vision/facts";
import type { Rng } from "./util";

export function rankMoves(chess: Chess, rng: Rng, last?: string): Move[] {
  const board = parseFen(chess.fen());
  const me = chess.turn();
  const scored = chess.moves({ verbose: true }).map((m) => {
    const after = applyUci(board, m.lan);
    let worst = 0;
    for (let s = 0; s < 64; s++) {
      const p = after.cells[s];
      if (p?.color === me) worst = Math.max(worst, lossOn(after, s, false));
    }
    const from = sqToIdx(m.from);
    const to = sqToIdx(m.to);
    let score = (m.captured ? VALUE[m.captured] + 0.4 : 0) + (m.promotion ? VALUE[m.promotion] - 1 : 0) - worst;
    if (m.san.includes("+")) score += 0.5;
    if (m.san.includes("#")) score -= 100;
    if (m.san.startsWith("O-O")) score += 1;
    else if (m.piece === "k") score -= 0.6;
    if ((m.piece === "n" || m.piece === "b") && relRank(from, me) === 1) score += 0.7;
    if (m.piece === "p" && (to & 7) > 1 && (to & 7) < 6) score += 0.3;
    if (relRank(to, me) < relRank(from, me)) score -= 0.4;
    if (last && m.from === last) score -= 0.3;
    return { m, score: score + rng() * 0.8 };
  });
  return scored.sort((a, b) => b.score - a.score).map((x) => x.m);
}
