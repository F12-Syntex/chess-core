import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import type { Analysis, Uci } from "../types";
import { buildReview, findMoments, gameAccuracy, lensFor, moveAccuracy, movesFromPgn, readLine, verdictFor, winPct } from "./index";

const an = (fen: string, cp: number | undefined, pv: Uci[], mate?: number): Analysis => ({ fen, depth: 12, final: true, lines: [{ cp, mate, pv }] });

describe("maths", () => {
  it("turns centipawns into winning chances", () => {
    expect(winPct(0)).toBe(50);
    expect(winPct(100)).toBeCloseTo(59.1, 1);
    expect(winPct(100) + winPct(-100)).toBeCloseTo(100);
    expect([winPct(undefined, 3), winPct(undefined, -1)]).toEqual([100, 0]);
  });
  it("scores a move", () => {
    expect(moveAccuracy(50, 50)).toBe(100);
    expect(moveAccuracy(50, 60)).toBe(100);
    expect(moveAccuracy(60, 50)).toBeCloseTo(63.6, 1);
    expect(moveAccuracy(100, 0)).toBe(0);
  });
  it("names it", () => {
    expect([4.9, 5, 10, 15].map((l) => verdictFor(l, false))).toEqual(["good", "inaccuracy", "mistake", "blunder"]);
    expect(verdictFor(30, true)).toBe("best");
  });
});

describe("buildReview", () => {
  const mate = movesFromPgn("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0");
  // Black's third move allows mate in one.
  const evals = [30, 30, 20, 20, 10, 10].map((cp, i) => an(mate[i].fenBefore, cp, [i === 5 ? "g7g6" : mate[i].uci]));
  const analyses = [...evals, an(mate[6].fenBefore, undefined, ["h5f7"], 1)];

  it("reads moves and swings", () => {
    const r = buildReview(mate, analyses);
    expect(r.map((m) => m.ply)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(r[5]).toMatchObject({ san: "Nf6", color: "b", best: "g7g6", verdict: "blunder", mate: 1, punish: ["h5f7"] });
    expect(r[5].winAfter).toBe(100);
    // The mated position has no analysis, the board itself decides.
    expect(r[6]).toMatchObject({ verdict: "best", winAfter: 100, accuracy: 100 });
  });
  it("survives missing analyses", () => {
    const r = buildReview(mate, []);
    expect(r[0].winBefore).toBe(50);
    expect(r[0].best).toBe("e2e4");
    expect(gameAccuracy([])).toEqual({ w: 100, b: 100 });
  });
  it("gives the side that blundered the lower accuracy", () => {
    const g = gameAccuracy(buildReview(mate, analyses));
    expect(g.w).toBeGreaterThan(95);
    expect(g.b).toBeLessThan(60);
  });
  it("finds the moment and sends the user to the king lens", () => {
    const m = findMoments(buildReview(mate, analyses), "b", () => null);
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ ply: 6, kind: "allowed", lens: "king" });
    expect(m[0].text).toBe("After Nf6, they have a forced mate starting with Qxf7#.");
  });
});

describe("moments", () => {
  it("reads what a line wins and where it stood", () => {
    // Knight forks king and rook, king moves, knight takes the rook.
    const f = readLine("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", ["d5c7", "e8d7", "c7a8"]);
    expect(f).toMatchObject({ net: 5, target: 0, mates: false });
  });
  it("does not count the first half of an even trade", () => {
    expect(readLine("4k3/8/3p4/4n3/8/3N4/8/4K3 w - - 0 1", ["d3e5"]).net).toBe(0);
  });
  it("names the lens that really shows it", () => {
    expect(lensFor("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", ["d5c7", "e8d7", "c7a8"])).toBe("loose");
    // The knight on c6 is defended, but pinned to the king, and a pawn comes to collect it.
    expect(lensFor("4k3/1p6/2n5/1B1p4/3P4/2P5/8/4K3 w - - 0 1", ["c3c4", "e8d7", "c4d5", "d7d6", "d5c6"])).toBe("lines");
    expect(lensFor("4k3/P7/8/8/8/8/8/4K3 w - - 0 1", ["a7a8q"])).toBe("skeleton");
    expect(lensFor("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", ["a1a8"])).toBe("king");
  });
  it("tells missed from allowed, and keeps the biggest in game order", () => {
    // White hangs a queen on move 2, Black does not take it.
    const moves = movesFromPgn("1. e4 e5 2. Qg4 a6 3. a3 h6 *");
    const cps = [30, 30, 30, -900, 30, 30, 30];
    const pv: Uci[][] = [["e2e4"], ["e7e5"], ["g1f3"], ["d7d5", "g4g3", "c8f5"], ["g1f3"], ["g8f6"], ["d2d4"]];
    const analyses = cps.map((cp, i) => an(moves[i]?.fenBefore ?? moves[5].fenAfter, cp, pv[i]));
    const r = buildReview(moves, analyses);
    const w = findMoments(r, "w", () => "discovered");
    expect(w).toMatchObject([{ ply: 3, kind: "allowed", motif: "discovered" }]);
    const b = findMoments(r, "b", () => null);
    expect(b).toMatchObject([{ ply: 4, kind: "missed" }]);
    expect(findMoments(r, "b", () => null, 0)).toEqual([]);
  });
  it("writes plain sentences for a whole random game", () => {
    const c = new Chess();
    for (let i = 0; i < 60 && !c.isGameOver(); i++) c.move(c.moves()[(i * 7) % c.moves().length]);
    const moves = movesFromPgn(c.pgn());
    const analyses = moves.map((m, i) => {
      const legal = new Chess(m.fenBefore).moves({ verbose: true });
      return an(m.fenBefore, i % 3 ? 300 : -300, [legal[i % legal.length].lan]);
    });
    const list = findMoments(buildReview(moves, analyses), "w", () => null);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(5);
    expect(list.map((m) => m.ply)).toEqual(list.map((m) => m.ply).sort((a, b) => a - b));
    for (const m of list) expect(m.text).toMatch(/^[^!\u2014]+\.$/);
  });
});
