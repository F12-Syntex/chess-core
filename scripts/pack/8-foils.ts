/** Step 8. Foils: moves that look like the motif and fail, with the refutation and a plain reason. */
import fs from "node:fs";
import type { Foil, MotifId, MotifPack } from "../../src/core/types";
import { MOTIFS } from "../../src/core/motifs/content";
import { parseFen } from "../../src/core/motifs/board";
import { type Temptation, takenOn, temptations } from "../../src/core/mine/foil-reasons";
import { testFoil } from "../../src/core/mine/rules";
import type { Candidate } from "./3-candidates";
import { pool } from "./engine";
import { OUT, PREV, data, readJson, readJsonl, rng, shuffle, writeJson } from "./env";

const TARGET = 26;
/** Positions to look at before giving up on a motif. */
const LIMIT = 900;

interface Found extends Foil {
  kind: string;
  score: number;
}

const puzzleOf = (f: Foil) => f.id.split("-").pop()!;

async function build(motif: MotifId, all: Candidate[], used: Set<string>, prev: Foil[]): Promise<Found[]> {
  const rand = rng(motif.charCodeAt(1) * 31 + motif.length);
  const fits = all.filter((c) => (c.motif !== motif || motif === "intermezzo") && c.rating >= 1000 && c.rating <= 1800 && !used.has(c.id));
  // Foils of the last pack come first and stay when they still pass, so a learner's history keeps its meaning.
  const old = new Map(prev.map((f) => [puzzleOf(f), f.tempting]));
  const shuffled = shuffle(fits, rand);
  const source = [...shuffled.filter((c) => old.has(c.id)), ...shuffled.filter((c) => !old.has(c.id))];
  const jobs = (function* (): Generator<{ c: Candidate; t: Temptation }> {
    const seen = new Set<string>();
    let given = 0;
    for (const c of source) {
      if (given >= LIMIT) return;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      const pos = parseFen(c.fen);
      const list = temptations(motif, pos, takenOn(c.setup)).filter((t) => t.uci !== c.line[0]);
      const t = list.find((x) => x.uci === old.get(c.id)) ?? list[Math.floor(rand() * list.length)];
      if (!t) continue;
      given++;
      yield { c, t };
    }
  })();
  const out: Found[] = [];
  const kinds: Record<string, number> = {};
  let tried = 0;
  await pool(jobs, {
    work: ({ c, t }, e) => testFoil(e, motif, c.fen, t, { solution: c.line[0] }),
    commit: (r, { c, t }) => {
      tried++;
      if (r && (old.has(c.id) || (kinds[r.kind] ?? 0) < 14)) {
        kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
        const { refutation, better, why, kind, score } = r;
        out.push({ id: `f-${motif}-${c.id}`, motif, fen: c.fen, tempting: t.uci, refutation, better, why, rating: c.rating, kind, score: score + (old.has(c.id) ? 100 : 0) });
      }
      return out.filter((f) => f.score >= 100).length >= TARGET || out.filter((f) => f.score >= 3).length >= TARGET * 1.6;
    },
  });
  // Best traps first, but no single reason may take over.
  const chosen: Found[] = [];
  const count: Record<string, number> = {};
  const rest = [...out].sort((a, b) => b.score - a.score);
  while (chosen.length < TARGET && rest.length) {
    rest.sort((a, b) => b.score - 0.6 * (count[b.kind] ?? 0) - (a.score - 0.6 * (count[a.kind] ?? 0)));
    const f = rest.shift()!;
    if (f.score < 2 && chosen.length >= 14) break;
    count[f.kind] = (count[f.kind] ?? 0) + 1;
    chosen.push(f);
  }
  console.log(motif.padEnd(16), "tried", tried, "found", out.length, "kept", chosen.length, JSON.stringify(count));
  return chosen;
}

async function main() {
  const only = process.argv.slice(2);
  const all = readJsonl<Candidate>(data("candidates.jsonl"));
  const packs = new Map(MOTIFS.map(({ id }) => [id, readJson<MotifPack>(`${OUT}/motif-${id}.json`)]));
  const before = new Map(MOTIFS.map(({ id }) => [id, fs.existsSync(`${PREV}/motif-${id}.json`) ? readJson<MotifPack>(`${PREV}/motif-${id}.json`).foils : []]));
  const todo = MOTIFS.filter(({ id }) => !only.length || only.includes(id));
  // A position serves one foil only, across all motifs.
  const used = new Set<string>();
  for (const [id, p] of packs) {
    for (const e of [...p.anchors, ...p.exercises]) used.add(e.id);
    if (!todo.some((m) => m.id === id)) for (const f of p.foils) used.add(puzzleOf(f));
  }
  const reserved = (id: MotifId) => todo.filter((m) => m.id !== id).flatMap((m) => before.get(m.id)!.map(puzzleOf));
  for (const { id } of todo) {
    const found = await build(id, all, new Set([...used, ...reserved(id)]), before.get(id)!);
    for (const f of found) used.add(puzzleOf(f));
    fs.writeFileSync(data(`foils-${id}.json`), JSON.stringify(found, null, 1));
    const p = packs.get(id)!;
    p.foils = found.map(({ kind: _k, score: _s, ...f }) => f).sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id));
    writeJson(`${OUT}/motif-${id}.json`, p);
  }
}
void main();
