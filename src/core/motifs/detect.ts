/** Finds where a motif happens in a line, who plays which role, and how to draw and say it. */
import type { Exercise, Mark, MotifId, Scene, Square, Uci, Line as SceneLine } from "../types";
import {
  PIECE_NAME,
  type Pos,
  VALUE,
  attacks,
  balance,
  captureValue,
  colorOf,
  exchange,
  idx,
  inCheck,
  isMate,
  legalTakers,
  nameAt,
  other,
  parseFen,
  passTurn,
  play,
  sqName,
  toFen,
  typeOf,
  valueAt,
} from "./board";
import { MOTIF_BY_ID } from "./content";
import {
  type RoleMap,
  backRankShape,
  discoveredShape,
  doubleCheckShape,
  forkShape,
  intermezzoShape,
  pinShape,
  pinsBy,
  promotionShape,
  removeDefenderShape,
  skewerShape,
  trappedShape,
  usePinShape,
  xrayShapes,
} from "./shapes";

interface Step {
  before: Pos;
  after: Pos;
  uci: Uci;
  from: number;
  to: number;
}

/** Null when a move does not start from a piece of the side to move. */
function walk(fen: string, line: Uci[]): Step[] | null {
  const out: Step[] = [];
  let pos = parseFen(fen);
  for (const uci of line) {
    const from = idx(uci);
    if (colorOf(pos.b[from]) !== pos.turn) return null;
    const after = play(pos, uci);
    out.push({ before: pos, after, uci, from, to: idx(uci.slice(2, 4)) });
    pos = after;
  }
  return out;
}

const captured = (s: Step): number => valueAt(s.before, s.to);
const mates = (steps: Step[]): boolean => isMate(steps[steps.length - 1].after);

type Finder = (steps: Step[], i: number, setup?: { fenBefore: string; uci: Uci }) => RoleMap | null;

/** The piece on s after ply i: which of our later moves take it, following it when it runs? */
function laterCapture(steps: Step[], i: number, s: number): Step | null {
  let at = s;
  for (let k = i + 1; k < steps.length; k++) {
    const st = steps[k];
    if ((k - i) % 2 === 1) {
      if (st.from === at) at = st.to;
    } else if (st.to === at) return st;
  }
  return null;
}

const FINDERS: Record<MotifId, Finder> = {
  hanging(steps, i, setup) {
    const s = steps[i];
    if (captured(s) < 3 || typeOf(s.before.b[s.to]) === "k") return null;
    if (legalTakers(s.after, s.to, s.after.turn).length) return null;
    // Taking back is a trade, not a hanging piece.
    const prev = i > 0 ? steps[i - 1] : null;
    if (prev && prev.to === s.to && captured(prev)) return null;
    if (i === 0 && setup && setup.uci.slice(2, 4) === s.uci.slice(2, 4) && parseFen(setup.fenBefore).b[s.to]) return null;
    return { attacker: [s.from], target: [s.to] };
  },

  fork(steps, i) {
    const s = steps[i];
    const roles = forkShape(s.before, s.uci);
    if (!roles) return null;
    let at = s.to;
    const targets = new Set(roles.target);
    for (let k = i + 1; k < steps.length; k++) {
      const st = steps[k];
      if ((k - i) % 2 === 1) {
        if (st.to === at) return null;
        if (targets.delete(st.from)) targets.add(st.to);
      } else if (st.from === at) {
        if (targets.has(st.to) && captured(st) >= 3) return roles;
        at = st.to;
        if (k > i + 2) return null;
      }
    }
    return null;
  },

  pin(steps, i) {
    const s = steps[i];
    const made = pinShape(s.before, s.uci);
    if (made) {
      const [pinned] = made.pinned;
      const [behind] = made.behind;
      for (let k = i + 2; k < steps.length; k += 2) {
        if (steps[k].to === pinned && steps[k].before.b[pinned] === s.after.b[pinned]) return made;
        if (steps[k].to === behind && steps[k].before.b[behind] === s.after.b[behind] && steps[k].from === s.to) return made;
      }
    }
    const used = usePinShape(s.before, s.uci);
    if (!used) return null;
    const [pinned] = used.pinned;
    if (attacks(s.after, s.to, pinned))
      for (let k = i + 2; k < steps.length; k += 2) if (steps[k].to === pinned && steps[k].before.b[pinned] === s.after.b[pinned]) return used;
    if (attacks(s.after, pinned, s.to) && (captured(s) >= 3 || isMate(s.after) || (inCheck(s.after) && mates(steps)))) return used;
    return null;
  },

  skewer(steps, i) {
    const s = steps[i];
    const roles = skewerShape(s.before, s.uci);
    if (!roles || steps.length < i + 3) return null;
    if (steps[i + 1].from !== roles.front[0]) return null;
    const take = steps[i + 2];
    return take.from === s.to && take.to === roles.behind[0] ? roles : null;
  },

  discovered(steps, i) {
    const s = steps[i];
    const roles = discoveredShape(s.before, s.uci);
    if (!roles) return null;
    const [target] = roles.target;
    const next = steps[i + 2];
    if (typeOf(s.after.b[target]) === "k") {
      if (captured(s) >= 3 || isMate(s.after)) return roles;
      if (!next) return null;
      return (next.from === s.to && captured(next) >= 3) || (next.from === s.to && mates(steps)) ? roles : null;
    }
    if (!next) return null;
    if (next.from === roles.slider[0] && next.to === target) return roles;
    // They saved the uncovered piece, so the piece that stepped away collects.
    if (steps[i + 1].from === target && next.from === s.to && captured(next) >= 3) return roles;
    // The piece that stepped away gave check or took something, then the line piece collects.
    const late = laterCapture(steps, i, target);
    return late && late.from === roles.slider[0] ? roles : null;
  },

  "double-check"(steps, i) {
    const s = steps[i];
    return doubleCheckShape(s.before, s.uci);
  },

  "remove-defender"(steps, i) {
    const s = steps[i];
    const next = steps[i + 2];
    if (!next || !captured(s)) return null;
    // The guard falls, then the thing it guarded falls.
    if (next.from === s.to || next.to === s.to) return null;
    if (captured(next) >= 3 && removeDefenderShape(s.before, s.uci).some((r) => r.target[0] === next.to)) {
      if (steps[i + 1].from === next.to) return null;
      return { defender: [s.to], attacker: [next.from], target: [next.to] };
    }
    if (isMate(next.after) && attacks(s.before, s.to, next.to)) {
      const early = passTurn(s.before, s.before.turn);
      if (colorOf(early.b[next.from]) === s.before.turn && isMate(play(early, next.uci))) return null;
      return { defender: [s.to], attacker: [next.from], target: [next.to] };
    }
    return null;
  },

  deflection(steps, i) {
    const s = steps[i];
    const reply = steps[i + 1];
    const next = steps[i + 2];
    if (!next) return null;
    const d = reply.from;
    const t = next.to;
    if (t === reply.to || t === d) return null;
    // The guard either takes the offer or has to answer a check.
    if (reply.to !== s.to && !inCheck(s.after)) return null;
    if (reply.to !== s.to && (typeOf(s.after.b[d]) !== "k" || !attacks(s.after, s.to, d))) return null;
    if (!attacks(s.after, d, t) || attacks(reply.after, reply.to, t)) return null;
    const mate = isMate(next.after);
    if (!mate && captured(next) < 3 && !next.uci[4]) return null;
    if (!mate && legalTakers(next.after, t, next.after.turn).length && captureValue(next.before, next.uci) <= 0) return null;
    // It must not have worked straight away.
    if (next.from !== s.to && colorOf(s.before.b[next.from]) === s.before.turn) {
      if (mate) {
        if (isMate(play(s.before, next.uci))) return null;
      } else if (exchange(s.before, t, s.before.turn) > 0) return null;
    }
    // The king stepping off a line is a skewer.
    if (next.from === s.to && reply.to !== s.to) return null;
    return { lure: [s.to], defender: [d], target: [t] };
  },

  attraction(steps, i) {
    const s = steps[i];
    const reply = steps[i + 1];
    const next = steps[i + 2];
    if (!next || reply.to !== s.to || next.to === s.to) return null;
    const p = typeOf(s.after.b[reply.from]);
    if (!"kqr".includes(p)) return null;
    // It has to be a real offer.
    if (valueAt(s.after, s.to) - captured(s) < 1) return null;
    const hits = p === "k" ? inCheck(next.after) : attacks(next.after, next.to, s.to);
    if (!hits) return null;
    // The same blow would not have reached it on its old square.
    if (attacks(next.after, next.to, reply.from) && p !== "k") return null;
    const mover = colorOf(s.before.b[next.from]) === s.before.turn;
    if (mover && p === "k") {
      const early = play(s.before, next.uci);
      if (inCheck(early)) return null;
    }
    if (!mates(steps)) {
      const last = steps[steps.length - 1];
      if (balance(last.after, s.before.turn) <= balance(s.before, s.before.turn)) return null;
    }
    return { lure: [s.to], target: [reply.from], follow: [next.to] };
  },

  trapped(steps, i) {
    const s = steps[i];
    const roles = trappedShape(s.before, s.uci);
    if (!roles) return null;
    return laterCapture(steps, i, roles.target[0]) ? roles : null;
  },

  "back-rank"(steps, i) {
    const s = steps[i];
    return isMate(s.after) ? backRankShape(s.before, s.uci) : null;
  },

  intermezzo(steps, i, setup) {
    const s = steps[i];
    const next = steps[i + 2];
    if (!next || next.to === s.to) return null;
    const w = next.to;
    if (captured(next) < 3 || next.before.b[w] !== s.before.b[w]) return null;
    // They have just captured there, so taking back is the obvious move.
    if (i > 0) {
      if (steps[i - 1].to !== w || !captured(steps[i - 1])) return null;
    } else if (setup) {
      if (setup.uci.slice(2, 4) !== sqName(w) || !parseFen(setup.fenBefore).b[w]) return null;
    }
    if (next.from === s.to) return null;
    return intermezzoShape(s.before, s.uci, w);
  },

  xray(steps, i) {
    const s = steps[i];
    const reply = steps[i + 1];
    const next = steps[i + 2];
    if (!next || reply.to !== s.to || next.to !== s.to) return null;
    return xrayShapes(s.before, s.uci).find((r) => r.through[0] === reply.from && r.slider[0] === next.from) ?? null;
  },

  promotion(steps, i) {
    const s = steps[i];
    const roles = promotionShape(s.before, s.uci);
    if (!roles) return null;
    if (isMate(s.after)) return roles;
    const reply = steps[i + 1];
    const next = steps[i + 2];
    if (reply && reply.to === s.to && !(next && next.to === s.to)) return null;
    if (!reply && legalTakers(s.after, s.to, s.after.turn).length && !roles.helper.length) return null;
    return roles;
  },
};

const names = (r: RoleMap): Record<string, Square[]> => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.map(sqName)]));

/**
 * Finds the motif in the line. Solver moves are the even plies.
 * `setup` is the move that led here: with it, taking back is told apart from taking for free.
 */
export function annotate(
  fen: string,
  line: Uci[],
  motif: MotifId,
  setup?: { fenBefore: string; uci: Uci },
): { keyPly: number; roles: Record<string, Square[]> } | null {
  const steps = walk(fen, line);
  if (!steps) return null;
  for (let i = 0; i < steps.length; i += 2) {
    const roles = FINDERS[motif](steps, i, setup);
    if (roles) return { keyPly: i, roles: names(roles) };
  }
  return null;
}

/** When two motifs start on the same move, the more specific one names it. */
const ORDER: MotifId[] = [
  "back-rank",
  "double-check",
  "skewer",
  "xray",
  "attraction",
  "deflection",
  "intermezzo",
  "discovered",
  "fork",
  "remove-defender",
  "trapped",
  "promotion",
  "hanging",
  "pin",
];

/** Best label for a winning line from the user's own game. Null when the line wins nothing. */
export function classifyMotif(fen: string, line: Uci[], setup?: { fenBefore: string; uci: Uci }): MotifId | null {
  const steps = walk(fen, line);
  if (!steps?.length) return null;
  const me = steps[0].before.turn;
  const start = balance(steps[0].before, me);
  const mate = mates(steps);
  let end = start;
  // Count what is left after the last capture is answered, so a line that stops mid trade does not look like a win.
  for (let i = 0; i < steps.length; i += 2) {
    const st = steps[i];
    end = Math.max(end, balance(st.after, me) - exchange(st.after, st.to, st.after.turn));
  }
  if (!mate && end - start < 1.5) return null;
  let best: { motif: MotifId; ply: number } | null = null;
  for (const motif of ORDER) {
    const hit = annotate(fen, line, motif, setup);
    if (hit && (!best || hit.keyPly < best.ply)) best = { motif, ply: hit.keyPly };
  }
  return best?.motif ?? null;
}

/* ------------------------------------------------------------------ */
/* Drawing and saying it                                                */
/* ------------------------------------------------------------------ */

export type ExerciseLike = Pick<Exercise, "fen" | "line" | "motif" | "keyPly" | "roles">;

/**
 * Which board the roles read best on. Where the key move is itself a capture or a promotion,
 * the piece in question is gone afterwards, so the picture belongs to the board just before it.
 */
export const MOTIF_VIEW: Record<MotifId, "before" | "after"> = {
  hanging: "before",
  "remove-defender": "before",
  promotion: "before",
  fork: "after",
  pin: "after",
  skewer: "after",
  discovered: "after",
  "double-check": "after",
  deflection: "after",
  attraction: "after",
  trapped: "after",
  "back-rank": "after",
  intermezzo: "after",
  xray: "after",
};

/** The position to show together with `motifScene`. */
export function motifFen(ex: ExerciseLike): string {
  const plies = ex.keyPly + (MOTIF_VIEW[ex.motif] === "after" ? 1 : 0);
  return toFen(ex.line.slice(0, plies).reduce(play, parseFen(ex.fen)));
}

export function motifScene(ex: ExerciseLike): Scene {
  const motif = MOTIF_BY_ID[ex.motif];
  const r = ex.roles;
  const marks: Mark[] = [];
  for (const role of motif.roles)
    for (const square of r[role.id] ?? [])
      marks.push({ square, tone: role.tone, kind: role.tone === "key" ? (role.id === "exit" ? "dot" : "fill") : "ring" });

  const lines: SceneLine[] = [];
  const draw = (from: Square | undefined, to: Square | undefined, tone: SceneLine["tone"], kind: SceneLine["kind"]) => {
    if (from && to && from !== to) lines.push({ from, to, tone, kind });
  };
  const key = ex.line[ex.keyPly];
  const from = key.slice(0, 2) as Square;
  const to = key.slice(2, 4) as Square;
  const one = (id: string) => r[id]?.[0];
  switch (ex.motif) {
    case "hanging":
      draw(one("attacker"), one("target"), "mine", "arrow");
      break;
    case "fork":
      for (const t of r.target) draw(one("attacker"), t, "mine", "arrow");
      break;
    case "pin":
      draw(one("attacker"), one("pinned"), "mine", "ray");
      draw(one("pinned"), one("behind"), "mine", "xray");
      if (to !== one("attacker")) draw(to, one("pinned"), "mine", attacks(parseFen(motifFen(ex)), idx(to), idx(one("pinned")!)) ? "arrow" : "link");
      break;
    case "skewer":
      draw(one("attacker"), one("front"), "mine", "ray");
      draw(one("front"), one("behind"), "mine", "xray");
      break;
    case "discovered":
      draw(from, to, "neutral", "arrow");
      draw(one("slider"), one("target"), "mine", "ray");
      break;
    case "double-check":
      draw(one("mover"), one("king"), "mine", "arrow");
      for (const s of r.slider) draw(s, one("king"), "mine", "ray");
      break;
    case "remove-defender":
      draw(from, one("defender"), "mine", "arrow");
      draw(one("defender"), one("target"), "theirs", "link");
      draw(one("attacker"), one("target"), "mine", "arrow");
      break;
    case "deflection":
      draw(one("defender"), one("lure"), "theirs", "arrow");
      draw(one("defender"), one("target"), "theirs", "link");
      break;
    case "attraction":
      draw(one("target"), one("lure"), "theirs", "arrow");
      draw(ex.line[ex.keyPly + 2]?.slice(0, 2) as Square | undefined, one("follow"), "mine", "arrow");
      break;
    case "trapped":
      for (const a of r.attacker) if (attacks(parseFen(motifFen(ex)), idx(a), idx(one("target")!))) draw(a, one("target"), "mine", "arrow");
      break;
    case "back-rank":
      draw(one("attacker"), one("king"), "mine", "ray");
      break;
    case "intermezzo":
      draw(one("mover"), one("target"), "mine", "arrow");
      draw(ex.line[ex.keyPly + 2]?.slice(0, 2) as Square | undefined, one("waiting"), "neutral", "arrow");
      break;
    case "xray":
      draw(one("slider"), one("through"), "mine", "ray");
      draw(one("through"), one("target"), "mine", "xray");
      break;
    case "promotion":
      draw(one("pawn"), one("goal"), "mine", "arrow");
      for (const h of r.helper ?? []) draw(h, one("goal"), "mine", "link");
      break;
  }
  return { marks, lines };
}

export const joinWords = (list: string[]): string =>
  list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

/** One plain sentence about this position. */
export function explainExercise(ex: ExerciseLike): string {
  const before = ex.line.slice(0, ex.keyPly).reduce(play, parseFen(ex.fen));
  const uci = ex.line[ex.keyPly];
  const after = play(before, uci);
  const board = MOTIF_VIEW[ex.motif] === "after" ? after : before;
  const at = (s: Square, pos = board) => `the ${nameAt(pos, idx(s))} on ${s}`;
  const At = (s: Square, pos = board) => `The ${nameAt(pos, idx(s))} on ${s}`;
  const list = (l: Square[], pos = board) => joinWords(l.map((s) => at(s, pos)));
  const r = ex.roles;
  const to = uci.slice(2, 4) as Square;
  const from = uci.slice(0, 2) as Square;
  const next = ex.line[ex.keyPly + 2];
  const check = inCheck(after);
  switch (ex.motif) {
    case "hanging":
      return `Nobody guards ${at(r.target[0])}, so ${at(r.attacker[0])} takes it for free.`;
    case "fork":
      return `${At(r.attacker[0])} hits ${list(r.target)}.`;
    case "pin": {
      const [a, p, b] = [r.attacker[0], r.pinned[0], r.behind[0]];
      if (a === to) return `${At(a)} holds ${at(p)} in place, because ${at(b)} stands right behind it.`;
      if (attacks(after, idx(to), idx(p)) && next?.slice(2, 4) === p)
        return `${At(p)} is stuck between ${at(a)} and ${at(b)}, so ${at(to)} simply attacks it again.`;
      return `${At(p)} cannot take on ${to}, because ${at(a)} pins it to ${at(b)}.`;
    }
    case "skewer":
      return `${At(r.attacker[0])} hits ${at(r.front[0])}. Once it steps aside, ${at(r.behind[0])} falls.`;
    case "discovered":
      return `The ${nameAt(before, idx(from))} leaves ${from} and opens the line from ${at(r.slider[0])} to ${at(r.target[0])}.`;
    case "double-check":
      return `${At(r.mover[0])} and ${at(r.slider[0])} both give check, so ${at(r.king[0])} has to move.`;
    case "remove-defender": {
      const t = r.target[0];
      const held = before.b[idx(t)] && colorOf(before.b[idx(t)]) !== before.turn ? at(t) : `the ${t} square`;
      return `${At(r.defender[0])} was guarding ${held}. Once it is gone, ${at(r.attacker[0])} goes to ${t}.`;
    }
    case "deflection": {
      const t = r.target[0];
      const held = after.b[idx(t)] && colorOf(after.b[idx(t)]) !== before.turn ? at(t) : `the ${t} square`;
      return `${At(r.defender[0])} was guarding ${held}. The ${nameAt(after, idx(to))} on ${to} drags it away.`;
    }
    case "attraction":
      return `The ${nameAt(after, idx(to))} on ${to} pulls ${at(r.target[0])} to ${to}, where the next move on ${r.follow[0]} hits it.`;
    case "trapped":
      return r.exit?.length
        ? `${At(r.target[0])} is attacked and every square it can reach is covered.`
        : `${At(r.target[0])} is attacked and has nowhere to go.`;
    case "back-rank":
      return `${At(r.attacker[0])} gives mate, because ${at(r.king[0])} is shut in by its own ${joinWords(
        blockers(board, r.blocker),
      )}.`;
    case "intermezzo":
      return `The capture on ${r.waiting[0]} can wait. First ${at(r.mover[0])} ${check ? "gives check" : `attacks ${at(r.target[0])}`}.`;
    case "xray":
      return `${At(r.slider[0])} works through ${at(r.through[0])}. If it takes on ${r.target[0]}, your ${nameAt(board, idx(r.slider[0]))} takes back.`;
    case "promotion": {
      const piece = PIECE_NAME[(uci[4] ?? "q") as "q"];
      const help = r.helper?.length ? ` with ${list(r.helper)} guarding that square` : "";
      const alone = `The pawn on ${from} ${from[0] === to[0] ? "steps to" : "takes on"} ${to} and becomes a ${piece}`;
      return `${alone}${help}.`;
    }
  }
}

function blockers(pos: Pos, list: Square[]): string[] {
  const by = new Map<string, Square[]>();
  for (const s of list) {
    const n = nameAt(pos, idx(s));
    by.set(n, [...(by.get(n) ?? []), s]);
  }
  return [...by].map(([n, l]) => `${n}${l.length > 1 ? "s" : ""} on ${joinWords(l)}`);
}

export { pinsBy, other, VALUE };
