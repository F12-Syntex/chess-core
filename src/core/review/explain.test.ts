import { describe, expect, it } from "vitest";
import { classifyMotif } from "../motifs/detect";
import type { Uci } from "../types";
import { buildReview, explainMoment, findMoments, movesFromPgn, readLine } from "./index";

/** The last move of the PGN is the mistake, `punish` is the reply. */
function allowed(pgn: string, punish: Uci[], best: Uci[] = []) {
  const moves = movesFromPgn(pgn);
  const white = moves.at(-1)!.fenBefore.includes(" w ");
  const cp = (n: number) => (white ? n : -n);
  const a = moves.map((m, i) => ({ fen: m.fenBefore, depth: 12, lines: [{ cp: cp(i === moves.length - 1 ? 40 : 30), pv: i === moves.length - 1 ? best : [] }] }));
  a.push({ fen: moves.at(-1)!.fenAfter, depth: 12, lines: [{ cp: cp(-400), pv: punish }] });
  const review = buildReview(moves, a as never);
  return { move: review.at(-1)!, moment: findMoments(review, white ? "w" : "b", classifyMotif).at(-1)! };
}

describe("what a line wins", () => {
  it("does not call a queen swap a won queen", () => {
    const { move, moment } = allowed("1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Nbd7 5. cxd5 exd5 6. Nxd5", ["f6d5", "g5d8", "f8b4", "d1d2", "b4d2", "e1d2", "e8d8"]);
    expect(readLine(move.fenAfter, move.punish)).toMatchObject({ net: 3, won: [{ type: "n" }], lost: [] });
    expect(moment.text).toBe("After Nxd5, they can win your knight on d5, starting with Nxd5.");
    expect(explainMoment(move, "allowed")).toMatchObject({ prize: "your knight on d5", why: "Nothing defends your knight on d5.", habit: "count" });
  });
  it("names only a pawn when queens and bishops come off on the way", () => {
    const { move, moment } = allowed("1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5", ["c3b5", "e7b4", "b3b4", "f8b4", "c2c3"]);
    expect(moment.text).not.toContain("queen");
    expect(moment.motif).toBeNull();
    expect(explainMoment(move, "allowed")).toMatchObject({ prize: "your pawn on b5", habit: "count" });
  });
  it("says what was paid", () => {
    // A bishop takes a guarded rook.
    expect(readLine("4k3/8/2p5/3r4/8/1B6/8/4K3 w - - 0 1", ["b3d5", "c6d5"])).toMatchObject({ net: 2, won: [{ type: "r" }], lost: ["b"] });
  });
});

describe("why it happened", () => {
  it("sees a fork with check", () => {
    const { move } = allowed("1. e4 e5 2. Nc3 Nc6 3. Nd5 a6", ["d5c7", "d8c7"]);
    expect(explainMoment(move, "allowed").prize).toBeNull();
    const fork = { ...move, fenAfter: "r3k3/8/8/3N4/8/8/8/4K3 w q - 0 1", color: "b" as const, punish: ["d5c7", "e8d7", "c7a8"] };
    expect(explainMoment(fork, "allowed")).toMatchObject({ why: "Nc7+ gives check and attacks your rook on a8 at the same time.", habit: "checks", prize: "your rook on a8" });
  });
  it("sees a guard taken away and a line opened", () => {
    const base = allowed("1. e4 e5", []).move;
    const guard = { ...base, color: "w" as const, san: "Bb5", uci: "e2b5", fenBefore: "7k/8/8/8/6b1/5N2/4B3/4K3 w - - 0 1", fenAfter: "7k/8/8/1B6/6b1/5N2/8/4K3 b - - 1 1", punish: ["g4f3"] };
    expect(explainMoment(guard, "allowed")).toMatchObject({ why: "Your bishop on e2 was guarding your knight on f3, and Bb5 took that guard away.", habit: "guard" });
    const open = { ...base, color: "w" as const, san: "Nb5", uci: "c3b5", fenBefore: "4k3/8/8/b7/8/2N5/3R4/6K1 w - - 0 1", fenAfter: "4k3/8/8/bN6/8/8/3R4/6K1 b - - 1 1", punish: ["a5d2"] };
    expect(explainMoment(open, "allowed")).toMatchObject({ why: "Nb5 opened the line from their bishop on a5 to your rook on d2.", habit: "behind" });
  });
  it("gives the chances from the user's side", () => {
    const { move } = allowed("1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5", ["c3b5"]);
    const [a, b] = explainMoment(move, "allowed").chances;
    expect(a).toBeGreaterThan(50);
    expect(b).toBeLessThan(25);
  });
});
