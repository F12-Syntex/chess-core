import type { Color, GameRecord, LensId } from "@/core/types";
import { STRUCTURE_BY_ID } from "@/core/structures/content";

export type Outcome = "Won" | "Lost" | "Drawn" | "Unfinished";
export function outcomeOf(g: Pick<GameRecord, "result" | "userColor">): Outcome {
  if (g.result === "*") return "Unfinished";
  if (g.result === "1/2-1/2") return "Drawn";
  return (g.result === "1-0") === (g.userColor === "w") ? "Won" : "Lost";
}
export function opponentOf(g: GameRecord): string {
  const name = g.userColor === "w" ? g.black : g.white;
  const base = name === "White" || name === "Black" ? "Unknown player" : name;
  return g.opponentRating ? `${base} ${g.opponentRating}` : base;
}
export function dateWords(at: number, now = Date.now()): string {
  const d = new Date(at), n = new Date(now);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const ago = Math.round((day(n) - day(d)) / 86400000);
  if (ago === 0) return "Today";
  if (ago === 1) return "Yesterday";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(d.getFullYear() === n.getFullYear() ? {} : { year: "numeric" }) });
}
export function detailOf(g: GameRecord): string {
  const parts = [dateWords(g.createdAt)];
  if (g.source === "playout") parts.push("played out");
  if (g.structure) parts.push(STRUCTURE_BY_ID[g.structure].name);
  parts.push(g.review ? `${Math.round(accuracyFor(g))}% accuracy` : "not reviewed yet");
  return parts.join(", ");
}
export const accuracyFor = (g: GameRecord, side: Color = g.userColor) => (side === "w" ? g.review!.accuracy.w : g.review!.accuracy.b);

/** How often each lens would have shown the turning point, most first. */
export function lensCounts(games: GameRecord[]): { lens: LensId; n: number }[] {
  const map = new Map<LensId, number>();
  for (const g of games) for (const m of g.review?.moments ?? []) map.set(m.lens, (map.get(m.lens) ?? 0) + 1);
  return [...map].map(([lens, n]) => ({ lens, n })).sort((a, b) => b.n - a.n);
}
