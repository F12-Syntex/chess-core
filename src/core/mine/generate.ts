/**
 * The mine: turns a reviewed game into exercises, foils and quiet positions.
 * Anything arguable is dropped. A wrong exercise costs more than a missing one.
 */
import type { EngineClient, Exercise, Foil, MotifId, QuietPosition, ReviewedMove, Uci } from "../types";
import { legalMoves, parseFen, play, toFen } from "../motifs/board";
import { classifyMotif } from "../motifs/detect";
import { MOTIFS } from "../motifs/content";
import { classifyStructure } from "../structures/classify";
import { takenOn, temptations } from "./foil-reasons";
import { look, winChance } from "./look";
import { type Ladder, MAX_LINE, NEAR_COPY, RATING, type Setup, calm, confirm, overlap, place, placed, testFoil, testQuiet } from "./rules";

export const MINE = {
  depth: 16,
  /** The first move is what the learner is judged on, so it is looked at harder. */
  first: 18,
  /** Winning chance the best move has to reach, and its lead over the second best, in percent. */
  win: 68,
  lead: 22,
  /** A trap has to be at least this convincing. */
  trap: 2,
};

export interface Mined {
  exercises: Exercise[];
  foils: Foil[];
  quiet: QuietPosition[];
}

type Spot = { fen: string; setup?: Setup };

/**
 * Plays the best moves for as long as each one is the only good one, and stops where the idea has paid off.
 * Null when a second move is about as good, or when no idea we can name wins anything.
 */
export async function winningLine(engine: EngineClient, { fen, setup }: Spot, signal?: AbortSignal): Promise<{ motif: MotifId; line: Uci[]; keyPly: number; roles: Exercise["roles"] } | null> {
  const line: Uci[] = [];
  let pos = parseFen(fen);
  while (line.length < MAX_LINE) {
    if (legalMoves(pos).length > 1) {
      const [best, second] = await look(engine, toFen(pos), line.length ? MINE.depth : MINE.first, 2, signal);
      if (!best || !second || winChance(best.cp) < MINE.win || winChance(best.cp) - winChance(second.cp) < MINE.lead) return null;
      line.push(best.pv[0]);
    } else if (line.length) line.push(legalMoves(pos)[0]);
    // A position with a single legal move asks nothing.
    else return null;
    pos = play(pos, line.at(-1)!);
    const motif = classifyMotif(fen, line, setup);
    const hit = motif && confirm(fen, line, motif, setup);
    if (motif && hit) return { motif, line, ...hit };
    if (!legalMoves(pos).length) return null;
    const [reply] = await look(engine, toFen(pos), MINE.depth, 1, signal);
    if (!reply) return null;
    line.push(reply.pv[0]);
    pos = play(pos, reply.pv[0]);
    if (!legalMoves(pos).length) return null;
  }
  return null;
}

/** Nobody has rated these. Longer lines, later ideas and stranger positions are harder. */
const guessRating = (length: number, keyPly: number, distance: number): number =>
  Math.round(Math.max(RATING.min, Math.min(RATING.max, 1000 + 80 * (length - 1) + 60 * keyPly + 350 * distance)));

export interface MineOptions {
  /** Anchors and cut points of the bundled pack, which decide the rung. */
  ladder: (motif: MotifId) => Promise<Ladder | null>;
  signal?: AbortSignal;
}

/** Everything worth keeping from one game. The same game always gives the same ids. */
export async function mineGame(engine: EngineClient, gameId: string, moves: ReviewedMove[], { ladder, signal }: MineOptions): Promise<Mined> {
  const out: Mined = { exercises: [], foils: [], quiet: [] };
  const boards: Set<string>[] = [];
  const fresh = (fen: string) => {
    const squares = placed(fen);
    if (boards.some((b) => overlap(b, squares) > NEAR_COPY)) return false;
    boards.push(new Set(squares));
    return true;
  };
  for (const [i, m] of moves.entries()) {
    const before = moves[i - 1];
    const setup = before && { fenBefore: before.fenBefore, uci: before.uci };
    const spot: Spot = { fen: m.fenBefore, setup };
    const id = `${gameId}-${m.ply}`;

    // The review already knows a line. Only where that wins something is it worth looking harder.
    if (m.bestLine.length && [1, 3, 5, 7].some((n) => n <= m.bestLine.length && classifyMotif(spot.fen, m.bestLine.slice(0, n), setup))) {
      const won = await winningLine(engine, spot, signal);
      const steps = won && (await ladder(won.motif));
      const e = won && steps && place({ ...won, ...spot, id: `m-${id}`, rating: RATING.min }, steps);
      if (e?.changed.length && fresh(e.fen)) out.exercises.push({ ...e, rating: guessRating(e.line.length, e.keyPly, e.distance) });
    }

    // The best traps are the ones somebody really fell into.
    if (m.verdict === "mistake" || m.verdict === "blunder") {
      const pos = parseFen(spot.fen);
      for (const { id: motif } of MOTIFS) {
        const t = temptations(motif, pos, takenOn(setup)).find((x) => x.uci === m.uci);
        const r = t && (await testFoil(engine, motif, spot.fen, t, { signal }));
        if (!r || r.score < MINE.trap) continue;
        out.foils.push({ id: `mf-${id}`, motif, fen: spot.fen, tempting: m.uci, refutation: r.refutation, better: r.better, why: r.why, rating: 1400 });
        break;
      }
    }
  }

  // One quiet position is plenty, from the middle of the game, where nothing was happening.
  const still = moves.filter((m, i) => i >= 16 && i < moves.length - 6 && Math.abs(m.winBefore - 50) < 10 && calm(parseFen(m.fenBefore)));
  for (const m of still.filter((_, i) => i % Math.ceil(still.length / 3) === 0)) {
    const good = await testQuiet(engine, m.fenBefore, signal);
    if (!good) continue;
    const structure = classifyStructure(m.fenBefore);
    out.quiet.push({ id: `mq-${gameId}-${m.ply}`, fen: m.fenBefore, good, ...(structure ? { structure } : {}) });
    break;
  }
  return out;
}
