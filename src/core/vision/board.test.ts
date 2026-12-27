import { Chess, type Square } from "chess.js";
import { describe, expect, it } from "vitest";
import { applyUci, attackers, idxToSq, parseFen, pins, see, sqToIdx, toFen, winnable, xrayAttackers } from "./board";
import { captures, defenders, holes, kingZone, looseness, moveChange, outposts, pawnFacts, sliderLines } from "./facts";

const names = (l: number[]) => l.map(idxToSq).sort();
const SEE = (fen: string, m: string) => see(parseFen(fen), { from: sqToIdx(m.slice(0, 2)), to: sqToIdx(m.slice(2, 4)) });

describe("board", () => {
  it("uses 0 = a8 and 63 = h1", () => {
    expect([sqToIdx("a8"), sqToIdx("h8"), sqToIdx("a1"), sqToIdx("h1")]).toEqual([0, 7, 56, 63]);
    expect(idxToSq(36)).toBe("e4");
  });
  it("round trips a FEN", () => {
    const fen = "r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1";
    const b = parseFen(fen);
    expect(toFen(b.cells, b.turn, b.castling)).toBe(fen);
  });
  it("applies castling, en passant and promotion like chess.js", () => {
    for (const [fen, uci] of [
      ["r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", "e1g1"],
      ["r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1", "e8c8"],
      ["4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "e5d6"],
      ["1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7b8q"],
    ]) {
      const c = new Chess(fen);
      c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      const b = applyUci(parseFen(fen), uci);
      expect(toFen(b.cells, b.turn, b.castling).split(" ").slice(0, 3)).toEqual(c.fen().split(" ").slice(0, 3));
    }
  });
  it("finds attackers, x-rays and pins", () => {
    const b = parseFen("4r1k1/8/8/8/4n3/8/4R3/4R1K1 w - - 0 1");
    expect(names(attackers(b, sqToIdx("e4"), "w"))).toEqual(["e2"]);
    expect(xrayAttackers(b, sqToIdx("e4"), "w").map((x) => idxToSq(x.from))).toEqual(["e1"]);
    const p = pins(parseFen("4k3/8/8/8/1b6/2N5/8/4K3 w - - 0 1"), "w");
    expect(p).toHaveLength(1);
    expect(names([p[0].pinned, p[0].pinner])).toEqual(["b4", "c3"]);
  });
});

describe("static exchange", () => {
  it.each([
    ["rook takes undefended pawn", "4k3/8/8/4p3/8/8/8/4R1K1 w - - 0 1", "e1e5", 1],
    ["rook takes pawn defended by a pawn", "4k3/8/3p4/4p3/8/8/8/4R1K1 w - - 0 1", "e1e5", -4],
    ["rook behind a rook recaptures", "4r1k1/8/8/8/4n3/8/4R3/4R1K1 w - - 0 1", "e2e4", 3],
    ["knight for knight is even", "4k3/8/3p4/4n3/8/3N4/8/4K3 w - - 0 1", "d3e5", 0],
    ["pinned defender cannot recapture", "4k3/4n3/8/3p4/8/2N5/8/4R1K1 w - - 0 1", "c3d5", 1],
    ["king cannot recapture a protected piece", "6k1/6p1/7Q/8/8/8/8/K5R1 w - - 0 1", "g1g7", 1],
    ["pawn takes and promotes", "1n2k3/P7/8/8/8/8/8/4K3 w - - 0 1", "a7b8", 11],
    ["en passant", "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "e5d6", 1],
    ["pinned piece may not capture", "4k3/8/8/8/1b2p3/2N5/8/4K3 w - - 0 1", "c3e4", -Infinity],
    ["pawn takes queen defended", "4k3/3p4/4q3/3P4/8/8/8/4K3 w - - 0 1", "d5e6", 8],
  ])("%s", (_n, fen, move, value) => expect(SEE(fen as string, move as string)).toBe(value));
  it("lets a side decline", () => {
    expect(winnable(parseFen("4k3/8/3p4/4p3/8/8/8/4R1K1 w - - 0 1").cells, sqToIdx("e5"), "w")).toBe(0);
  });
});

describe("facts", () => {
  it("does not count a pinned piece as a defender", () => {
    const b = parseFen("4k3/4n3/8/3p4/8/8/8/4R1K1 w - - 0 1");
    expect(defenders(b, sqToIdx("d5"))).toEqual([]);
  });
  it("lists loose pieces, but not kings or quiet pawns", () => {
    // Knight c6 is attacked by a pawn, bishop a3 has nobody, pawn h2 has no defender but nothing attacks it.
    const l = looseness(parseFen("4k3/1p6/2n5/3P4/8/B7/4K2P/8 w - - 0 1"));
    expect(l.map((x) => [idxToSq(x.sq), x.loss])).toEqual([["c6", 2], ["a3", 0]]);
  });
  it("answers a check before judging what hangs", () => {
    // White is in check from e8, and the knight on c3 is still defended by the pawn on b2.
    const l = looseness(parseFen("4r1k1/8/8/8/1b6/2N5/1P6/4K3 w - - 0 1"));
    expect(l.map((x) => idxToSq(x.sq))).not.toContain("c3");
  });
  it("finds captures for both sides", () => {
    const b = parseFen("4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1");
    expect(captures(b, "w")).toHaveLength(1);
    expect(captures(b, "b")).toHaveLength(1);
  });
  it("names pins, skewers and discoveries, and stays quiet at the start", () => {
    expect(sliderLines(parseFen(new Chess().fen()))).toEqual([]);
    expect(sliderLines(parseFen("4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1"))[0].kind).toBe("pin");
    expect(sliderLines(parseFen("4r3/8/8/8/4k3/8/8/K3R3 b - - 0 1")).find((l) => idxToSq(l.from) === "e1")!.kind).toBe("skewer");
    expect(sliderLines(parseFen("4k3/8/8/8/4N3/8/8/K3R3 w - - 0 1"))[0].kind).toBe("discovery");
  });
  it("sees the hole on d5 and the knight that can use it", () => {
    // Black pawns c5 and e5 have gone past d5 and d6.
    const b = parseFen("4k3/pp3ppp/3p4/2p1p3/2P1P3/2N5/PP3PPP/4K3 w - - 0 1");
    expect(names(holes(b, "b"))).toEqual(["d5"]);
    expect(outposts(b, "w").map((o) => [idxToSq(o.piece), idxToSq(o.sq), o.occupied, o.supported])).toEqual([["c3", "d5", false, true]]);
  });
  it("has no holes at the start", () => {
    const b = parseFen(new Chess().fen());
    expect([...holes(b, "w"), ...holes(b, "b")]).toEqual([]);
  });
  it("knows a king cannot step back along a rook's line", () => {
    const z = kingZone(parseFen("k7/8/8/8/R2K3r/8/8/8 w - - 0 1"), "w");
    expect(names(z.covered)).toEqual(["c4", "e4"]);
    expect(z.safe).toHaveLength(6);
  });
  it("reads pawns", () => {
    // White: a5 passed and isolated, c2 and c3 doubled and isolated. Black: d6 backward behind e5.
    const b = parseFen("4k3/6pp/3p4/P3p3/4P3/2P5/2P3PP/4K3 w - - 0 1");
    const w = pawnFacts(b, "w");
    expect(names(w.passed)).toEqual(["a5"]);
    expect(names(w.isolated)).toEqual(["a5", "c2", "c3", "e4"]);
    expect(w.doubled.map((d) => names(d))).toEqual([["c2", "c3"]]);
    expect(names(pawnFacts(b, "b").backward)).toEqual(["d6"]);
  });
  it("tells what a move changed", () => {
    // The knight guarded the pawn on d4 and the rook on e1.
    const ch = moveChange("4q1k1/8/8/8/3P4/5N2/8/K3R3 w - - 0 1", "f3g5");
    expect(names(ch.unprotected)).toEqual(["d4", "e1"]);
    const open = moveChange("4q1k1/8/8/8/4N3/8/8/K3R3 w - - 0 1", "e4c5");
    expect(open.attacks.map((a) => [idxToSq(a.from), idxToSq(a.to)])).toEqual([["e1", "e8"]]);
    // Both the rook and the queen look down the file now.
    expect(names(open.opened.map((l) => l.from))).toEqual(["e1", "e8"]);
  });
  it("agrees with chess.js about attackers", () => {
    const fen = "r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP2BPPP/R1BQ1RK1 w - - 0 1";
    const c = new Chess(fen);
    const b = parseFen(fen);
    for (let s = 0; s < 64; s++) {
      for (const color of ["w", "b"] as const) expect(names(attackers(b, s, color))).toEqual(c.attackers(idxToSq(s) as Square, color).sort());
    }
  });
});
