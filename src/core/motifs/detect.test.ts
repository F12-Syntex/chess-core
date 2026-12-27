import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import type { MotifId, Uci } from "../types";
import { MOTIFS } from "./content";
import { annotate, classifyMotif, explainExercise, motifFen, motifScene } from "./detect";

interface Case {
  motif: MotifId;
  name: string;
  fen: string;
  line: string;
  keyPly?: number;
  roles: Record<string, string[]>;
  says: string;
}

/** Every position here was checked by hand. */
const CASES: Case[] = [
  {
    motif: "hanging",
    name: "rook takes a lone knight",
    fen: "4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1",
    line: "d1d5",
    roles: { attacker: ["d1"], target: ["d5"] },
    says: "Nobody guards the knight on d5, so the rook on d1 takes it for free.",
  },
  {
    motif: "fork",
    name: "knight hits king and rook",
    fen: "r3k3/8/8/1N6/8/8/8/4K3 w - - 0 1",
    line: "b5c7 e8d7 c7a8",
    roles: { attacker: ["c7"], target: ["e8", "a8"] },
    says: "The knight on c7 hits the king on e8 and the rook on a8.",
  },
  {
    motif: "fork",
    name: "fork after a forcing move",
    fen: "4r3/8/p6R/1p5n/2p1N2k/2P5/PP6/1K6 w - - 2 40",
    line: "h6h5 h4h5 e4f6 h5h4 f6e8",
    keyPly: 2,
    roles: { attacker: ["f6"], target: ["h5", "e8"] },
    says: "The knight on f6 hits the king on h5 and the rook on e8.",
  },
  {
    motif: "pin",
    name: "rook pins the queen to the king",
    fen: "4k3/8/8/4q3/8/8/5PPP/R5K1 w - - 0 1",
    line: "a1e1 e8d7 e1e5",
    roles: { attacker: ["e1"], pinned: ["e5"], behind: ["e8"] },
    says: "The rook on e1 holds the queen on e5 in place, because the king on e8 stands right behind it.",
  },
  {
    motif: "pin",
    name: "a pinned pawn cannot take",
    fen: "8/2p2Qpk/p2p3p/2b5/4N3/8/4rPKP/4r3 w - - 0 1",
    line: "e4f6 h7h8 f7f8",
    roles: { attacker: ["f7"], pinned: ["g7"], behind: ["h7"] },
    says: "The pawn on g7 cannot take on f6, because the queen on f7 pins it to the king on h7.",
  },
  {
    motif: "skewer",
    name: "king in front, queen behind",
    fen: "4q3/8/8/4k3/8/8/8/R5K1 w - - 0 1",
    line: "a1e1 e5d6 e1e8",
    roles: { attacker: ["e1"], front: ["e5"], behind: ["e8"] },
    says: "The rook on e1 hits the king on e5. Once it steps aside, the queen on e8 falls.",
  },
  {
    motif: "discovered",
    name: "knight jumps with check and opens the d-file",
    fen: "4k3/3q4/8/3N4/8/8/8/3RK3 w - - 0 1",
    line: "d5f6 e8e7 d1d7",
    roles: { mover: ["f6"], slider: ["d1"], target: ["d7"] },
    says: "The knight leaves d5 and opens the line from the rook on d1 to the queen on d7.",
  },
  {
    motif: "double-check",
    name: "knight and rook check together",
    fen: "4k3/8/8/8/4N3/8/8/4RK2 w - - 0 1",
    line: "e4f6",
    roles: { mover: ["f6"], slider: ["e1"], king: ["e8"] },
    says: "The knight on f6 and the rook on e1 both give check, so the king on e8 has to move.",
  },
  {
    motif: "remove-defender",
    name: "the knight that guards g5 is taken",
    fen: "6rr/1pp2k2/p1np1n2/4p1B1/1P2P1b1/P1PP1NP1/5Q2/R5K1 b - - 0 1",
    line: "g4f3 f2f3 g8g5",
    roles: { defender: ["f3"], attacker: ["g8"], target: ["g5"] },
    says: "The knight on f3 was guarding the bishop on g5. Once it is gone, the rook on g8 goes to g5.",
  },
  {
    motif: "deflection",
    name: "the rook is dragged off the e-file",
    fen: "4r2k/p5p1/2p1q1Qp/3n4/3P3P/8/1P4P1/5R1K w - - 0 1",
    line: "f1f8 e8f8 g6e6",
    roles: { lure: ["f8"], defender: ["e8"], target: ["e6"] },
    says: "The rook on e8 was guarding the queen on e6. The rook on f8 drags it away.",
  },
  {
    motif: "attraction",
    name: "queen gives herself up on h6",
    fen: "4r3/p1p2p1k/1pq1r1pp/3p1p2/5P1Q/2B2R2/PPP4P/5RK1 w - - 0 1",
    line: "h4h6 h7h6 f3h3",
    roles: { lure: ["h6"], target: ["h7"], follow: ["h3"] },
    says: "The queen on h6 pulls the king on h7 to h6, where the next move on h3 hits it.",
  },
  {
    motif: "trapped",
    name: "a pawn shuts in the bishop",
    fen: "5r2/5pkp/p2p2pb/1p1Bp3/3qP1PP/3P1Q2/P4P2/3R2K1 w - - 0 1",
    line: "g4g5 h6g5 h4g5",
    roles: { attacker: ["g5"], target: ["h6"], exit: ["g5"] },
    says: "The bishop on h6 is attacked and every square it can reach is covered.",
  },
  {
    motif: "back-rank",
    name: "rook mates behind three pawns",
    fen: "6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1",
    line: "a1a8",
    roles: { attacker: ["a8"], king: ["g8"], blocker: ["f7", "g7", "h7"] },
    says: "The rook on a8 gives mate, because the king on g8 is shut in by its own pawns on f7, g7 and h7.",
  },
  {
    motif: "intermezzo",
    name: "check first, then take back",
    fen: "3r1rk1/2p1np2/5R1p/1p2N1B1/1P6/2P4P/6P1/Rb5K b - - 0 1",
    line: "d8d1 h1h2 h6g5",
    roles: { mover: ["d1"], target: ["h1"], waiting: ["g5"] },
    says: "The capture on g5 can wait. First the rook on d1 gives check.",
  },
  {
    motif: "xray",
    name: "rook takes back through the rook on d8",
    fen: "R2r3k/1K4pp/2Q5/4b3/3q4/7P/P4PP1/8 w - - 0 1",
    line: "c6e8 d8e8 a8e8",
    roles: { slider: ["a8"], through: ["d8"], target: ["e8"] },
    says: "The rook on a8 works through the rook on d8. If it takes on e8, your rook takes back.",
  },
  {
    motif: "promotion",
    name: "the rook guards the last square",
    fen: "8/6k1/3P4/1R6/2P2P2/5K2/1p6/4r3 b - - 0 1",
    line: "b2b1q b5b1 e1b1",
    roles: { pawn: ["b2"], goal: ["b1"], helper: ["e1"] },
    says: "The pawn on b2 steps to b1 and becomes a queen with the rook on e1 guarding that square.",
  },
];

describe("annotate", () => {
  for (const c of CASES) {
    it(`${c.motif}: ${c.name}`, () => {
      const line = c.line.split(" ") as Uci[];
      const game = new Chess(c.fen);
      for (const m of line) game.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      const hit = annotate(c.fen, line, c.motif);
      expect(hit).toEqual({ keyPly: c.keyPly ?? 0, roles: c.roles });
      const ex = { fen: c.fen, line, motif: c.motif, ...hit! };
      expect(explainExercise(ex)).toBe(c.says);
      const scene = motifScene(ex);
      expect(scene.marks.length).toBe(Object.values(c.roles).flat().length);
      expect(scene.lines.length).toBeGreaterThan(0);
      expect(() => new Chess(motifFen(ex))).not.toThrow();
    });
  }

  it("covers all fourteen motifs, and roles match the content", () => {
    expect(new Set(CASES.map((c) => c.motif)).size).toBe(14);
    expect(MOTIFS).toHaveLength(14);
    for (const c of CASES) {
      const known = MOTIFS.find((m) => m.id === c.motif)!.roles.map((r) => r.id);
      for (const role of Object.keys(c.roles)) expect(known).toContain(role);
    }
  });

  it("does not call a guarded piece loose", () => {
    expect(annotate("3rk3/8/8/3n4/8/8/8/3RK3 w - - 0 1", ["d1d5"], "hanging")).toBeNull();
  });

  it("does not call taking back a hanging piece", () => {
    const setup = { fenBefore: "4k3/8/5n2/3N4/8/8/8/3RK3 b - - 0 1", uci: "f6d5" };
    const fen = "4k3/8/8/3n4/8/8/8/3RK3 w - - 0 2";
    expect(annotate(fen, ["d1d5"], "hanging")).not.toBeNull();
    expect(annotate(fen, ["d1d5"], "hanging", setup)).toBeNull();
  });

  it("does not call it a fork when the forking piece is taken", () => {
    // The bishop on d6 guards c7.
    expect(annotate("r3k3/8/3b4/1N6/8/8/8/2R1K3 w - - 0 1", ["b5c7", "d6c7", "c1c7"], "fork")).toBeNull();
  });

  it("does not call it back rank mate when the king has air", () => {
    expect(annotate("6k1/5pp1/7p/8/8/8/8/R5K1 w - - 0 1", ["a1a8"], "back-rank")).toBeNull();
  });

  it("does not call a check from one piece a double check", () => {
    expect(annotate("4k3/8/8/8/3N4/8/8/4RK2 w - - 0 1", ["d4c6"], "double-check")).toBeNull();
  });
});

describe("classifyMotif", () => {
  it("names the motif of a winning line", () => {
    for (const c of CASES) {
      // These two run on one idea and are named by the sharper one.
      if (["pin", "attraction"].includes(c.motif) && c.name !== "rook pins the queen to the king") continue;
      if (c.motif === "double-check") continue; // the line wins nothing on its own
      if (c.keyPly) continue; // starts with an attraction, which is what gets named
      expect(classifyMotif(c.fen, c.line.split(" ")), c.name).toBe(c.motif);
    }
  });

  it("stays silent when nothing is won", () => {
    expect(classifyMotif("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", ["e2e4", "e7e5", "g1f3"])).toBeNull();
    // An even trade of knights.
    expect(classifyMotif("4k3/2p5/3n4/8/4N3/8/8/4K3 w - - 0 1", ["e4d6", "c7d6"])).toBeNull();
    expect(classifyMotif("8/8/8/8/8/8/8/K1k5 w - - 0 1", ["h1h2"])).toBeNull();
  });
});
