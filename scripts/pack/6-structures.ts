/** Step 6. Real games, questions and balanced playouts for the twelve structures. */
import type { Color, Square, Structure, StructureGame, StructureId, StructureQuestion } from "../../src/core/types";
import { type Pos, colorOf, idx, inCheck, legalMoves, officers, other, toFen, typeOf } from "../../src/core/motifs/board";
import { flipSquare } from "../../src/core/structures/classify";
import { STRUCTURES } from "../../src/core/structures/content";
import type { Game } from "./2-games";
import { look, lookAfter } from "../../src/core/mine/look";
import { pool } from "./engine";
import { OUT, data, readJsonl, rng, shuffle, writeJson } from "./env";
import { type Ply, replay } from "./replay";
import { TEMPLATES, type Template, THEMATIC } from "./structure-questions";

const GAMES = 10;
const QUESTIONS = 12;
const PLAYOUTS = 6;
const DEPTH = 15;

interface Spell {
  g: Game;
  plies: Ply[];
  side: Color;
  /** First and last ply index of the structure. */
  from: number;
  to: number;
}

const cleanName = (s: string) => s.replace(/\s+/g, " ").trim();

function spells(games: Game[]): Record<string, Spell[]> {
  const out: Record<string, Spell[]> = {};
  for (const g of games) {
    const plies = replay(g);
    let start = -1;
    for (let i = 1; i <= plies.length; i++) {
      const a = plies[i - 1].hit;
      const b = plies[i]?.hit;
      if (a && start < 0) start = i - 1;
      if (a && (a.id !== b?.id || a.side !== b?.side)) {
        if (i - start >= 10 && start < 40) (out[a.id] ??= []).push({ g, plies, side: a.side, from: start, to: i - 1 });
        start = -1;
      }
    }
  }
  return out;
}

const view = (side: Color, s: Square): Square => (side === "w" ? s : flipSquare(s));

function pickGames(id: StructureId, list: Spell[]): StructureGame[] {
  const rows: { game: StructureGame; score: number; flipped: boolean; key: string }[] = [];
  for (const s of list) {
    // Start once the pieces are out, while the structure still stands.
    const at = Math.max(s.from, 18);
    if (at + 6 > s.to || at + 13 > s.plies.length || at > 46) continue;
    const ply = s.plies[at];
    if (inCheck(ply.pos) || officers(ply.pos) < 38) continue;
    const next = s.plies.slice(at + 1, at + 13);
    // The first move of the continuation should not be a recapture in the middle of a trade.
    if (ply.san.includes("x")) continue;
    if (ply.cp !== null && Math.abs(ply.cp) > 120) continue;
    const themes = next.filter((n) => THEMATIC[id].some((t) => matchesTheme(t, n, s.side))).length;
    rows.push({
      flipped: s.side === "b",
      key: `${s.g.white}|${s.g.event}`,
      score: themes * 60 + (s.g.elo - 2200) / 4 + Math.min(20, s.to - at),
      game: {
        id: `${id}-${s.g.id}`,
        fen: toFen(ply.pos),
        white: cleanName(s.g.white),
        black: cleanName(s.g.black),
        event: cleanName(s.g.event),
        year: s.g.year,
        moveNo: ply.pos.full,
        continuation: next.map((n) => n.san),
        result: s.g.result,
      },
    });
  }
  rows.sort((a, b) => b.score - a.score);
  const out: StructureGame[] = [];
  const names = new Set<string>();
  const events: Record<string, number> = {};
  let flipped = 0;
  for (const r of rows) {
    if (out.length >= GAMES) break;
    if (names.has(r.game.white) || names.has(r.game.black) || (events[r.game.event] ?? 0) >= 2) continue;
    if (r.flipped && flipped >= 2) continue;
    if (r.flipped) flipped++;
    names.add(r.game.white).add(r.game.black);
    events[r.game.event] = (events[r.game.event] ?? 0) + 1;
    out.push(r.game);
  }
  return out;
}

export function matchesTheme(t: { role: "w" | "b"; piece: string; to: Square[] }, p: Ply, side: Color): boolean {
  const mover = p.before.turn;
  const role = mover === side ? "w" : "b";
  return role === t.role && typeOf(p.before.b[idx(p.uci)]) === t.piece && t.to.some((s) => view(side, s) === p.uci.slice(2, 4));
}

/** Moves that carry out the idea in this position. */
function movesFor(t: Template, pos: Pos, side: Color): string[] {
  const role = pos.turn === side ? "w" : "b";
  if (role !== t.role) return [];
  for (const n of t.need ?? []) {
    const p = pos.b[idx(view(side, n.square))];
    if (!p || colorOf(p) !== (n.who === "R" ? side : other(side)) || (n.piece && typeOf(p) !== n.piece)) return [];
  }
  const to = t.to.map((s) => view(side, s));
  return legalMoves(pos).filter((m) => typeOf(pos.b[idx(m)]) === t.piece && to.includes(m.slice(2, 4) as Square) && (!t.push || m[0] === m[2]));
}

function fill(text: string, side: Color): string {
  const R = side === "w" ? "White" : "Black";
  const O = side === "w" ? "Black" : "White";
  return text.replace(/\{R\}/g, R).replace(/\{O\}/g, O).replace(/\{([a-h][1-8])\}/g, (_, s: Square) => view(side, s));
}

async function questions(id: StructureId, list: Spell[], rand: () => number): Promise<StructureQuestion[]> {
  const out: StructureQuestion[] = [];
  const templates = TEMPLATES[id];
  const want = new Map<Template, number>(templates.map((t, i) => [t, Math.floor(QUESTIONS / templates.length) + (i < QUESTIONS % templates.length ? 1 : 0)]));
  const jobs: { t: Template; s: Spell; i: number; moves: string[] }[] = [];
  for (const t of templates) {
    let n = 0;
    for (const s of shuffle(list, rand)) {
      if (n >= 260) break;
      // The move really played, or simply possible: the engine has the last word on both.
      const spots: number[] = [];
      for (let i = Math.max(s.from, 14); i <= Math.min(s.to, s.plies.length - 2); i++) {
        const p = s.plies[i];
        if (inCheck(p.pos) || p.san.includes("x") || (p.cp !== null && Math.abs(p.cp) > 180) || officers(p.pos) < 30) continue;
        const next = s.plies[i + 1];
        if (movesFor(t, p.pos, s.side).includes(next.uci)) spots.push(i);
      }
      if (!spots.length) continue;
      const i = spots[Math.floor(rand() * spots.length)];
      jobs.push({ t, s, i, moves: movesFor(t, s.plies[i].pos, s.side) });
      n++;
    }
  }
  const seenGames = new Set<string>();
  const flipped = new Map<Template, number>();
  // Interleave the templates so both engines stay useful.
  const ordered = jobs.map((j, k) => ({ j, k: jobs.filter((x, y) => x.t === j.t && y < k).length })).sort((a, b) => a.k - b.k).map((x) => x.j);
  const enough = () => [...want.values()].every((n) => n <= 0);
  const open = ({ t, s }: { t: Template; s: Spell }) =>
    want.get(t)! > 0 && !seenGames.has(s.g.id) && !(s.side === "b" && (flipped.get(t) ?? 0) >= 1 && list.some((x) => x.side === "w"));
  await pool(ordered, {
    want: open,
    work: async ({ s, i, moves }, e) => {
      const pos = s.plies[i].pos;
      const [best] = await look(e, toFen(pos), DEPTH);
      if (!best || Math.abs(best.cp) > 200) return null;
      const good: string[] = [];
      let closest = Infinity;
      for (const m of moves) {
        const r = best.pv[0] === m ? best : await lookAfter(e, pos, m, DEPTH - 1);
        if (!r) continue;
        const loss = best.cp - r.cp;
        closest = Math.min(closest, loss);
        if (loss <= 45) good.push(m);
      }
      // The idea has to be among the best moves here, not just playable.
      return closest > 20 ? null : [...new Set(good.map((m) => m.slice(2, 4) as Square))];
    },
    commit: (squares, { t, s, i }) => {
      if (!squares || !open({ t, s })) return enough();
      want.set(t, want.get(t)! - 1);
      seenGames.add(s.g.id);
      if (s.side === "b") flipped.set(t, (flipped.get(t) ?? 0) + 1);
      out.push({
        id: `${id}-q-${s.g.id}-${i}`,
        fen: toFen(s.plies[i].pos),
        side: s.plies[i].pos.turn,
        prompt: fill(t.prompt, s.side),
        squares,
        explain: fill((squares.length === 1 && t.only?.[view(s.side, squares[0])]) || t.explain, s.side),
      });
      return enough();
    },
  });
  const missing = [...want].filter(([, n]) => n > 0).map(([t, n]) => `${t.prompt} x${n}`);
  if (missing.length) console.log("  short:", id, missing.join(" | "));
  // Mixed, so the same question does not come twice in a row.
  return out;
}

async function playouts(list: Spell[], rand: () => number): Promise<Structure["playouts"]> {
  const out: Structure["playouts"] = [];
  const jobs: { fen: string; turn: Color }[] = [];
  for (const s of shuffle(list.filter((x) => x.side === "w" || rand() < 0.25), rand)) {
    const at = Math.max(s.from, 20);
    if (at + 6 > s.to || at > 40) continue;
    const p = s.plies[at];
    if (inCheck(p.pos) || p.san.includes("x") || officers(p.pos) < 40 || p.cp === null || Math.abs(p.cp) > 45) continue;
    jobs.push({ fen: toFen(p.pos), turn: p.pos.turn });
    if (jobs.length >= 60) break;
  }
  await pool(jobs, {
    work: async (j, e) => (await look(e, j.fen, 18))[0],
    commit: (r, j) => {
      // The learner gets both colours in turn. The side is who they play, not who is to move.
      if (r && Math.abs(r.cp) < 50) out.push({ fen: j.fen, side: out.length % 2 ? "b" : "w" });
      return out.length >= PLAYOUTS;
    },
  });
  return out;
}

async function main() {
  const only = process.argv.slice(2);
  const all = spells(readJsonl<Game>(data("games.jsonl")));
  const result: Structure[] = [];
  for (const s of STRUCTURES) {
    if (only.length && !only.includes(s.id)) continue;
    const rand = rng(s.id.length * 977 + s.id.charCodeAt(1));
    const list = all[s.id] ?? [];
    const games = pickGames(s.id, list);
    const qs = await questions(s.id, list, rand);
    const po = await playouts(list, rand);
    console.log(s.id.padEnd(16), "spells", list.length, "games", games.length, "questions", qs.length, "playouts", po.length);
    result.push({ ...s, games, questions: qs, playouts: po });
  }
  if (!only.length) writeJson(`${OUT}/structures.json`, result);
}
if (process.argv[1]?.endsWith("6-structures.ts")) void main();
