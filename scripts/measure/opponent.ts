/**
 * Plays the opponent against itself and prints how strong and how human each level is.
 * Run: node scripts/measure/run.mjs <ratingA> <ratingB> <games> [aims for A, comma separated] [seed]
 */
import { Chess } from "chess.js";
import { classifyMotif } from "../../src/core/motifs/detect";
import { winPct } from "../../src/core/review/maths";
import type { MotifId } from "../../src/core/types";
import { nodeEngine } from "../../src/platform/testing/node-engine";

const [ra, rb, games, aimList] = [Number(process.argv[2]), Number(process.argv[3]), Number(process.argv[4]), process.argv[5]];
const aims = (aimList?.split(",").filter(Boolean) ?? []) as MotifId[];
let seed = ra * 7 + rb * 13 + (aims.length ? 1 : 0) + 1009 * Number(process.argv[6] ?? 0);
Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const WATCHED: MotifId[] = ["hanging", "fork", "pin"];
const A = { rating: ra, engine: nodeEngine(), aims, moves: 0, loss: 0, blunders: 0, mateMissed: 0, mateSeen: 0, chances: 0, points: 0 };
const B = { rating: rb, engine: nodeEngine(), aims: [] as MotifId[], moves: 0, loss: 0, blunders: 0, mateMissed: 0, mateSeen: 0, chances: 0, points: 0 };
const judge = nodeEngine();
let plies = 0;
for (let g = 0; g < games; g++) {
  const game = new Chess();
  const [white, black] = g % 2 ? [B, A] : [A, B];
  let before = await judge.analyse(game.fen(), { depth: 10 });
  while (!game.isGameOver() && game.history().length < 200) {
    const side = game.turn() === "w" ? white : black;
    const sign = game.turn() === "w" ? 1 : -1;
    const fen = game.fen();
    const uci = await side.engine.play(fen, side.rating, undefined, side.aims);
    game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    plies++;
    if (before.lines[0]?.mate === sign) { side.mateSeen++; if (!game.isCheckmate()) side.mateMissed++; }
    if (game.isGameOver()) break;
    const now = await judge.analyse(game.fen(), { depth: 10 });
    const [p, q] = [before.lines[0], now.lines[0]];
    side.moves++;
    const cp = (l: typeof p) => Math.max(-1000, Math.min(1000, l.mate !== undefined ? Math.sign(l.mate) * 1000 : l.cp ?? 0)) * sign;
    side.loss += Math.max(0, cp(p) - cp(q));
    const win = (l: typeof p) => (sign > 0 ? winPct(l.cp, l.mate) : 100 - winPct(l.cp, l.mate));
    if (win(p) - win(q) >= 15) {
      side.blunders++;
      const motif = classifyMotif(game.fen(), q.pv.slice(0, 5), { fenBefore: fen, uci });
      if (motif && WATCHED.includes(motif)) side.chances++;
    }
    before = now;
  }
  const r = game.isCheckmate() ? (game.turn() === "w" ? black : white) : null;
  if (r) r.points++; else { A.points += 0.5; B.points += 0.5; }
}
const line = (s: typeof A) => `${s.rating}${s.aims.length ? "*" : ""} score ${(100 * s.points / games).toFixed(0)}% loss ${(s.loss / s.moves).toFixed(0)}cp blunders/40 ${(40 * s.blunders / s.moves).toFixed(2)} chances/40 ${(40 * s.chances / s.moves).toFixed(2)} mate1 missed ${s.mateMissed}/${s.mateSeen}`;
console.log(`${line(A)}  |  ${line(B)}  |  ${games} games, ${(plies / games).toFixed(0)} plies`);
process.exit(0);
