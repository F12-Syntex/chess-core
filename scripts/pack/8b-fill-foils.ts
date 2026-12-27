/**
 * Step 8 without the puzzle dump. Fills up motifs that are short of foils from the real game positions
 * the pack already holds, with the same tests. A full build replaces these with puzzle foils.
 * Run: npx tsx scripts/pack/8b-fill-foils.ts [motif ...], then step 9 and verify.
 */
import { Chess } from "chess.js";
import type { Foil, MotifId, MotifPack, Structure } from "../../src/core/types";
import type { SightPosition } from "../../src/core/pack";
import { MOTIFS } from "../../src/core/motifs/content";
import { parseFen } from "../../src/core/motifs/board";
import { type Temptation, takenOn, temptations } from "../../src/core/mine/foil-reasons";
import { NEAR_COPY, overlap, placed, testFoil } from "../../src/core/mine/rules";
import { pool } from "./engine";
import { OUT, readJson, rng, shuffle, writeJson } from "./env";

const TARGET = 26;
const ENOUGH = 12;
/** Nobody has rated these, so they sit in the middle of the range of the puzzle foils. */
const RATING = 1400;

interface Source { id: string; fen: string; setup?: { fenBefore: string; uci: string }; rating?: number }
interface Found extends Foil { kind: string; score: number }

function sources(): Source[] {
  const out: Source[] = readJson<SightPosition[]>(`${OUT}/sight.json`).map(({ id, fen, setup }) => ({ id, fen, setup }));
  for (const s of readJson<Structure[]>(`${OUT}/structures.json`))
    for (const g of s.games) {
      const c = new Chess(g.fen);
      out.push({ id: g.id, fen: g.fen });
      g.continuation.forEach((san, i) => {
        const m = c.move(san);
        out.push({ id: `${g.id}-${i + 1}`, fen: m.after, setup: { fenBefore: m.before, uci: m.lan } });
      });
    }
  return out;
}

/** For rare ideas: the moves around the bundled puzzles, never the puzzle position itself. */
function around(packs: MotifPack[]): Source[] {
  return packs.flatMap((p) => p.exercises.flatMap((e) => {
    const c = new Chess(e.fen);
    const out: Source[] = e.setup ? [{ id: `${e.id}-0`, fen: e.setup.fenBefore, rating: e.rating }] : [];
    e.line.forEach((uci, i) => {
      const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (!c.isGameOver()) out.push({ id: `${e.id}-${i + 1}`, fen: m.after, setup: { fenBefore: m.before, uci }, rating: e.rating });
    });
    return out;
  }));
}

async function build(motif: MotifId, all: Source[], taken: Set<string>[]): Promise<Found[]> {
  const jobs = shuffle(all, rng(motif.charCodeAt(1) * 31 + motif.length)).flatMap((s) =>
    temptations(motif, parseFen(s.fen), takenOn(s.setup)).map((t) => ({ s, t })));
  const out: Found[] = [];
  await pool<{ s: Source; t: Temptation }, Awaited<ReturnType<typeof testFoil>>>(jobs, {
    work: ({ s, t }, e) => testFoil(e, motif, s.fen, t),
    commit: (r, { s, t }) => {
      if (r) out.push({ id: `f-${motif}-${s.id}`, motif, fen: s.fen, tempting: t.uci, refutation: r.refutation, better: r.better, why: r.why, rating: s.rating ?? RATING, kind: r.kind, score: r.score });
    },
  });
  // Best traps first. No single reason may take over, and positions of one game must not look alike.
  const chosen: Found[] = [];
  const count: Record<string, number> = {};
  const worth = (f: Found) => f.score - 0.6 * (count[f.kind] ?? 0);
  const rest = [...out];
  while (chosen.length < TARGET && rest.length) {
    rest.sort((a, b) => worth(b) - worth(a) || a.id.localeCompare(b.id));
    const f = rest.shift()!;
    if (f.score < 2 && chosen.length >= ENOUGH) break;
    const squares = placed(f.fen);
    if (taken.some((b) => overlap(b, squares) > NEAR_COPY)) continue;
    taken.push(new Set(squares));
    count[f.kind] = (count[f.kind] ?? 0) + 1;
    chosen.push(f);
  }
  console.log(motif.padEnd(16), "tried", jobs.length, "found", out.length, "kept", chosen.length, JSON.stringify(count));
  return chosen;
}

async function main() {
  const only = process.argv.slice(2);
  const packs = MOTIFS.map(({ id }) => readJson<MotifPack>(`${OUT}/motif-${id}.json`));
  const all = sources();
  const more = around(packs);
  const short = packs.filter((p) => (only.length ? only.includes(p.motif) : p.foils.length < ENOUGH));
  const taken = packs.filter((p) => !short.includes(p)).flatMap((p) => p.foils.map((f) => new Set(placed(f.fen))));
  for (const p of short) {
    const before = taken.length;
    let found = await build(p.motif, all, taken);
    if (found.length < ENOUGH) {
      taken.length = before;
      found = await build(p.motif, [...all, ...more], taken);
    }
    p.foils = found.map(({ kind: _k, score: _s, ...f }) => f).sort((a, b) => a.id.localeCompare(b.id));
    writeJson(`${OUT}/motif-${p.motif}.json`, p);
  }
}
void main();
