/**
 * How the opponent chooses a move. Pure: scores in, move out, with an injected random source.
 *
 * Stockfish's own strength limiter stops at about 1320 and mixes perfect moves with absurd ones.
 * People go wrong differently: they judge a position from a shorter look ahead, and now and then
 * do not notice what the last move threatened. One search gives a score for every move at every
 * depth, so a weaker player here simply reads an earlier depth, with some misjudgement on top.
 * Recaptures and loose pieces show up at depth 1, so every level finds most of them.
 */
import { Chess, type Move } from "chess.js";
import type { Uci } from "@/core/types";
import { bookMoves, positionKey } from "./openings";

export const MIN_RATING = 600;
export const MAX_RATING = 2600;
export const MATE_SCORE = 10_000;

export interface Candidate {
  uci: Uci;
  /** Centipawns for the side to move after searching to depth i + 1. Mates are near MATE_SCORE. */
  byDepth: (number | undefined)[];
  features: MoveFeatures;
  /** Allows a tactic the other side is practising. */
  chance?: boolean;
}

export interface MoveFeatures {
  capture: boolean;
  recapture: boolean;
  check: boolean;
  castle: boolean;
  /** King, rook or wing pawn moves while most pieces are still at home. */
  awkward: boolean;
  /** Goes back to a position we already left a few moves ago. */
  repeats: boolean;
}

export interface Level {
  rating: number;
  /** How many plies ahead the player judges reliably. */
  sight: number;
  /** Standard deviation of misjudgement, centipawns. */
  noise: number;
  /** Chance of not looking at the opponent's reply at all on this move. */
  blind: number;
  /** Material the player notices losing at once. Bigger drops are never played. */
  guard: number;
  /** Chance of missing a mate in one. */
  missMate: number;
  /** Pull towards forcing and natural moves, centipawns. */
  instinct: number;
}

/** How much likelier a slip is when it gives the other side something to find, in standard deviations. */
export const CHANCE_PULL = 1.4;
/** Those slips cost strength, so the rest is played this much better. Measured with scripts/measure. */
export const chanceRating = (rating: number): number =>
  rating + Math.max(0, Math.min(240, 240 - (rating - 800) * 0.3, (2000 - rating) * 0.2));

/** Hand-set anchors, straight lines in between. */
const LEVELS: Level[] = [
  { rating: 600, sight: 1.6, noise: 185, blind: 0.42, guard: 480, missMate: 0.3, instinct: 65 },
  { rating: 1000, sight: 2.2, noise: 128, blind: 0.25, guard: 390, missMate: 0.12, instinct: 48 },
  { rating: 1400, sight: 3.2, noise: 86, blind: 0.13, guard: 310, missMate: 0.04, instinct: 32 },
  { rating: 1800, sight: 5, noise: 52, blind: 0.055, guard: 220, missMate: 0.01, instinct: 18 },
  { rating: 2200, sight: 8.5, noise: 24, blind: 0.015, guard: 130, missMate: 0, instinct: 7 },
  { rating: 2600, sight: 13, noise: 6, blind: 0, guard: 80, missMate: 0, instinct: 0 },
];

export function levelFor(rating: number): Level {
  const r = Math.max(MIN_RATING, Math.min(MAX_RATING, Number.isFinite(rating) ? rating : 1200));
  const hi = LEVELS.findIndex((l) => l.rating >= r);
  const b = LEVELS[hi];
  const a = LEVELS[Math.max(0, hi - 1)];
  const t = a === b ? 0 : (r - a.rating) / (b.rating - a.rating);
  const mix = (k: keyof Level) => a[k] + (b[k] - a[k]) * t;
  return {
    rating: r,
    sight: mix("sight"),
    noise: mix("noise"),
    blind: mix("blind"),
    guard: mix("guard"),
    missMate: mix("missMate"),
    instinct: mix("instinct"),
  };
}

/** Moves that really cost something, by the deepest look, and that this player could still make after a first look. */
export function slips(candidates: Candidate[], rating: number): Candidate[] {
  const best = (depth: number) => Math.max(...candidates.map((c) => at(c, depth)));
  const [glance, truth] = [best(2), best(Infinity)];
  const { guard } = levelFor(rating);
  return candidates.filter((c) => truth - at(c, Infinity) >= 120 && glance - at(c, 2) <= guard);
}

/** Search needed to feed this level. */
export function searchFor(rating: number): { depth: number; multipv: number } {
  const { sight, rating: r } = levelFor(rating);
  return {
    depth: Math.max(4, Math.ceil(sight) + 1),
    // Weak players consider everything. Strong ones only weigh sensible moves.
    multipv: r < 1600 ? 60 : r < 2000 ? 16 : 8,
  };
}

export function scoreToNumber(line: { cp?: number; mate?: number }): number {
  if (line.mate !== undefined) {
    return line.mate > 0 ? MATE_SCORE - line.mate : -MATE_SCORE - line.mate;
  }
  return line.cp ?? 0;
}

/** Score at `depth`, or the nearest depth we have. */
function at(c: Candidate, depth: number): number {
  const d = Math.max(1, Math.min(Math.round(depth), c.byDepth.length));
  for (let i = d - 1; i >= 0; i--) if (c.byDepth[i] !== undefined) return c.byDepth[i]!;
  for (let i = d; i < c.byDepth.length; i++) if (c.byDepth[i] !== undefined) return c.byDepth[i]!;
  return 0;
}

/** Mate in one is certain at any depth, but the first plies can miss it. */
function hasScore(c: Candidate, score: number): boolean {
  return c.byDepth.includes(score);
}

function gaussian(rng: () => number): number {
  const u = Math.max(rng(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

function pickBy<T>(items: T[], value: (t: T) => number): T {
  let best = items[0];
  let top = -Infinity;
  for (const item of items) {
    const v = value(item);
    if (v > top) {
      top = v;
      best = item;
    }
  }
  return best;
}

export function chooseMove(
  candidates: Candidate[],
  rating: number,
  rng: () => number = Math.random,
): Uci {
  if (candidates.length === 0) throw new Error("No legal moves");
  if (candidates.length === 1) return candidates[0].uci;
  const level = levelFor(rating);
  const deepest = Math.max(...candidates.map((c) => c.byDepth.length));

  let pool = candidates;
  const mates = pool.filter((c) => hasScore(c, MATE_SCORE - 1));
  if (mates.length > 0) {
    if (rng() >= level.missMate) return mates[Math.floor(rng() * mates.length)].uci;
    const rest = pool.filter((c) => !mates.includes(c));
    if (rest.length > 0) pool = rest;
  }

  const blind = rng() < level.blind;
  const sight = blind ? 1 : Math.max(2, Math.min(deepest, level.sight + (rng() * 2 - 1)));

  // Nobody gives a queen away for nothing. Two plies are enough to see that.
  // Walking into a mate happens to improvers, but only when they did not look.
  const plain = (c: Candidate) => {
    if (!hasScore(c, 1 - MATE_SCORE)) return at(c, 2);
    return blind && level.rating < 1300 ? at(c, 1) : 1 - MATE_SCORE;
  };
  const bestPlain = Math.max(...pool.map(plain));
  const guard = blind ? level.guard * 1.25 : level.guard;
  const sane = pool.filter((c) => bestPlain - plain(c) <= guard);
  if (sane.length > 0) pool = sane;

  const bestSeen = Math.max(...pool.map((c) => at(c, sight)));
  // Far ahead, precision matters less. Far behind, people dig in.
  const mood =
    bestSeen > 0 ? 1 + Math.min(1, bestSeen / 900) : 1 - Math.min(0.4, -bestSeen / 1500);
  const sigma = level.noise * mood;

  // A piece that is simply there for the taking stands out from the board. It is
  // noticed as a whole, not weighed against twenty quiet moves.
  const quiet = Math.max(-MATE_SCORE, ...pool.filter((c) => !c.features.capture).map(plain));
  const noticed = rng() >= level.blind * 0.5;
  const gift = (c: Candidate) => noticed && c.features.capture && plain(c) - quiet >= 200;

  return pickBy(pool, (c) => {
    const f = c.features;
    if (gift(c)) return at(c, sight) + gaussian(rng) * sigma * 0.4 + 2 * sigma;
    let pull = 0;
    if (f.recapture) pull += 1.5;
    else if (f.capture) pull += 0.6;
    if (f.check) pull += 0.5;
    if (f.castle) pull += 1;
    if (f.awkward) pull -= 1.2;
    let value = at(c, sight) + gaussian(rng) * sigma + pull * level.instinct;
    if (c.chance) value += CHANCE_PULL * level.noise;
    if (f.repeats && bestSeen > 80) value -= 60 + level.noise;
    return value;
  }).uci;
}

/** Book move, or null when out of book or when this player leaves it early. */
export function chooseBookMove(
  fen: string,
  rating: number,
  rng: () => number = Math.random,
): Uci | null {
  const moves = bookMoves(fen);
  if (moves.length === 0) return null;
  const ply = (Number(fen.split(" ")[5] ?? 1) - 1) * 2 + (fen.split(" ")[1] === "b" ? 1 : 0);
  // At 600 the known part ends after two or three moves. At 2000 it lasts the whole line.
  const know = Math.max(0, Math.min(1, (rating - 400) / 1600));
  const leave = ply < 2 ? 0 : (1 - know) * 0.35;
  if (rng() < leave) return null;
  const total = moves.reduce((sum, m) => sum + m.weight, 0);
  let roll = rng() * total;
  for (const m of moves) {
    roll -= m.weight;
    if (roll < 0) return m.uci;
  }
  return moves[moves.length - 1].uci;
}

const HOME: Record<string, string> = {
  a1: "r", b1: "n", c1: "b", d1: "q", f1: "b", g1: "n", h1: "r",
  a8: "r", b8: "n", c8: "b", d8: "q", f8: "b", g8: "n", h8: "r",
};

export interface FeatureContext {
  /** Square where the opponent just captured, if known. */
  capturedOn?: string;
  /** Position keys we left recently. */
  recent?: ReadonlySet<string>;
}

export function moveFeatures(fen: string, ctx: FeatureContext = {}): Map<Uci, MoveFeatures> {
  const chess = new Chess(fen);
  let undeveloped = 0;
  for (const [square, type] of Object.entries(HOME)) {
    if (chess.get(square as Move["from"])?.type === type) undeveloped++;
  }
  const inCheck = chess.inCheck();
  const out = new Map<Uci, MoveFeatures>();
  for (const m of chess.moves({ verbose: true })) {
    const castle = m.isKingsideCastle() || m.isQueensideCastle();
    const wingPawn = m.piece === "p" && "ah".includes(m.from[0]);
    out.set(m.lan, {
      capture: m.captured !== undefined,
      recapture: m.captured !== undefined && m.to === ctx.capturedOn,
      check: /[+#]$/.test(m.san),
      castle,
      awkward:
        !inCheck &&
        !castle &&
        !m.captured &&
        undeveloped >= 8 &&
        (m.piece === "k" || m.piece === "r" || wingPawn),
      repeats: ctx.recent?.has(positionKey(m.after)) ?? false,
    });
  }
  return out;
}
