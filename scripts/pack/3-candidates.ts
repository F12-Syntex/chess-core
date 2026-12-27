/** Step 3. Puzzles where our own detector confirms the motif. */
import fs from "node:fs";
import type { MotifId, Square } from "../../src/core/types";
import { MOTIFS } from "../../src/core/motifs/content";
import { MAX_LINE, RATING, confirm } from "../../src/core/mine/rules";
import { parseFen, play, toFen } from "../../src/core/motifs/board";
import type { RawPuzzle } from "./1-filter-puzzles";
import { ANCHORS } from "./anchors";
import { data, readJsonl, rng, shuffle } from "./env";
import { previousIds } from "./previous";

export interface Candidate {
  id: string;
  motif: MotifId;
  fen: string;
  line: string[];
  setup: { fenBefore: string; uci: string };
  rating: number;
  plays: number;
  themes: string[];
  keyPly: number;
  roles: Record<string, Square[]>;
}

const PER_MOTIF = 9000;

function main() {
  const rows = readJsonl<RawPuzzle>(data("puzzles.jsonl")).filter((r) => r.moves.length >= 2 && r.moves.length <= MAX_LINE + 1 && r.rating >= RATING.min && r.rating <= RATING.max);
  const out: Candidate[] = [];
  const kept = previousIds();
  for (const [motif, ids] of Object.entries(ANCHORS)) for (const id of ids) kept.set(id, motif as MotifId);
  for (const { id: motif } of MOTIFS) {
    // What the current pack uses comes first, then the puzzles most people have played.
    const rank = (r: RawPuzzle) => (kept.get(r.id) === motif ? 2 : r.plays >= 3000 ? 1 : 0);
    const pool = shuffle(rows.filter((r) => r.motifs.includes(motif)), rng(7)).sort((a, b) => rank(b) - rank(a));
    let n = 0;
    for (const p of pool) {
      if (n >= PER_MOTIF) break;
      const fen = toFen(play(parseFen(p.fen), p.moves[0]));
      const line = p.moves.slice(1);
      const setup = { fenBefore: p.fen, uci: p.moves[0] };
      const hit = confirm(fen, line, motif, setup);
      if (!hit) continue;
      out.push({ id: p.id, motif, fen, line, setup, rating: p.rating, plays: p.plays, themes: p.themes, ...hit });
      n++;
    }
    console.log(motif, pool.length, n);
  }
  fs.writeFileSync(data("candidates.jsonl"), out.map((o) => JSON.stringify(o)).join("\n"));
}
if (process.argv[1]?.endsWith("3-candidates.ts")) main();
