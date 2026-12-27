import type { Color } from "@/core/types";
import type { Ending, EndReason } from "./chess";

export function strengthWords(rating: number): string {
  if (rating < 800) return "Looks one move ahead and leaves pieces loose.";
  if (rating < 1100) return "Takes what is free and misses most forks.";
  if (rating < 1400) return "Sees simple threats and misses the second move of a plan.";
  if (rating < 1700) return "Punishes loose pieces and misses longer lines.";
  if (rating < 2000) return "Rarely gives a piece away. You need a plan.";
  if (rating < 2300) return "Sees deep. Small mistakes start to cost.";
  return "Gives you almost nothing for free.";
}

const HOW: Record<EndReason, string> = {
  checkmate: "Checkmate", stalemate: "Stalemate", material: "Too few pieces left to win", repetition: "The same position came three times",
  fifty: "Fifty moves without a capture or a pawn move", resign: "Resigned", agreed: "Draw agreed", stopped: "Stopped here",
};

export function endingTitle(e: Ending, side: Color): string {
  if (e.reason === "resign") return "You resigned";
  if (e.result === "1/2-1/2") return e.reason === "agreed" ? "Draw agreed" : "A draw";
  if (e.result === "*") return "Stopped here";
  return (e.result === "1-0") === (side === "w") ? "Checkmate, you won" : "Checkmate, you lost";
}
/** Only when the title does not already say it. */
export const endingDetail = (e: Ending): string | null => (e.result === "1/2-1/2" && e.reason !== "agreed" ? `${HOW[e.reason]}.` : null);

export const plural = (n: number, one: string, many = `${one}s`) => `${n === 0 ? "No" : n} ${n === 1 ? one : many}`;

