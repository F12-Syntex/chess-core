import { describe, expect, it } from "vitest";
import type { Attempt, GameRecord, SkillKey } from "@/core/types";
import { blinkGames, blinkSentence, calendar, DAY, ratingView, seeing, transferLines } from "./measures";

const now = new Date(2026, 11, 27, 12).getTime();
const make = (skill: SkillKey, at: number, correct: boolean, more: Partial<Attempt> = {}): Attempt => ({
  at, skill, itemId: `${skill}${at}`, mode: skill.startsWith("sight") ? "sight" : "ladder", correct, score: correct ? 1 : 0, ms: 5000, assisted: false, ...more,
});
const many = (n: number, f: (i: number) => Attempt) => Array.from({ length: n }, (_, i) => f(i));

describe("transfer", () => {
  it("lists practised motifs weakest first and unscored ones last", () => {
    const lines = transferLines([
      ...many(8, (i) => make("motif:fork:2", now + i, true)),
      ...many(8, (i) => make("motif:pin:2", now + i, i < 2)),
      make("motif:skewer:0", now, true),
    ]);
    expect(lines.map((l) => l.skill.motif)).toEqual(["pin", "fork", "skewer"]);
    expect(lines[2].sentence).toContain("6 more answers");
  });

  it("compares near and far only with a few answers of each", () => {
    const near = many(6, (i) => make("motif:fork:0", now + i, true));
    const far = many(8, (i) => make("motif:fork:3", now + 10 + i, i < 2));
    expect(transferLines([...near, ...far])[0].sentence).toBe("You solve nearly all when it looks familiar and 3 in 10 when it does not.");
    expect(transferLines([...near.slice(0, 2), ...far])[0].sentence).not.toContain("familiar");
  });
});

describe("seeing", () => {
  it("shows one column until two weeks have passed", () => {
    const s = seeing(many(5, (i) => make("sight:loose", now - 3 * DAY + i, true)), now);
    expect(s.comparableFrom).toBe(now + 11 * DAY);
    expect(s.lines[0]).toMatchObject({ drill: "loose", first: null, last: { score: 1, ms: 5000 } });
  });

  it("compares the first week with the last", () => {
    const s = seeing([
      ...many(4, (i) => make("sight:loose", now - 30 * DAY + i, i < 2)),
      ...many(4, (i) => make("sight:loose", now - DAY + i, true)),
    ], now);
    expect(s.comparableFrom).toBeNull();
    expect(s.lines[0].first?.score).toBe(0.5);
    expect(s.lines[0].last?.score).toBe(1);
  });
});

describe("blinks", () => {
  const game = (i: number, blinks?: number): GameRecord => ({
    id: `g${i}`, createdAt: i, source: "played", pgn: "", white: "Me", black: "Them", userColor: "w", result: "1-0", blinks,
  });
  it("orders games and compares start with now", () => {
    const list = blinkGames([game(3, 2), game(1, 10), game(2), game(4, 2), game(5, 2), game(0, 10), game(6, 10)]);
    expect(list.map((g) => g.at)).toEqual([0, 1, 3, 4, 5, 6]);
    expect(blinkSentence(list)).toContain("About 7 a game at the start, about 5 now.");
  });
});

describe("rating", () => {
  it("moves the level only by answers it does not hold yet", () => {
    const placement = many(8, (i) => make("motif:fork:2", now - DAY + i, false));
    const later = many(4, (i) => make("motif:fork:2", now + 10 + i, true));
    const session = { date: "2026-12-27", plan: { date: "2026-12-27", minutes: 20, steps: [] }, done: [], startedAt: now };
    const all = [...placement, ...later];
    const open = ratingView(1200, all, [session], () => undefined);
    expect(open.attempts).toBe(12);
    expect(open.rating).toBeGreaterThan(1200);
    expect(ratingView(1200, all, [{ ...session, finishedAt: now + 100 }], () => undefined).rating).toBe(1200);
  });
});

describe("calendar", () => {
  it("ends with this week and leaves out days to come", () => {
    const wed = new Date(2026, 11, 23, 9).getTime();
    const session = { date: "2026-12-22", plan: { date: "2026-12-22", minutes: 20, steps: [] }, done: [], startedAt: 1, finishedAt: 2 };
    const weeks = calendar([session], wed, 3);
    expect(weeks.map((w) => w.days.length)).toEqual([7, 7, 3]);
    expect(weeks[2].days[1]).toMatchObject({ date: "2026-12-22", state: "finished" });
  });
});
