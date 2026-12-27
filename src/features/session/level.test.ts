import { describe, expect, it } from "vitest";
import type { Attempt } from "@/core/types";
import { levelAfter, levelSentence, MAX_STEP } from "./level";

const answers = (n: number, right: (i: number) => boolean, more: Partial<Attempt> = {}): Attempt[] =>
  Array.from({ length: n }, (_, i) => ({
    at: i, skill: "motif:fork:2", itemId: `x${i}`, mode: "ladder", correct: right(i), score: right(i) ? 1 : 0, ms: 5000, assisted: false, ...more,
  }));
const even = (level: number) => () => level;

describe("level after a session", () => {
  it("moves at most 40 either way", () => {
    expect(levelAfter(1200, answers(12, () => true), even(1200))).toEqual({ from: 1200, to: 1240 });
    expect(levelAfter(1200, answers(12, () => false), even(1200))).toEqual({ from: 1200, to: 1160 });
  });

  it("lands on a ten and stays within 40 from any start", () => {
    for (let level = 1200; level < 1220; level++) {
      for (const right of [true, false]) {
        const c = levelAfter(level, answers(12, () => right), even(level))!;
        expect(c.to % 10).toBe(0);
        expect(Math.abs(c.to - level)).toBeLessThanOrEqual(MAX_STEP);
        expect(c.to > level).toBe(right);
      }
    }
  });

  it("stays when the change is under 10", () => {
    expect(levelAfter(1200, answers(12, (i) => i % 2 === 0), even(1200))).toBeNull();
  });

  it("stays with too few answers, or only helped ones", () => {
    expect(levelAfter(1200, answers(4, () => true), even(1200))).toBeNull();
    expect(levelAfter(1200, answers(5, () => true), even(1200))).not.toBeNull();
    expect(levelAfter(1200, answers(12, () => true, { assisted: true }), even(1200))).toBeNull();
    expect(levelAfter(1200, answers(12, () => true, { skill: "sight:loose", mode: "sight" }), even(1200))).toBeNull();
  });

  it("says which way it went", () => {
    expect(levelSentence({ from: 1200, to: 1220 })).toBe("Level 1200 to 1220, so the next positions will be a little harder.");
    expect(levelSentence({ from: 1200, to: 1180 })).toContain("easier");
  });
});
