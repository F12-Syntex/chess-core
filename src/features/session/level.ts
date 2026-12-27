/** The level follows the learner, slowly, once per finished session. */
import { estimateRating, parseMotifKey } from "@/core/learn";
import { loadMotifPack } from "@/core/pack";
import type { Attempt, MotifId } from "@/core/types";

export const MAX_STEP = 40;
/** Fewer solved or missed positions than this say too little. */
export const MIN_ANSWERS = 5;

export interface LevelChange { from: number; to: number }

/** Give it only this session's answers, so that nothing is counted twice. Null when the level stays. */
export function levelAfter(level: number, attempts: Attempt[], itemRating?: (id: string) => number | undefined): LevelChange | null {
  const e = estimateRating(level, attempts, itemRating);
  if (e.attempts < MIN_ANSWERS) return null;
  const step = Math.max(-MAX_STEP, Math.min(MAX_STEP, e.rating - level));
  let to = Math.round((level + step) / 10) * 10;
  // Rounding must not carry an uneven level past the limit.
  if (Math.abs(to - level) > MAX_STEP) to -= Math.sign(step) * 10;
  return Math.abs(to - level) < 10 ? null : { from: level, to };
}

export function levelSentence({ from, to }: LevelChange): string {
  return `Level ${from} to ${to}, so the next positions will be a little ${to > from ? "harder" : "easier"}.`;
}

/** Motifs that appear in these answers, sorted, each once. */
export const motifsIn = (attempts: Attempt[]): MotifId[] => [...new Set(attempts.flatMap((a) => parseMotifKey(a.skill)?.motif ?? []))].sort();

/** Real ratings of the exercises of these motifs, by id. A pack that cannot be read is left out. */
export async function loadItemRatings(motifs: MotifId[]): Promise<Map<string, number>> {
  const packs = await Promise.allSettled(motifs.map(loadMotifPack));
  return new Map(packs.flatMap((p) => (p.status === "fulfilled" ? p.value.exercises.map((e) => [e.id, e.rating] as const) : [])));
}
