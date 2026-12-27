/** Step 7. Positions from strong games where nothing tactical is going on. */
import type { QuietPosition } from "../../src/core/types";
import { toFen } from "../../src/core/motifs/board";
import { phaseOf } from "../../src/core/mine/features";
import { calm, testQuiet } from "../../src/core/mine/rules";
import type { Game } from "./2-games";
import { pool } from "./engine";
import { OUT, data, readJsonl, rng, shuffle, writeJson } from "./env";
import { replay } from "./replay";

const TOTAL = 250;
async function main() {
  const rand = rng(23);
  const games = shuffle(readJsonl<Game>(data("games.jsonl")), rand);
  const jobs = (function* () {
    for (const g of games) {
      const plies = replay(g);
      const spots = plies
        .map((p, i) => i)
        .filter((i) => i >= 16 && i < Math.min(plies.length - 6, 90) && !plies[i].san.includes("x") && plies.slice(i - 1, i + 4).every((p) => p.cp !== null && Math.abs(p.cp) < 110));
      if (!spots.length) continue;
      const i = spots[Math.floor(rand() * spots.length)];
      const fen = toFen(plies[i].pos);
      if (calm(plies[i].pos)) yield { fen, id: `q-${g.id}-${i}`, structure: plies[i].hit?.id, phase: phaseOf(plies[i].pos), turn: plies[i].pos.turn };
    }
  })();
  const out: QuietPosition[] = [];
  const count: Record<string, number> = {};
  let tried = 0;
  const n = (k: string) => count[k] ?? 0;
  const want = (j: { phase: string; turn: string; structure?: string }) =>
    n(j.phase) < TOTAL * (j.phase === "middlegame" ? 0.6 : 0.22) && n(j.turn) < TOTAL / 2 && (!j.structure || n(j.structure) < 16);
  await pool(jobs, {
    want,
    work: (j, e) => testQuiet(e, j.fen),
    commit: (good, j) => {
      tried++;
      if (good && want(j)) {
        for (const k of [j.phase, j.turn, j.structure ?? "none"]) count[k] = n(k) + 1;
        out.push({ id: j.id, fen: j.fen, good, ...(j.structure ? { structure: j.structure } : {}) });
      }
      return out.length >= TOTAL;
    },
  });
  out.sort((a, b) => a.id.localeCompare(b.id));
  console.log(out.length, "of", tried, count);
  writeJson(`${OUT}/quiet.json`, out);
}
void main();
