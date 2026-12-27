/**
 * A small, fast board for motif detection and the offline pack build.
 * Only what the detectors need: attacks, legal moves, exchanges. No game history.
 * Squares are indices: 0 = a8 ... 63 = h1. Pieces are FEN letters, "" when empty.
 */
import type { Color, PieceSymbol, Square } from "../types";

export interface Pos {
  b: string[];
  turn: Color;
  castling: string;
  /** En passant target index, -1 when none. */
  ep: number;
  half: number;
  full: number;
}

export const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};

export const other = (c: Color): Color => (c === "w" ? "b" : "w");
export const fileOf = (s: number): number => s & 7;
/** 0 = eighth rank, 7 = first rank. */
export const rowOf = (s: number): number => s >> 3;
export const idx = (sq: string): number => sq.charCodeAt(0) - 97 + (8 - Number(sq[1])) * 8;
export const sqName = (i: number): Square => (String.fromCharCode(97 + (i & 7)) + (8 - (i >> 3))) as Square;
export const colorOf = (p: string): Color | null => (p === "" ? null : p < "a" ? "w" : "b");
export const typeOf = (p: string): PieceSymbol => p.toLowerCase() as PieceSymbol;
export const valueAt = (pos: Pos, s: number): number => (pos.b[s] ? VALUE[typeOf(pos.b[s])] : 0);
export const nameAt = (pos: Pos, s: number): string => (pos.b[s] ? PIECE_NAME[typeOf(pos.b[s])] : "piece");

export function parseFen(fen: string): Pos {
  const [place, turn, castling, ep, half, full] = fen.split(" ");
  const b: string[] = [];
  for (const ch of place) {
    if (ch === "/") continue;
    const n = Number(ch);
    if (n) for (let i = 0; i < n; i++) b.push("");
    else b.push(ch);
  }
  return {
    b,
    turn: turn === "b" ? "b" : "w",
    castling: castling ?? "-",
    ep: ep && ep !== "-" ? idx(ep) : -1,
    half: Number(half ?? 0),
    full: Number(full ?? 1),
  };
}

export function toFen(pos: Pos): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = "";
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos.b[r * 8 + f];
      if (!p) gap++;
      else {
        if (gap) row += gap;
        gap = 0;
        row += p;
      }
    }
    rows.push(row + (gap || ""));
  }
  // chess.js only writes the en passant square when a capture is legal. Do the same.
  const epOk = pos.ep >= 0 && legalMoves(pos).some((m) => idx(m.slice(2, 4)) === pos.ep && typeOf(pos.b[idx(m)]) === "p" && m[0] !== m[2]);
  return `${rows.join("/")} ${pos.turn} ${pos.castling || "-"} ${epOk ? sqName(pos.ep) : "-"} ${pos.half} ${pos.full}`;
}

const DIAG = [-9, -7, 7, 9];
const ORTH = [-8, -1, 1, 8];
const ALL = [...DIAG, ...ORTH];
const KNIGHT = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

/** One step in direction d, or -1 when it leaves the board. */
export function step(s: number, d: number): number {
  const t = s + d;
  if (t < 0 || t > 63) return -1;
  return Math.abs((s & 7) - (t & 7)) > 1 ? -1 : t;
}

export const sliderDirs = (p: string): number[] => {
  const t = p.toLowerCase();
  return t === "b" ? DIAG : t === "r" ? ORTH : t === "q" ? ALL : [];
};

const KNIGHT_TO: number[][] = [];
const KING_TO: number[][] = [];
for (let s = 0; s < 64; s++) {
  KNIGHT_TO.push(
    KNIGHT.map(([dr, df]) => [rowOf(s) + dr, fileOf(s) + df])
      .filter(([r, f]) => r >= 0 && r < 8 && f >= 0 && f < 8)
      .map(([r, f]) => r * 8 + f),
  );
  KING_TO.push(ALL.map((d) => step(s, d)).filter((t) => t >= 0));
}

/** Squares the piece on s attacks (captures only for pawns). */
export function attacksFrom(pos: Pos, s: number): number[] {
  const p = pos.b[s];
  switch (p.toLowerCase()) {
    case "":
      return [];
    case "p":
      return (p === "P" ? [-9, -7] : [7, 9]).map((d) => step(s, d)).filter((t) => t >= 0);
    case "n":
      return KNIGHT_TO[s];
    case "k":
      return KING_TO[s];
  }
  const out: number[] = [];
  for (const d of sliderDirs(p)) {
    for (let t = step(s, d); t >= 0; t = step(t, d)) {
      out.push(t);
      if (pos.b[t]) break;
    }
  }
  return out;
}

/** Squares of pieces of `by` that attack s. */
export function attackers(pos: Pos, s: number, by: Color): number[] {
  const out: number[] = [];
  const b = pos.b;
  const own = (ch: string) => (by === "w" ? ch.toUpperCase() : ch);
  for (const d of by === "w" ? [7, 9] : [-9, -7]) {
    const t = step(s, d);
    if (t >= 0 && b[t] === own("p")) out.push(t);
  }
  for (const t of KNIGHT_TO[s]) if (b[t] === own("n")) out.push(t);
  for (const t of KING_TO[s]) if (b[t] === own("k")) out.push(t);
  for (const d of ALL) {
    const line = d === -8 || d === 8 || d === 1 || d === -1 ? "r" : "b";
    for (let t = step(s, d); t >= 0; t = step(t, d)) {
      if (!b[t]) continue;
      if (b[t] === own(line) || b[t] === own("q")) out.push(t);
      break;
    }
  }
  return out;
}

export const attacks = (pos: Pos, from: number, to: number): boolean => attacksFrom(pos, from).includes(to);

export const kingOf = (pos: Pos, c: Color): number => pos.b.indexOf(c === "w" ? "K" : "k");

export function inCheck(pos: Pos, c: Color = pos.turn): boolean {
  const k = kingOf(pos, c);
  return k >= 0 && attackers(pos, k, other(c)).length > 0;
}

export function squaresOf(pos: Pos, c: Color): number[] {
  const out: number[] = [];
  for (let s = 0; s < 64; s++) if (pos.b[s] && colorOf(pos.b[s]) === c) out.push(s);
  return out;
}

/** Direction from a to b when they share a rank, file or diagonal, else 0. */
export function direction(a: number, b: number): number {
  const dr = rowOf(b) - rowOf(a);
  const df = fileOf(b) - fileOf(a);
  if (a === b || (dr !== 0 && df !== 0 && Math.abs(dr) !== Math.abs(df))) return 0;
  return Math.sign(dr) * 8 + Math.sign(df);
}

/** Squares strictly between a and b, or null when they are not on one line. */
export function between(a: number, b: number): number[] | null {
  const d = direction(a, b);
  if (!d) return null;
  const out: number[] = [];
  for (let t = a + d; t !== b; t += d) out.push(t);
  return out;
}

/** Occupied squares along a ray from s, in order. */
export function rayPieces(pos: Pos, s: number, d: number, max = 3): number[] {
  const out: number[] = [];
  for (let t = step(s, d); t >= 0 && out.length < max; t = step(t, d)) if (pos.b[t]) out.push(t);
  return out;
}

const HOME: Record<string, string> = { a1: "Q", h1: "K", a8: "q", h8: "k", e1: "KQ", e8: "kq" };

/** Play a move. The move is trusted: no legality check. */
export function play(pos: Pos, uci: string): Pos {
  const from = idx(uci);
  const to = idx(uci.slice(2, 4));
  const b = pos.b.slice();
  const p = b[from];
  const t = p.toLowerCase();
  const capture = b[to] !== "";
  let ep = -1;
  b[from] = "";
  b[to] = uci[4] ? (pos.turn === "w" ? uci[4].toUpperCase() : uci[4].toLowerCase()) : p;
  if (t === "p") {
    if (to === pos.ep && fileOf(from) !== fileOf(to)) b[to + (pos.turn === "w" ? 8 : -8)] = "";
    if (Math.abs(to - from) === 16) ep = (from + to) / 2;
  } else if (t === "k" && Math.abs(fileOf(to) - fileOf(from)) === 2) {
    const short = to > from;
    const rookFrom = short ? to + 1 : to - 2;
    b[short ? to - 1 : to + 1] = b[rookFrom];
    b[rookFrom] = "";
  }
  let castling = pos.castling;
  if (castling !== "-") {
    for (const sq of [uci.slice(0, 2), uci.slice(2, 4)]) for (const c of HOME[sq] ?? "") castling = castling.replace(c, "");
    castling ||= "-";
  }
  return {
    b,
    turn: other(pos.turn),
    castling,
    ep,
    half: t === "p" || capture ? 0 : pos.half + 1,
    full: pos.full + (pos.turn === "b" ? 1 : 0),
  };
}

export const playAll = (pos: Pos, line: string[]): Pos => line.reduce(play, pos);

/** Same position with the other side to move. */
export const passTurn = (pos: Pos, turn: Color): Pos => (pos.turn === turn ? pos : { ...pos, turn, ep: -1 });

function pseudo(pos: Pos, s: number): string[] {
  const p = pos.b[s];
  const me = pos.turn;
  const out: string[] = [];
  const a = sqName(s);
  if (p.toLowerCase() !== "p") {
    for (const t of attacksFrom(pos, s)) if (colorOf(pos.b[t]) !== me) out.push(a + sqName(t));
    return out;
  }
  const push = (t: number) => {
    if (rowOf(t) === 0 || rowOf(t) === 7) for (const q of "qrbn") out.push(a + sqName(t) + q);
    else out.push(a + sqName(t));
  };
  for (const t of attacksFrom(pos, s)) if (colorOf(pos.b[t]) === other(me) || t === pos.ep) push(t);
  const d = me === "w" ? -8 : 8;
  if (!pos.b[s + d]) {
    push(s + d);
    if (rowOf(s) === (me === "w" ? 6 : 1) && !pos.b[s + 2 * d]) push(s + 2 * d);
  }
  return out;
}

/** Legal moves from one square for the side to move (castling excluded). */
export function movesFrom(pos: Pos, s: number): string[] {
  if (colorOf(pos.b[s]) !== pos.turn) return [];
  return pseudo(pos, s).filter((m) => !inCheck(play(pos, m), pos.turn));
}

function castles(pos: Pos): string[] {
  const out: string[] = [];
  if (pos.castling === "-" || inCheck(pos)) return out;
  const foe = other(pos.turn);
  const r = pos.turn === "w" ? 56 : 0;
  const has = (c: string) => pos.castling.includes(pos.turn === "w" ? c.toUpperCase() : c);
  const safe = (s: number) => attackers(pos, s, foe).length === 0;
  const free = (...list: number[]) => list.every((f) => !pos.b[r + f]);
  const rook = pos.turn === "w" ? "R" : "r";
  if (typeOf(pos.b[r + 4]) !== "k") return out;
  if (has("k") && pos.b[r + 7] === rook && free(5, 6) && safe(r + 5) && safe(r + 6)) out.push(sqName(r + 4) + sqName(r + 6));
  if (has("q") && pos.b[r] === rook && free(1, 2, 3) && safe(r + 3) && safe(r + 2)) out.push(sqName(r + 4) + sqName(r + 2));
  return out;
}

export function legalMoves(pos: Pos): string[] {
  return [...squaresOf(pos, pos.turn).flatMap((s) => movesFrom(pos, s)), ...castles(pos)];
}

export const isLegal = (pos: Pos, uci: string): boolean => legalMoves(pos).includes(uci);
export const isMate = (pos: Pos): boolean => inCheck(pos) && legalMoves(pos).length === 0;

/**
 * What `by` wins by starting a capture sequence on s, in pawns. 0 when it is not worth it.
 * Pins to the king count: a pinned piece does not take part.
 */
export function exchange(pos: Pos, s: number, by: Color): number {
  const victim = pos.b[s];
  if (!victim || colorOf(victim) === by || typeOf(victim) === "k") return 0;
  const p = passTurn(pos, by);
  const takers = attackers(p, s, by).sort((x, y) => valueAt(p, x) - valueAt(p, y));
  for (const from of takers) {
    const promo = typeOf(p.b[from]) === "p" && (rowOf(s) === 0 || rowOf(s) === 7);
    const next = play(p, sqName(from) + sqName(s) + (promo ? "q" : ""));
    if (inCheck(next, by)) continue;
    const gain = VALUE[typeOf(victim)] + (promo ? 8 : 0) - exchange(next, s, other(by));
    return Math.max(0, gain);
  }
  return 0;
}

/** What the capture from -> s wins after best recaptures. Can be negative. */
export function captureValue(pos: Pos, uci: string): number {
  const to = idx(uci.slice(2, 4));
  const won = valueAt(pos, to) || (to === pos.ep && typeOf(pos.b[idx(uci)]) === "p" ? 1 : 0);
  return won + (uci[4] ? VALUE[uci[4]] - 1 : 0) - exchange(play(pos, uci), to, other(pos.turn));
}

/** Pieces that could legally take on s right now if it were their move. */
export function legalTakers(pos: Pos, s: number, by: Color): number[] {
  const p = passTurn(pos, by);
  return attackers(p, s, by).filter((from) => !inCheck(play(p, sqName(from) + sqName(s)), by));
}

export const material = (pos: Pos, c: Color): number =>
  squaresOf(pos, c).reduce((n, s) => (typeOf(pos.b[s]) === "k" ? n : n + valueAt(pos, s)), 0);

/** Material balance from c's side. */
export const balance = (pos: Pos, c: Color): number => material(pos, c) - material(pos, other(c));

/** Non-pawn material of both sides, kings left out. */
export const officers = (pos: Pos): number =>
  pos.b.reduce((n, p) => (p && !"pk".includes(p.toLowerCase()) ? n + VALUE[typeOf(p)] : n), 0);
