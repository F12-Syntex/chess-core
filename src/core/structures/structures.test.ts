import { describe, expect, it } from "vitest";
import type { StructureId } from "../types";
import { STRUCTURES } from "./content";
import { classifyStructure, flipSquare, structureHit } from "./classify";

const at = (placement: string) => `${placement} w - - 0 1`;
const flip = (placement: string) =>
  placement
    .split("/")
    .reverse()
    .join("/")
    .replace(/[a-z]/gi, (c) => (c === c.toLowerCase() ? c.toUpperCase() : c.toLowerCase()));

describe("structures", () => {
  it("has all twelve, each with a skeleton that classifies as itself", () => {
    expect(STRUCTURES).toHaveLength(12);
    for (const s of STRUCTURES) expect(structureHit(at(s.skeleton))).toEqual({ id: s.id, side: "w" });
  });

  it("recognises reversed colours and reports the side", () => {
    for (const s of STRUCTURES) {
      if (s.id === "symmetric-e5" || s.id === "open-centre") continue;
      expect(structureHit(at(flip(s.skeleton))), s.id).toEqual({ id: s.id, side: "b" });
    }
  });

  const real: [string, string, StructureId | null][] = [
    ["Queen's Gambit Declined, Exchange", "r1bqr1k1/pp1nbppp/2p2n2/3p2B1/3P4/2NBPN2/PPQ2PPP/R4RK1", "carlsbad"],
    ["Queen's Gambit Accepted", "r1bq1rk1/1p2bppp/p1n1pn2/8/3P4/2NB1N2/PP2QPPP/R1BR2K1", "iqp"],
    ["Tarrasch, Black has the lone pawn", "r1bq1rk1/pp2bppp/2n2n2/3p4/3N4/2N3P1/PP2PPBP/R1BQ1RK1", "iqp"],
    ["French, Advance", "r1b1kbnr/pp3ppp/1qn1p3/2ppP3/3P4/2P2N2/PP3PPP/RNBQKB1R", "french-chain"],
    ["Caro-Kann, Classical", "r2qkbnr/pp1n1ppp/2p1p1b1/8/3P3P/5NN1/PPP2PP1/R1BQKB1R", "caro-slav"],
    ["Accelerated Dragon", "r1bq1rk1/pp2ppbp/2np1np1/8/2PNP3/2N1B3/PP2BPPP/R2Q1RK1", "maroczy"],
    ["Najdorf with e6", "rnbqkb1r/1p3ppp/p2ppn2/8/3NP3/2N1B3/PPP2PPP/R2QKB1R", "scheveningen"],
    ["King's Indian, Classical", "r1bq1rk1/ppp1npbp/3p1np1/3Pp3/2P1P3/2N2N2/PP2BPPP/R1BQ1RK1", "kings-indian"],
    ["Dutch, Stonewall", "rnbq1rk1/pp4pp/2pbpn2/3p1p2/2PP4/5NP1/PP2PPBP/RNBQ1RK1", "stonewall"],
    ["Italian Game", "r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1", "symmetric-e5"],
    ["Modern Benoni", "rnbq1rk1/pp3pbp/3p1np1/2pP4/4P3/2N2N2/PP2BPPP/R1BQ1RK1", "benoni"],
    ["Start position", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR", null],
    ["Too few pawns left to speak of a structure", "8/5pk1/6p1/8/8/6P1/5PK1/8", null],
  ];
  for (const [name, fen, id] of real) it(name, () => expect(classifyStructure(at(fen))).toBe(id));

  it("gives two plans per side, in two sentences at most", () => {
    for (const s of STRUCTURES) {
      for (const side of ["w", "b"]) expect(s.plans.filter((p) => p.side === side)).toHaveLength(2);
      for (const p of s.plans) {
        expect(p.text.match(/[.](\s|$)/g)!.length).toBeLessThanOrEqual(2);
        expect(p.scene.lines.length + p.scene.marks.length).toBeGreaterThan(0);
      }
    }
  });

  it("mirrors squares top to bottom", () => {
    expect(flipSquare("d4")).toBe("d5");
    expect(flipSquare("a1")).toBe("a8");
  });
});
