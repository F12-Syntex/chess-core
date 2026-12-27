import type { Color, Lens, LensId, Line, Mark, Scene, Square, Tone, Uci } from "../types";
import {
  COLOR_NAME, PIECE_NAME, VALUE, attackers, fileOf, flip, idxToSq, isAttacked, kingSquare, legalAttackers, parseFen, sqToIdx, type Board, type Piece,
} from "./board";
import {
  captures, defenders, force, holes, kingZone, looseness, moveChange, outposts, pawnFacts, sliderLines,
  type Loose, type SliderLine,
} from "./facts";

const COLORS: Color[] = ["w", "b"];
const tone = (c: Color, me: Color): Tone => (c === me ? "mine" : "theirs");
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;

/* -------------------------------------------------------------- control */

/** The cheaper the piece, the firmer its grip on a square. */
const GRIP = { p: 1, n: 0.75, b: 0.75, r: 0.5, q: 0.35, k: 0.25 } as const;

function control(board: Board, me: Color): Scene {
  const field = new Array<number>(64);
  for (let s = 0; s < 64; s++) {
    let net = 0;
    for (const a of attackers(board, s, me)) net += GRIP[board.cells[a]!.type];
    for (const a of attackers(board, s, flip(me))) net -= GRIP[board.cells[a]!.type];
    field[s] = round(Math.tanh(net * 0.85));
  }
  return { field, marks: [], lines: [] };
}

/* ---------------------------------------------------------------- loose */

/** One ring per piece: full strength when it can be won, half when it is only undefended. */
const looseMarks = (list: Loose[], me: Color): Mark[] =>
  list.map((l) => ({ square: idxToSq(l.sq), tone: tone(l.piece.color, me), kind: "ring", weight: l.loss > 0 ? 1 : 0.5 }));

/* -------------------------------------------------------------- tension */

/** One arrow per capture that can really be made, from the capturing piece to its target. */
function tension(board: Board, me: Color): Scene {
  const lines = COLORS.flatMap((color) =>
    captures(board, color).map((x): Line => {
      const weight = x.gain > 0 ? Math.min(1, 0.6 + x.gain * 0.08) : x.gain === 0 ? 0.4 : 0.15;
      return { from: idxToSq(x.from), to: idxToSq(x.to), tone: tone(color, me), kind: "arrow", weight: round(weight) };
    }),
  );
  return { marks: [], lines };
}

/**
 * Everything that bears on one square, for the square being pointed at: arrows for pieces attacking it, links for
 * pieces defending it, and a "2 v 1" label (attackers v defenders). On an empty square both sides get arrows.
 */
export function attackersScene(fen: string, square: Square, perspective: Color): Scene {
  const board = parseFen(fen);
  const sq = sqToIdx(square);
  const on = board.cells[sq];
  const lines = COLORS.flatMap((color) =>
    (on?.color === color ? defenders(board, sq) : legalAttackers(board, sq, color)).map(
      (from): Line => ({ from: idxToSq(from), to: square, tone: tone(color, perspective), kind: on?.color === color ? "link" : "arrow" }),
    ),
  );
  if (!on || !lines.length) return { marks: [], lines };
  const label = `${force(board, sq, flip(on.color))} v ${force(board, sq, on.color)}`;
  return { marks: [{ square, tone: tone(on.color, perspective), kind: "ring", weight: 0.6, label }], lines };
}

/* ---------------------------------------------------------------- lines */

function drawLines(board: Board, list: SliderLine[], me: Color): Scene {
  const lines: Line[] = [];
  const marks: Mark[] = [];
  for (const l of list) {
    const t = tone(board.cells[l.from]!.color, me);
    lines.push({ from: idxToSq(l.from), to: idxToSq(l.first), tone: t, kind: "ray", weight: l.kind === "hit" ? 0.8 : 1 });
    if (l.behind < 0) continue;
    lines.push({ from: idxToSq(l.first), to: idxToSq(l.behind), tone: t, kind: "xray", weight: 0.7 });
    if (!marks.some((m) => m.square === idxToSq(l.first))) {
      marks.push({ square: idxToSq(l.first), tone: "key", kind: "ring", weight: 0.8 });
    }
  }
  return { marks, lines };
}

/* ---------------------------------------------------------------- holes */

function holesScene(board: Board, me: Color): Scene {
  const marks: Mark[] = [];
  const lines: Line[] = [];
  for (const camp of COLORS) {
    const list = holes(board, camp);
    for (const s of list) marks.push({ square: idxToSq(s), tone: tone(camp, me), kind: "fill", weight: 0.6 });
    for (const o of outposts(board, flip(camp), list)) {
      if (o.occupied) marks.push({ square: idxToSq(o.sq), tone: "key", kind: "ring", weight: o.supported ? 1 : 0.6 });
      else {
        lines.push({
          from: idxToSq(o.piece), to: idxToSq(o.sq), tone: tone(flip(camp), me), kind: "arrow", weight: o.supported ? 0.8 : 0.4,
        });
      }
    }
  }
  return { marks, lines };
}

/* ----------------------------------------------------------------- king */

function kingScene(board: Board, me: Color): Scene {
  const marks: Mark[] = [];
  const lines: Line[] = [];
  for (const color of COLORS) {
    const z = kingZone(board, color);
    if (z.king < 0) continue;
    marks.push({ square: idxToSq(z.king), tone: tone(color, me), kind: "ring", weight: Math.min(1, 0.4 + z.attackers.length * 0.2) });
    for (const s of z.safe) marks.push({ square: idxToSq(s), tone: tone(color, me), kind: "dot" });
    for (const s of z.covered) marks.push({ square: idxToSq(s), tone: "neutral", kind: "dot", weight: 0.4 });
    for (const a of z.attackers) {
      const slider = "brq".includes(board.cells[a.from]!.type);
      lines.push({
        from: idxToSq(a.from), to: idxToSq(a.to), tone: tone(flip(color), me), kind: slider ? "ray" : "arrow",
        weight: a.to === z.king ? 1 : 0.6,
      });
    }
  }
  return { marks, lines };
}

/* ------------------------------------------------------------- skeleton */

function skeleton(board: Board): Scene {
  const marks: Mark[] = [];
  const lines: Line[] = [];
  const dim: Square[] = [];
  for (let s = 0; s < 64; s++) if (board.cells[s] && board.cells[s]!.type !== "p") dim.push(idxToSq(s));
  for (const color of COLORS) {
    const f = pawnFacts(board, color);
    for (const s of f.passed) marks.push({ square: idxToSq(s), tone: "key", kind: "fill", weight: 0.8 });
    for (const s of f.isolated) marks.push({ square: idxToSq(s), tone: "key", kind: "ring", weight: 0.7 });
    for (const s of f.backward) marks.push({ square: idxToSq(s), tone: "key", kind: "dot" });
    for (const [a, b] of f.doubled) lines.push({ from: idxToSq(b), to: idxToSq(a), tone: "key", kind: "link", weight: 0.7 });
    for (const s of f.pawns) {
      for (const d of attackers(board, s, color)) {
        if (board.cells[d]!.type === "p") lines.push({ from: idxToSq(d), to: idxToSq(s), tone: "neutral", kind: "link", weight: 0.4 });
      }
    }
  }
  return { marks, lines, dim };
}

/* ------------------------------------------------------------- registry */

const lens = (id: LensId, key: string, name: string, question: string, draw: (b: Board, me: Color) => Scene): Lens => ({
  id, key, name, question, compute: (fen, perspective) => draw(parseFen(fen), perspective),
});

export const LENSES: Lens[] = [
  lens("control", "1", "Control", "Whose square is this?", control),
  lens("loose", "2", "Loose pieces", "What has nobody looking after it?", (b, me) => ({ marks: looseMarks(looseness(b), me), lines: [] })),
  lens("tension", "3", "Tension", "What can be taken right now, and who comes out ahead?", tension),
  lens("lines", "4", "Lines", "What stands behind the first piece on this line?", (b, me) => drawLines(b, sliderLines(b), me)),
  lens("holes", "5", "Holes", "Which squares can no pawn ever defend again?", holesScene),
  lens("king", "6", "King", "Where could this king run, and who is already looking at it?", kingScene),
  lens("skeleton", "7", "Skeleton", "What do the pawns look like on their own?", skeleton),
];

export function getLens(id: LensId): Lens {
  const found = LENSES.find((l) => l.id === id);
  if (!found) throw new Error(`Unknown lens: ${id}`);
  return found;
}

/* --------------------------------------------------------------- words */

const COUNT = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"];
const count = (n: number, word: string) => `${COUNT[n] ?? n} ${word}${n === 1 ? "" : "s"}`;
export const listOf = (items: string[]): string =>
  items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const nameOf = (p: Piece, sq: number, me: Color) => `${p.color === me ? "your" : "their"} ${PIECE_NAME[p.type]} on ${idxToSq(sq)}`;
const squares = (list: number[]) => listOf(list.map(idxToSq));

/** One plain sentence saying the most useful thing this lens shows. */
export function describeLens(id: LensId, fen: string, perspective: Color): string {
  const b = parseFen(fen);
  const me = perspective;
  const c = b.cells;
  const name = (s: number) => nameOf(c[s]!, s, me);
  switch (id) {
    case "control": {
      const f = control(b, me).field!;
      const mine = f.filter((v) => v > 0.15).length;
      const theirs = f.filter((v) => v < -0.15).length;
      if (!mine && !theirs) return "No squares are controlled by either side.";
      const wing = (from: number, to: number) => f.reduce((n, v, i) => (fileOf(i) >= from && fileOf(i) <= to ? n + v : n), 0);
      const sides: [string, number][] = [["queenside", wing(0, 2)], ["centre", wing(3, 4)], ["kingside", wing(5, 7)]];
      const best = sides.reduce((a, x) => (x[1] > a[1] ? x : a));
      return `You control ${mine} squares and they control ${theirs}${best[1] > 1 ? `, and your grip is firmest on the ${best[0]}` : ""}.`;
    }
    case "loose": {
      const list = looseness(b).sort((x, y) => y.loss - x.loss || VALUE[y.piece.type] - VALUE[x.piece.type]);
      if (!list.length) return "No loose pieces.";
      const top = list[0];
      if (top.loss > 0) {
        const d = force(b, top.sq, top.piece.color);
        const a = force(b, top.sq, flip(top.piece.color));
        return `${cap(name(top.sq))} has ${count(d, "defender")} and ${count(a, "attacker")}, and it can be won.`;
      }
      return list.length === 1
        ? `${cap(name(top.sq))} has no defender.`
        : `${cap(listOf(list.slice(0, 3).map((l) => name(l.sq))))} have no defender.`;
    }
    case "tension": {
      const all = COLORS.flatMap((color) => captures(b, color).map((x) => ({ ...x, color })));
      if (!all.length) return "No captures available.";
      const top = all.reduce((a, x) => (x.gain > a.gain ? x : a));
      if (top.gain > 0) return `${cap(name(top.from))} can take ${name(top.victim)} and come out ahead.`;
      const even = all.filter((x) => x.gain === 0);
      if (!even.length) return "Every capture on the board loses material for the side that makes it.";
      return `${cap(name(even[0].from))} can trade itself for ${name(even[0].victim)}, and no capture wins anything outright.`;
    }
    case "lines": {
      const rank = { pin: 4, skewer: 4, discovery: 3, hit: 2, battery: 1 };
      const list = sliderLines(b).sort((x, y) => rank[y.kind] - rank[x.kind]);
      const top = list[0];
      if (!top) return "No open lines at a king or queen.";
      const who = cap(name(top.from));
      if (top.kind === "hit") return `${who} looks straight at ${name(top.first)}.`;
      if (top.kind === "discovery") return `If ${name(top.first)} moves away, ${name(top.from)} looks at ${name(top.behind)}.`;
      return `${who} looks through ${name(top.first)} at ${name(top.behind)}.`;
    }
    case "holes": {
      const occupied = COLORS.flatMap((color) => outposts(b, color)).filter((o) => o.occupied);
      if (occupied.length) return `${cap(name(occupied[0].sq))} stands on a square no enemy pawn can ever attack.`;
      const theirs = holes(b, flip(me));
      const mine = holes(b, me);
      if (theirs.length) return `No pawn of theirs can ever defend ${squares(theirs.slice(0, 3))}.`;
      if (mine.length) return `No pawn of yours can ever defend ${squares(mine.slice(0, 3))}.`;
      return COLORS.every((color) => pawnFacts(b, color).pawns.length < 4)
        ? "No holes to look for with so few pawns left." : "No holes in either camp.";
    }
    case "king": {
      const zones = COLORS.map((color) => ({ color, z: kingZone(b, color) })).filter((x) => x.z.king >= 0);
      if (!zones.length) return "No kings on this board.";
      const { color, z } = zones.reduce((a, x) => (x.z.attackers.length > a.z.attackers.length ? x : a));
      if (!z.attackers.length) return "No enemy piece looks at either king.";
      const who = color === me ? "Your king" : "Their king";
      const run = z.safe.length ? `can step to ${squares(z.safe)}` : "has nowhere to step";
      return `${who} ${run}, and ${count(z.attackers.length, "enemy piece")} ${z.attackers.length === 1 ? "looks" : "look"} at the squares around it.`;
    }
    case "skeleton": {
      for (const color of [me, flip(me)]) {
        const f = pawnFacts(b, color);
        if (f.passed.length) return `${cap(name(f.passed[0]))} is passed, so no enemy pawn can stop it.`;
      }
      for (const color of [flip(me), me]) {
        const f = pawnFacts(b, color);
        if (f.isolated.length) return `${cap(name(f.isolated[0]))} has no pawn beside it, so only pieces can defend it.`;
        if (f.backward.length) return `${cap(name(f.backward[0]))} has been left behind by its neighbours, so only pieces can defend it.`;
        if (f.doubled.length) return `${color === me ? "You have" : "They have"} two pawns on the ${"abcdefgh"[fileOf(f.doubled[0][0])]} file.`;
      }
      return b.cells.some((p) => p?.type === "p") ? "No passed or weak pawns." : "No pawns on this board.";
    }
  }
}

/** What one move did to the position: new attacks, newly loose pieces and lines that opened. */
export function whatChanged(fenBefore: string, uci: Uci, perspective: Color): Scene & { sentence: string } {
  const ch = moveChange(fenBefore, uci);
  const me = perspective;
  const { cells } = ch.after;
  const drawn = drawLines(ch.after, ch.opened, me);
  const lines: Line[] = [
    ...ch.attacks.map((a): Line => ({ from: idxToSq(a.from), to: idxToSq(a.to), tone: tone(ch.mover, me), kind: "arrow" })),
    ...drawn.lines,
  ];
  const marks: Mark[] = [
    { square: idxToSq(ch.from), tone: "neutral", kind: "dot" },
    ...(ch.newlyLoose.some((l) => l.sq === ch.to) ? [] : [{ square: idxToSq(ch.to), tone: "key", kind: "ring" } as Mark]),
    ...looseMarks(ch.newlyLoose, me),
    ...drawn.marks,
  ];
  const parts: string[] = [];
  const the = (s: number) => nameOf(cells[s]!, s, me);
  const k = kingSquare(cells, flip(ch.mover));
  if (k >= 0 && isAttacked(cells, k, ch.mover)) parts.push(`${the(k)} is in check`);
  const byPiece = new Map<number, number[]>();
  for (const a of ch.attacks) if (a.to !== k) byPiece.set(a.from, [...(byPiece.get(a.from) ?? []), a.to]);
  for (const [from, to] of [...byPiece].slice(0, 2)) parts.push(`${the(from)} now attacks ${listOf(to.map(the))}`);
  const loose = ch.newlyLoose.slice(0, 2).map((l) => the(l.sq));
  if (loose.length) parts.push(`${listOf(loose)} ${loose.length > 1 ? "are" : "is"} loose now`);
  if (!parts.length && ch.opened.length) parts.push(`a line opened for ${the(ch.opened[0].from)}`);
  const sentence = parts.length
    ? `${cap(listOf(parts))}.`
    : `Nothing new is attacked after ${COLOR_NAME[ch.mover]}'s move, and nothing was left loose.`;
  return { marks, lines, sentence };
}

