/** Step 5. Real positions for the perception drills, spread over phases and structures. */
import type { SightPosition } from "../../src/core/pack";
import { STRUCTURES } from "../../src/core/structures/content";
import { inCheck, legalMoves, toFen } from "../../src/core/motifs/board";
import type { Game } from "./2-games";
import { OUT, data, readJsonl, rng, shuffle, writeJson } from "./env";
import { phaseOf } from "../../src/core/mine/features";
import { replay } from "./replay";

const TOTAL = 600;
const PHASE = { opening: 0.22, middlegame: 0.5, endgame: 0.28 };

function main() {
  const rand = rng(11);
  const games = shuffle(readJsonl<Game>(data("games.jsonl")), rand);
  const out: SightPosition[] = [];
  const count: Record<string, number> = {};
  const n = (k: string) => count[k] ?? 0;
  // Half of the positions carry one of the twelve structures, evenly. The rest are anything else.
  const perStructure = Math.round((TOTAL * 0.55) / STRUCTURES.length);
  for (const g of games) {
    if (out.length >= TOTAL) break;
    const plies = replay(g);
    const open: number[] = [];
    for (let i = 10; i < plies.length; i++) {
      const { pos, hit } = plies[i];
      if (n(phaseOf(pos)) >= TOTAL * PHASE[phaseOf(pos)] || n(`w:${pos.turn}`) >= TOTAL / 2) continue;
      if (hit ? n(hit.id) < perStructure : n("none") < TOTAL - perStructure * STRUCTURES.length) open.push(i);
    }
    // Rare structures first, whenever a game has one to offer.
    const rare = open.filter((i) => plies[i].hit && n(plies[i].hit!.id) <= n("none") / 10);
    const from = rare.length ? rare : open;
    const i = from[Math.floor(rand() * from.length)];
    const ply = plies[i];
    if (!ply || inCheck(ply.pos) || legalMoves(ply.pos).length < 5) continue;
    const phase = phaseOf(ply.pos);
    const s = ply.hit?.id;
    for (const k of [phase, s ?? "none", `w:${ply.pos.turn}`]) count[k] = n(k) + 1;
    out.push({
      id: `s-${g.id}-${i}`,
      fen: toFen(ply.pos),
      phase,
      ...(s ? { structure: s } : {}),
      setup: { fenBefore: toFen(ply.before), uci: ply.uci, san: ply.san },
    });
  }
  console.log(out.length, count);
  writeJson(`${OUT}/sight.json`, out);
}
main();
