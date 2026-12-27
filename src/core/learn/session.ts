import type {
  Attempt, Color, GameRecord, LensId, MotifId, MotifSkill, Rung, SessionPlan, SessionStep, Settings, SightDrillId, SkillCard, SkillKey, StructureId,
} from "../types";
import { foundWhenTold, MOTIFS, median, motifSkill, nextRung, parseMotifKey, sightSkill } from "./skills";

export interface PlayoutOption {
  fen: string;
  side: Color;
  motif?: MotifId;
  structure?: StructureId;
}

export interface PlanInput {
  now: number;
  settings: Pick<Settings, "sessionMinutes">;
  attempts?: Attempt[];
  cards?: SkillCard[];
  games?: GameRecord[];
  /** Only motifs and structures that have content. Everything by default. */
  motifs?: MotifId[];
  structures?: StructureId[];
  /** Positions that can be played out against the engine. */
  playouts?: PlayoutOption[];
}

const STRUCTURES: StructureId[] = [
  "iqp", "carlsbad", "symmetric-e5", "french-chain", "caro-slav", "open-centre",
  "hanging-pawns", "scheveningen", "kings-indian", "maroczy", "stonewall", "benoni",
];
const DRILLS: SightDrillId[] = ["loose", "contact", "escape", "delta", "line", "skeleton", "holes", "rebuild"];
const DRILL_FOR: Record<LensId, SightDrillId> = {
  loose: "loose", tension: "contact", lines: "line", king: "escape", holes: "holes", skeleton: "skeleton", control: "delta",
};
const LENS_NAME: Record<LensId, string> = {
  loose: "loose pieces", tension: "captures", lines: "long lines", king: "king safety", holes: "holes", skeleton: "pawns", control: "who controls what",
};
export const MOTIF_PLURAL: Record<MotifId, string> = {
  hanging: "hanging pieces", fork: "forks", pin: "pins", skewer: "skewers", discovered: "discovered attacks",
  "double-check": "double checks", "remove-defender": "chances to remove a defender", deflection: "deflections",
  attraction: "attractions", trapped: "trapped pieces", "back-rank": "back rank mates", intermezzo: "in-between moves",
  xray: "x-ray attacks", promotion: "promotion tricks",
};
const DRILL_NAME: Record<SightDrillId, string> = {
  loose: "spotting loose pieces", contact: "seeing what can be won", delta: "seeing what a move changed", escape: "finding escape squares",
  holes: "finding holes", line: "following moves in your head", rebuild: "rebuilding positions", skeleton: "reading the pawns",
};

/** What each drill fixes in a real game. */
export const DRILL_WHY: Record<SightDrillId, string> = {
  loose: "Most tactics start with a piece nobody is protecting.",
  contact: "Many games turn on a capture that was there and nobody counted.",
  delta: "Pieces are often lost to a threat that the last move just made.",
  escape: "A piece with nowhere to go can be won, and so can yours.",
  holes: "A square no pawn can guard is a home for a knight.",
  line: "To plan ahead you have to see the board after the moves, not before them.",
  rebuild: "Remembering a position in groups leaves more time to think.",
  skeleton: "The pawns show which side to play on when there is no tactic.",
};

/** Minutes one item takes, before the user's own pace is known. */
const PACE = { sight: 0.3, ladder: 0.75, mixed: 0.75 };
/** Last step length by session length. */
const FINISH = { 10: 3, 20: 6, 30: 9 } as const;
/** A new motif waits while this many are still being climbed. */
const MAX_ACTIVE = 3;

const inTen = (share: number) => Math.max(1, Math.min(9, Math.round(share * 10)));
const localDate = (now: number) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Minutes per item from the user's own median time, plus a little for reading the answer. */
function pace(kind: keyof typeof PACE, attempts: Attempt[]): number {
  const own = attempts.filter((a) => a.mode === kind && a.ms > 0).slice(-30).map((a) => a.ms);
  if (own.length < 10) return PACE[kind];
  return clamp(median(own)! / 60000 + 0.15, PACE[kind] / 2, PACE[kind] * 2);
}

/** How long a plan should take, in minutes. */
export function estimateMinutes(steps: SessionStep[], minutes: Settings["sessionMinutes"], attempts: Attempt[] = []): number {
  return steps.reduce((n, s) => n + (s.kind === "structure" || s.kind === "playout" ? FINISH[minutes] : s.count * pace(s.kind, attempts)), 0);
}

export function planSession(input: PlanInput): SessionPlan {
  const { now } = input;
  const minutes = input.settings.sessionMinutes;
  const attempts = [...(input.attempts ?? [])].sort((a, b) => a.at - b.at);
  const cards = input.cards ?? [];
  const games = [...(input.games ?? [])].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5);
  const finish = finishStep(input, attempts, cards, games);
  const left = minutes - (finish ? FINISH[minutes] : 0);
  const items = (share: number, kind: keyof typeof PACE, min: number) => Math.max(min, Math.round((left * share) / pace(kind, attempts)));

  const steps: SessionStep[] = [sightStep(items(0.25, "sight", 4), now, attempts, cards, games)];
  const motifs = input.motifs?.length ? input.motifs : MOTIFS;
  const skills = new Map(motifs.map((m) => [m, motifSkill(m, attempts)]));
  const ladder = ladderStep(motifs, skills, items(0.4, "ladder", 3), attempts, games);
  steps.push(ladder, mixedStep(items(0.35, "mixed", 3), now, motifs, skills, cards, ladder));
  if (finish) steps.push(finish);
  return { date: localDate(now), minutes, steps };
}

/* --------------------------------------------------------------- see */

function sightStep(count: number, now: number, attempts: Attempt[], cards: SkillCard[], games: GameRecord[]): SessionStep {
  const step = (drill: SightDrillId, reason: string): SessionStep => ({ kind: "sight", drill, count, reason });
  const lenses = new Map<LensId, number>();
  for (const g of games) for (const m of g.review?.moments ?? []) lenses.set(m.lens, (lenses.get(m.lens) ?? 0) + 1);
  const worst = [...lenses].sort((a, b) => b[1] - a[1])[0];
  const skills = DRILLS.map((d) => sightSkill(d, attempts));
  const lastDrill = attempts.filter((a) => a.skill.startsWith("sight:")).at(-1)?.skill.slice(6);
  if (worst && worst[1] >= 2 && DRILL_FOR[worst[0]] !== lastDrill) {
    return step(DRILL_FOR[worst[0]], `${worst[1]} turning points in your recent games came down to ${LENS_NAME[worst[0]]}.`);
  }
  if (skills.every((s) => !s.attempts)) return step("loose", "Most tactics start with a piece nobody is protecting, so begin by seeing those.");
  const fresh = skills.find((s) => !s.attempts);
  if (fresh) return step(fresh.drill, DRILL_WHY[fresh.drill]);
  const due = cards.filter((c) => c.key.startsWith("sight:") && c.due <= now).sort((a, b) => a.due - b.due)[0];
  const weak = skills.filter((s) => s.score !== null && s.attempts >= 4 && s.score < 0.7 && s.drill !== lastDrill).sort((a, b) => a.score! - b.score!)[0];
  if (weak) return step(weak.drill, `You score ${Math.round(weak.score! * 100)} percent at ${DRILL_NAME[weak.drill]}, your lowest lately.`);
  if (due) {
    const drill = due.key.slice(6) as SightDrillId;
    return step(drill, `It is time to come back to ${DRILL_NAME[drill]}, with new positions.`);
  }
  const slow = skills.filter((s) => s.drill !== lastDrill).sort((a, b) => a.score! - b.score!)[0] ?? skills[0];
  return step(slow.drill, `You are steady everywhere, and ${DRILL_NAME[slow.drill]} has the most room left.`);
}

/* ------------------------------------------------------------ stretch */

function ladderStep(
  motifs: MotifId[], skills: Map<MotifId, MotifSkill>, count: number, attempts: Attempt[], games: GameRecord[],
): SessionStep & { kind: "ladder" } {
  const tries = new Map(motifs.map((m) => [m, attempts.filter((a) => a.skill.startsWith(`motif:${m}:`)).length]));
  const step = (motif: MotifId, reason?: string) => {
    const open = skills.get(motif)!.rung;
    const own = attempts.filter((a) => parseMotifKey(a.skill)?.motif === motif && a.mode !== "judge");
    const advice = nextRung(open, own);
    // One good run on the easier rung is enough to try the harder one again.
    const lastHere = own.findLast((a) => parseMotifKey(a.skill)!.rung === open)?.at ?? 0;
    const back = advice.change === "back" && nextRung(advice.rung, own.filter((a) => a.at > lastHere)).change !== "up";
    return { kind: "ladder" as const, motif, rung: back ? advice.rung : open, count, reason: reason ?? why(motif, skills.get(motif)!, own, back) };
  };
  const missed = new Map<MotifId, number>();
  // A mistake steers the ladder until the idea has had a fair amount of work since that game.
  const worked = (m: MotifId, since: number) => attempts.filter((a) => a.at > since && a.skill.startsWith(`motif:${m}:`)).length >= 10;
  for (const g of games) {
    for (const m of g.review?.moments ?? []) {
      if (m.motif && skills.has(m.motif) && !worked(m.motif, g.createdAt)) missed.set(m.motif, (missed.get(m.motif) ?? 0) + 1);
    }
  }
  const top = [...missed].sort((a, b) => b[1] - a[1])[0];
  if (top) {
    return step(top[0], `${cap(MOTIF_PLURAL[top[0]])} decided ${top[1] === 1 ? "a turning point" : `${top[1]} turning points`} in your recent games.`);
  }
  const started = motifs.filter((m) => tries.get(m)! > 0);
  if (!started.length) return step(motifs[0], `Start with ${MOTIF_PLURAL[motifs[0]]}, the idea that decides most games at club level.`);
  const active = started.filter((m) => skills.get(m)!.rung < 4 || (skills.get(m)!.accuracy[4] ?? 0) < 0.8);
  const next = motifs.find((m) => !tries.get(m));
  // A new idea only when the current ones have moved past their first rungs.
  if (next && active.filter((m) => skills.get(m)!.rung < 3).length < MAX_ACTIVE && active.every((m) => skills.get(m)!.rung >= 1)) {
    return step(next, `Your other ideas are moving along, so here is a new one: ${MOTIF_PLURAL[next]}.`);
  }
  const gap = (m: MotifId) => {
    const s = skills.get(m)!;
    return s.unprompted ?? s.accuracy[s.rung] ?? (s.rung > 0 ? 0.5 : 0.6);
  };
  const pool = active.length ? active : started;
  return step([...pool].sort((a, b) => gap(a) - gap(b) || skills.get(a)!.rung - skills.get(b)!.rung)[0]);
}

const CHANGED = ["", "a small change", "a clear change", "a big change", "almost everything changed"];

function why(motif: MotifId, s: MotifSkill, own: Attempt[], back: boolean): string {
  const them = MOTIF_PLURAL[motif];
  const told = own.filter((a) => a.mode === "ladder" && !a.assisted).slice(-20);
  const prompted = told.length >= 4 ? told.filter((a) => a.correct).length / told.length : null;
  if (back) return `The last few ${them} were too far from the first example, so take one step back and rebuild the picture.`;
  if (s.unprompted !== null && s.unprompted < 0.75) {
    const lead = prompted !== null && prompted > s.unprompted && foundWhenTold(s) ? `You find ${them} when told, but miss` : `With ${them}, you miss`;
    return `${lead} ${inTen(1 - s.unprompted)} in 10 when nobody says they are there.`;
  }
  const here = s.accuracy[s.rung];
  if (here !== null) return `You solve ${inTen(here)} in 10 ${them} at this distance, and need 4 of 5 to go further.`;
  if (s.rung > 0) return `You are ready to see ${them} with ${CHANGED[s.rung]} from the example you learned.`;
  return `You have just met ${them}, so a few more clear examples come first.`;
}

/* --------------------------------------------------------------- spot */

function mixedStep(
  count: number, now: number, motifs: MotifId[], skills: Map<MotifId, MotifSkill>, cards: SkillCard[], ladder: SessionStep & { kind: "ladder" },
): SessionStep {
  const due = cards
    .filter((c) => c.due <= now && motifs.includes(parseMotifKey(c.key)?.motif as MotifId))
    .sort((a, b) => a.due - b.due)
    .map((c) => c.key);
  const met = cards.map((c) => parseMotifKey(c.key)).filter((k) => k && motifs.includes(k.motif));
  // One key per motif keeps the set mixed. Due ones first, then today's idea, then others already met.
  const keys: SkillKey[] = [];
  const add = (key: SkillKey) => {
    const m = parseMotifKey(key)!.motif;
    if (keys.length < Math.max(2, Math.min(6, count)) && !keys.some((k) => parseMotifKey(k)!.motif === m)) keys.push(key);
  };
  due.forEach(add);
  const dueKept = keys.length;
  add(`motif:${ladder.motif}:${ladder.rung}`);
  for (const k of met) add(`motif:${k!.motif}:${skills.get(k!.motif)!.rung}`);
  for (const m of motifs) if (keys.length < 2) add(`motif:${m}:0`);
  const reason = dueKept
    ? `${dueKept === 1 ? "One idea is" : `${dueKept} ideas are`} due for review in new positions, unnamed and mixed with some that hold nothing.`
    : "In a game nobody tells you what to look for, so here some positions hold an idea and some hold nothing.";
  return { kind: "mixed", skills: keys, count, reason };
}

/* -------------------------------------------------------------- finish */

function finishStep(input: PlanInput, attempts: Attempt[], cards: SkillCard[], games: GameRecord[]): SessionStep | null {
  const structures = input.structures ?? STRUCTURES;
  const playouts = input.playouts ?? [];
  const last = (id: StructureId) => attempts.filter((a) => a.skill === `structure:${id}`).at(-1)?.at ?? 0;
  const due = (id: StructureId) => cards.find((c) => c.key === `structure:${id}`)?.due ?? Infinity;
  const lastStructure = attempts.filter((a) => a.mode === "structure").at(-1)?.at ?? 0;
  const lastPlayout = games.find((g) => g.source === "playout")?.createdAt ?? 0;

  // Every turning point is replayed once at most.
  const replayed = new Set((input.games ?? []).map((g) => g.startFen));
  const moment = games
    .filter((g) => g.source !== "playout")
    .flatMap((g) => (g.review?.moments ?? []).map((m) => ({ g, m, move: g.review!.moves.find((x) => x.ply === m.ply) })))
    .filter((x) => x.move && !replayed.has(x.move.fenBefore))
    .sort((a, b) => b.m.swing - a.m.swing)[0];
  const fromGame = moment?.move;
  let playout: SessionStep | null = null;
  if (fromGame) {
    playout = {
      kind: "playout", fen: fromGame.fenBefore, side: moment.g.userColor, ...(moment.m.motif ? { motif: moment.m.motif } : {}),
      reason: `Your game turned here on move ${fromGame.fenBefore.split(" ")[5]}, so play it again from that point.`,
    };
  } else if (playouts.length) {
    const p = playouts[Math.floor(input.now / 86400000) % playouts.length];
    playout = { kind: "playout", ...p, reason: "Finish by using what you saw in a real position against the engine." };
  }

  let structure: SessionStep | null = null;
  const review = structures.filter((s) => due(s) <= input.now).sort((a, b) => due(a) - due(b))[0];
  const played = games.find((g) => g.structure && structures.includes(g.structure) && last(g.structure) < g.createdAt)?.structure;
  const pickId = review ?? played ?? structures.find((s) => !last(s)) ?? [...structures].sort((a, b) => last(a) - last(b))[0];
  if (pickId) {
    const reason = review
      ? "This pawn structure is due again, with pieces you have not seen on it."
      : played
        ? "This pawn structure came up in your own games."
        : last(pickId)
          ? "It has been a while since you looked at this pawn structure."
          : "The pawns tell you where the pieces belong, and this structure is new to you.";
    structure = { kind: "structure", structure: pickId, reason };
  }
  if (!playout || !structure) return playout ?? structure;
  return lastPlayout < lastStructure ? playout : structure;
}

function cap(s: string) {
  return s[0].toUpperCase() + s.slice(1);
}
