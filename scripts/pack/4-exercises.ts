/** Step 4. Pick the exercises: five rungs by distance from the anchor, ratings overlapping, no near copies. */
import fs from "node:fs";
import type { Exercise, Foil, MotifId, MotifPack, Rung } from "../../src/core/types";
import { MOTIFS } from "../../src/core/motifs/content";
import { type Features, compare, featuresOf } from "../../src/core/mine/features";
import { type Ladder, NEAR_COPY, build, overlap, placed, rungOf } from "../../src/core/mine/rules";
import type { Candidate } from "./3-candidates";
import { ANCHORS } from "./anchors";
import { data, OUT, readJson, readJsonl, rng, shuffle, writeJson } from "./env";
import { previousIndex, previousPack } from "./previous";

const BINS = [900, 1050, 1200, 1350, 1500, 1700, 1901];
/** How many per rating bin on each rung. The averages rise gently and overlap a lot. */
const QUOTA: number[][] = [
  [6, 10, 9, 6, 3, 1],
  [4, 9, 9, 7, 5, 1],
  [3, 7, 9, 8, 6, 2],
  [2, 6, 8, 9, 7, 3],
  [2, 5, 7, 9, 8, 4],
];
const SPLIT = [0.14, 0.32, 0.5, 0.72];

interface Row {
  c: Candidate;
  f: Features;
  distance: number;
  changed: string[];
  rung: Rung;
}

const toExercise = ({ c, distance, changed, rung }: Row): Exercise => build(c, distance, changed, rung);

/** Anchors are hand picked, so one that leaves the Lichess dump lives on from the current pack. */
function anchor(id: string, motif: MotifId, all: Candidate[]): Candidate {
  const c = all.find((x) => x.id === id && x.motif === motif);
  if (c) return c;
  const old = previousPack(motif)?.anchors.find((x) => x.id === id);
  if (!old?.setup) throw new Error(`Anchor ${id} for ${motif} is not a candidate`);
  return { ...old, setup: old.setup, plays: 0, themes: [] };
}

/** Distances spread differently per motif, so the cut points follow the pool but stay near fixed values. */
function cuts(d: number[]): number[] {
  const s = [...d].sort((a, b) => a - b);
  const q = (p: number) => s[Math.floor(p * (s.length - 1))];
  const c = [0.06, 0.28, 0.6, 0.87].map((p, i) => (q(p) + SPLIT[i]) / 2);
  // Always leave enough far positions to choose from.
  return c.map((x, i) => Math.min(x, q([0.25, 0.55, 0.8, 0.94][i])));
}

function pick(motif: MotifId, all: Candidate[], used: Set<string>, old: Set<string>, fixed?: number[]): Ladder & { exercises: Exercise[] } {
  const [ca, cb] = ANCHORS[motif].map((id) => anchor(id, motif, all));
  const [fa, fb] = [featuresOf(ca), featuresOf(cb)];
  const rows = all
    .filter((c) => c.motif === motif && (!used.has(c.id) || old.has(c.id)))
    .map((c) => {
      const f = featuresOf(c);
      return { c, f, ...compare(motif, f, fa, fb), rung: 0 as Rung };
    });
  // Cut points stay as they are once a pack is out. Otherwise exercises would change rung every month.
  const cut = fixed ?? cuts(rows.map((r) => r.distance)).map((x) => Math.round(x * 1000) / 1000);
  const fitting = rows.flatMap((r) => {
    const rung = rungOf(motif, r.distance, r.c.keyPly, cut);
    return rung === null ? [] : [{ ...r, rung }];
  });

  const chosen: Row[] = [];
  const boards: Set<string>[] = [ca, cb].map((c) => new Set(placed(c.fen)));
  const rand = rng(motif.length * 101 + motif.charCodeAt(0));
  for (const rung of [0, 1, 2, 3, 4] as Rung[]) {
    const seen: Record<string, number> = {};
    const bump = (k: string) => (seen[k] = (seen[k] ?? 0) + 1);
    const keys = (r: Row) => [
      `s:${r.f.piece}|${r.f.targets}|${r.f.prelude}`,
      `p:${r.f.piece}`,
      `t:${r.f.targets}`,
      `x:${r.f.phase}|${r.f.wing}|${r.f.side}`,
      `k:${r.c.line[r.c.keyPly].slice(2, 4)}`,
      `c:${r.changed[0]}`,
      `d:${r.f.prelude}`,
    ];
    const total = QUOTA[rung].reduce((a, b) => a + b);
    const mine = fitting.filter((r) => r.rung === rung);
    const pool = shuffle(mine.filter((r) => !old.has(r.c.id)), rand);
    const kept = mine.filter((r) => old.has(r.c.id)).slice(0, total);
    for (const r of kept) {
      boards.push(new Set(placed(r.c.fen)));
      keys(r).forEach(bump);
      chosen.push(r);
    }
    let room = total - kept.length;
    let carry = 0;
    for (let bin = 0; bin < 6; bin++) {
      const here = kept.filter((r) => r.c.rating >= BINS[bin] && r.c.rating < BINS[bin + 1]).length;
      const want = QUOTA[rung][bin] + carry - here;
      let got = 0;
      const inBin = pool.filter((r) => r.c.rating >= BINS[bin] && r.c.rating < BINS[bin + 1] && !used.has(r.c.id));
      while (got < want && room > 0 && inBin.length) {
        // The least seen kind of position goes first. Popular puzzles break ties.
        let best = -1;
        let bestScore = Infinity;
        for (let i = 0; i < Math.min(inBin.length, 400); i++) {
          const k = keys(inBin[i]).map((x) => seen[x] ?? 0);
          const score = k[0] * 3 + k[1] * 0.6 + k[2] * 0.8 + k[3] + k[4] * 1.2 + k[5] * 0.5 + k[6] * 0.25 - Math.min(inBin[i].c.plays, 20000) / 20000;
          if (score < bestScore) {
            bestScore = score;
            best = i;
          }
        }
        const [r] = inBin.splice(best, 1);
        const squares = placed(r.c.fen);
        if (boards.some((b) => overlap(b, squares) > NEAR_COPY)) continue;
        boards.push(new Set(squares));
        used.add(r.c.id);
        keys(r).forEach(bump);
        chosen.push(r);
        got++;
        room--;
      }
      carry = want - got;
    }
  }
  chosen.sort((a, b) => a.rung - b.rung || a.c.rating - b.c.rating || a.c.id.localeCompare(b.c.id));
  const anchorRow = (c: Candidate, f: Features): Row => ({ c, f, rung: 0, ...compare(motif, f, fa, fb) });
  const first = toExercise({ ...anchorRow(ca, fa), distance: 0, changed: [] });
  const second = toExercise(anchorRow(cb, fb));
  console.log(
    motif.padEnd(16),
    "cuts",
    cut.map((x) => x.toFixed(2)).join(" "),
    "| kept",
    chosen.filter((r) => old.has(r.c.id)).length,
    "| rungs",
    [0, 1, 2, 3, 4].map((g) => chosen.filter((r) => r.rung === g).length).join(" "),
    "| rating",
    [0, 1, 2, 3, 4].map((g) => {
      const l = chosen.filter((r) => r.rung === g);
      return Math.round(l.reduce((n, r) => n + r.c.rating, 0) / (l.length || 1));
    }).join(" "),
  );
  return { anchors: [first, second], cuts: cut, exercises: chosen.map(toExercise) };
}

function main() {
  const all = readJsonl<Candidate>(data("candidates.jsonl"));
  const before = previousIndex();
  const old = new Map(MOTIFS.map(({ id }) => [id, new Set(previousPack(id)?.exercises.map((e) => e.id))]));
  const used = new Set<string>([...Object.values(ANCHORS).flat(), ...[...old.values()].flatMap((s) => [...s])]);
  const cutPoints: Record<string, number[]> = {};
  // Small pools choose first, so the common motifs do not eat their puzzles.
  const order = [...MOTIFS].sort((a, b) => all.filter((c) => c.motif === a.id).length - all.filter((c) => c.motif === b.id).length);
  for (const { id } of order) {
    const file = `${OUT}/motif-${id}.json`;
    const foils: Foil[] = fs.existsSync(file) ? readJson<MotifPack>(file).foils : [];
    const { anchors, exercises, cuts: c } = pick(id, all, used, old.get(id)!, before?.motifs[id]?.cuts);
    cutPoints[id] = c;
    writeJson(file, { motif: id, anchors, exercises, foils } satisfies MotifPack);
  }
  writeJson(data("cuts.json"), cutPoints);
}
if (process.argv[1]?.endsWith("4-exercises.ts")) main();
