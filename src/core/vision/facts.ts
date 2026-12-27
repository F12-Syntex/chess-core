/**
 * Every definition a lens draws and a drill grades lives here, once.
 */
import type { Color } from "chess.js";
import {
  KING_TO, PAWN_TO, RAYS, VALUE, at, applyUci, attackers, attacksFrom, fileOf, flip, isAttacked, isSlider,
  keepsKingSafe, kingSquare, parseFen, pins, rankOf, relRank, see, slideDirs, sqToIdx, winnable, xrayAttackers,
  type Board, type Cells, type Piece,
} from "./board";

/* ------------------------------------------------------------- defence */

/** Friends that could really recapture on `sq`. A piece pinned to its king does not count. */
export function defenders(board: Board, sq: number, pinList = pins(board, board.cells[sq]!.color)): number[] {
  const color = board.cells[sq]!.color;
  return attackers(board, sq, color).filter((d) => {
    const pin = pinList.find((p) => p.pinned === d);
    return !pin || pin.ray.includes(sq);
  });
}

const inCheck = (c: Cells, color: Color) => {
  const k = kingSquare(c, color);
  return k >= 0 && isAttacked(c, k, flip(color));
};

/**
 * What the owner of `sq` would lose there if the other side could capture now.
 * If the owner is in check, that check is answered first, so it must not hide a defender.
 */
export function lossOn(board: Board, sq: number, ownerInCheck?: boolean): number {
  const p = board.cells[sq];
  if (!p || p.type === "k") return 0;
  const loss = winnable(board.cells, sq, flip(p.color));
  if (loss <= 0 || !(ownerInCheck ?? inCheck(board.cells, p.color))) return loss;
  const calm = board.cells.slice();
  calm[kingSquare(calm, p.color)] = null;
  return Math.min(loss, winnable(calm, sq, flip(p.color)));
}

export interface Loose {
  sq: number;
  piece: Piece;
  /** Pawn units the owner loses if the other side captures. 0 when it is only undefended. */
  loss: number;
}

/**
 * Loose: a piece nothing defends, or anything that can be won on its square.
 * Kings never count. Pawns count only when they can be won.
 */
export function looseness(board: Board): Loose[] {
  const out: Loose[] = [];
  const pinned = { w: pins(board, "w"), b: pins(board, "b") };
  const checked = { w: inCheck(board.cells, "w"), b: inCheck(board.cells, "b") };
  for (let sq = 0; sq < 64; sq++) {
    const piece = board.cells[sq];
    if (!piece || piece.type === "k") continue;
    const loss = lossOn(board, sq, checked[piece.color]);
    if (loss > 0) out.push({ sq, piece, loss });
    else if (piece.type !== "p" && defenders(board, sq, pinned[piece.color]).length === 0) out.push({ sq, piece, loss: 0 });
  }
  return out;
}

/* ------------------------------------------------------------- captures */

export interface Capture {
  from: number;
  to: number;
  /** Square of the captured piece. Differs from `to` only en passant. */
  victim: number;
  /** Pawn units the capturing side nets. */
  gain: number;
}

/** Captures `color` could legally make if it were their turn. En passant only when it really is. */
export function captures(board: Board, color: Color): Capture[] {
  const out: Capture[] = [];
  const c = board.cells;
  const enemyChecked = inCheck(c, flip(color));
  for (let from = 0; from < 64; from++) {
    const p = c[from];
    if (!p || p.color !== color) continue;
    for (const to of attacksFrom(c, from)) {
      const t = c[to];
      const ep = p.type === "p" && !t && to === board.ep && board.turn === color;
      if (!ep && (!t || t.color === color || t.type === "k")) continue;
      let gain = see(board, { from, to });
      if (gain === -Infinity) continue;
      if (enemyChecked && !ep) {
        const calm = { ...board, cells: c.slice() };
        calm.cells[kingSquare(c, flip(color))] = null;
        gain = Math.min(gain, see(calm, { from, to }));
      }
      out.push({ from, to, victim: ep ? at(fileOf(to), rankOf(from)) : to, gain });
    }
  }
  return out;
}

/** How many pieces of `color` bear on `sq`, counting the second piece of a battery, not counting pinned ones. */
export function force(board: Board, sq: number, color: Color, pinList = pins(board, color)): number {
  const free = (s: number) => {
    const pin = pinList.find((p) => p.pinned === s);
    return !pin || pin.ray.includes(sq);
  };
  const direct = attackers(board, sq, color).filter(free);
  const behind = xrayAttackers(board, sq, color).filter((x) => {
    const t = board.cells[x.through]!;
    return t.color === color && t.type !== "k" && direct.includes(x.through) && free(x.from);
  });
  return direct.length + behind.length;
}

/* ---------------------------------------------------------------- lines */

export interface SliderLine {
  from: number;
  /** First piece on the line. */
  first: number;
  /** Second piece on the line when that is what matters, else -1. */
  behind: number;
  kind: "hit" | "pin" | "skewer" | "discovery" | "battery";
}

/** Slider lines worth seeing: they reach something valuable or loose, directly or through one piece. */
export function sliderLines(board: Board): SliderLine[] {
  const c = board.cells;
  const out: SliderLine[] = [];
  const pinned = { w: pins(board, "w"), b: pins(board, "b") };
  const bare = new Map<number, boolean>();
  const undefended = (s: number) => {
    if (!bare.has(s)) bare.set(s, defenders(board, s, pinned[c[s]!.color]).length === 0);
    return bare.get(s)!;
  };
  for (let from = 0; from < 64; from++) {
    const p = c[from];
    if (!p || !isSlider(p.type)) continue;
    /** Worth hitting: the king, a piece worth at least the slider (rook or queen), or an undefended piece. */
    const prize = (s: number) => {
      const t = c[s]!;
      if (t.color === p.color || t.type === "p") return false;
      if (t.type === "k") return true;
      return ((t.type === "q" || t.type === "r") && VALUE[t.type] >= VALUE[p.type]) || undefended(s);
    };
    for (const d of slideDirs(p.type)) {
      let first = -1;
      let behind = -1;
      for (const s of RAYS[from][d]) {
        if (!c[s]) continue;
        if (first < 0) first = s;
        else {
          behind = s;
          break;
        }
      }
      if (first < 0) continue;
      const f = c[first]!;
      if (behind >= 0 && prize(behind)) {
        if (f.color !== p.color) {
          const more = VALUE[c[behind]!.type] > VALUE[f.type];
          out.push({ from, first, behind, kind: more ? "pin" : "skewer" });
          continue;
        }
        if (canOpen(c, first, d)) {
          out.push({ from, first, behind, kind: isSlider(f.type) && slideDirs(f.type).includes(d) ? "battery" : "discovery" });
          continue;
        }
      }
      if (prize(first)) out.push({ from, first, behind: -1, kind: "hit" });
    }
  }
  return out;
}

/** Can the blocker step off a line running in direction d? A pawn on its own file can only do so by capturing. */
function canOpen(c: Cells, sq: number, d: number): boolean {
  const p = c[sq]!;
  if (p.type !== "p") return true;
  const takes = PAWN_TO[p.color][sq].some((s) => c[s] && c[s]!.color !== p.color);
  if (d < 2) return takes;
  return takes || !c[sq + (p.color === "w" ? -8 : 8)];
}

/* ---------------------------------------------------------------- pawns */

const pawnsOf = (c: Cells, color: Color): number[] => {
  const out: number[] = [];
  for (let i = 8; i < 56; i++) if (c[i]?.type === "p" && c[i]!.color === color) out.push(i);
  return out;
};

export interface PawnFacts {
  pawns: number[];
  /** No enemy pawn in front on its own file or the files beside it, and no friendly pawn in front. */
  passed: number[];
  /** No friendly pawn on either file beside it. */
  isolated: number[];
  /** The pawns beside it have all gone past, and an enemy pawn guards the square in front. */
  backward: number[];
  /** Pairs on the same file, front pawn first. */
  doubled: [number, number][];
}

export function pawnFacts(board: Board, color: Color): PawnFacts {
  const own = pawnsOf(board.cells, color);
  const theirs = pawnsOf(board.cells, flip(color));
  const rr = (i: number) => relRank(i, color);
  const near = (a: number, b: number) => Math.abs(fileOf(a) - fileOf(b)) === 1;
  const passed = own.filter(
    (p) =>
      !theirs.some((t) => Math.abs(fileOf(t) - fileOf(p)) <= 1 && rr(t) > rr(p)) &&
      !own.some((o) => fileOf(o) === fileOf(p) && rr(o) > rr(p)),
  );
  const isolated = own.filter((p) => !own.some((o) => near(o, p)));
  const backward = own.filter((p) => {
    const beside = own.filter((o) => near(o, p));
    if (!beside.length || beside.some((o) => rr(o) <= rr(p))) return false;
    const stop = p + (color === "w" ? -8 : 8);
    return PAWN_TO[color][stop].some((s) => board.cells[s]?.type === "p" && board.cells[s]!.color !== color);
  });
  const doubled: [number, number][] = [];
  for (let f = 0; f < 8; f++) {
    const col = own.filter((p) => fileOf(p) === f).sort((a, b) => rr(b) - rr(a));
    for (let i = 1; i < col.length; i++) doubled.push([col[i - 1], col[i]]);
  }
  return { pawns: own, passed, isolated, backward, doubled };
}

/** Files with no pawn of either colour, 0 = a. */
export const openFiles = (board: Board): number[] => {
  const used = new Set([...pawnsOf(board.cells, "w"), ...pawnsOf(board.cells, "b")].map(fileOf));
  return [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => !used.has(f));
};

/** Steps the c, d, e and f pawns have advanced from their starting rank, added up. */
export const centralAdvance = (board: Board, color: Color): number =>
  pawnsOf(board.cells, color)
    .filter((p) => fileOf(p) >= 2 && fileOf(p) <= 5)
    .reduce((n, p) => n + relRank(p, color) - 2, 0);

export interface PawnPush {
  from: number;
  to: number;
  /** Enemy pawns attacked from the new square. */
  hits: number[];
}

/** Legal straight pawn moves. A push is a break when `hits` is not empty. */
export function pawnPushes(board: Board, color: Color): PawnPush[] {
  const c = board.cells;
  const dir = color === "w" ? -8 : 8;
  const out: PawnPush[] = [];
  for (const from of pawnsOf(c, color)) {
    for (const n of relRank(from, color) === 2 ? [1, 2] : [1]) {
      const to = from + dir * n;
      if (c[to]) break;
      if (!keepsKingSafe(c, from, to)) continue;
      out.push({ from, to, hits: PAWN_TO[color][to].filter((s) => c[s]?.type === "p" && c[s]!.color !== color) });
    }
  }
  return out;
}

/* ---------------------------------------------------------------- holes */

const MIN_PAWNS = 4;

/**
 * Holes in the camp of `color`: squares on its third and fourth rank, b to g file, with no pawn on them,
 * that no pawn of that colour can ever defend by moving straight ahead.
 * With fewer than four pawns left nearly every square would qualify, so the idea stops meaning anything and none are listed.
 */
export function holes(board: Board, color: Color): number[] {
  const own = pawnsOf(board.cells, color);
  if (own.length < MIN_PAWNS) return [];
  const out: number[] = [];
  for (const rr of [4, 3]) {
    for (let f = 1; f < 7; f++) {
      const sq = at(f, color === "w" ? rr : 9 - rr);
      if (board.cells[sq]?.type === "p") continue;
      if (!own.some((p) => Math.abs(fileOf(p) - f) === 1 && relRank(p, color) < rr)) out.push(sq);
    }
  }
  return out;
}

/** Squares that look like holes only because the pawn that could defend them is stuck behind another pawn. */
export function disputedHoles(board: Board, color: Color): number[] {
  const own = pawnsOf(board.cells, color);
  if (own.length < MIN_PAWNS) return [];
  const real = new Set(holes(board, color));
  const out: number[] = [];
  for (const rr of [4, 3]) {
    for (let f = 1; f < 7; f++) {
      const sq = at(f, color === "w" ? rr : 9 - rr);
      if (board.cells[sq]?.type === "p" || real.has(sq)) continue;
      const free = own.some((p) => {
        if (Math.abs(fileOf(p) - f) !== 1 || relRank(p, color) >= rr) return false;
        for (let r = relRank(p, color) + 1; r <= rr - 1; r++) {
          if (board.cells[at(fileOf(p), color === "w" ? r : 9 - r)]?.type === "p") return false;
        }
        return true;
      });
      if (!free) out.push(sq);
    }
  }
  return out;
}

export interface Outpost {
  sq: number;
  /** Knight or bishop on it, or able to reach it safely in one move. */
  piece: number;
  occupied: boolean;
  /** One of its own pawns guards the square. */
  supported: boolean;
}

/** Holes in the other camp that a knight or bishop of `color` uses, or can use next move. */
export function outposts(board: Board, color: Color, targets = holes(board, flip(color))): Outpost[] {
  const c = board.cells;
  const out: Outpost[] = [];
  for (const sq of targets) {
    const supported = attackers(board, sq, color).some((s) => c[s]!.type === "p");
    const on = c[sq];
    if (on) {
      if (on.color === color && (on.type === "n" || on.type === "b")) out.push({ sq, piece: sq, occupied: true, supported });
      continue;
    }
    for (const from of attackers(board, sq, color)) {
      const t = c[from]!.type;
      if ((t === "n" || t === "b") && see(board, { from, to: sq }) >= 0) out.push({ sq, piece: from, occupied: false, supported });
    }
  }
  return out;
}

/* ----------------------------------------------------------------- king */

export interface KingZone {
  king: number;
  /** Squares the king could step to. */
  safe: number[];
  /** Squares beside the king that are free of its own pieces but guarded by the enemy. */
  covered: number[];
  /** Enemy pieces that bear on the king or a square beside it, with the zone square they reach. */
  attackers: { from: number; to: number }[];
}

/** Castling is not a step, so it is not listed. */
export function kingZone(board: Board, color: Color): KingZone {
  const c = board.cells;
  const king = kingSquare(c, color);
  const zone: KingZone = { king, safe: [], covered: [], attackers: [] };
  if (king < 0) return zone;
  for (const s of KING_TO[king]) {
    if (c[s]?.color === color) continue;
    (keepsKingSafe(c, king, s) ? zone.safe : zone.covered).push(s);
  }
  const area = new Set([king, ...KING_TO[king]]);
  for (let from = 0; from < 64; from++) {
    const p = c[from];
    if (!p || p.color === color || p.type === "k") continue;
    const reach = attacksFrom(c, from).filter((s) => area.has(s));
    if (!reach.length) continue;
    const to = reach.includes(king) ? king : (reach.find((s) => c[s]?.color !== color) ?? reach[0]);
    zone.attackers.push({ from, to });
  }
  return zone;
}

/* --------------------------------------------------------------- change */

export interface MoveChange {
  before: Board;
  after: Board;
  mover: Color;
  from: number;
  to: number;
  /** Attacks on enemy pieces that did not exist before the move, by the moved piece or a piece whose line opened. */
  attacks: { from: number; to: number }[];
  /** The mover's own pieces and pawns that had a defender and now have none. */
  unprotected: number[];
  /** Pieces that are loose now and were not before, or that can now be won and could not before. */
  newlyLoose: Loose[];
  /** Slider lines that exist only because the moved piece left its square. */
  opened: SliderLine[];
}

export function moveChange(fenBefore: string, uci: string): MoveChange {
  const before = parseFen(fenBefore);
  const after = applyUci(before, uci);
  const from = sqToIdx(uci.slice(0, 2));
  const to = sqToIdx(uci.slice(2, 4));
  const mover = before.cells[from]?.color ?? before.turn;
  const castled = before.cells[from]?.type === "k" && Math.abs(fileOf(from) - fileOf(to)) === 2;
  /** Where the piece now on s stood before the move. */
  const origin = (s: number) => {
    if (s === to) return from;
    if (castled && s === (from + to) / 2) return fileOf(to) === 6 ? from + 3 : from - 4;
    return s;
  };
  const attacks: MoveChange["attacks"] = [];
  const unprotected: number[] = [];
  const pinsBefore = pins(before, mover);
  const pinsAfter = pins(after, mover);
  for (let s = 0; s < 64; s++) {
    const p = after.cells[s];
    if (!p || p.color !== mover) continue;
    const old = new Set(attacksFrom(before, origin(s)));
    for (const t of attacksFrom(after, s)) {
      if (after.cells[t] && after.cells[t]!.color !== mover && !old.has(t)) attacks.push({ from: s, to: t });
    }
    if (p.type === "k") continue;
    if (defenders(before, origin(s), pinsBefore).length && !defenders(after, s, pinsAfter).length) unprotected.push(s);
  }
  const was = new Map(looseness(before).map((l) => [l.sq, l.loss]));
  const newlyLoose = looseness(after).filter((l) => {
    const o = was.get(origin(l.sq));
    return o === undefined || (o === 0 && l.loss > 0);
  });
  const key = (l: SliderLine) => `${l.from}-${l.first}-${l.behind}`;
  const had = new Set(sliderLines(before).map(key));
  const opened = sliderLines(after).filter((l) => {
    if (had.has(key(l)) || l.from === to) return false;
    const end = l.behind >= 0 ? l.behind : l.first;
    return between(l.from, end).includes(from);
  });
  return { before, after, mover, from, to, attacks, unprotected, newlyLoose, opened };
}

/** Squares strictly between two squares on one line, else empty. */
export function between(a: number, b: number): number[] {
  for (const ray of RAYS[a]) {
    const i = ray.indexOf(b);
    if (i >= 0) return ray.slice(0, i);
  }
  return [];
}
