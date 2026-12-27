import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { bookMoves } from "./openings";
import {
  chanceRating,
  chooseBookMove,
  chooseMove,
  levelFor,
  MATE_SCORE,
  moveFeatures,
  scoreToNumber,
  searchFor,
  slips,
  type Candidate,
  type MoveFeatures,
} from "./policy";
import { inspectPosition, parseInfo, toWhiteView } from "./uci";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Small seeded generator, so the statistics below never flake. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const plain: MoveFeatures = {
  capture: false, recapture: false, check: false, castle: false, awkward: false, repeats: false,
};
const move = (uci: string, byDepth: number[], features: Partial<MoveFeatures> = {}): Candidate => ({
  uci,
  byDepth,
  features: { ...plain, ...features },
});
const flat = (n: number, depth = 14) => new Array<number>(depth).fill(n);

function share(pool: Candidate[], rating: number, uci: string, runs = 600): number {
  const rng = seeded(7);
  let hits = 0;
  for (let i = 0; i < runs; i++) if (chooseMove(pool, rating, rng) === uci) hits++;
  return hits / runs;
}

describe("levels", () => {
  it("get steadily stronger and stay inside the range", () => {
    const levels = [600, 900, 1250, 1500, 1900, 2300, 2600].map(levelFor);
    for (let i = 1; i < levels.length; i++) {
      expect(levels[i].sight).toBeGreaterThan(levels[i - 1].sight);
      expect(levels[i].noise).toBeLessThan(levels[i - 1].noise);
      expect(levels[i].blind).toBeLessThan(levels[i - 1].blind);
      expect(levels[i].guard).toBeLessThan(levels[i - 1].guard);
    }
    expect(levelFor(50)).toEqual(levelFor(600));
    expect(levelFor(9000)).toEqual(levelFor(2600));
    expect(levelFor(NaN).rating).toBe(1200);
  });

  it("search deep enough for what they can see", () => {
    for (const r of [600, 1400, 2200, 2600]) {
      expect(searchFor(r).depth).toBeGreaterThanOrEqual(Math.ceil(levelFor(r).sight));
    }
  });
});

describe("leaving chances", () => {
  const quiet = Array.from({ length: 12 }, (_, i) => move(`q${i}`, flat(-i * 10)));
  it("only marks real mistakes this player could make", () => {
    const pool = [...quiet, move("slip", flat(-250)), move("queen", flat(-900))];
    expect(slips(pool, 1000).map((c) => c.uci)).toEqual(["slip"]);
    expect(slips(pool, 2600)).toEqual([]);
  });
  it("does not call every move a mistake when the whole position is worse than it looked", () => {
    const sinking = [0, -10, -20].map((first, i) => move(`m${i}`, [first, first, -300 + first, -300 + first]));
    expect(slips(sinking, 1000)).toEqual([]);
  });
  it("makes the marked mistake more often, and still seldom", () => {
    const plainPool = [...quiet, move("slip", flat(-250))];
    const marked = plainPool.map((c) => (c.uci === "slip" ? { ...c, chance: true } : c));
    const [a, b] = [share(plainPool, 1000, "slip", 4000), share(marked, 1000, "slip", 4000)];
    expect(b).toBeGreaterThan(a * 1.5);
    expect(b).toBeLessThan(0.3);
  });
  it("makes up for the lost strength at low levels only", () => {
    expect(chanceRating(800)).toBe(1040);
    expect(chanceRating(2000)).toBe(2000);
  });
});

describe("chooseMove", () => {
  const quiet = Array.from({ length: 20 }, (_, i) => move(`q${i}`, flat(-i * 6)));

  it("mostly takes a free piece at every level", () => {
    const pool = [move("take", flat(320), { capture: true }), ...quiet];
    expect(share(pool, 600, "take")).toBeGreaterThan(0.7);
    expect(share(pool, 1000, "take")).toBeGreaterThan(0.8);
    expect(share(pool, 1400, "take")).toBeGreaterThan(0.93);
    expect(share(pool, 2200, "take")).toBeGreaterThan(0.99);
  });

  it("recaptures more readily than it finds a quiet move worth the same", () => {
    const pool = (features: Partial<MoveFeatures>) => [move("x", flat(150), features), ...quiet];
    expect(share(pool({ recapture: true, capture: true }), 800, "x")).toBeGreaterThan(
      share(pool({}), 800, "x"),
    );
  });

  it("falls for a trap only when it does not look far enough", () => {
    // Looks like it wins a pawn, but loses a piece five plies later.
    const pool = [move("trap", [100, 100, 100, 100, -300, ...flat(-300, 9)], { capture: true }), move("safe", flat(0))];
    expect(share(pool, 600, "trap")).toBeGreaterThan(0.5);
    expect(share(pool, 2200, "trap")).toBeLessThan(0.04);
  });

  it("never hangs a queen for nothing", () => {
    const pool = [move("hang", [0, ...flat(-900, 13)]), ...quiet];
    for (const r of [600, 1000, 1800]) expect(share(pool, r, "hang")).toBe(0);
  });

  it("plays mate in one nearly always, and always when strong", () => {
    const pool = [move("mate", [300, 300, ...flat(MATE_SCORE - 1, 12)]), move("rook", flat(500))];
    expect(share(pool, 600, "mate")).toBeGreaterThan(0.6);
    expect(share(pool, 1400, "mate")).toBeGreaterThan(0.93);
    expect(share(pool, 2000, "mate")).toBeGreaterThan(0.98);
  });

  it("only walks into mate in one at beginner level, and rarely", () => {
    const pool = [move("oops", [40, 40, ...flat(1 - MATE_SCORE, 12)]), ...quiet];
    const weak = share(pool, 600, "oops");
    expect(weak).toBeGreaterThan(0);
    expect(weak).toBeLessThan(0.2);
    expect(share(pool, 1400, "oops")).toBe(0);
  });

  it("avoids going back and forth when it is winning", () => {
    const pool = [move("back", flat(410), { repeats: true }), move("on", flat(400))];
    expect(share(pool, 1200, "back")).toBeLessThan(share([move("back", flat(410)), move("on", flat(400))], 1200, "back"));
  });

  it("does not give up when lost: the toughest defence still comes first", () => {
    const pool = [move("fight", flat(-700)), move("fold", flat(-1050)), move("mated", flat(-MATE_SCORE + 2))];
    for (const r of [800, 1600]) {
      expect(share(pool, r, "fight")).toBeGreaterThan(0.85);
      expect(share(pool, r, "mated")).toBe(0);
    }
  });

  it("varies between equal moves", () => {
    const pool = [move("a", flat(20)), move("b", flat(18)), move("c", flat(15))];
    for (const uci of ["a", "b", "c"]) expect(share(pool, 1200, uci)).toBeGreaterThan(0.2);
  });
});

describe("openings", () => {
  it("only holds legal lines and offers real choice at move one", () => {
    const first = bookMoves(START).map((m) => m.uci);
    expect(first).toEqual(expect.arrayContaining(["e2e4", "d2d4", "c2c4", "g1f3"]));
    expect(bookMoves("8/8/8/8/8/8/8/K6k w - - 0 1")).toEqual([]);
  });

  it("varies, and lower rated players leave the book sooner", () => {
    const rng = seeded(3);
    const length = (rating: number) => {
      let plies = 0;
      for (let g = 0; g < 200; g++) {
        const chess = new Chess();
        for (;;) {
          const uci = chooseBookMove(chess.fen(), rating, rng);
          if (!uci) break;
          chess.move(uci);
          plies++;
        }
      }
      return plies / 200;
    };
    expect(length(700)).toBeLessThan(length(1400));
    expect(length(1400)).toBeLessThan(length(2200));
    const seen = new Set(Array.from({ length: 60 }, () => chooseBookMove(START, 1200, rng)));
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe("moveFeatures", () => {
  it("spots recaptures, checks, castling and early king walks", () => {
    const italian = "r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4";
    const f = moveFeatures(italian, { capturedOn: "e5" });
    expect(f.get("e1g1")).toMatchObject({ castle: true, awkward: false });
    expect(f.get("e1e2")).toMatchObject({ awkward: true });
    expect(f.get("f3e5")).toMatchObject({ capture: true, recapture: true });
    expect(f.get("c4f7")).toMatchObject({ capture: true, recapture: false, check: true });
  });
});

describe("uci", () => {
  it("reads scores and ignores bounds and chatter", () => {
    expect(parseInfo("info depth 9 seldepth 3 multipv 2 score mate -3 nodes 5 pv e7e8q a1a2")).toEqual({
      depth: 9, multipv: 2, cp: undefined, mate: -3, pv: ["e7e8q", "a1a2"],
    });
    expect(parseInfo("info depth 9 score cp 30 lowerbound nodes 5 pv e2e4")).toBeNull();
    expect(parseInfo("info string NNUE evaluation using net")).toBeNull();
    expect(parseInfo("info depth 9 currmove e2e4 currmovenumber 1")).toBeNull();
  });

  it("turns scores to White's side without minus zero", () => {
    expect(toWhiteView({ cp: 0, pv: [] }, "b")).toEqual({ cp: 0, pv: [] });
    expect(toWhiteView({ mate: 2, pv: [] }, "b")).toEqual({ mate: -2, pv: [] });
    expect(scoreToNumber({ mate: 1 })).toBe(MATE_SCORE - 1);
    expect(scoreToNumber({ mate: -1 })).toBe(1 - MATE_SCORE);
  });

  it("knows finished positions", () => {
    expect(inspectPosition(START)).toEqual({ turn: "w", legal: 20, terminal: null });
    expect(inspectPosition("8/8/4k3/8/8/3NK3/8/8 w - - 0 1").terminal).toEqual({ cp: 0, pv: [] });
  });
});
