/** Numbers and plain sentences for the Progress page. Pure. */
import { estimateRating, median, MIN_TRANSFER, MOTIFS, motifSkill, parseMotifKey } from "@/core/learn";
import { SIGHT_DRILLS } from "@/core/sight/drills";
import type { Attempt, GameRecord, MotifId, MotifSkill, SightDrillId } from "@/core/types";
import type { SessionRecord } from "@/platform/backup";

export const DAY = 86_400_000;
const WEEK = 7 * DAY;
const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
const inTen = (share: number) => Math.round(share * 10);

/* ---------------------------------------------------------- transfer */

const solving = (a: Attempt) => !a.assisted && (a.mode === "ladder" || a.mode === "mixed");

/** Right answers near the first example and far from it, null until there are a few of each. */
function nearAndFar(motif: MotifId, attempts: Attempt[]): { near: number; far: number } | null {
  const near: number[] = [];
  const far: number[] = [];
  for (const a of attempts) {
    const k = solving(a) ? parseMotifKey(a.skill) : null;
    if (k?.motif === motif) (k.rung < 2 ? near : far).push(a.correct ? 1 : 0);
  }
  return near.length < 4 || far.length < 4 ? null : { near: mean(near.slice(-20)), far: mean(far.slice(-20)) };
}

const amount = (share: number) => (share >= 0.95 ? "nearly all" : share < 0.05 ? "almost none" : `${inTen(share)} in 10`);

/** Unassisted tries away from the first example, which is what transfer is made of. */
export function farTries(motif: MotifId, attempts: Attempt[]): number {
  return attempts.filter((a) => {
    const k = solving(a) ? parseMotifKey(a.skill) : null;
    return k?.motif === motif && k.rung > 0;
  }).length;
}

/** What the curve says, in one sentence. */
export function transferSentence(s: MotifSkill, attempts: Attempt[]): string {
  if (s.transfer === null) {
    const n = Math.max(1, MIN_TRANSFER - farTries(s.motif, attempts));
    return `Needs ${n} more ${n === 1 ? "try" : "tries"} away from the first example before it has a score.`;
  }
  if (s.unprompted !== null && s.unprompted < 0.6 && s.transfer - s.unprompted * 100 >= 15) {
    return `You solve these when told, but find ${amount(s.unprompted)} when nobody says they are there.`;
  }
  const split = nearAndFar(s.motif, attempts);
  if (split && split.near - split.far >= 0.25) {
    return `You solve ${amount(split.near)} when it looks familiar and ${amount(split.far)} when it does not.`;
  }
  if (s.transfer >= 75) {
    return s.accuracy[3] !== null || s.accuracy[4] !== null ? "The idea holds, even in positions that look unrelated." : "The idea holds so far. The furthest positions are still to come.";
  }
  if (s.transfer >= 50) return `About ${inTen(s.transfer / 100)} in 10 survive a change of position.`;
  return "The idea is not steady yet, near or far from the first example.";
}

export interface MotifLine { skill: MotifSkill; sentence: string }

/** Every practised motif, weakest first. Those without a score come last. */
export function transferLines(attempts: Attempt[]): MotifLine[] {
  return MOTIFS.map((m) => motifSkill(m, attempts))
    .filter((s) => s.accuracy.some((v) => v !== null))
    .sort((a, b) => (a.transfer ?? 101) - (b.transfer ?? 101))
    .map((skill) => ({ skill, sentence: transferSentence(skill, attempts) }));
}

/* ------------------------------------------------------------ seeing */

const MIN_SIGHT = 4;

export interface SightCell {
  /** 0..1 */
  score: number;
  /** Median ms on passed positions, null when none passed. */
  ms: number | null;
}
export interface SightLine { drill: SightDrillId; name: string; first: SightCell | null; last: SightCell | null }
export interface Seeing {
  lines: SightLine[];
  /** When the first week and the last week no longer overlap. Null once that is so. */
  comparableFrom: number | null;
  tries: number;
}

function cell(list: Attempt[]): SightCell | null {
  if (list.length < MIN_SIGHT) return null;
  return { score: mean(list.map((a) => a.score)), ms: median(list.filter((a) => a.correct && a.ms > 0).map((a) => a.ms)) };
}

/** First week against the last seven days. Before two weeks have passed, `last` covers everything so far. */
export function seeing(attempts: Attempt[], now: number): Seeing {
  const all = attempts.filter((a) => a.mode === "sight" && !a.assisted);
  if (!all.length) return { lines: [], comparableFrom: null, tries: 0 };
  const start = Math.min(...all.map((a) => a.at));
  const ready = now - start >= 2 * WEEK;
  const lines = SIGHT_DRILLS.map((d): SightLine => {
    const own = all.filter((a) => a.skill === `sight:${d.id}`);
    return {
      drill: d.id, name: d.name,
      first: ready ? cell(own.filter((a) => a.at < start + WEEK)) : null,
      last: cell(ready ? own.filter((a) => a.at >= now - WEEK) : own),
    };
  }).filter((l) => l.first || l.last);
  return { lines, comparableFrom: ready ? null : start + 2 * WEEK, tries: all.length };
}

/* ------------------------------------------------------------ blinks */

export const MIN_BLINK_GAMES = 3;
export interface BlinkGame { id: string; at: number; blinks: number; rival: string }

/** Oldest first, the last thirty. */
export function blinkGames(games: GameRecord[]): BlinkGame[] {
  return games
    .filter((g) => g.source === "played" && g.blinks !== undefined)
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-30)
    .map((g) => ({ id: g.id, at: g.createdAt, blinks: g.blinks!, rival: g.userColor === "w" ? g.black : g.white }));
}

export function blinkSentence(list: BlinkGame[]): string {
  const goal = "Falling is the goal, because it means you see it without the lens.";
  if (list.length < 6) return goal;
  const k = Math.min(5, Math.floor(list.length / 2));
  const a = Math.round(mean(list.slice(0, k).map((g) => g.blinks)));
  const b = Math.round(mean(list.slice(-k).map((g) => g.blinks)));
  return a === b ? `About ${b} a game, the same as at the start. ${goal}` : `About ${a} a game at the start, about ${b} now. ${goal}`;
}

/* ------------------------------------------------------------ rating */

export const MIN_RATED = 8;

export interface RatingView { rating: number; low: number; high: number; attempts: number; provisional: boolean }

/**
 * The level already holds the placement and every finished session, so only newer answers move it here.
 * All answers count towards how sure we can be.
 */
export function ratingView(level: number, attempts: Attempt[], sessions: SessionRecord[], itemRating: (id: string) => number | undefined): RatingView {
  const finished = sessions.flatMap((s) => s.finishedAt ?? []);
  const since = finished.length ? Math.max(...finished) + 1 : sessions.length ? Math.min(...sessions.map((s) => s.startedAt)) : 0;
  const { rating } = estimateRating(level, attempts.filter((a) => a.at >= since), itemRating);
  const e = { ...estimateRating(level, attempts, itemRating), rating };
  // What n answers at an even level can tell apart, nine times in ten. Old answers fade, so it stops shrinking.
  const spread = 607 / Math.sqrt(Math.max(1, Math.min(120, e.attempts)));
  const ten = (n: number) => Math.round(n / 10) * 10;
  return { rating: ten(e.rating), low: ten(e.rating - spread), high: ten(e.rating + spread), attempts: e.attempts, provisional: e.provisional };
}

/* ---------------------------------------------------------- calendar */

export interface CalendarDay { date: string; label: string; state: "finished" | "part" | "none" }
export interface CalendarWeek { label: string; days: CalendarDay[] }

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Whole weeks from Monday, ending with this one. Days still to come are left out. */
export function calendar(sessions: SessionRecord[], now: number, weeks = 8): CalendarWeek[] {
  const by = new Map(sessions.map((s) => [s.date, s]));
  const today = new Date(now);
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
  return Array.from({ length: weeks }, (_, w) => {
    const days = Array.from({ length: 7 }, (_, d) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - (weeks - 1 - w) * 7 + d));
    return {
      label: days[0].toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
      days: days.filter((d) => d <= today).map((d): CalendarDay => {
        const s = by.get(iso(d));
        return {
          date: iso(d), label: d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }),
          state: !s ? "none" : s.finishedAt ? "finished" : "part",
        };
      }),
    };
  });
}
