/**
 * Small, fast board model. Square index 0 = a8, 7 = h8, 56 = a1, 63 = h1.
 * No move generation beyond what the lenses need, so a lens costs well under a millisecond.
 */
import type { Color, PieceSymbol, Square } from "chess.js";

export interface Piece {
  type: PieceSymbol;
  color: Color;
}
export type Cells = (Piece | null)[];

export interface Board {
  cells: Cells;
  turn: Color;
  castling: string;
  /** En passant target square, or -1. */
  ep: number;
}

export interface BoardMove {
  from: number;
  to: number;
  promotion?: PieceSymbol;
}

/** Pawn units. Knight and bishop are equal on purpose: swapping them is an even trade. */
export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const flip = (c: Color): Color => (c === "w" ? "b" : "w");
export const sqToIdx = (s: string): number => (8 - (s.charCodeAt(1) - 48)) * 8 + (s.charCodeAt(0) - 97);
const NAMES: Square[] = Array.from({ length: 64 }, (_, i) => ("abcdefgh"[i & 7] + (8 - (i >> 3))) as Square);
export const idxToSq = (i: number): Square => NAMES[i];
/** 0 = a file. */
export const fileOf = (i: number): number => i & 7;
/** 1..8 */
export const rankOf = (i: number): number => 8 - (i >> 3);
export const at = (file: number, rank: number): number =>
  file < 0 || file > 7 || rank < 1 || rank > 8 ? -1 : (8 - rank) * 8 + file;
/** 1..8 counted from that side's own back rank. */
export const relRank = (i: number, c: Color): number => (c === "w" ? rankOf(i) : 9 - rankOf(i));

const PIECES: Record<string, Piece> = {};
for (const t of ["p", "n", "b", "r", "q", "k"] as PieceSymbol[]) {
  PIECES[t] = Object.freeze({ type: t, color: "b" as Color });
  PIECES[t.toUpperCase()] = Object.freeze({ type: t, color: "w" as Color });
}
const pieceOf = (type: PieceSymbol, color: Color): Piece => PIECES[color === "w" ? type.toUpperCase() : type];

export function parseFen(fen: string): Board {
  const [placement, turn = "w", castling = "-", ep = "-"] = fen.trim().split(/\s+/);
  const cells: Cells = new Array(64).fill(null);
  let i = 0;
  for (const ch of placement) {
    if (ch === "/") continue;
    if (ch >= "1" && ch <= "8") i += +ch;
    else if (i < 64) cells[i++] = PIECES[ch] ?? null;
  }
  return { cells, turn: turn === "b" ? "b" : "w", castling, ep: /^[a-h][36]$/.test(ep) ? sqToIdx(ep) : -1 };
}

export function toFen(cells: Cells, turn: Color, castling = "-", ep = "-", clocks = "0 1"): string {
  const rows: string[] = [];
  for (let r = 0; r < 8; r++) {
    let row = "";
    let gap = 0;
    for (let f = 0; f < 8; f++) {
      const p = cells[r * 8 + f];
      if (!p) gap++;
      else {
        if (gap) row += gap;
        gap = 0;
        row += p.color === "w" ? p.type.toUpperCase() : p.type;
      }
    }
    rows.push(row + (gap || ""));
  }
  return `${rows.join("/")} ${turn} ${castling} ${ep} ${clocks}`;
}

/* ---------------------------------------------------------------- tables */

const step = (i: number, df: number, dr: number) => at(fileOf(i) + df, rankOf(i) + dr);
const DIRS: [number, number][] = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const jumps = (list: [number, number][]) =>
  NAMES.map((_, i) => list.map(([f, r]) => step(i, f, r)).filter((x) => x >= 0));

export const KNIGHT_TO = jumps([[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]);
export const KING_TO = jumps(DIRS);
/** Squares a pawn of that colour attacks. */
export const PAWN_TO: Record<Color, number[][]> = { w: jumps([[-1, 1], [1, 1]]), b: jumps([[-1, -1], [1, -1]]) };
/** RAYS[square][direction]: directions 0-3 straight, 4-7 diagonal. */
export const RAYS: number[][][] = NAMES.map((_, i) =>
  DIRS.map(([f, r]) => {
    const out: number[] = [];
    for (let s = step(i, f, r); s >= 0; s = step(s, f, r)) out.push(s);
    return out;
  }),
);
export const slides = (t: PieceSymbol, dir: number): boolean => t === "q" || (dir < 4 ? t === "r" : t === "b");
export const isSlider = (t: PieceSymbol): boolean => t === "q" || t === "r" || t === "b";
export const slideDirs = (t: PieceSymbol): number[] =>
  t === "q" ? [0, 1, 2, 3, 4, 5, 6, 7] : t === "r" ? [0, 1, 2, 3] : t === "b" ? [4, 5, 6, 7] : [];

/* --------------------------------------------------------------- attacks */

/** Every piece of `color` that bears directly on `sq`, pinned or not. */
export function attackers(board: Board | Cells, sq: number, color: Color): number[] {
  const c = Array.isArray(board) ? board : board.cells;
  const out: number[] = [];
  for (const s of PAWN_TO[flip(color)][sq]) if (c[s]?.type === "p" && c[s]!.color === color) out.push(s);
  for (const s of KNIGHT_TO[sq]) if (c[s]?.type === "n" && c[s]!.color === color) out.push(s);
  for (let d = 0; d < 8; d++) {
    for (const s of RAYS[sq][d]) {
      const p = c[s];
      if (!p) continue;
      if (p.color === color && slides(p.type, d)) out.push(s);
      break;
    }
  }
  for (const s of KING_TO[sq]) if (c[s]?.type === "k" && c[s]!.color === color) out.push(s);
  return out;
}

export function isAttacked(c: Cells, sq: number, by: Color): boolean {
  for (const s of PAWN_TO[flip(by)][sq]) if (c[s]?.type === "p" && c[s]!.color === by) return true;
  for (const s of KNIGHT_TO[sq]) if (c[s]?.type === "n" && c[s]!.color === by) return true;
  for (const s of KING_TO[sq]) if (c[s]?.type === "k" && c[s]!.color === by) return true;
  for (let d = 0; d < 8; d++) {
    for (const s of RAYS[sq][d]) {
      const p = c[s];
      if (!p) continue;
      if (p.color === by && slides(p.type, d)) return true;
      break;
    }
  }
  return false;
}

/** Squares the piece on `from` bears on, including squares held by its own side. */
export function attacksFrom(board: Board | Cells, from: number): number[] {
  const c = Array.isArray(board) ? board : board.cells;
  const p = c[from];
  if (!p) return [];
  if (p.type === "p") return PAWN_TO[p.color][from];
  if (p.type === "n") return KNIGHT_TO[from];
  if (p.type === "k") return KING_TO[from];
  const out: number[] = [];
  for (const d of slideDirs(p.type)) {
    for (const s of RAYS[from][d]) {
      out.push(s);
      if (c[s]) break;
    }
  }
  return out;
}

/** Sliders of `color` aimed at `sq` with exactly one piece in between. */
export function xrayAttackers(board: Board | Cells, sq: number, color: Color): { from: number; through: number }[] {
  const c = Array.isArray(board) ? board : board.cells;
  const out: { from: number; through: number }[] = [];
  for (let d = 0; d < 8; d++) {
    let through = -1;
    for (const s of RAYS[sq][d]) {
      const p = c[s];
      if (!p) continue;
      if (through < 0) through = s;
      else {
        if (p.color === color && slides(p.type, d)) out.push({ from: s, through });
        break;
      }
    }
  }
  return out;
}

export function kingSquare(board: Board | Cells, color: Color): number {
  const c = Array.isArray(board) ? board : board.cells;
  for (let i = 0; i < 64; i++) if (c[i]?.type === "k" && c[i]!.color === color) return i;
  return -1;
}

export interface Pin {
  pinned: number;
  pinner: number;
  /** Squares the pinned piece may still use, pinner included. */
  ray: number[];
}

/** Pieces of `color` that may not leave a line because their king is behind them. */
export function pins(board: Board | Cells, color: Color): Pin[] {
  const c = Array.isArray(board) ? board : board.cells;
  const k = kingSquare(c, color);
  const out: Pin[] = [];
  if (k < 0) return out;
  for (let d = 0; d < 8; d++) {
    let pinned = -1;
    const ray: number[] = [];
    for (const s of RAYS[k][d]) {
      const p = c[s];
      if (!p) {
        ray.push(s);
        continue;
      }
      if (pinned < 0) {
        if (p.color !== color) break;
        pinned = s;
        continue;
      }
      if (p.color !== color && slides(p.type, d)) out.push({ pinned, pinner: s, ray: [...ray, s] });
      break;
    }
  }
  return out;
}

/** Would moving from -> to leave the mover's own king safe? Assumes the piece can make that move. */
export function keepsKingSafe(c: Cells, from: number, to: number, epCapture = -1): boolean {
  const p = c[from]!;
  const taken = c[to];
  const ep = epCapture >= 0 ? c[epCapture] : null;
  c[to] = p;
  c[from] = null;
  if (epCapture >= 0) c[epCapture] = null;
  const k = p.type === "k" ? to : kingSquare(c, p.color);
  const ok = k < 0 || !isAttacked(c, k, flip(p.color));
  c[from] = p;
  c[to] = taken;
  if (epCapture >= 0) c[epCapture] = ep;
  return ok;
}

/** Pieces of `color` that could really land on `sq` if it were their turn. */
export function legalAttackers(board: Board | Cells, sq: number, color: Color): number[] {
  const c = Array.isArray(board) ? board : board.cells;
  return attackers(c, sq, color).filter((from) => keepsKingSafe(c, from, sq));
}

/* ------------------------------------------------------ exchange on a square */

const promotes = (p: Piece, to: number) => p.type === "p" && (to < 8 || to > 55);
const gainOf = (c: Cells, from: number, to: number) => (c[to] ? VALUE[c[to]!.type] : 0) + (promotes(c[from]!, to) ? 8 : 0);

/**
 * Exact best result on one square for `side`, who may also decline to capture.
 * Every legal capturer is tried, cheapest first, so pins, x-rays and overprotected kings come out right.
 */
function exchange(c: Cells, sq: number, side: Color, alpha: number, beta: number): number {
  let best = 0;
  if (best >= beta) return best;
  if (best > alpha) alpha = best;
  const froms = attackers(c, sq, side).sort((a, b) => VALUE[c[a]!.type] - VALUE[c[b]!.type]);
  for (const from of froms) {
    const v = captureValue(c, from, sq, alpha, beta);
    if (v !== null && v > best) {
      best = v;
      if (best > alpha) alpha = best;
      if (alpha >= beta) break;
    }
  }
  return best;
}

function captureValue(c: Cells, from: number, to: number, alpha: number, beta: number): number | null {
  if (!keepsKingSafe(c, from, to)) return null;
  const p = c[from]!;
  const taken = c[to];
  const gain = gainOf(c, from, to);
  c[to] = promotes(p, to) ? pieceOf("q", p.color) : p;
  c[from] = null;
  const v = gain - exchange(c, to, flip(p.color), gain - beta, gain - alpha);
  c[from] = p;
  c[to] = taken;
  return v;
}

/**
 * Static exchange evaluation in pawn units: what the mover nets on the target square when both
 * sides keep capturing only while it pays. Quiet moves work too (0 or a loss). Illegal moves give -Infinity.
 */
export function see(board: Board, move: BoardMove): number {
  const c = board.cells;
  const p = c[move.from];
  if (!p) return -Infinity;
  if (p.type === "p" && move.to === board.ep && !c[move.to] && fileOf(move.from) !== fileOf(move.to)) {
    const victim = at(fileOf(move.to), rankOf(move.from));
    if (!keepsKingSafe(c, move.from, move.to, victim)) return -Infinity;
    const copy = c.slice();
    copy[move.to] = p;
    copy[move.from] = null;
    copy[victim] = null;
    return 1 - exchange(copy, move.to, flip(p.color), -1000, 1000);
  }
  if (move.promotion && move.promotion !== "q" && promotes(p, move.to)) {
    if (!keepsKingSafe(c, move.from, move.to)) return -Infinity;
    const copy = c.slice();
    copy[move.to] = pieceOf(move.promotion, p.color);
    copy[move.from] = null;
    const gain = (c[move.to] ? VALUE[c[move.to]!.type] : 0) + VALUE[move.promotion] - 1;
    return gain - exchange(copy, move.to, flip(p.color), -1000, 1000);
  }
  return captureValue(c, move.from, move.to, -1000, 1000) ?? -Infinity;
}

/** What `by` can win on `sq` by starting a capture there, if it were their turn. 0 when nothing pays. */
export const winnable = (c: Cells, sq: number, by: Color): number => exchange(c, sq, by, -1000, 1000);

export const PIECE_NAME: Record<PieceSymbol, string> = {
  p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king",
};
export const COLOR_NAME: Record<Color, string> = { w: "White", b: "Black" };

/** Applies a legal move given as UCI. Handles castling, en passant and promotion. */
export function applyUci(board: Board, uci: string): Board {
  const from = sqToIdx(uci.slice(0, 2));
  const to = sqToIdx(uci.slice(2, 4));
  const c = board.cells.slice();
  const p = c[from];
  if (!p) return board;
  if (p.type === "p" && !c[to] && fileOf(from) !== fileOf(to)) c[at(fileOf(to), rankOf(from))] = null;
  c[to] = uci[4] ? pieceOf(uci[4] as PieceSymbol, p.color) : p;
  c[from] = null;
  if (p.type === "k" && Math.abs(fileOf(from) - fileOf(to)) === 2) {
    const short = fileOf(to) === 6;
    const r = rankOf(from);
    c[at(short ? 5 : 3, r)] = c[at(short ? 7 : 0, r)];
    c[at(short ? 7 : 0, r)] = null;
  }
  const ep = p.type === "p" && Math.abs(from - to) === 16 ? (from + to) / 2 : -1;
  let castling = board.castling;
  const lost: Record<number, string> = { 60: "KQ", 63: "K", 56: "Q", 4: "kq", 7: "k", 0: "q" };
  for (const s of [from, to]) for (const ch of lost[s] ?? "") castling = castling.replace(ch, "");
  return { cells: c, turn: flip(p.color), castling: castling || "-", ep };
}
