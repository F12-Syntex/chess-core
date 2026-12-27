/** Measures how far a position is from the anchor of its motif, and says what changed in plain words. */
import type { Color, Exercise, MotifId, Phase, Square } from "../types";
import {
  PIECE_NAME,
  type Pos,
  balance,
  direction,
  fileOf,
  idx,
  inCheck,
  isMate,
  kingOf,
  officers,
  other,
  parseFen,
  play,
  rowOf,
  typeOf,
} from "../motifs/board";
import { joinWords } from "../motifs/detect";

export function phaseOf(pos: Pos): Phase {
  const total = officers(pos);
  const queens = pos.b.filter((p) => p.toLowerCase() === "q").length;
  const count = pos.b.filter((p) => p && !"pk".includes(p.toLowerCase())).length;
  if (total <= 20 || count <= 3 || (queens === 0 && total <= 26)) return "endgame";
  return pos.full <= 10 && total >= 54 ? "opening" : "middlegame";
}

export interface Features {
  /** Who does it. */
  piece: string;
  /** Who it happens to, in role order. */
  targets: string;
  prelude: "none" | "forcing" | "quiet";
  /** Solver moves before the motif. */
  depth: number;
  wing: "queenside" | "centre" | "kingside";
  king: "queenside" | "centre" | "kingside" | "open";
  dir: "" | "rank" | "file" | "diagonal";
  phase: Phase;
  result: "mate" | "material";
  side: Color;
  officers: number;
  pawns: "locked" | "open" | "mixed";
  /** Solver gives something up on the key move. */
  sacrifice: boolean;
}

const wingOf = (s: number): Features["wing"] => (fileOf(s) <= 2 ? "queenside" : fileOf(s) >= 5 ? "kingside" : "centre");

const LINE_ROLES: Partial<Record<MotifId, [string, string]>> = {
  pin: ["attacker", "behind"],
  skewer: ["attacker", "behind"],
  discovered: ["slider", "target"],
  "double-check": ["slider", "king"],
  xray: ["slider", "target"],
  "back-rank": ["attacker", "king"],
};

function pawnType(pos: Pos): Features["pawns"] {
  let rams = 0;
  let centre = 0;
  for (let s = 0; s < 64; s++) {
    if (fileOf(s) < 2 || fileOf(s) > 5) continue;
    if (pos.b[s] === "P" && pos.b[s - 8] === "p") rams++;
    if (pos.b[s].toLowerCase() === "p" && (fileOf(s) === 3 || fileOf(s) === 4)) centre++;
  }
  return rams >= 2 ? "locked" : centre <= 1 ? "open" : "mixed";
}

export function featuresOf(ex: Pick<Exercise, "fen" | "line" | "motif" | "keyPly" | "roles">): Features {
  const start = parseFen(ex.fen);
  const before = ex.line.slice(0, ex.keyPly).reduce(play, start);
  const key = ex.line[ex.keyPly];
  const after = play(before, key);
  const end = ex.line.slice(ex.keyPly).reduce(play, before);
  const me = start.turn;
  const t = (s: Square, pos = after) => PIECE_NAME[typeOf(pos.b[idx(s)])] ?? "";
  const r = ex.roles;
  const from = key.slice(0, 2) as Square;
  const to = key.slice(2, 4) as Square;
  const mover = t(from, before);
  const names: Record<MotifId, () => [string, string[]]> = {
    hanging: () => [mover, [t(to, before)]],
    fork: () => [t(to), r.target.map((s) => t(s))],
    pin: () => [t(r.attacker[0]), [t(r.pinned[0]), t(r.behind[0])]],
    skewer: () => [t(to), [t(r.front[0]), t(r.behind[0])]],
    discovered: () => [`${mover} in front of a ${t(r.slider[0])}`, [t(r.target[0])]],
    "double-check": () => [`${mover} in front of a ${t(r.slider[0])}`, []],
    "remove-defender": () => [mover, [t(r.defender[0], before), t(r.target[0], before) || "square"]],
    deflection: () => [t(to), [t(r.defender[0]), isMate(end) ? "mate" : t(r.target[0]) || "square"]],
    attraction: () => [t(to), [t(r.target[0])]],
    trapped: () => [t(to), [t(r.target[0])]],
    "back-rank": () => [t(to), []],
    intermezzo: () => [t(to), [t(r.waiting[0]), t(r.target[0])]],
    xray: () => [t(r.slider[0]), [t(r.through[0])]],
    promotion: () => [PIECE_NAME[(key[4] ?? "q") as "q"], [from[0] === to[0] ? "push" : "capture"]],
  };
  const [piece, targets] = names[ex.motif]();

  let quiet = false;
  for (let i = 0; i < ex.keyPly; i += 2) {
    const p = ex.line.slice(0, i).reduce(play, start);
    const n = play(p, ex.line[i]);
    if (!p.b[idx(ex.line[i].slice(2, 4))] && !inCheck(n)) quiet = true;
  }
  const lineRoles = LINE_ROLES[ex.motif];
  let dir: Features["dir"] = "";
  if (lineRoles) {
    const d = Math.abs(direction(idx(r[lineRoles[0]][0]), idx(r[lineRoles[1]][0])));
    dir = d === 1 ? "rank" : d === 8 ? "file" : d ? "diagonal" : "";
  }
  const k = kingOf(before, other(me));
  const homeRow = me === "w" ? 0 : 7;
  const nearHome = Math.abs(rowOf(k) - homeRow) <= 1;
  return {
    piece,
    targets: targets.join("+"),
    prelude: ex.keyPly === 0 ? "none" : quiet ? "quiet" : "forcing",
    depth: ex.keyPly / 2,
    wing: wingOf(idx(to)),
    king: !nearHome ? "open" : wingOf(k),
    dir,
    phase: phaseOf(start),
    result: isMate(end) ? "mate" : "material",
    side: me,
    officers: officers(start),
    pawns: pawnType(start),
    sacrifice: balance(after, me) - balance(before, me) === 0 && ["attraction", "deflection"].includes(ex.motif),
  };
}

/** Weight of each difference. They add up to 1 for a motif that runs along a line. */
const W = { piece: 0.2, targets: 0.15, prelude: 0.24, phase: 0.12, wing: 0.07, king: 0.06, dir: 0.05, result: 0.05, crowd: 0.03, pawns: 0.03 };

const an = (n: string) => (/^[aeiou]/.test(n) ? `an ${n}` : `a ${n}`);

function targetWords(motif: MotifId, f: Features): string {
  const t = f.targets.split("+");
  const counted = [...new Set(t)].map((n) => (t.filter((x) => x === n).length > 1 ? `two ${n}s` : an(n)));
  switch (motif) {
    case "fork":
      return `the targets are ${joinWords(counted)}`;
    case "pin":
      return t[1] === t[0] ? `${an(t[0])} is stuck` : `${an(t[0])} is stuck in front of ${an(t[1])}`;
    case "skewer":
      return `${an(t[0])} stands in front of ${an(t[1])}`;
    case "discovered":
      return `the line opens on ${an(t[0])}`;
    case "hanging":
      return `the hanging piece is ${an(t[0])}`;
    case "trapped":
      return `the caught piece is ${an(t[0])}`;
    case "remove-defender":
      return t[1] === "square" ? `the guard is ${an(t[0])}` : `${an(t[0])} guards ${an(t[1])}`;
    case "deflection":
      return t[1] === "mate" ? `the guard is ${an(t[0])} that stops mate` : `the guard is ${an(t[0])}`;
    case "attraction":
      return `${an(t[0])} is pulled in`;
    case "intermezzo":
      return `the capture that waits is ${an(t[0])}`;
    case "xray":
      return `the piece in the middle is ${an(t[0])}`;
    case "promotion":
      return t[0] === "capture" ? "the pawn promotes with a capture" : "the pawn walks straight in";
    default:
      return "";
  }
}

function pieceWords(motif: MotifId, f: Features, a: Features): string {
  if (motif === "promotion") return `promotes to ${an(f.piece)}`;
  if (motif === "discovered" || motif === "double-check") {
    const [m, s] = f.piece.split(" in front of a ");
    const [am, as] = a.piece.split(" in front of a ");
    if (m === am) return `${an(s)} is behind instead of ${an(as)}`;
    return `${an(m)} steps away instead of ${an(am)}`;
  }
  return `${f.piece} instead of ${a.piece}`;
}

/**
 * Distance to the first anchor, with half credit for things the second anchor already showed.
 * Returns the differences too, biggest first, in plain words.
 */
export function compare(motif: MotifId, f: Features, a: Features, b: Features): { distance: number; changed: string[] } {
  const out: { w: number; text: string }[] = [];
  let sum = 0;
  let max = 0;
  const add = (weight: number, size: number, sizeB: number, text: string, applies = true) => {
    if (!applies) return;
    max += weight;
    if (size <= 0) return;
    const novel = sizeB > 0 ? 1 : 0.5;
    const w = weight * size * novel;
    sum += w;
    if (text) out.push({ w, text });
  };
  const same = <K extends keyof Features>(k: K, x: Features) => (f[k] === x[k] ? 0 : 1);

  add(W.piece, same("piece", a), same("piece", b), pieceWords(motif, f, a));
  const tSize = (x: Features) => {
    if (x.targets === f.targets) return 0;
    const [p, q] = [new Set(x.targets.split("+")), f.targets.split("+")];
    return q.some((n) => p.has(n)) ? 0.7 : 1;
  };
  add(W.targets, tSize(a), tSize(b), targetWords(motif, f), f.targets !== "");
  const pre = f.prelude === "none" ? 0 : f.prelude === "quiet" ? 1 : f.depth > 1 ? 0.8 : 0.5;
  const preText =
    f.prelude === "quiet"
      ? "hidden behind a quiet move"
      : f.depth > 1
        ? `${f.depth === 2 ? "two" : "three"} forcing moves come first`
        : "a forcing move comes first";
  // Both anchors show the motif on move one, so any prelude is new, except where the anchor needs one.
  add(W.prelude, a.depth >= f.depth && a.prelude === f.prelude ? 0 : pre, b.depth >= f.depth && b.prelude === f.prelude ? 0 : pre, preText);
  const phases: Phase[] = ["opening", "middlegame", "endgame"];
  const ph = (x: Features) => Math.abs(phases.indexOf(x.phase) - phases.indexOf(f.phase)) * (f.phase === "endgame" || x.phase === "endgame" ? 1 : 0.6);
  add(W.phase, Math.min(1, ph(a)), Math.min(1, ph(b)), f.phase === "endgame" ? "endgame" : f.phase === "opening" ? "still in the opening" : "middlegame");
  add(W.wing, same("wing", a), same("wing", b), f.wing === "centre" ? "on the central files" : a.wing === "centre" ? `on the ${f.wing}` : "other wing");
  add(
    W.king,
    same("king", a),
    same("king", b),
    f.king === "open" ? "their king is out in the open" : f.king === "centre" ? "their king is still in the centre" : `their king is on the ${f.king}`,
  );
  add(W.dir, same("dir", a), same("dir", b), `along a ${f.dir} instead of a ${a.dir}`, a.dir !== "");
  add(W.result, same("result", a), same("result", b), f.result === "mate" ? "ends in mate" : "wins material instead of mate", motif !== "back-rank");
  const crowd = (x: Features) => Math.min(1, Math.abs(x.officers - f.officers) / 30);
  add(W.crowd, crowd(a), crowd(b), Math.abs(a.officers - f.officers) >= 18 ? (f.officers > a.officers ? "a more crowded board" : "far fewer pieces") : "");
  add(W.pawns, same("pawns", a), same("pawns", b), f.pawns === "locked" ? "a locked pawn centre" : f.pawns === "open" ? "an open centre" : "");
  out.sort((x, y) => y.w - x.w);
  let changed = out.map((o) => o.text);
  // "far fewer pieces" next to "endgame" says the same thing twice.
  if (changed.includes("endgame")) changed = changed.filter((c) => c !== "far fewer pieces");
  changed = changed.slice(0, 3);
  if (!changed.length && f.side !== a.side) changed.push(`now with the ${f.side === "w" ? "white" : "black"} pieces`);
  if (!changed.length) changed.push("same picture, other squares");
  return { distance: Math.round((sum / max) * 1000) / 1000, changed };
}
