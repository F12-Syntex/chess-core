import { listOf } from "@/core/vision";

const SMALL = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
export const word = (n: number) => SMALL[n] ?? String(n);
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
export const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
export const lower = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
export const list = listOf;
/** "8 seconds", "1 minute 20 seconds". */
export function duration(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} ${plural(s, "second")}`;
  const m = Math.floor(s / 60), r = s % 60;
  return `${m} ${plural(m, "minute")}${r ? ` ${r} ${plural(r, "second")}` : ""}`;
}
