import fs from "node:fs";
import { Chess } from "chess.js";
import { afterAll, describe, expect, it } from "vitest";
import type { Exercise, MotifId, MotifPack } from "../types";
import { buildReview, movesFromPgn } from "../review";
import { nodeEngine } from "@/platform/testing/node-engine";
import { analyseGame } from "@/platform/engine";
import { mineGame, winningLine } from "./generate";
import { ladderOf, rungOf } from "./rules";

const read = <T>(f: string) => JSON.parse(fs.readFileSync(`public/pack/${f}.json`, "utf8")) as T;
const ladder = async (id: MotifId) => ladderOf(read<MotifPack>(`motif-${id}`));
const engine = nodeEngine();
afterAll(() => engine.dispose());

const plays = (fen: string, line: string[]) => {
  const c = new Chess(fen);
  line.forEach((m) => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }));
  return c;
};

describe("the mine", () => {
  it("finds the solution of puzzles that people have checked, and never another one", async () => {
    const some = (["hanging", "fork", "skewer", "back-rank"] as MotifId[]).flatMap((id) =>
      read<MotifPack>(`motif-${id}`).exercises.filter((_, i) => i % 60 === 3));
    let found = 0;
    for (const e of some as Exercise[]) {
      const r = await winningLine(engine, e);
      if (!r) continue;
      found++;
      expect(r.line[0], e.id).toBe(e.line[0]);
      expect(r.line.length % 2).toBe(1);
      plays(e.fen, r.line);
    }
    expect(found).toBeGreaterThanOrEqual(some.length / 2);
  }, 120_000);

  it("offers nothing where nothing wins", async () => {
    expect(await winningLine(engine, { fen: "r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3" })).toBeNull();
    // Two ways to win the same queen.
    expect(await winningLine(engine, { fen: "4k3/8/8/3q4/2P1P3/8/8/4K3 w - - 0 1" })).toBeNull();
  }, 60_000);

  it("turns a game into exercises that fit the ladder", async () => {
    // Real mistakes, each followed by the line that punishes it.
    const [fork] = read<MotifPack>("motif-fork").exercises.filter((e) => e.rung === 2 && e.keyPly === 0 && e.line.length === 3);
    const c = new Chess(fork.setup!.fenBefore);
    [fork.setup!.uci, ...fork.line].forEach((m) => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }));
    const played = movesFromPgn(c.pgn());
    const lines = await analyseGame([played[0].fenBefore, ...played.map((m) => m.fenAfter)], { depth: 12, engine });
    const moves = buildReview(played, lines);
    const a = await mineGame(engine, "g1", moves, { ladder });
    for (const e of a.exercises) {
      plays(e.fen, e.line);
      expect(e.id).toMatch(/^m-g1-\d+$/);
      expect(e.changed.length).toBeGreaterThan(0);
      expect(e.rating).toBeGreaterThanOrEqual(900);
    }
    for (const f of a.foils) {
      plays(f.fen, [f.tempting, ...f.refutation]);
      expect(f.better).not.toBe(f.tempting);
    }
    expect(a.exercises[0]).toMatchObject({ motif: "fork", fen: fork.fen, roles: fork.roles, rung: 2 });
    // The defender may have a second reply that is just as good.
    expect([a.exercises[0].line[0], a.exercises[0].line[2]]).toEqual([fork.line[0], fork.line[2]]);
  }, 120_000);

  it("reads the rungs back from the pack", () => {
    const pack = read<MotifPack>("motif-fork");
    for (const e of pack.exercises) expect(rungOf("fork", e.distance, e.keyPly, ladderOf(pack).cuts), e.id).toBe(e.rung);
  });

  it("stops when told", async () => {
    const stop = new AbortController();
    stop.abort();
    await expect(winningLine(engine, { fen: "4k3/8/8/3q4/2P1P3/8/8/4K3 w - - 0 1" }, stop.signal)).rejects.toThrow("Stopped");
  });
});
