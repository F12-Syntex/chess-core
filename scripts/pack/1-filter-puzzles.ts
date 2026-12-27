/** Step 1. Cheap text filter over the Lichess puzzle dump. No chess logic here. */
import fs from "node:fs";
import type { MotifId } from "../../src/core/types";
import { ANCHORS } from "./anchors";
import { data, zstdLines } from "./env";
import { previousIds } from "./previous";

export const THEME: Record<string, MotifId> = {
  hangingPiece: "hanging",
  fork: "fork",
  pin: "pin",
  skewer: "skewer",
  discoveredAttack: "discovered",
  discoveredCheck: "discovered",
  doubleCheck: "double-check",
  capturingDefender: "remove-defender",
  deflection: "deflection",
  attraction: "attraction",
  trappedPiece: "trapped",
  backRankMate: "back-rank",
  intermezzo: "intermezzo",
  xRayAttack: "xray",
  promotion: "promotion",
};

/** id, fen before the setup move, moves, rating, plays, themes */
export type RawPuzzle = { id: string; fen: string; moves: string[]; rating: number; plays: number; themes: string[]; motifs: MotifId[] };

async function main() {
  const out = fs.createWriteStream(data("puzzles.jsonl"));
  const counts: Record<string, number> = {};
  let n = 0;
  // Puzzles in use only have to stay decent. A small dip in votes should not take them away.
  const keep = new Set([...previousIds().keys(), ...Object.values(ANCHORS).flat()]);
  for await (const line of zstdLines(data("puzzles.csv.zst"))) {
    if (n++ === 0) continue;
    const c = line.split(",");
    const rating = +c[3];
    if (rating < 880 || rating > 1920) continue;
    if (keep.has(c[0]) ? +c[4] > 110 || +c[5] < 80 : +c[4] > 85 || +c[5] < 90 || +c[6] < 400) continue;
    const themes = c[7].split(" ");
    const motifs = [...new Set(themes.map((t) => THEME[t]).filter(Boolean))];
    if (!motifs.length) continue;
    for (const m of motifs) counts[m] = (counts[m] ?? 0) + 1;
    const row: RawPuzzle = { id: c[0], fen: c[1], moves: c[2].split(" "), rating, plays: +c[6], themes, motifs };
    out.write(JSON.stringify(row) + "\n");
  }
  out.end();
  console.log(n, counts);
}
if (process.argv[1]?.endsWith("1-filter-puzzles.ts")) void main();
