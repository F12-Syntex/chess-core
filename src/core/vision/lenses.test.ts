import { describe, expect, it } from "vitest";
import { LENSES, attackersScene, describeLens, getLens, whatChanged } from "./lenses";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const EMPTY = "8/8/8/8/8/8/8/8 w - - 0 1";
// Knight c6: one defender (b7), two attackers (the pawn on d5 and the bishop on a4).
const KNIGHT = "6k1/1p6/2n5/3P4/B7/8/8/4K3 w - - 0 1";

describe("lenses", () => {
  it("has seven, on keys 1 to 7", () => {
    expect(LENSES.map((l) => l.key).join("")).toBe("1234567");
    for (const l of LENSES) expect(getLens(l.id)).toBe(l);
  });
  it("draws a symmetric field at the start that flips with perspective", () => {
    const w = getLens("control").compute(START, "w").field!;
    const b = getLens("control").compute(START, "b").field!;
    expect(w).toHaveLength(64);
    for (let i = 0; i < 64; i++) {
      expect(w[i]).toBeCloseTo(-w[i ^ 56]);
      expect(w[i]).toBeCloseTo(-b[i]);
      expect(Math.abs(w[i])).toBeLessThanOrEqual(1);
    }
    expect(w[42]).toBeGreaterThan(0.5);
  });
  it("puts one ring on a loose piece, stronger when it can be won", () => {
    const s = getLens("loose").compute(KNIGHT, "w");
    expect(s.marks).toEqual([
      { square: "c6", tone: "theirs", kind: "ring", weight: 1 }, { square: "a4", tone: "mine", kind: "ring", weight: 0.5 },
    ]);
  });
  it("draws tension as captures only", () => {
    const s = getLens("tension").compute(KNIGHT, "w");
    expect(s.marks).toEqual([]);
    expect(s.lines.map((l) => `${l.from}${l.to} ${l.tone} ${l.kind}`).sort()).toEqual(["a4c6 mine arrow", "d5c6 mine arrow"]);
  });
  it("shows everything bearing on one square when asked", () => {
    const s = attackersScene(KNIGHT, "c6", "w");
    expect(s.lines.map((l) => `${l.from} ${l.tone} ${l.kind}`).sort()).toEqual(["a4 mine arrow", "b7 theirs link", "d5 mine arrow"]);
    expect(s.marks[0].label).toBe("2 v 1");
    expect(attackersScene(EMPTY, "e4", "w")).toEqual({ marks: [], lines: [] });
  });
  it("describes a loose piece in words", () => {
    expect(describeLens("loose", KNIGHT, "b")).toBe("Your knight on c6 has one defender and two attackers, and it can be won.");
  });
  it("draws a ray and what is behind it", () => {
    const s = getLens("lines").compute("4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1", "w");
    expect(s.lines.map((l) => [l.from, l.to, l.kind])).toEqual([["b5", "c6", "ray"], ["c6", "e8", "xray"]]);
  });
  it("dims everything but pawns in the skeleton", () => {
    const s = getLens("skeleton").compute(START, "w");
    expect(s.dim).toHaveLength(16);
    expect(s.field).toBeUndefined();
  });
  it("gives escape squares the tone of the king's owner", () => {
    const s = getLens("king").compute("k7/8/8/8/R2K3r/8/8/8 w - - 0 1", "w");
    expect(s.marks.find((m) => m.square === "d5")).toEqual({ square: "d5", tone: "mine", kind: "dot" });
    expect(s.marks.find((m) => m.square === "e4")!.tone).toBe("neutral");
    expect(s.marks.find((m) => m.square === "b8")!.tone).toBe("theirs");
  });
  it("always has a sentence, even when there is nothing to show", () => {
    const say = (fen: string) => Object.fromEntries(LENSES.map((l) => [l.id, describeLens(l.id, fen, "w")]));
    expect(say(EMPTY)).toEqual({
      control: "No squares are controlled by either side.", loose: "No loose pieces.", tension: "No captures available.",
      lines: "No open lines at a king or queen.", holes: "No holes to look for with so few pawns left.",
      king: "No kings on this board.", skeleton: "No pawns on this board.",
    });
    expect(say(START)).toMatchObject({
      loose: "Their rook on a8, their rook on h8 and your rook on a1 have no defender.",
      tension: "No captures available.", lines: "No open lines at a king or queen.", holes: "No holes in either camp.", king: "No enemy piece looks at either king.", skeleton: "No passed or weak pawns.",
    });
  });
  it("explains a move", () => {
    const s = whatChanged("4q1k1/8/8/8/4N3/8/8/K3R3 w - - 0 1", "e4c5", "w");
    expect(s.sentence).toMatch(/^Your rook on e1 now attacks their queen on e8/);
    expect(whatChanged(START, "e2e4", "w").sentence).toBe("Nothing new is attacked after White's move, and nothing was left loose.");
  });
});
