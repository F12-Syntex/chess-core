/**
 * The pictures behind the motifs. A shape says "this move creates the geometry".
 * It does not say that the move works: `detect.ts` checks that against the line,
 * and the foils in the pack are shapes that fail.
 */
import {
  type Pos,
  VALUE,
  attackers,
  attacks,
  attacksFrom,
  between,
  captureValue,
  colorOf,
  exchange,
  fileOf,
  idx,
  inCheck,
  isMate,
  kingOf,
  legalTakers,
  movesFrom,
  other,
  passTurn,
  play,
  rayPieces,
  rowOf,
  sliderDirs,
  sqName,
  squaresOf,
  step,
  typeOf,
  valueAt,
} from "./board";
import type { Color } from "../types";

export type RoleMap = Record<string, number[]>;

/** Would `by` win something on s, counting a king as the biggest prize? */
export const isPrize = (pos: Pos, s: number, by: Color): boolean =>
  pos.b[s] !== "" && colorOf(pos.b[s]) !== by && (typeOf(pos.b[s]) === "k" || exchange(pos, s, by) > 0);

const without = (pos: Pos, s: number): Pos => {
  const b = pos.b.slice();
  b[s] = "";
  return { ...pos, b };
};

export interface Pin {
  attacker: number;
  pinned: number;
  behind: number;
  absolute: boolean;
}

/** Every piece of the opponent of `me` that is stuck in front of something bigger. */
export function pinsBy(pos: Pos, me: Color, only?: number): Pin[] {
  const out: Pin[] = [];
  for (const s of only === undefined ? squaresOf(pos, me) : [only]) {
    for (const d of sliderDirs(pos.b[s])) {
      const [p1, p2] = rayPieces(pos, s, d, 2);
      if (p2 === undefined || colorOf(pos.b[p1]) === me || colorOf(pos.b[p2]) === me) continue;
      const v1 = valueAt(pos, p1);
      const v2 = valueAt(pos, p2);
      if (typeOf(pos.b[p1]) === "k" || v2 <= v1) continue;
      const absolute = typeOf(pos.b[p2]) === "k";
      if (!absolute && exchange(without(pos, p1), p2, me) <= 0) continue;
      out.push({ attacker: s, pinned: p1, behind: p2, absolute });
    }
  }
  return out;
}

export function hangingShape(before: Pos, uci: string): RoleMap | null {
  const to = idx(uci.slice(2, 4));
  if (valueAt(before, to) < 3) return null;
  return { attacker: [idx(uci)], target: [to] };
}

export function forkShape(before: Pos, uci: string): RoleMap | null {
  const me = before.turn;
  const from = idx(uci);
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  const v = valueAt(after, to);
  const targets = attacksFrom(after, to).filter((t) => {
    const p = after.b[t];
    if (!p || colorOf(p) === me || typeOf(p) === "p") return false;
    return typeOf(p) === "k" || valueAt(after, t) > v || legalTakers(after, t, other(me)).length === 0;
  });
  if (targets.length < 2) return null;
  const old = attacksFrom(before, from);
  if (targets.every((t) => old.includes(t))) return null;
  return { attacker: [to], target: targets.sort((a, b) => valueAt(after, b) - valueAt(after, a)) };
}

/** The moved piece makes a pin. */
export function pinShape(before: Pos, uci: string): RoleMap | null {
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  const pin = pinsBy(after, before.turn, to)
    .filter((p) => valueAt(after, p.pinned) >= 3)
    .sort((a, b) => valueAt(after, b.pinned) - valueAt(after, a.pinned))[0];
  return pin ? { attacker: [to], pinned: [pin.pinned], behind: [pin.behind] } : null;
}

/** The pin is already there and this move uses it: hit the stuck piece again, or step where it cannot take. */
export function usePinShape(before: Pos, uci: string): RoleMap | null {
  const me = before.turn;
  const from = idx(uci);
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  const old = pinsBy(before, me);
  const pins = pinsBy(after, me).filter(
    (p) => p.attacker !== to && old.some((o) => o.attacker === p.attacker && o.pinned === p.pinned && o.behind === p.behind),
  );
  for (const p of pins) {
    const roles = { attacker: [p.attacker], pinned: [p.pinned], behind: [p.behind] };
    if (
      valueAt(after, p.pinned) >= 3 &&
      attacks(after, to, p.pinned) &&
      !attacks(before, from, p.pinned) &&
      exchange(before, p.pinned, me) <= 0 &&
      exchange(after, p.pinned, me) > 0
    )
      return roles;
    if (
      p.absolute &&
      attacks(after, p.pinned, to) &&
      legalTakers(after, to, other(me)).length === 0 &&
      (valueAt(before, to) >= 3 || inCheck(after) || valueAt(after, to) >= 5)
    )
      return roles;
  }
  return null;
}

export function skewerShape(before: Pos, uci: string): RoleMap | null {
  const me = before.turn;
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  let best: RoleMap | null = null;
  let score = 0;
  for (const d of sliderDirs(after.b[to])) {
    const [p1, p2] = rayPieces(after, to, d, 2);
    if (p2 === undefined || colorOf(after.b[p1]) === me || colorOf(after.b[p2]) === me) continue;
    const v1 = valueAt(after, p1);
    const v2 = valueAt(after, p2);
    if (v2 < 3 || v1 < v2 || v1 < 5 || !isPrize(after, p1, me)) continue;
    if (exchange(without(after, p1), p2, me) <= 0) continue;
    if (v2 > score) {
      score = v2;
      best = { attacker: [to], front: [p1], behind: [p2] };
    }
  }
  return best;
}

export function discoveredShape(before: Pos, uci: string): RoleMap | null {
  const me = before.turn;
  const from = idx(uci);
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  if (typeOf(before.b[from]) === "k" && Math.abs(fileOf(to) - fileOf(from)) === 2) return null;
  let best: RoleMap | null = null;
  let score = 0;
  for (const s of squaresOf(after, me)) {
    if (s === to) continue;
    for (const d of sliderDirs(after.b[s])) {
      if (rayPieces(before, s, d, 1)[0] !== from) continue;
      const [x] = rayPieces(after, s, d, 1);
      if (x === undefined || x === to || colorOf(after.b[x]) === me || valueAt(after, x) < 3) continue;
      const king = typeOf(after.b[x]) === "k";
      if (!king && (!isPrize(after, x, me) || exchange(before, x, me) > 0)) continue;
      if (king && attacks(after, to, x)) return null; // double check is its own idea
      if (valueAt(after, x) > score) {
        score = valueAt(after, x);
        best = { mover: [to], slider: [s], target: [x] };
      }
    }
  }
  return best;
}

export function doubleCheckShape(before: Pos, uci: string): RoleMap | null {
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  const king = kingOf(after, after.turn);
  const checkers = attackers(after, king, before.turn);
  if (checkers.length < 2 || !checkers.includes(to)) return null;
  return { mover: [to], slider: checkers.filter((s) => s !== to), king: [king] };
}

/** The guard on `to` is captured. Which prize did it hold that we already attack? */
export function removeDefenderShape(before: Pos, uci: string): RoleMap[] {
  const me = before.turn;
  const from = idx(uci);
  const to = idx(uci.slice(2, 4));
  if (!before.b[to]) return [];
  const out: RoleMap[] = [];
  for (const t of attacksFrom(before, to)) {
    const p = before.b[t];
    if (!p || colorOf(p) === me || typeOf(p) === "k" || valueAt(before, t) < 3) continue;
    if (exchange(before, t, me) > 0) continue;
    const takers = attackers(before, t, me).filter((s) => s !== from);
    if (takers.length) out.push({ defender: [to], attacker: [takers[0]], target: [t] });
  }
  return out;
}

/** Squares the piece on s could go to, when every one of them loses it. Null when it has a way out. */
export function noExit(pos: Pos, s: number, by: Color): number[] | null {
  const foe = colorOf(pos.b[s]) as Color;
  const p = passTurn(pos, foe);
  const v = valueAt(p, s);
  const exits: number[] = [];
  for (const m of movesFrom(p, s)) {
    const t = idx(m.slice(2, 4));
    const got = valueAt(p, t);
    if (exchange(play(p, m), t, by) - got <= 0) return null;
    // A piece that sells itself for nearly its own value is not trapped.
    if (got >= v - 1) return null;
    exits.push(t);
  }
  return exits;
}

export function trappedShape(before: Pos, uci: string): RoleMap | null {
  const me = before.turn;
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  if (inCheck(after)) return null;
  let best: RoleMap | null = null;
  let score = 0;
  for (const s of squaresOf(after, other(me))) {
    const v = valueAt(after, s);
    if (v < 3 || v > 9 || v <= score) continue;
    if (!isPrize(after, s, me) || exchange(before, s, me) > 0) continue;
    // Stuck because of a pin is a different picture.
    if (pinsBy(after, me).some((p) => p.pinned === s && p.absolute)) continue;
    const exits = noExit(after, s, me);
    if (!exits) continue;
    const hitters = attackers(after, s, me);
    score = v;
    best = { attacker: hitters.includes(to) ? [to] : [to, ...hitters.slice(0, 1)], target: [s], exit: exits };
  }
  return best;
}

/** A rook or queen checks along the last rank and the king is boxed in by its own men. */
export function backRankShape(before: Pos, uci: string): RoleMap | null {
  const to = idx(uci.slice(2, 4));
  const after = play(before, uci);
  const foe = after.turn;
  const king = kingOf(after, foe);
  const home = foe === "w" ? 7 : 0;
  if (rowOf(king) !== home || rowOf(to) !== home || !"rq".includes(typeOf(after.b[to]))) return null;
  if (between(to, king)?.some((s) => after.b[s]) || !attacks(after, to, king)) return null;
  const front = foe === "w" ? -8 : 8;
  const blocker = [front - 1, front, front + 1]
    .map((d) => step(king, d))
    .filter((s) => s >= 0 && colorOf(after.b[s]) === foe);
  if (blocker.length < 1) return null;
  return { attacker: [to], king: [king], blocker };
}

export const isBackRankMate = (before: Pos, uci: string): boolean => isMate(play(before, uci));

/** A capture on `waiting` is there to be made, and the move does something sharper first. */
export function intermezzoShape(before: Pos, uci: string, waiting: number): RoleMap | null {
  const me = before.turn;
  const to = idx(uci.slice(2, 4));
  if (to === waiting || exchange(before, waiting, me) <= 0) return null;
  const after = play(before, uci);
  const foeKing = kingOf(after, other(me));
  let hit: number | undefined;
  if (inCheck(after)) hit = foeKing;
  else
    hit = attacksFrom(after, to)
      .filter((t) => t !== waiting && isPrize(after, t, me) && valueAt(after, t) >= 3 && exchange(before, t, me) <= 0)
      .sort((a, b) => valueAt(after, b) - valueAt(after, a))[0];
  if (hit === undefined) return null;
  if (exchange(after, waiting, me) <= 0 && !inCheck(after)) return null;
  return { mover: [to], target: [hit], waiting: [waiting] };
}

/** We go to a square that our line piece supports through one of their pieces. */
export function xrayShapes(before: Pos, uci: string): RoleMap[] {
  const me = before.turn;
  const from = idx(uci);
  const to = idx(uci.slice(2, 4));
  const out: RoleMap[] = [];
  for (const s of squaresOf(before, me)) {
    if (s === from) continue;
    for (const d of sliderDirs(before.b[s])) {
      const line = between(s, to);
      if (!line || Math.sign(rowOf(to) - rowOf(s)) * 8 + Math.sign(fileOf(to) - fileOf(s)) !== d) continue;
      const block = line.filter((t) => before.b[t] && t !== from);
      if (block.length !== 1 || colorOf(before.b[block[0]]) === me) continue;
      if (!attacks(play(before, uci), block[0], to)) continue;
      out.push({ slider: [s], through: [block[0]], target: [to] });
    }
  }
  return out;
}

export function promotionShape(before: Pos, uci: string): RoleMap | null {
  if (!uci[4]) return null;
  const to = idx(uci.slice(2, 4));
  const helper = legalTakers({ ...play(before, uci), b: swapColor(play(before, uci).b, to) }, to, before.turn);
  return { pawn: [idx(uci)], goal: [to], helper };
}

/** Pretend the piece on s belongs to the other side, to ask who guards it. */
export function swapColor(b: string[], s: number): string[] {
  const c = b.slice();
  c[s] = c[s] < "a" ? c[s].toLowerCase() : c[s].toUpperCase();
  return c;
}

/** Friendly pieces that guard s (the piece on s included as the thing guarded). */
export const guardsOf = (pos: Pos, s: number): number[] => {
  const c = colorOf(pos.b[s]);
  if (!c) return [];
  return legalTakers({ ...pos, b: swapColor(pos.b, s) }, s, c);
};

export { VALUE, captureValue, sqName };
