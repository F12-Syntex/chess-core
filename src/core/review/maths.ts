import type { Verdict } from "../types";

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** White's winning chance in percent. `mate` wins over `cp`; positive mate means White mates. */
export function winPct(cp?: number, mate?: number): number {
  if (mate !== undefined && mate !== 0) return mate > 0 ? 100 : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * (cp ?? 0))) - 1);
}

/** Accuracy of one move from the mover's win percentage before and after it. */
export function moveAccuracy(before: number, after: number): number {
  if (after >= before) return 100;
  return clamp(103.1668 * Math.exp(-0.04354 * (before - after)) - 3.1669, 0, 100);
}

/** Points of win percentage lost. Same cut-offs as Lichess, which uses 0.1, 0.2 and 0.3 on a scale from -1 to 1. */
export const THRESHOLDS = { inaccuracy: 5, mistake: 10, blunder: 15 } as const;

export function verdictFor(loss: number, playedBest: boolean): Verdict {
  if (playedBest) return "best";
  if (loss >= THRESHOLDS.blunder) return "blunder";
  if (loss >= THRESHOLDS.mistake) return "mistake";
  if (loss >= THRESHOLDS.inaccuracy) return "inaccuracy";
  return "good";
}
