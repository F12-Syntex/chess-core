import { foundWhenTold } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import type { MotifId, MotifSkill, Rung } from "@/core/types";
import { lower } from "@/features/see/lib/words";

/** "a fork", "a hanging piece". */
const NOUN: Record<MotifId, string> = {
  hanging: "a hanging piece", fork: "a fork", pin: "a pin", skewer: "a skewer", discovered: "a discovered attack", "double-check": "a double check",
  "remove-defender": "a chance to remove the defender", deflection: "a deflection", attraction: "an attraction", trapped: "a trapped piece",
  "back-rank": "a back rank mate", intermezzo: "an in-between move", xray: "an x-ray", promotion: "a promotion",
};
export const noun = (m: MotifId) => NOUN[m];
export const task = (m: MotifId) => (m === "remove-defender" ? "Remove the defender" : `Find the ${NOUN[m].replace(/^an? /, "")}`);
export const motifName = (m: MotifId) => MOTIF_BY_ID[m].name;

export const STEP: Record<Rung, string> = {
  0: "Close to the first example", 1: "A small change", 2: "A clear change", 3: "A big change", 4: "Nothing looks the same",
};

/** Where a motif stands, in words. Null when it has not been tried. */
export function standing(s: MotifSkill): string | null {
  const known = s.accuracy.filter((a) => a !== null) as number[];
  if (!known.length) return null;
  const told = foundWhenTold(s);
  if (s.unprompted !== null) {
    if (s.unprompted >= 0.75) return s.rung >= 3 ? "You find these without being told, even when nothing looks the same." : "You find these without being told. Now take them further away.";
    return told ? "You solve these when told, not yet when mixed." : "Still hard to see, told or not.";
  }
  if (s.rung === 0) return told ? "Clear examples are going well." : "Still learning the clear examples.";
  if (s.rung >= 3) return "You solve these far from the first example. Not tested in a mixed set yet.";
  return "You solve these when the position changes a little. Not tested in a mixed set yet.";
}

export const lowerName = (m: MotifId) => lower(MOTIF_BY_ID[m].name);
