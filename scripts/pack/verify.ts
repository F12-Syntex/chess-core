/** Checks every item in public/pack. Run: npx tsx scripts/pack/verify.ts */
import fs from "node:fs";
import { Chess } from "chess.js";
import type { Exercise, MotifPack, QuietPosition, Scene, Square, Structure } from "../../src/core/types";
import type { PackIndex, SightPosition } from "../../src/core/pack";
import { MOTIFS, MOTIF_BY_ID } from "../../src/core/motifs/content";
import { annotate, explainExercise, motifFen, motifScene } from "../../src/core/motifs/detect";
import { classifyStructure } from "../../src/core/structures/classify";
import { STRUCTURES } from "../../src/core/structures/content";
import { OUT, readJson } from "./env";

const errors: string[] = [];
const fail = (where: string, what: string) => errors.push(`${where}: ${what}`);
const SQUARE = /^[a-h][1-8]$/;
const BANNED = /[!\u2013\u2014]|undefined|null|  /;

function open(where: string, fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch (e) {
    fail(where, `bad FEN ${fen} (${(e as Error).message})`);
    return null;
  }
}

/** Plays moves with chess.js. Returns false on the first illegal one. */
function run(where: string, c: Chess, line: string[]): boolean {
  for (const m of line) {
    try {
      c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    } catch {
      fail(where, `illegal move ${m} in ${c.fen()}`);
      return false;
    }
  }
  return true;
}

function text(where: string, s: string): void {
  if (!s || BANNED.test(s)) fail(where, `bad text "${s}"`);
}

function scene(where: string, s: Scene): void {
  for (const m of s.marks) if (!SQUARE.test(m.square)) fail(where, `mark on ${m.square}`);
  for (const l of s.lines) if (!SQUARE.test(l.from) || !SQUARE.test(l.to) || l.from === l.to) fail(where, `line ${l.from} ${l.to}`);
}

const ids = new Set<string>();
function unique(id: string): void {
  if (ids.has(id)) fail(id, "id used twice");
  ids.add(id);
}

function exercise(e: Exercise): void {
  const w = `${e.motif}/${e.id}`;
  unique(e.id);
  const c = open(w, e.fen);
  if (!c) return;
  if (e.setup) {
    const s = open(w, e.setup.fenBefore);
    if (s && run(w, s, [e.setup.uci]) && s.fen() !== c.fen()) fail(w, "setup does not lead to the position");
  }
  if (!run(w, c, e.line)) return;
  if (e.line.length % 2 !== 1) fail(w, "line does not end with the solver");
  if (e.keyPly % 2 !== 0 || e.keyPly >= e.line.length) fail(w, `key ply ${e.keyPly}`);
  if (e.rating < 900 || e.rating > 1900) fail(w, `rating ${e.rating}`);
  if (e.distance < 0 || e.distance > 1) fail(w, `distance ${e.distance}`);
  const a = annotate(e.fen, e.line, e.motif, e.setup);
  if (!a || a.keyPly !== e.keyPly || JSON.stringify(a.roles) !== JSON.stringify(e.roles)) fail(w, "annotation differs");
  const allowed = MOTIF_BY_ID[e.motif].roles;
  const board = new Chess(motifFen(e));
  for (const [role, squares] of Object.entries(e.roles)) {
    const def = allowed.find((r) => r.id === role);
    if (!def) fail(w, `unknown role ${role}`);
    for (const s of squares) {
      if (!SQUARE.test(s)) fail(w, `role square ${s}`);
      const p = board.get(s as Square);
      const mine = e.fen.split(" ")[1];
      if (def?.tone === "mine" && p?.color !== mine) fail(w, `${role} on ${s} is not ours`);
      if (def?.tone === "theirs" && (!p || p.color === mine)) fail(w, `${role} on ${s} is not theirs`);
    }
  }
  for (const r of allowed) if (!e.roles[r.id]?.length && !["exit", "helper"].includes(r.id)) fail(w, `role ${r.id} is empty`);
  scene(w, motifScene(e));
  text(w, explainExercise(e));
  e.changed.forEach((t) => text(w, t));
}

const index = readJson<PackIndex>(`${OUT}/index.json`);
console.log("motif            r0  r1  r2  r3  r4  foils  mean rating per rung");
for (const { id } of MOTIFS) {
  const p = readJson<MotifPack>(`${OUT}/motif-${id}.json`);
  if (p.motif !== id) fail(id, "wrong motif");
  if (p.anchors.length !== 2 || p.anchors.some((a) => a.rung !== 0)) fail(id, "anchors are not on rung 0");
  [...p.anchors, ...p.exercises].forEach((e) => {
    exercise(e);
    if (e.motif !== id) fail(e.id, "wrong motif");
  });
  if (p.exercises.some((e) => !e.changed.length)) fail(id, "an exercise does not say what changed");
  const rungs = [0, 1, 2, 3, 4].map((r) => p.exercises.filter((e) => e.rung === r));
  rungs.forEach((l, r) => l.length < 12 && fail(id, `only ${l.length} on rung ${r}`));
  if (p.exercises.length < 130) fail(id, `only ${p.exercises.length} exercises`);
  if (p.foils.length < 12) fail(id, `only ${p.foils.length} foils`);
  for (const f of p.foils) {
    const w = `foil ${f.id}`;
    unique(f.id);
    const c = open(w, f.fen);
    if (!c) continue;
    run(w, new Chess(f.fen), [f.better]);
    run(w, c, [f.tempting, ...f.refutation]);
    if (!f.refutation.length) fail(w, "no refutation");
    if (f.better === f.tempting) fail(w, "better is the tempting move");
    text(w, f.why);
  }
  const m = index.motifs[id];
  if (m.exercises !== p.exercises.length || m.foils !== p.foils.length) fail(id, "index is out of date");
  console.log(
    id.padEnd(16),
    ...rungs.map((l) => String(l.length).padStart(3)),
    String(p.foils.length).padStart(6),
    " ",
    rungs.map((l) => Math.round(l.reduce((n, e) => n + e.rating, 0) / Math.max(1, l.length))).join(" "),
  );
}

console.log("\nstructure        games questions playouts");
const structures = readJson<Structure[]>(`${OUT}/structures.json`);
if (structures.length !== STRUCTURES.length) fail("structures", "one is missing");
for (const s of structures) {
  const fits = (w: string, fen: string) => {
    if (!open(w, fen)) return;
    if (classifyStructure(fen) !== s.id) fail(w, `classifies as ${classifyStructure(fen)}`);
  };
  if (classifyStructure(`${s.skeleton} w - - 0 1`) !== s.id) fail(s.id, "skeleton does not classify");
  for (const p of s.plans) {
    scene(s.id, p.scene);
    text(s.id, p.title);
    text(s.id, p.text);
    if (p.text.split(". ").length > 2) fail(s.id, `plan "${p.title}" is longer than two sentences`);
  }
  for (const side of ["w", "b"]) if (s.plans.filter((p) => p.side === side).length !== 2) fail(s.id, `needs two plans for ${side}`);
  text(s.id, s.picture);
  for (const g of s.games) {
    unique(g.id);
    fits(g.id, g.fen);
    const c = open(g.id, g.fen);
    if (g.continuation.length < 8 || g.continuation.length > 12) fail(g.id, "continuation length");
    try {
      g.continuation.forEach((m) => c?.move(m));
    } catch {
      fail(g.id, "continuation is not legal");
    }
  }
  for (const q of s.questions) {
    unique(q.id);
    fits(q.id, q.fen);
    text(q.id, q.prompt);
    text(q.id, q.explain);
    const c = open(q.id, q.fen);
    if (c && c.turn() !== q.side) fail(q.id, "side is not to move");
    if (!q.squares.length) fail(q.id, "no squares");
    for (const sq of q.squares) if (!c?.moves({ verbose: true }).some((m) => m.to === sq)) fail(q.id, `${sq} cannot be reached`);
  }
  s.playouts.forEach((p, i) => fits(`${s.id} playout ${i}`, p.fen));
  if (s.games.length < 8 || s.questions.length < 10 || s.playouts.length < 4) fail(s.id, "too few items");
  console.log(s.id.padEnd(16), String(s.games.length).padStart(5), String(s.questions.length).padStart(9), String(s.playouts.length).padStart(8));
}

const sight = readJson<SightPosition[]>(`${OUT}/sight.json`);
for (const p of sight) {
  unique(p.id);
  const c = open(p.id, p.fen);
  if (c?.isGameOver()) fail(p.id, "game is over");
  const s = open(p.id, p.setup.fenBefore);
  if (s && run(p.id, s, [p.setup.uci])) {
    if (s.fen() !== c?.fen()) fail(p.id, "setup does not lead to the position");
    if (s.history()[0] !== p.setup.san) fail(p.id, `SAN ${p.setup.san}`);
  }
  if ((classifyStructure(p.fen) ?? undefined) !== p.structure) fail(p.id, "structure");
}
const quiet = readJson<QuietPosition[]>(`${OUT}/quiet.json`);
for (const p of quiet) {
  unique(p.id);
  const c = open(p.id, p.fen);
  if (c?.inCheck()) fail(p.id, "in check");
  if (p.good.length < 3 || p.good[0].loss !== 0) fail(p.id, "good moves");
  p.good.forEach((g, i) => {
    run(p.id, new Chess(p.fen), [g.uci]);
    if (g.loss > 30 || (i && g.loss < p.good[i - 1].loss)) fail(p.id, `loss ${g.loss}`);
  });
}
if (index.sight !== sight.length || index.quiet !== quiet.length) fail("index", "out of date");
const bytes = fs.readdirSync(OUT).reduce((n, f) => n + fs.statSync(`${OUT}/${f}`).size, 0);
if (bytes > 8e6) fail("pack", "over 8 MB");
console.log(`\nsight ${sight.length}, quiet ${quiet.length}, size ${(bytes / 1e6).toFixed(2)} MB, ids ${ids.size}`);

if (errors.length) {
  console.log(`\n${errors.length} problems`);
  errors.slice(0, 60).forEach((e) => console.log(" -", e));
  process.exit(1);
}
console.log("Pack verified: no problems.");
