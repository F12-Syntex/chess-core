import type { Attempt, MotifId, MotifSkill, Rung, SightDrillId, SkillKey } from "../types";

export const MOTIFS: MotifId[] = [
  "hanging", "fork", "pin", "discovered", "skewer", "back-rank", "remove-defender",
  "trapped", "double-check", "deflection", "attraction", "xray", "intermezzo", "promotion",
];

/** Only recent form counts. */
const WINDOW = 20;
/** Attempts on rungs 1 to 4 before transfer means anything. */
export const MIN_TRANSFER = 6;
const MIN_UNPROMPTED = 4;
const RUNG_WEIGHT = [0, 1, 2, 3, 4];

const byTime = (a: Attempt, b: Attempt) => a.at - b.at;
const rate = (list: Attempt[]) => (list.length ? list.filter((a) => a.correct).length / list.length : null);

export function median(list: number[]): number | null {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Reads "motif:fork:3". Null for other skills. */
export function parseMotifKey(key: SkillKey): { motif: MotifId; rung: Rung } | null {
  const [kind, motif, rung] = key.split(":");
  return kind === "motif" ? { motif: motif as MotifId, rung: +rung as Rung } : null;
}

/** Unassisted solving attempts for one motif, oldest first. Foils are a yes or no question, so they stay out. */
function solved(motif: MotifId, attempts: Attempt[]): { a: Attempt; rung: Rung }[] {
  return attempts
    .filter((a) => !a.assisted && (a.mode === "ladder" || a.mode === "mixed"))
    .sort(byTime)
    .flatMap((a) => {
      const k = parseMotifKey(a.skill);
      return k?.motif === motif ? [{ a, rung: k.rung }] : [];
    });
}

export interface RungAdvice {
  rung: Rung;
  change: "up" | "stay" | "back";
}

/**
 * Where to practise next, given unassisted attempts at the current rung.
 * Four of the last five right moves up. Three of the last four wrong suggests one step back.
 */
export function nextRung(current: Rung, attempts: Attempt[]): RungAdvice {
  const here = attempts.filter((a) => !a.assisted && parseMotifKey(a.skill)?.rung === current).sort(byTime);
  const right = here.slice(-5).filter((a) => a.correct).length;
  if (right >= 4) return current < 4 ? { rung: (current + 1) as Rung, change: "up" } : { rung: 4, change: "stay" };
  const wrong = here.slice(-4).filter((a) => !a.correct).length;
  if (wrong >= 3 && current > 0) return { rung: (current - 1) as Rung, change: "back" };
  return { rung: current, change: "stay" };
}

/** Highest rung unlocked, replayed from the full history. Once unlocked, a rung stays open. */
export function unlockedRung(motif: MotifId, attempts: Attempt[]): Rung {
  let rung: Rung = 0;
  let here: Attempt[] = [];
  for (const { a, rung: r } of solved(motif, attempts)) {
    if (r !== rung) continue;
    here.push(a);
    if (rung < 4 && nextRung(rung, here).change === "up") {
      rung = (rung + 1) as Rung;
      here = [];
    }
  }
  return rung;
}

/** Whether an idea is found once its name is given. One rule, so that no two screens disagree. */
export function foundWhenTold(s: MotifSkill): boolean {
  const told = s.accuracy[s.rung] ?? s.accuracy.filter((a) => a !== null).at(-1) ?? 0;
  return told >= 0.6;
}

export function motifSkill(motif: MotifId, attempts: Attempt[]): MotifSkill {
  const list = solved(motif, attempts);
  const recent = [0, 1, 2, 3, 4].map((r) => list.filter((x) => x.rung === r).map((x) => x.a).slice(-WINDOW));
  const accuracy = recent.map(rate);
  const far = recent.slice(1).reduce((n, l) => n + l.length, 0);
  let transfer: number | null = null;
  if (far >= MIN_TRANSFER) {
    let sum = 0;
    let weights = 0;
    accuracy.forEach((acc, r) => {
      if (acc === null || r === 0) return;
      // A rung with only a try or two should not swing the score.
      const w = RUNG_WEIGHT[r] * Math.min(1, recent[r].length / 4);
      sum += acc * w;
      weights += w;
    });
    transfer = Math.round((100 * sum) / weights);
  }
  const mixed = list.filter((x) => x.a.mode === "mixed").map((x) => x.a).slice(-WINDOW);
  return {
    motif, rung: unlockedRung(motif, attempts), accuracy, transfer,
    speed: median(list.map((x) => x.a).filter((a) => a.correct && a.ms > 0).slice(-WINDOW).map((a) => a.ms)),
    unprompted: mixed.length >= MIN_UNPROMPTED ? rate(mixed) : null,
  };
}

export interface SightSkill {
  drill: SightDrillId;
  /** 0..1 over recent unassisted tries, null when untested. */
  score: number | null;
  /** Median ms on passed items. */
  speed: number | null;
  attempts: number;
}

export function sightSkill(drill: SightDrillId, attempts: Attempt[]): SightSkill {
  const all = attempts.filter((a) => a.skill === `sight:${drill}` && !a.assisted).sort(byTime);
  const recent = all.slice(-WINDOW);
  return {
    drill, attempts: all.length,
    score: recent.length ? recent.reduce((n, a) => n + a.score, 0) / recent.length : null,
    speed: median(recent.filter((a) => a.correct && a.ms > 0).map((a) => a.ms)),
  };
}

export interface WeakSkill {
  key: SkillKey;
  accuracy: number;
  attempts: number;
}

/** Skills with enough unassisted tries to judge, worst first. */
export function weakestSkills(attempts: Attempt[], limit = 3, minAttempts = 4): WeakSkill[] {
  const groups = new Map<SkillKey, Attempt[]>();
  for (const a of [...attempts].sort(byTime)) if (!a.assisted) groups.set(a.skill, [...(groups.get(a.skill) ?? []), a]);
  return [...groups]
    .filter(([, l]) => l.length >= minAttempts)
    .map(([key, l]) => ({ key, accuracy: rate(l.slice(-WINDOW))!, attempts: l.length }))
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)
    .slice(0, limit);
}

/** Used when the real rating of an exercise is not known. */
const RUNG_RATING = [900, 1100, 1300, 1500, 1700];

export interface RatingEstimate {
  rating: number;
  /** Attempts the estimate is built on. */
  attempts: number;
  /** True until there is enough evidence to show it as more than a guess. */
  provisional: boolean;
}

/** Elo style estimate from motif attempts. Pass `itemRating` to use real exercise ratings. */
export function estimateRating(
  start: number,
  attempts: Attempt[],
  itemRating?: (itemId: string) => number | undefined,
): RatingEstimate {
  let rating = start;
  let n = 0;
  for (const a of [...attempts].sort(byTime)) {
    const key = parseMotifKey(a.skill);
    if (!key || a.assisted || (a.mode !== "ladder" && a.mode !== "mixed")) continue;
    const level = itemRating?.(a.itemId) ?? RUNG_RATING[key.rung];
    const expected = 1 / (1 + 10 ** ((level - rating) / 400));
    rating += Math.max(12, 40 - n) * ((a.correct ? 1 : 0) - expected);
    n++;
  }
  return { rating: Math.round(Math.max(400, Math.min(2800, rating))), attempts: n, provisional: n < 20 };
}

/** A new item near the target rating, or null when every item has been seen. Items without a rating are all equal. */
export function pickUnseen<T extends { id: string; rating?: number }>(
  items: readonly T[], seen: Iterable<string>, targetRating: number, rng: () => number,
): T | null {
  const known = new Set(seen);
  const gap = (x: T) => Math.abs((x.rating ?? targetRating) - targetRating);
  const fresh = items.filter((x) => !known.has(x.id)).sort((a, b) => gap(a) - gap(b));
  if (!fresh.length) return null;
  // Everything about as close as the closest few is fair game, so sets do not repeat in the same order.
  const reach = gap(fresh[Math.min(5, fresh.length) - 1]) + 40;
  const pool = fresh.filter((x) => gap(x) <= reach);
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}
