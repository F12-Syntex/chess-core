import { Chess } from "chess.js";
import type { Color, Line, Mark, PieceSymbol, Scene, SightDrillId, SightItem, Square, Tone, Uci } from "../types";
import {
  COLOR_NAME, PIECE_NAME, VALUE, attackers, attacksFrom, fileOf, flip, idxToSq, isAttacked, keepsKingSafe,
  kingSquare, parseFen, rankOf, relRank, sqToIdx, toFen, xrayAttackers, type Board, type Cells, type Piece,
} from "../vision/board";
import {
  captures, centralAdvance, defenders, disputedHoles, holes, kingZone, looseness, moveChange, openFiles, pawnFacts, pawnPushes,
} from "../vision/facts";
import { getLens, listOf } from "../vision/lenses";
import { getDrill } from "./drills";
import { rankMoves } from "./moves";
import { choice, hash, pick, shuffle, type Rng } from "./util";

export interface SightOptions {
  /** For `line`: moves to follow instead of generated ones. For `delta`: the first one is the move played. */
  line?: Uci[];
}

const word: Record<Color, string> = { w: "white", b: "black" };
const pieceName = (p: Piece) => `${word[p.color]} ${PIECE_NAME[p.type]}`;
const named = (b: Board, s: number) => `the ${pieceName(b.cells[s]!)} on ${idxToSq(s)}`;
const sortSq = (list: Iterable<number>) => [...new Set(list)].sort((a, b) => a - b);
const toSquares = (list: Iterable<number>): Square[] => sortSq(list).map(idxToSq);
/** Easy, medium or hard limit by rating. */
const byRating = (rating: number, ...steps: number[]) => steps[Math.max(0, Math.min(steps.length - 1, Math.floor((rating - 900) / 300)))];
const ringed = (list: number[], tone: Tone): Mark[] => list.map((s) => ({ square: idxToSq(s), tone, kind: "ring" }));

const makeId = (drill: SightDrillId, ...parts: string[]) => `${drill}:${hash(parts.join("|"))}`;

const checked = (b: Board, c: Color) => {
  const k = kingSquare(b, c);
  return k >= 0 && isAttacked(b.cells, k, flip(c));
};
const hasBothKings = (b: Board) => kingSquare(b, "w") >= 0 && kingSquare(b, "b") >= 0;
const epPossible = (b: Board) => b.ep >= 0 && attackers(b, b.ep, b.turn).some((s) => b.cells[s]!.type === "p");

/** The count a player does in their head: ignores pins, cheapest piece first, king last. */
function simpleCount(cells: Cells, sq: number, by: Color): number {
  const c = cells.slice();
  const run = (side: Color): number => {
    const list = attackers(c, sq, side).sort((a, b) => VALUE[c[a]!.type] - VALUE[c[b]!.type]);
    if (!list.length) return 0;
    const from = list[0];
    if (c[from]!.type === "k" && attackers(c, sq, flip(side)).length) return 0;
    const value = VALUE[c[sq]!.type];
    c[sq] = c[from];
    c[from] = null;
    return Math.max(0, value - run(flip(side)));
  };
  return run(by);
}

/**
 * True when a sensible player could argue with the count on this square: a pin or hidden defender decides it,
 * or the profit is only a pawn's worth of piece trading.
 */
function arguable(b: Board, sq: number, gain: number): boolean {
  const p = b.cells[sq]!;
  if (gain > 0 !== simpleCount(b.cells, sq, flip(p.color)) > 0) return true;
  return p.type !== "p" && gain > 0 && gain < 2;
}

/* ------------------------------------------------------------- loose */

type Maker = (fen: string, rng: Rng, rating: number, opts: SightOptions) => SightItem | null;

const loose: Maker = (fen, rng, rating) => {
  const b = parseFen(fen);
  if (!hasBothKings(b) || checked(b, "w") || checked(b, "b") || epPossible(b)) return null;
  const list = looseness(b);
  const loss = new Map(list.map((l) => [l.sq, l.loss]));
  for (let s = 0; s < 64; s++) {
    const p = b.cells[s];
    if (!p || p.type === "k") continue;
    if (arguable(b, s, loss.get(s) ?? 0)) return null;
    if (p.type === "p") continue;
    const plain = attackers(b, s, p.color).length === 0;
    if (plain !== (defenders(b, s).length === 0)) return null;
    // Defended through the attacker: some would call it defended, some would not.
    const enemy = attackers(b, s, flip(p.color));
    if (plain && xrayAttackers(b, s, p.color).some((x) => enemy.includes(x.through))) return null;
  }
  if (list.length > byRating(rating, 3, 4, 5, 6, 8)) return null;
  if (!list.length && rng() > 0.12) return null;
  const orientation = b.turn;
  const squares = toSquares(list.map((l) => l.sq));
  const rule = "A loose piece is one that nothing defends, or one that can be won on its square.";
  return {
    id: makeId("loose", fen), drill: "loose", fen, orientation,
    prompt:
      "Tap every loose piece, on both sides. Loose means nothing defends it, or the other side could win it by capturing now. A pawn counts only if it can be won. There may be none.",
    answer: { kind: "squares", squares },
    reveal: getLens("loose").compute(fen, orientation),
    explain: list.length
      ? `${rule} Here ${list.length === 1 ? "that is" : "those are"} ${listOf(sortSq(list.map((l) => l.sq)).map((s) => named(b, s)))}.`
      : `${rule} Here every piece is protected, so there is nothing to tap.`,
  };
};

/* ----------------------------------------------------------- contact */

const contact: Maker = (fen, _rng, rating) => {
  const b = parseFen(fen);
  if (!hasBothKings(b) || epPossible(b)) return null;
  const me = b.turn;
  const best = new Map<number, { from: number; gain: number }>();
  for (const x of captures(b, me)) {
    if (x.gain > (best.get(x.victim)?.gain ?? -Infinity)) best.set(x.victim, x);
  }
  for (let s = 0; s < 64; s++) {
    const p = b.cells[s];
    if (p && p.color !== me && p.type !== "k" && arguable(b, s, Math.max(0, best.get(s)?.gain ?? 0))) return null;
  }
  const wins = [...best].filter(([, x]) => x.gain > 0);
  if (!wins.length || wins.length > byRating(rating, 2, 3, 4, 5)) return null;
  const squares = wins.map(([s]) => s);
  return {
    id: makeId("contact", fen), drill: "contact", fen, orientation: me,
    prompt: `${COLOR_NAME[me]} to move. Tap every ${word[flip(me)]} piece or pawn you can win by capturing it now. Even trades do not count.`,
    answer: { kind: "squares", squares: toSquares(squares) },
    reveal: {
      marks: ringed(squares, "theirs"),
      lines: wins.map(([s, x]): Line => ({ from: idxToSq(x.from), to: idxToSq(s), tone: "mine", kind: "arrow" })),
    },
    explain: `You come out ahead after every recapture on that square. That works for ${listOf(sortSq(squares).map((s) => named(b, s)))}.`,
  };
};

/* ------------------------------------------------------------- delta */

const pinsMatter = (b: Board, color: Color) =>
  b.cells.some((p, s) => p?.color === color && p.type !== "k" && (attackers(b, s, color).length === 0) !== (defenders(b, s).length === 0));

const delta: Maker = (fen, rng, rating, opts) => {
  const chess = load(fen);
  if (!chess) return null;
  const legal = chess.moves({ verbose: true });
  const options = opts.line?.length
    ? legal.filter((m) => m.lan === opts.line![0])
    : shuffle(rankMoves(chess, rng).slice(0, 8), rng);
  const max = byRating(rating, 2, 3, 4, 5);
  for (const m of options) {
    if (m.promotion || m.san.startsWith("O-O") || m.isEnPassant() || m.san.includes("#")) continue;
    const ch = moveChange(fen, m.lan);
    const { before, after, mover } = ch;
    if (pinsMatter(before, mover) || pinsMatter(after, mover)) continue;
    // The moved piece itself standing unprotected, or keeping an old target, could be argued either way.
    if (!attackers(after, ch.to, mover).length) continue;
    const old = attacksFrom(before, ch.from);
    if (attacksFrom(after, ch.to).some((t) => old.includes(t) && after.cells[t] && after.cells[t]!.color !== mover)) continue;
    // An attack by a pinned piece is not a real threat.
    if (ch.attacks.some((a) => after.cells[a.to]!.type !== "k" && !keepsKingSafe(after.cells, a.from, a.to))) continue;
    const hit = sortSq(ch.attacks.map((a) => a.to));
    const bare = sortSq(ch.unprotected);
    const squares = toSquares([...hit, ...bare]);
    if (!squares.length || squares.length > max) continue;
    const them = flip(mover);
    const parts = [
      hit.length ? `${listOf(hit.map((s) => named(after, s)))} ${hit.length > 1 ? "have" : "has"} a new attacker` : "",
      bare.length ? `${listOf(bare.map((s) => named(after, s)))} lost ${bare.length > 1 ? "their" : "its"} last defender` : "",
    ].filter(Boolean);
    return {
      id: makeId("delta", fen, m.lan), drill: "delta", fen: m.after, orientation: them,
      prompt: `${COLOR_NAME[mover]} just played ${m.san}. Tap every ${word[them]} piece with a new attacker, and every ${word[mover]} piece that just lost its last defender. Pawns count, and so does a king in check.`,
      answer: { kind: "squares", squares },
      setup: { fenBefore: fen, uci: m.lan, san: m.san },
      reveal: {
        marks: [{ square: m.to, tone: "key", kind: "ring" }, ...ringed(hit, "mine"), ...ringed(bare, "theirs")],
        lines: ch.attacks.map((a): Line => ({ from: idxToSq(a.from), to: idxToSq(a.to), tone: "theirs", kind: "arrow" })),
      },
      explain: `After ${m.san}, ${parts.join(", and ")}.`,
    };
  }
  return null;
};

/* ------------------------------------------------------------ escape */

const canCastleSoon = (b: Board, c: Color) => (c === "w" ? /[KQ]/ : /[kq]/).test(b.castling);

const escape: Maker = (fen, rng) => {
  const b = parseFen(fen);
  if (!hasBothKings(b)) return null;
  // The other king is fair game too, unless a check has to be answered first.
  const sides: Color[] = checked(b, b.turn) ? [b.turn] : shuffle([b.turn, flip(b.turn)], rng);
  for (const color of sides) {
    if (canCastleSoon(b, color)) continue;
    const z = kingZone(b, color);
    if (!z.safe.length || !z.covered.length) continue;
    const orientation = b.turn;
    const theirs = color !== b.turn;
    return {
      id: makeId("escape", fen, color), drill: "escape", fen, orientation,
      prompt: `Tap every square the ${word[color]} king could step to${theirs ? ` if it were ${COLOR_NAME[color]}'s move` : ""}. Taking an unprotected piece counts.`,
      answer: { kind: "squares", squares: toSquares(z.safe) },
      reveal: {
        marks: [
          { square: idxToSq(z.king), tone: theirs ? "theirs" : "mine", kind: "ring" },
          ...z.safe.map((s): Mark => ({ square: idxToSq(s), tone: theirs ? "theirs" : "mine", kind: "dot" })),
          ...z.covered.map((s): Mark => ({ square: idxToSq(s), tone: "neutral", kind: "dot", weight: 0.4 })),
        ],
        lines: guardsOf(b, z.covered, color),
      },
      explain: `The king can step to ${listOf(toSquares(z.safe))}, while ${listOf(toSquares(z.covered))} ${z.covered.length > 1 ? "are" : "is"} guarded. A pinned piece still guards squares against a king.`,
    };
  }
  return null;
};

/** One line per guarded square, from the piece that guards it. The king is lifted off so long lines run through it. */
function guardsOf(b: Board, covered: number[], color: Color): Line[] {
  const c = b.cells.slice();
  c[kingSquare(c, color)] = null;
  return covered.flatMap((s): Line[] => {
    const from = attackers(c, s, flip(color))[0];
    if (from === undefined) return [];
    const tone: Tone = color === b.turn ? "theirs" : "mine";
    return [{ from: idxToSq(from), to: idxToSq(s), tone, kind: "brq".includes(c[from]!.type) ? "ray" : "arrow", weight: 0.6 }];
  });
}

/* ------------------------------------------------------------- holes */

const holesDrill: Maker = (fen, _rng, rating) => {
  const b = parseFen(fen);
  for (const orientation of [b.turn, flip(b.turn)]) {
    const camp = flip(orientation);
    if (disputedHoles(b, camp).length) continue;
    const list = holes(b, camp);
    if (!list.length || list.length > byRating(rating, 3, 4, 5, 6)) continue;
    const ranks = camp === "b" ? "fifth and sixth" : "third and fourth";
    const squares = toSquares(list);
    return {
      id: makeId("holes", fen, camp), drill: "holes", fen, orientation,
      prompt: `Tap the holes in ${COLOR_NAME[camp]}'s camp, on the ${ranks} ranks from the b file to the g file. A hole has no pawn on it, and no ${word[camp]} pawn can ever defend it by moving straight ahead.`,
      answer: { kind: "squares", squares },
      reveal: { marks: list.map((s): Mark => ({ square: idxToSq(s), tone: "theirs", kind: "fill", weight: 0.7 })), lines: [] },
      explain: `The ${word[camp]} pawns beside ${listOf(squares)} are gone or have moved too far up, so they can never guard ${squares.length > 1 ? "those squares" : "that square"}. Captures that move a pawn to another file are left out.`,
    };
  }
  return null;
};

/* -------------------------------------------------------------- line */

function load(fen: string): Chess | null {
  try {
    const c = new Chess(fen);
    return c.isGameOver() ? null : c;
  } catch {
    return null;
  }
}

const line: Maker = (fen, rng, rating, opts) => {
  const chess = load(fen);
  if (!chess) return null;
  const start = parseFen(fen);
  const wanted = Math.max(2, Math.min(6, 2 + Math.floor((rating - 900) / 200)));
  const plies = opts.line ? Math.min(wanted, opts.line.length) : wanted;
  if (plies < 2) return null;
  const sans: string[] = [];
  /** Where each piece standing now began. */
  let origin = start.cells.map((p, i) => (p ? i : -1));
  const visited = new Map<number, number[]>();
  const touched: number[] = [];
  const promoted = new Set<number>();
  let last: string | undefined;
  let prev: string | undefined;
  for (let i = 0; i < plies; i++) {
    let m;
    if (opts.line) {
      m = chess.moves({ verbose: true }).find((x) => x.lan === opts.line![i]);
    } else {
      const ranked = rankMoves(chess, rng, prev);
      m = ranked[0];
    }
    if (!m) return null;
    const next = origin.slice();
    const from = sqToIdx(m.from);
    const to = sqToIdx(m.to);
    if (m.isEnPassant()) next[to + (m.color === "w" ? 8 : -8)] = -1;
    next[to] = origin[from];
    next[from] = -1;
    if (m.san.startsWith("O-O")) {
      const [rookFrom, rookTo] = m.to[0] === "g" ? [from + 3, from + 1] : [from - 4, from - 1];
      next[rookTo] = origin[rookFrom];
      next[rookFrom] = -1;
      visited.set(origin[rookFrom], [rookFrom, rookTo]);
      touched.push(rookFrom, rookTo);
    }
    if (m.promotion) promoted.add(origin[from]);
    visited.set(origin[from], [...(visited.get(origin[from]) ?? [from]), to]);
    touched.push(from, to);
    origin = next;
    sans.push(m.san);
    chess.move(m);
    prev = last;
    last = m.to;
  }
  const end = parseFen(chess.fen());
  const reveal = (squares: number[], lines: Line[] = []): Scene => ({ marks: ringed(squares, "key"), lines });
  type Q = { prompt: string; answer: NonNullable<ReturnType<typeof choice>>; reveal: Scene; explain: string };

  const where = (): Q | null => {
    const moved = shuffle([...visited.keys()].filter((o) => origin.includes(o) && !promoted.has(o)), rng);
    moved.sort((a, b) => VALUE[start.cells[b]!.type] + visited.get(b)!.length * 2 - VALUE[start.cells[a]!.type] - visited.get(a)!.length * 2);
    for (const o of moved.slice(0, 2)) {
      const p = start.cells[o]!;
      const now = origin.indexOf(o);
      const alone = start.cells.filter((x) => x === p).length === 1 && end.cells.filter((x) => x === p).length === 1;
      const wrong = [...visited.get(o)!, ...touched, ...attacksFrom(start, o), ...attacksFrom(end, now)].filter((s) => s !== now);
      // Squares it really passed through make the best wrong answers.
      const good = [...new Set(wrong)].slice(0, 5).map(idxToSq);
      const a = choice(idxToSq(now), good, rng);
      if (!a) continue;
      const who = alone ? `the ${pieceName(p)}` : `the ${pieceName(p)} that started on ${idxToSq(o)}`;
      return {
        prompt: `Where is ${who} now?`, answer: a, reveal: reveal([now]),
        explain: `After the last move, ${who} is on ${idxToSq(now)}.`,
      };
    }
    return null;
  };

  const attack = (): Q | null => {
    const targets = shuffle(sortSq(touched.concat([27, 28, 35, 36])), rng);
    for (const sq of targets) {
      const t = end.cells[sq];
      for (const color of t ? [flip(t.color)] : shuffle<Color>(["w", "b"], rng)) {
        const by = attackers(end, sq, color);
        // Only a line that changed the attackers is worth asking about.
        if (by.length !== 1 || t?.type === "k" || !keepsKingSafe(end.cells, by[0], sq)) continue;
        const was = start.cells[origin[by[0]]] && attacksFrom(start, origin[by[0]]).includes(sq) && origin[by[0]] === by[0];
        if (was) continue;
        const hidden = xrayAttackers(end, sq, color).map((x) => x.from);
        const label = (s: number) => `The ${PIECE_NAME[end.cells[s]!.type]} on ${idxToSq(s)}`;
        const others = end.cells.flatMap((p, s) => (p?.color === color && s !== by[0] && !hidden.includes(s) ? [s] : []));
        const officers = others.filter((s) => end.cells[s]!.type !== "p" && end.cells[s]!.type !== "k");
        const a = choice(label(by[0]), (officers.length >= 3 ? officers : others).map(label), rng);
        if (!a) continue;
        return {
          prompt: `Which ${word[color]} piece attacks ${idxToSq(sq)} now?`, answer: a,
          reveal: reveal([sq], [{ from: idxToSq(by[0]), to: idxToSq(sq), tone: color === start.turn ? "mine" : "theirs", kind: "arrow" }]),
          explain: `${label(by[0])} is the only ${word[color]} piece that attacks ${idxToSq(sq)} after the last move.`,
        };
      }
    }
    return null;
  };

  const stands = (): Q | null => {
    const sq = pick(sortSq(touched), rng);
    const label = (p: Piece | null) => (p ? `A ${pieceName(p)}` : "Nothing");
    const seen = sortSq(touched).flatMap((s) => [start.cells[s], end.cells[s]]).map(label);
    const wrong = [...new Set([label(start.cells[sq]), "Nothing", ...seen, "A white pawn", "A black pawn", "A white knight", "A black bishop"])]
      .filter((w) => w !== label(end.cells[sq])).slice(0, 3);
    const a = choice(label(end.cells[sq]), wrong, rng);
    return a && {
      prompt: `What stands on ${idxToSq(sq)} now?`, answer: a, reveal: reveal([sq]),
      explain: end.cells[sq]
        ? `After the last move, ${idxToSq(sq)} holds ${label(end.cells[sq]).toLowerCase()}.`
        : `After the last move, ${idxToSq(sq)} is empty.`,
    };
  };

  for (const ask of shuffle([where, attack, stands], rng)) {
    const q = ask();
    if (!q) continue;
    return {
      id: makeId("line", fen, sans.join(" "), q.prompt), drill: "line", fen, orientation: start.turn,
      prompt: `Follow the moves in your head. ${q.prompt}`,
      answer: q.answer, sanLine: sans, fenAfter: chess.fen(), reveal: q.reveal, explain: q.explain,
    };
  }
  return null;
};

/* ----------------------------------------------------------- rebuild */

const distance = (a: number, b: number) => Math.max(Math.abs(fileOf(a) - fileOf(b)), Math.abs(rankOf(a) - rankOf(b)));

interface Cluster { squares: number[]; what: string }

/** Groups that belong together: a king's shelter, a pawn chain, or everything aimed at one contested square. */
function clusters(b: Board): Cluster[] {
  const c = b.cells;
  const out: Cluster[] = [];
  const add = (squares: number[], what: string) => {
    const list = [...new Set(squares)].filter((s) => c[s] && c[s]!.type !== "k");
    if (list.length >= 4) out.push({ squares: list, what });
  };
  for (const color of ["w", "b"] as Color[]) {
    const k = kingSquare(b, color);
    if (k >= 0) {
      const near: number[] = [];
      for (let s = 0; s < 64; s++) if (c[s]?.color === color && distance(s, k) <= 2) near.push(s);
      add(near.sort((x, y) => distance(x, k) - distance(y, k)), `the pieces and pawns that shelter the ${word[color]} king`);
    }
    const own = pawnFacts(b, color).pawns;
    const seen = new Set<number>();
    for (const p of own) {
      if (seen.has(p)) continue;
      const group = [p];
      seen.add(p);
      for (const g of group) {
        for (const o of own) {
          if (!seen.has(o) && Math.abs(fileOf(o) - fileOf(g)) === 1 && Math.abs(rankOf(o) - rankOf(g)) <= 1) {
            seen.add(o);
            group.push(o);
          }
        }
      }
      add(group, `the ${word[color]} pawns that stand side by side or guard each other`);
    }
  }
  for (let s = 0; s < 64; s++) {
    if (!c[s] || c[s]!.type === "k") continue;
    const att = attackers(b, s, flip(c[s]!.color));
    if (att.length) add([s, ...att, ...attackers(b, s, c[s]!.color)], `${named(b, s)} with everything that attacks or defends it`);
  }
  return out;
}

const rebuild: Maker = (fen, rng, rating) => {
  const b = parseFen(fen);
  if (!hasBothKings(b)) return null;
  const size = byRating(rating, 4, 5, 6, 7);
  const list = clusters(b);
  if (!list.length) return null;
  const group = pick(list, rng);
  const chosen = sortSq(group.squares.slice(0, size));
  const whole = group.squares.length <= size;
  const left = b.cells.slice();
  for (const s of chosen) left[s] = null;
  const pieces = chosen.map((s) => ({ square: idxToSq(s), type: b.cells[s]!.type as PieceSymbol, color: b.cells[s]!.color }));
  return {
    id: makeId("rebuild", fen, chosen.join()), drill: "rebuild", fen: toFen(left, b.turn), orientation: b.turn,
    prompt: `Put back the ${pieces.length} missing pieces.`,
    answer: { kind: "rebuild", pieces },
    fenAfter: fen,
    exposeMs: byRating(rating, 7000, 6000, 5000, 4000, 3000) + chosen.length * 500,
    reveal: { marks: ringed(chosen, "key"), lines: [] },
    explain: `Remember them as one group: ${whole ? "" : "part of "}${group.what}.`,
  };
};

/* ---------------------------------------------------------- skeleton */

const skeletonDrill: Maker = (fen, rng) => {
  const full = parseFen(fen);
  if (!hasBothKings(full)) return null;
  const cells = full.cells.map((p) => (p && (p.type === "p" || p.type === "k") ? p : null));
  type Q = { prompt: string; answer: NonNullable<ReturnType<typeof choice>>; marks: Mark[]; lines?: Line[]; explain: string; turn?: Color };
  const bare: Board = { cells, turn: full.turn, castling: "-", ep: -1 };
  const w = pawnFacts(bare, "w");
  const bl = pawnFacts(bare, "b");
  if (w.pawns.length + bl.pawns.length < 6) return null;
  const key = (list: number[]): Mark[] => list.map((s) => ({ square: idxToSq(s), tone: "key", kind: "ring" }));

  const passed = (): Q | null => {
    if (!w.passed.length && !bl.passed.length && rng() > 0.25) return null;
    const right = w.passed.length ? (bl.passed.length ? "Both sides" : "White") : bl.passed.length ? "Black" : "Neither side";
    const all = [...w.passed, ...bl.passed];
    const rule = "A passed pawn has no enemy pawn in front of it, on its own file or the files beside it.";
    return {
      prompt: "Which side has a passed pawn?", marks: key(all),
      answer: choice(right, ["White", "Black", "Both sides", "Neither side"], rng)!,
      explain: all.length ? `${rule} Here ${all.length > 1 ? "those are" : "that is"} ${listOf(all.map((s) => named(bare, s)))}.` : `${rule} Here every pawn still has one in its way.`,
    };
  };

  const open = (): Q | null => {
    const files = openFiles(bare);
    if (files.length !== 1) return null;
    const label = (f: number) => `The ${"abcdefgh"[f]} file`;
    const half = [0, 1, 2, 3, 4, 5, 6, 7].filter((f) => f !== files[0]);
    // Half open files are the tempting ones, so they go first.
    const sided = half.filter((f) => !w.pawns.some((p) => fileOf(p) === f) || !bl.pawns.some((p) => fileOf(p) === f));
    const wrong = [...shuffle(sided, rng), ...shuffle(half.filter((f) => !sided.includes(f)), rng)].slice(0, 3);
    return {
      prompt: "Which file is open?", answer: choice(label(files[0]), wrong.map(label), rng)!,
      marks: [1, 2, 3, 4, 5, 6, 7, 8].map((r): Mark => ({ square: idxToSq((8 - r) * 8 + files[0]), tone: "key", kind: "fill", weight: 0.5 })),
      explain: `An open file has no pawn of either colour, and only the ${"abcdefgh"[files[0]]} file is empty of pawns.`,
    };
  };

  const isolated = (): Q | null => {
    const all = [...w.isolated, ...bl.isolated];
    if (all.length !== 1) return null;
    const label = (s: number) => `The ${word[bare.cells[s]!.color]} pawn on ${idxToSq(s)}`;
    const wrong = [...w.pawns, ...bl.pawns].filter((s) => s !== all[0]).map(label);
    const answer = choice(label(all[0]), wrong, rng);
    return answer && {
      prompt: "Which pawn is isolated?", answer, marks: key(all),
      explain: `An isolated pawn has no pawn of its own colour on the files beside it. Only ${named(bare, all[0])} stands alone like that.`,
    };
  };

  const space = (): Q | null => {
    const a = centralAdvance(bare, "w");
    const z = centralAdvance(bare, "b");
    const mirrored = w.pawns.length === bl.pawns.length && w.pawns.every((p) => bare.cells[p ^ 56]?.color === "b");
    if (a === z ? !mirrored : Math.abs(a - z) < 2) return null;
    const right = a === z ? "Neither, it is equal" : a > z ? "White" : "Black";
    const centre = [...w.pawns, ...bl.pawns].filter((p) => fileOf(p) >= 2 && fileOf(p) <= 5 && relRank(p, bare.cells[p]!.color) > 2);
    return {
      prompt: "Which side has more space? Add up how far the pawns on the c, d, e and f files have moved forward.",
      answer: choice(right, ["White", "Black", "Neither, it is equal"], rng, 3)!, marks: key(centre),
      explain: `White's centre pawns have moved ${a} step${a === 1 ? "" : "s"} forward and Black's have moved ${z}. More steps means more room behind them for the pieces.`,
    };
  };

  const breaks = (): Q | null => {
    const side = full.turn;
    // With only kings and pawns left, the other king must not be standing in check.
    if (checked(bare, flip(side)) || checked(bare, side)) return null;
    const pushes = pawnPushes(bare, side).filter((p) => relRank(p.to, side) < 8);
    const hits = pushes.filter((p) => p.hits.length);
    const quiet = pushes.filter((p) => !p.hits.length);
    if (!hits.length || quiet.length < 3) return null;
    const right = pick(hits, rng);
    const answer = choice(idxToSq(right.to), quiet.map((p) => idxToSq(p.to)), rng);
    return answer && {
      prompt: `Which pawn break can ${COLOR_NAME[side]} play? A break is a pawn move that attacks an enemy pawn.`, answer,
      marks: key([right.to]), lines: [{ from: idxToSq(right.from), to: idxToSq(right.to), tone: "mine", kind: "arrow" }],
      explain: `The move ${idxToSq(right.to)} attacks ${listOf(right.hits.map((s) => named(bare, s)))}. The other moves touch no enemy pawn.`,
    };
  };

  for (const ask of shuffle([passed, open, isolated, space, breaks], rng)) {
    const q = ask();
    if (!q) continue;
    const shown = toFen(cells, full.turn);
    const base = getLens("skeleton").compute(shown, full.turn);
    return {
      id: makeId("skeleton", shown, q.prompt), drill: "skeleton", fen: shown, orientation: full.turn,
      prompt: q.prompt, answer: q.answer, fenAfter: fen,
      reveal: { marks: q.marks, lines: [...base.lines.filter((l) => l.tone === "neutral"), ...(q.lines ?? [])], dim: base.dim },
      explain: q.explain,
    };
  }
  return null;
};

/* ------------------------------------------------------------ public */

const MAKERS: Record<SightDrillId, Maker> = { loose, contact, delta, escape, holes: holesDrill, line, rebuild, skeleton: skeletonDrill };

/** Null when this position would make a trivial, crowded or arguable question. */
export function makeSightItem(drill: SightDrillId, fen: string, rng: Rng, rating: number, opts: SightOptions = {}): SightItem | null {
  getDrill(drill);
  return MAKERS[drill](fen, rng, rating, opts);
}

/** Up to `count` items, each from a different position. Fewer when the positions run out. */
export function sightItems(drill: SightDrillId, fens: string[], count: number, rng: Rng, rating: number): SightItem[] {
  const out: SightItem[] = [];
  const ids = new Set<string>();
  for (const fen of shuffle(fens, rng)) {
    if (out.length >= count) break;
    const item = makeSightItem(drill, fen, rng, rating);
    if (!item || ids.has(item.id)) continue;
    ids.add(item.id);
    out.push(item);
  }
  return out;
}
