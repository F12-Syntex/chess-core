import type { StructureGame } from "@/core/types";

const ENGINE = /stockfish|lczero|leela|komodo|torch|dragon|reckless|obsidian|clover|ceres|monty|integral|halogen|\bdev\b|\d\.\d|-\d{6,}/i;
export const isEngine = (name: string) => ENGINE.test(name);

/** "Motylev, Alexander" reads as "Alexander Motylev", "LCZero 0.33-dev-29ec" as "LCZero". */
export function playerName(raw: string): string {
  const name = raw.trim();
  if (isEngine(name)) return name.split(/\s|-?\d/)[0].replace(/^./, (c) => c.toUpperCase()) || name;
  const m = /^([^,]+),\s*(.+)$/.exec(name);
  return m ? `${m[2]} ${m[1]}` : name;
}

/** Event names from broadcasts sometimes only repeat the pairing. */
export function eventLine(g: StructureGame): string {
  const last = g.white.split(",")[0].trim();
  const noise = !g.event || g.event === "?" || g.event.includes(last) || /^round\b/i.test(g.event);
  if (noise) return `Played in ${g.year}`;
  return g.event.includes(String(g.year)) ? g.event : `${g.event}, ${g.year}`;
}

export const outcomeLine = (r: StructureGame["result"]) =>
  r === "1-0" ? "White won in the end." : r === "0-1" ? "Black won in the end." : "The game was drawn in the end.";
