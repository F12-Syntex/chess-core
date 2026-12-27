import { describe, expect, it } from "vitest";
import type { Attempt } from "../types";
import { foundWhenTold, motifSkill } from "./skills";
import { toWorkOn } from "./work-on";

const tries = (motif: string, mode: "mixed" | "ladder", right: number, n = 12): Attempt[] =>
  Array.from({ length: n }, (_, i) => ({ at: i, skill: `motif:${motif}:0`, itemId: `${motif}${mode}${i}`, mode, correct: i < right, score: i < right ? 1 : 0, ms: 5000, assisted: false }) as Attempt);

describe("what to work on", () => {
  it("is empty before anything was practised", () => expect(toWorkOn([])).toEqual([]));
  it("leaves out what is found unprompted and starts with the weakest", () => {
    const list = toWorkOn([...tries("fork", "ladder", 12), ...tries("fork", "mixed", 12), ...tries("pin", "ladder", 10), ...tries("pin", "mixed", 2), ...tries("skewer", "ladder", 10), ...tries("skewer", "mixed", 7)]);
    expect(list).toEqual(["pin", "skewer"]);
  });
  it("only says an idea is found when told if most of them are", () => {
    expect(foundWhenTold(motifSkill("pin", tries("pin", "ladder", 10)))).toBe(true);
    expect(foundWhenTold(motifSkill("pin", tries("pin", "ladder", 4)))).toBe(false);
  });
});
