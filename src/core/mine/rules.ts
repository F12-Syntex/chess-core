/**
 * What makes a position good enough to show. The pack build and the mine both use this file,
 * so a position from the learner's own game passes the same tests as a bundled one.
 */
import type { EngineClient, Exercise, Foil, MotifId, MotifPack, QuietPosition, Rung, Square, Uci } from "../types";
import {
  type Pos,
  attackers,
  balance,
  captureValue,
  colorOf,
  idx,
  inCheck,
  isMate,
  legalMoves,
  other,
  parseFen,
  passTurn,
  play,

} from "../motifs/board";
import { annotate } from "../motifs/detect";
import { classifyStructure } from "../structures/classify";
import { compare, featuresOf, phaseOf } from "./features";
import { type Temptation, explain } from "./foil-reasons";
import { type Look, look, lookAfter } from "./look";

export type Setup = { fenBefore: string; uci: Uci };
export const RATING = { min: 900, max: 1900 };

/* ---------------------------- exercises ---------------------------- */

export const MAX_LINE = 7;
export const MAX_KEY_PLY = 4;

/** Our own detector has to find the idea, early enough to be the point of the line. */
export function confirm(fen: string, line: Uci[], motif: MotifId, setup?: Setup): { keyPly: number; roles: Record<string, Square[]> } | null {
  if (line.length % 2 !== 1 || line.length > MAX_LINE) return null;
  const hit = annotate(fen, line, motif, setup);
  if (!hit || hit.keyPly > MAX_KEY_PLY) return null;
  // Keep the two neighbours apart: one line should not be sold as both.
  const twin = motif === "attraction" ? "deflection" : motif === "deflection" ? "attraction" : null;
  if (twin && annotate(fen, line, twin, setup)?.keyPly === hit.keyPly) return null;
  return hit;
}

export type Ladder = { anchors: [Exercise, Exercise]; cuts: number[] };
type Found = Pick<Exercise, "id" | "motif" | "fen" | "line" | "keyPly" | "roles" | "setup" | "rating">;

/** The ladder of a finished pack. A new position goes on the rung whose neighbours it is closest to. */
export function ladderOf({ anchors, exercises }: Pick<MotifPack, "anchors" | "exercises">): Ladder {
  const far = (rung: number) => exercises.filter((e) => e.rung === rung).map((e) => e.distance);
  const cuts = [1, 2, 3, 4].map((r) => Math.round(((Math.max(...far(r - 1)) + Math.min(...far(r))) / 2) * 1000) / 1000);
  return { anchors, cuts };
}

/** Null when the position fits no rung: on the first one the idea has to come at once. */
export function rungOf(motif: MotifId, distance: number, keyPly: number, cuts: number[]): Rung | null {
  const rung = cuts.filter((x) => distance >= x).length as Rung;
  return rung === 0 && keyPly > 0 && motif !== "back-rank" ? null : rung;
}

/** Gives a confirmed line its place on the ladder. */
export function place(e: Found, { anchors, cuts }: Ladder): Exercise | null {
  const { distance, changed } = compare(e.motif, featuresOf(e), featuresOf(anchors[0]), featuresOf(anchors[1]));
  const rung = rungOf(e.motif, distance, e.keyPly, cuts);
  return rung === null ? null : build(e, distance, changed, rung);
}

export function build(e: Found, distance: number, changed: string[], rung: Rung): Exercise {
  const structure = classifyStructure(e.fen);
  return {
    id: e.id,
    motif: e.motif,
    fen: e.fen,
    line: e.line,
    ...(e.setup ? { setup: e.setup } : {}),
    rating: e.rating,
    rung,
    distance,
    changed,
    phase: phaseOf(parseFen(e.fen)),
    keyPly: e.keyPly,
    roles: e.roles,
    ...(structure ? { structure } : {}),
  };
}

/* --------------------------- near copies --------------------------- */

export const NEAR_COPY = 0.6;

export const placed = (fen: string): string[] =>
  parseFen(fen)
    .b.map((p, i) => (p ? `${p}${i}` : ""))
    .filter(Boolean);

/** Share of pieces standing on the same squares. */
export function overlap(a: Set<string>, b: string[]): number {
  return b.filter((x) => a.has(x)).length / Math.max(a.size, b.length);
}

/* ------------------------------ foils ------------------------------ */

export const FOIL = { quick: 11, sure: 17, after: 16, gap: 180, ceiling: 40 };

export interface FoilTest extends Pick<Foil, "refutation" | "better" | "why"> {
  kind: string;
  /** How convincing the trap is. Higher is better. */
  score: number;
}

/** Plays the tempting move and lets the engine refute it. Null when it works after all, or when we cannot say why it fails. */
export async function testFoil(
  engine: EngineClient,
  motif: MotifId,
  fen: string,
  t: Temptation,
  opts: { solution?: Uci; best?: Look; signal?: AbortSignal } = {},
): Promise<FoilTest | null> {
  const { signal } = opts;
  const pos = parseFen(fen);
  const sub = play(pos, t.uci);
  if (!legalMoves(sub).length) return null;
  const quick = await lookAfter(engine, pos, t.uci, FOIL.quick, signal);
  if (!quick || quick.cp > FOIL.ceiling || !explain(motif, pos, t, quick.pv.slice(1), (quick.mate ?? 0) < 0)) return null;
  const best = opts.best ?? (await look(engine, fen, FOIL.sure, 1, signal))[0];
  const bad = await lookAfter(engine, pos, t.uci, FOIL.after, signal);
  if (!best || !bad || bad.cp > FOIL.ceiling || best.cp - bad.cp < FOIL.gap || best.pv[0] === t.uci) return null;
  const line = bad.pv.slice(1);
  const mated = (bad.mate ?? 0) < 0;
  const reason = explain(motif, pos, t, line, mated);
  if (!reason) return null;
  // Show enough moves to see the damage, and stop after the opponent's move.
  let n = reason.plies;
  const start = balance(pos, pos.turn);
  while (n < 5 && line.length >= n + 2 && reason.kind !== "mate" && balance(line.slice(0, n).reduce(play, sub), pos.turn) >= start) n += 2;
  if (reason.kind === "mate") n = line.length;
  // The better move: the puzzle's own solution when the engine agrees.
  let better = best.pv[0];
  if (opts.solution && better !== opts.solution) {
    const own = await lookAfter(engine, pos, opts.solution, FOIL.after, signal);
    if (own && best.cp - own.cp <= 40) better = opts.solution;
  }
  return {
    refutation: line.slice(0, n),
    better,
    why: reason.why,
    kind: reason.kind,
    score: reason.score + (Object.keys(t.roles).length ? 0 : -1) + (bad.cp > -500 ? 0.5 : 0),
  };
}

/* ------------------------------ quiet ------------------------------ */

export const QUIET = { quick: 8, sure: 14, lines: 5, level: 120, near: 30, least: 4 };

/** No check, no winning capture, no promotion and no mate in one, for either side. */
export function calm(pos: Pos): boolean {
  if (inCheck(pos)) return false;
  for (const side of [pos.turn, other(pos.turn)]) {
    const p = passTurn(pos, side);
    for (const m of legalMoves(p)) {
      if (p.b[idx(m.slice(2, 4))] && captureValue(p, m) > 0) return false;
      if (m[4] || isMate(play(p, m))) return false;
    }
  }
  return true;
}

/** Several moves are about equally good, the game is level, and no line wins or loses material. */
export async function testQuiet(engine: EngineClient, fen: string, signal?: AbortSignal): Promise<QuietPosition["good"] | null> {
  const pos = parseFen(fen);
  if (!calm(pos)) return null;
  // A shallow look throws out most positions cheaply.
  const first = await look(engine, fen, QUIET.quick, 4, signal);
  if (first.length < 4 || first[0].cp - first[3].cp > 45 || Math.abs(first[0].cp) > QUIET.level + 30) return null;
  const lines = await look(engine, fen, QUIET.sure, QUIET.lines, signal);
  if (lines.length < QUIET.least || Math.abs(lines[0].cp) >= QUIET.level || lines.some((l) => l.mate !== undefined)) return null;
  const good = lines.map((l) => ({ uci: l.pv[0], loss: lines[0].cp - l.cp })).filter((g) => g.loss <= QUIET.near);
  if (good.length < QUIET.least) return null;
  const start = balance(pos, pos.turn);
  for (const l of lines.slice(0, good.length)) {
    let p = pos;
    for (const [i, m] of l.pv.slice(0, 10).entries()) {
      p = play(p, m);
      const to = idx(m.slice(2, 4));
      const settled = !attackers(p, to, p.turn).length || !pos.b[to];
      if (settled && i % 2 === 1 && Math.abs(balance(p, pos.turn) - start) >= 2) return null;
    }
    if (Math.abs(balance(p, pos.turn) - start) >= 2) return null;
  }
  // A quiet position does not have a capture as its best move either.
  if (colorOf(pos.b[idx(good[0].uci.slice(2, 4))])) return null;
  return good;
}

