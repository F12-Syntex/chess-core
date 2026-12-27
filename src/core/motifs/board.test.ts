import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { captureValue, exchange, idx, isMate, legalMoves, parseFen, play, sqName, toFen } from "./board";

const FENS = [
  "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  "r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1",
  "8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1",
  "r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1",
  "rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3",
];

describe("board", () => {
  it("agrees with chess.js two plies deep", () => {
    for (const fen of FENS) {
      const pos = parseFen(fen);
      expect(toFen(pos)).toBe(new Chess(fen).fen());
      const mine = legalMoves(pos).sort();
      const theirs = new Chess(fen).moves({ verbose: true }).map((m) => m.lan);
      expect(mine).toEqual(theirs.sort());
      for (const m of mine) {
        const c = new Chess(fen);
        c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
        const next = play(pos, m);
        expect(toFen(next)).toBe(c.fen());
        expect(legalMoves(next).length).toBe(c.moves({ verbose: true }).length);
      }
    }
  });

  it("round trips square names", () => {
    expect(idx("a8")).toBe(0);
    expect(idx("h1")).toBe(63);
    expect(sqName(idx("e4"))).toBe("e4");
  });

  it("counts exchanges with pieces lined up behind each other", () => {
    // Rook takes a pawn guarded by a rook, with a second rook behind.
    expect(exchange(parseFen("3r2k1/8/8/3p4/8/8/3R4/3R2K1 w - - 0 1"), idx("d5"), "w")).toBe(1);
    expect(exchange(parseFen("3r2k1/8/8/3p4/8/8/3R4/6K1 w - - 0 1"), idx("d5"), "w")).toBe(0);
    expect(captureValue(parseFen("3r2k1/8/8/3p4/8/8/3R4/6K1 w - - 0 1"), "d2d5")).toBe(-4);
  });

  it("sees mate", () => {
    expect(isMate(parseFen("R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1"))).toBe(true);
    expect(isMate(parseFen("R5k1/5pp1/7p/8/8/8/8/6K1 b - - 0 1"))).toBe(false);
  });
});
