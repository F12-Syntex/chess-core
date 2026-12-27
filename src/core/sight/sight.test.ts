import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";
import { describe, expect, it } from "vitest";
import type { SightAnswer, SightDrillId, SightItem } from "../types";
import { LENSES, attackersScene, describeLens, whatChanged } from "../vision";
import { testFens } from "./fens.fixture";
import { SIGHT_DRILLS, gradeSight, makeSightItem, seededRng, sightItems } from "./index";

/* Independent checks: `check` uses none of the vision code, only chess.js. */
const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const SQUARES = [..."87654321"].flatMap((r) => [..."abcdefgh"].map((f) => (f + r) as Square));
const other = (c: Color): Color => (c === "w" ? "b" : "w");
const withTurn = (fen: string, turn: Color) => {
  const p = fen.split(" ");
  return new Chess([p[0], turn, p[2], turn === p[1] ? p[3] : "-", "0", "1"].join(" "), { skipValidation: true });
};
/** Full search of every order of captures on one square. */
function best(c: Chess, sq: Square): number {
  let top = 0;
  const victim = c.get(sq)!.type;
  for (const from of c.attackers(sq, c.turn())) {
    const promotes = c.get(from)!.type === "p" && "18".includes(sq[1]);
    try {
      c.move({ from, to: sq, promotion: promotes ? "q" : undefined });
    } catch {
      continue; // Not legal: pinned, or the king would step into check.
    }
    top = Math.max(top, VAL[victim] + (promotes ? 8 : 0) - best(c, sq));
    c.undo();
  }
  return top;
}
const squaresOf = (i: SightItem) => [...(i.answer as { squares: Square[] }).squares].sort();
const right = (i: SightItem) => (i.answer as { options: string[] }).options[(i.answer as { correct: number }).correct];
const pieces = (c: Chess) => SQUARES.flatMap((s) => (c.get(s) ? [{ ...c.get(s)!, s }] : []));

function check(i: SightItem) {
  const c = new Chess(i.fen, { skipValidation: true });
  switch (i.drill) {
    case "loose": {
      const want = pieces(c).filter(({ type, color, s }) => {
        if (type === "k") return false;
        if (best(withTurn(i.fen, other(color)), s) > 0) return true;
        return type !== "p" && c.attackers(s, color).length === 0;
      });
      return expect(squaresOf(i), i.fen).toEqual(want.map((x) => x.s).sort());
    }
    case "contact": {
      const want = pieces(c).filter(({ type, color, s }) => color !== c.turn() && type !== "k" && best(c, s) > 0);
      expect(want.length).toBeGreaterThan(0);
      return expect(squaresOf(i), i.fen).toEqual(want.map((x) => x.s).sort());
    }
    case "delta": {
      const before = new Chess(i.setup!.fenBefore);
      const mover = before.turn();
      const m = before.moves({ verbose: true }).find((x) => x.lan === i.setup!.uci)!;
      expect(m.after).toBe(i.fen);
      expect(m.san).toBe(i.setup!.san);
      const want = pieces(c).filter(({ type, color, s }) => {
        const now = c.attackers(s, mover);
        if (color !== mover) {
          const was = before.attackers(s, mover).map((a) => (a === m.from ? m.to : a));
          return now.some((a) => !was.includes(a));
        }
        return type !== "k" && now.length === 0 && before.attackers(s === m.to ? m.from : s, mover).length > 0;
      });
      return expect(squaresOf(i), `${i.setup!.fenBefore} ${m.san}`).toEqual(want.map((x) => x.s).sort());
    }
    case "escape": {
      const color: Color = i.prompt.includes("the white king") ? "w" : "b";
      const steps = withTurn(i.fen, color).moves({ verbose: true }).filter((m) => m.piece === "k" && !/^O/.test(m.san));
      return expect(squaresOf(i), i.fen).toEqual(steps.map((m) => m.to).sort());
    }
    case "holes": {
      const camp: Color = i.prompt.includes("White's camp") ? "w" : "b";
      const want = SQUARES.filter((s) => {
        if (!"bcdefg".includes(s[0]) || !(camp === "w" ? "34" : "56").includes(s[1]) || c.get(s)?.type === "p") return false;
        // Walk back from the square: an own pawn on a neighbouring file, behind it, could still arrive to guard it.
        for (const f of [-1, 1]) {
          const back = camp === "w" ? -1 : 1;
          for (let r = +s[1] + back; r >= 1 && r <= 8; r += back) {
            const p = c.get((String.fromCharCode(s.charCodeAt(0) + f) + r) as Square);
            if (p?.type === "p" && p.color === camp) return false;
          }
        }
        return true;
      });
      return expect(squaresOf(i), i.fen).toEqual(want.sort());
    }
    case "line": {
      for (const san of i.sanLine!) c.move(san);
      expect(c.fen()).toBe(i.fenAfter);
      const a = i.answer as { options: string[]; correct: number };
      expect(new Set(a.options).size).toBe(4);
      const standing = /What stands on (\w\d)/.exec(i.prompt);
      const attack = /Which (white|black) piece attacks (\w\d)/.exec(i.prompt);
      const names: Record<PieceSymbol, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
      if (standing) {
        const p = c.get(standing[1] as Square);
        return expect(right(i)).toBe(p ? `A ${p.color === "w" ? "white" : "black"} ${names[p.type]}` : "Nothing");
      }
      if (attack) {
        const by = c.attackers(attack[2] as Square, attack[1] === "white" ? "w" : "b");
        return expect(a.options.filter((o) => by.includes(o.slice(-2) as Square))).toEqual([right(i)]);
      }
      // Follow the asked piece move by move.
      const q = /Where is the (white|black) (\w+)(?: that started on (\w\d))? now/.exec(i.prompt)!;
      const type = (Object.keys(names) as PieceSymbol[]).find((k) => names[k] === q[2])!;
      const color: Color = q[1] === "white" ? "w" : "b";
      const c2 = new Chess(i.fen);
      let pos: string = q[3] ?? c2.findPiece({ type, color })[0];
      if (!q[3]) expect(c2.findPiece({ type, color })).toHaveLength(1);
      for (const san of i.sanLine!) {
        const m = c2.move(san);
        if (m.from === pos) pos = m.to;
        else if (/^O/.test(m.san) && type === "r" && m.color === color) {
          const [a1, b1] = m.to[0] === "g" ? ["h", "f"] : ["a", "d"];
          if (pos === a1 + m.to[1]) pos = b1 + m.to[1];
        }
      }
      expect(c2.get(pos as Square)).toEqual({ type, color });
      return expect(right(i)).toBe(pos);
    }
    case "rebuild": {
      const a = i.answer as Extract<SightAnswer, { kind: "rebuild" }>;
      expect(a.pieces.length).toBeGreaterThanOrEqual(4);
      expect(a.pieces.length).toBeLessThanOrEqual(7);
      for (const p of a.pieces) {
        expect(p.type).not.toBe("k");
        c.put(p, p.square);
      }
      return expect(c.fen().split(" ")[0]).toBe(i.fenAfter!.split(" ")[0]);
    }
    case "skeleton": {
      const pawns = pieces(c).filter((p) => p.type === "p");
      const gap = (a: string, b: string) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0));
      if (i.prompt.includes("passed")) {
        const has = (color: Color) =>
          pawns.some((p) => p.color === color && !pawns.some((q) => q.color !== color && gap(p.s, q.s) <= 1 && (color === "w" ? q.s[1] > p.s[1] : q.s[1] < p.s[1])));
        const [w, b] = [has("w"), has("b")];
        return expect(right(i)).toBe(w && b ? "Both sides" : w ? "White" : b ? "Black" : "Neither side");
      }
      if (i.prompt.includes("file is open")) {
        const free = [..."abcdefgh"].filter((f) => !pawns.some((p) => p.s[0] === f));
        return expect([right(i)]).toEqual(free.map((f) => `The ${f} file`));
      }
      if (i.prompt.includes("isolated")) {
        const alone = pawns.filter((p) => !pawns.some((q) => q.color === p.color && gap(p.s, q.s) === 1));
        return expect([right(i).slice(-2)]).toEqual(alone.map((p) => p.s));
      }
      if (i.prompt.includes("more space")) {
        const sum = (color: Color) =>
          pawns.filter((p) => p.color === color && "cdef".includes(p.s[0])).reduce((n, p) => n + (color === "w" ? +p.s[1] - 2 : 7 - +p.s[1]), 0);
        const d = sum("w") - sum("b");
        return expect(right(i)).toBe(d > 0 ? "White" : d < 0 ? "Black" : "Neither, it is equal");
      }
      expect(i.prompt).toContain("pawn break");
      const moves = c.moves({ verbose: true });
      const hits = (i.answer as { options: string[] }).options.filter((to) => {
        const m = moves.find((x) => x.piece === "p" && x.to === to && !x.captured);
        expect(m, `${i.fen} ${to}`).toBeDefined();
        const after = new Chess(m!.after, { skipValidation: true });
        return pawns.some((p) => p.color !== c.turn() && after.attackers(p.s, c.turn()).includes(to as Square));
      });
      return expect(hits).toEqual([right(i)]);
    }
  }
}

const COPY = /[!\u2013\u2014]|undefined|NaN|null/;

describe("drills on many positions", () => {
  const { calm, wild } = testFens();
  const all = [...calm, ...wild];

  it("has a couple of hundred positions", () => expect(all.length).toBeGreaterThan(200));

  it.each(SIGHT_DRILLS.map((d) => d.id))("%s matches brute force", (id: SightDrillId) => {
    let made = 0;
    for (const rating of [1000, 1300, 1700]) {
      all.forEach((fen, n) => {
        const item = makeSightItem(id, fen, seededRng(n + rating), rating);
        if (!item) return;
        made++;
        check(item);
        expect(item.prompt + item.explain).not.toMatch(COPY);
        expect(item.explain.endsWith(".")).toBe(true);
        // Good and bad tones are kept for right and wrong answers.
        for (const m of [...item.reveal.marks, ...item.reveal.lines]) expect(["good", "bad"]).not.toContain(m.tone);
      });
    }
    expect(made).toBeGreaterThan(40);
  }, 20000);

  it("lenses never crash, stay in range and stay fast", () => {
    for (const lens of LENSES) {
      const times: number[] = [];
      for (const fen of all) {
        const t = performance.now();
        const s = lens.compute(fen, "w");
        times.push(performance.now() - t);
        for (const v of s.field ?? []) expect(Math.abs(v) <= 1).toBe(true);
        for (const m of [...s.marks, ...s.lines]) {
          expect((m.weight ?? 1) >= 0 && (m.weight ?? 1) <= 1).toBe(true);
          expect(["good", "bad"]).not.toContain(m.tone);
        }
        expect(describeLens(lens.id, fen, "b")).not.toMatch(COPY);
        expect(describeLens(lens.id, fen, "b")).toMatch(/^[A-Z].*\.$/);
      }
      times.sort((a, b) => a - b);
      // The 95th percentile, so a pause by the garbage collector does not fail the suite.
      expect(times[Math.floor(times.length * 0.95)], lens.id).toBeLessThan(5);
    }
  });

  it("the loose lens agrees with brute force on every quiet position, not only the ones a drill accepts", () => {
    const lens = LENSES.find((l) => l.id === "loose")!;
    for (const fen of all) {
      const c = new Chess(fen);
      if (c.isCheck()) continue;
      const { marks } = lens.compute(fen, "w");
      expect(new Set(marks.map((m) => m.square)).size).toBe(marks.length);
      const strong = marks.filter((m) => m.weight === 1).map((m) => m.square).sort();
      const want = pieces(c).filter((p) => p.type !== "k" && best(withTurn(fen, other(p.color)), p.s) > 0).map((p) => p.s).sort();
      expect(strong, fen).toEqual(want);
    }
  }, 20000);

  it("the tension lens draws exactly the legal captures of the side to move, once each", () => {
    const lens = LENSES.find((l) => l.id === "tension")!;
    for (const fen of all) {
      const c = new Chess(fen);
      const s = lens.compute(fen, c.turn());
      expect(s.marks).toEqual([]);
      const drawn = s.lines.filter((l) => l.tone === "mine").map((l) => l.from + l.to).sort();
      const legal = new Set(c.moves({ verbose: true }).filter((m) => m.captured).map((m) => m.from + m.to));
      expect(drawn, fen).toEqual([...legal].sort());
    }
  });

  it("describes any move and any square without crashing", () => {
    all.forEach((fen, n) => {
      const moves = new Chess(fen).moves({ verbose: true });
      expect(whatChanged(fen, moves[n % moves.length].lan, "w").sentence).not.toMatch(COPY);
      for (const s of SQUARES) attackersScene(fen, s, "w");
    });
  });

  it("fills a set with different items, and the same seed gives the same set", () => {
    const a = sightItems("loose", calm, 8, seededRng(3), 1300);
    expect(a).toHaveLength(8);
    expect(new Set(a.map((x) => x.id)).size).toBe(8);
    expect(sightItems("loose", calm, 8, seededRng(3), 1300)).toEqual(a);
  });
});

describe("single positions", () => {
  const rng = () => 0;
  it("contact: a pawn wins a defended knight, a rook wins a free pawn", () => {
    const i = makeSightItem("contact", "4k3/8/2n5/8/3n3p/2P5/8/4K2R w - - 0 1", rng, 1300)!;
    expect(squaresOf(i)).toEqual(["d4", "h4"]);
  });
  it("loose: refuses a position where only a pin decides", () => {
    // The bishop on d5 is guarded only by a knight that is pinned to its king.
    expect(makeSightItem("loose", "4k3/4n3/8/3b4/8/8/8/K3R3 w - - 0 1", rng, 1700)).toBeNull();
  });
  it("loose: accepts an empty answer and says so", () => {
    const i = makeSightItem("loose", "3qk3/8/8/8/8/8/8/4KQ2 w - - 0 1", rng, 1300)!;
    expect(squaresOf(i)).toEqual([]);
    expect(i.prompt).toContain("There may be none.");
    expect(gradeSight(i, { kind: "squares", squares: [] }).passed).toBe(true);
    expect(gradeSight(i, { kind: "squares", squares: ["f1"] }).passed).toBe(false);
  });
  it("escape: skips a king that can still castle", () => {
    expect(makeSightItem("escape", "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1", rng, 1300)).toBeNull();
  });
  it("line: uses the moves it is given", () => {
    const i = makeSightItem("line", new Chess().fen(), rng, 1300, { line: ["e2e4", "e7e5", "g1f3", "b8c6"] })!;
    expect(i.sanLine).toEqual(["e4", "e5", "Nf3", "Nc6"]);
    check(i);
  });
  it("line: gets longer with rating", () => {
    const len = (r: number) => makeSightItem("line", new Chess().fen(), seededRng(1), r)!.sanLine!.length;
    expect([len(800), len(1300), len(2200)]).toEqual([2, 4, 6]);
  });
  it("rebuild: shows the position for less time at a higher rating", () => {
    const fen = "r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP2BPPP/R1BQ1RK1 w - - 0 1";
    const [a, b] = [1000, 2000].map((r) => makeSightItem("rebuild", fen, seededRng(1), r)!);
    expect(a.exposeMs).toBeGreaterThan(b.exposeMs!);
  });
  it("returns null for a finished game", () => {
    expect(makeSightItem("line", "7k/5QQ1/8/8/8/8/8/K7 b - - 0 1", rng, 1300)).toBeNull();
  });
});

describe("gradeSight", () => {
  const base = { id: "x", drill: "loose" as const, fen: "", orientation: "w" as const, prompt: "", reveal: { marks: [], lines: [] }, explain: "" };
  it("counts hits, misses and wrong taps", () => {
    const g = gradeSight({ ...base, answer: { kind: "squares", squares: ["a1", "b1"] } }, { kind: "squares", squares: ["a1", "c1"] });
    expect(g).toEqual({ score: 1 / 3, hits: ["a1"], missed: ["b1"], wrong: ["c1"], passed: false });
  });
  it("grades choices and rebuilds", () => {
    expect(gradeSight({ ...base, answer: { kind: "choice", options: ["a", "b"], correct: 1 } }, { kind: "choice", choice: 1 }).passed).toBe(true);
    const rook = { square: "a1" as Square, type: "r" as const, color: "w" as const };
    const knight = { square: "b1" as Square, type: "n" as const, color: "w" as const };
    const item: SightItem = { ...base, answer: { kind: "rebuild", pieces: [rook, knight] } };
    expect(gradeSight(item, { kind: "rebuild", pieces: [rook, knight] }).score).toBe(1);
    const g = gradeSight(item, { kind: "rebuild", pieces: [rook, { ...knight, type: "b" }] });
    expect([g.score, g.missed, g.wrong]).toEqual([0.5, ["b1"], []]);
  });
  it("refuses the wrong kind of answer", () => {
    expect(() => gradeSight({ ...base, answer: { kind: "squares", squares: [] } }, { kind: "choice", choice: 0 })).toThrow();
  });
});
