import type { Attempt, MotifId } from "../types";
import { MOTIFS, motifSkill } from "./skills";

/** Tactics that have been met and are not found without being told yet, weakest first. Few enough to be advice. */
export function toWorkOn(attempts: Attempt[], most = 4): MotifId[] {
  return MOTIFS.map((m) => motifSkill(m, attempts))
    .filter((s) => s.accuracy.some((a) => a !== null) && (s.unprompted ?? 0) < 0.75)
    .sort((a, b) => (a.unprompted ?? 1) - (b.unprompted ?? 1))
    .slice(0, most)
    .map((s) => s.motif);
}
