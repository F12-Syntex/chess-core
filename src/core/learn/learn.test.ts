import { describe, expect, it } from "vitest";
import type { Attempt, GameRecord, MotifId, Rung, SessionPlan, SkillCard, SkillKey } from "../types";
import {
  applyAttempt, estimateMinutes, estimateRating, motifSkill, newCard, nextRung, pickUnseen, planSession, sightSkill, unlockedRung, weakestSkills,
} from "./index";

const DAY = 86400000;
const NOW = new Date(2026, 11, 27, 9).getTime();
let clock = NOW - 30 * DAY;
const at = (skill: SkillKey, correct: boolean, more: Partial<Attempt> = {}): Attempt => ({
  at: (clock += 60000), skill, itemId: `i${clock}`, mode: skill.startsWith("sight") ? "sight" : "ladder", correct, score: correct ? 1 : 0, ms: 12000, assisted: false, ...more,
});
const run = (motif: MotifId, rung: Rung, marks: string, more: Partial<Attempt> = {}) =>
  [...marks].map((m) => at(`motif:${motif}:${rung}`, m === "1", more));

describe("cards", () => {
  it("starts due, survives JSON, and comes back later after a success than after a failure", () => {
    const card = newCard("motif:fork:1", NOW);
    expect(card.due).toBe(NOW);
    const good = applyAttempt(card, at("motif:fork:1", true, { itemId: "a" }), NOW);
    const bad = applyAttempt(card, at("motif:fork:1", false), NOW);
    expect(good.due).toBeGreaterThan(bad.due);
    expect(bad.due - NOW).toBeGreaterThanOrEqual(DAY);
    expect(good.seen).toEqual(["a"]);
    const stored = JSON.parse(JSON.stringify(good)) as SkillCard;
    expect(applyAttempt(stored, at("motif:fork:1", true, { itemId: "b" }), good.due)).toEqual(
      applyAttempt(good, at("motif:fork:1", true, { itemId: "b" }), good.due),
    );
    expect(card.seen).toEqual([]);
  });
  it("counts help as harder", () => {
    const card = applyAttempt(newCard("motif:fork:1", NOW), at("motif:fork:1", true), NOW);
    const alone = applyAttempt(card, at("motif:fork:1", true), card.due);
    const helped = applyAttempt(card, at("motif:fork:1", true, { assisted: true }), card.due);
    expect(helped.due).toBeLessThan(alone.due);
  });
});

describe("rungs", () => {
  it("moves up after four of the last five", () => {
    expect(nextRung(1, run("fork", 1, "111"))).toEqual({ rung: 1, change: "stay" });
    expect(nextRung(1, run("fork", 1, "00011011"))).toEqual({ rung: 2, change: "up" });
    expect(nextRung(1, run("fork", 1, "110101"))).toEqual({ rung: 1, change: "stay" });
    expect(nextRung(4, run("fork", 4, "1111"))).toEqual({ rung: 4, change: "stay" });
  });
  it("ignores help", () => expect(nextRung(0, run("fork", 0, "11111", { assisted: true })).change).toBe("stay"));
  it("suggests a step back after repeated failures", () => {
    expect(nextRung(2, run("fork", 2, "0100"))).toEqual({ rung: 1, change: "back" });
    expect(nextRung(0, run("fork", 0, "0000")).change).toBe("stay");
  });
  it("keeps a rung open once unlocked", () => {
    expect(unlockedRung("fork", [...run("fork", 0, "1111"), ...run("fork", 1, "0000")])).toBe(1);
    // Success on a rung that is not open yet does not skip ahead.
    expect(unlockedRung("fork", run("fork", 3, "1111"))).toBe(0);
    expect(unlockedRung("pin", run("fork", 0, "1111"))).toBe(0);
  });
});

describe("motifSkill", () => {
  it("is empty without history", () => {
    expect(motifSkill("fork", [])).toEqual({ motif: "fork", rung: 0, accuracy: [null, null, null, null, null], transfer: null, speed: null, unprompted: null });
  });
  it("weighs far rungs more", () => {
    const nearGood = motifSkill("fork", [...run("fork", 1, "1111"), ...run("fork", 4, "0000")]).transfer!;
    const farGood = motifSkill("fork", [...run("fork", 1, "0000"), ...run("fork", 4, "1111")]).transfer!;
    expect([nearGood, farGood]).toEqual([20, 80]);
  });
  it("needs enough unassisted attempts away from the first rung", () => {
    expect(motifSkill("fork", run("fork", 0, "1111111111")).transfer).toBeNull();
    expect(motifSkill("fork", run("fork", 2, "11111")).transfer).toBeNull();
    expect(motifSkill("fork", run("fork", 2, "11111111", { assisted: true })).transfer).toBeNull();
  });
  it("measures speed on right answers and the unprompted rate on mixed sets", () => {
    const s = motifSkill("fork", [
      ...run("fork", 0, "1", { ms: 5000 }), ...run("fork", 0, "1", { ms: 9000 }), ...run("fork", 0, "0", { ms: 100 }),
      ...run("fork", 0, "1010", { mode: "mixed", ms: 7000 }),
    ]);
    expect(s.speed).toBe(7000);
    expect(s.unprompted).toBe(0.5);
  });
});

describe("other measures", () => {
  it("summarises a drill and finds the weakest skills", () => {
    const a = [at("sight:loose", true), at("sight:loose", false, { score: 0.5 }), ...run("fork", 0, "1111"), ...run("pin", 0, "1000")];
    expect(sightSkill("loose", a)).toEqual({ drill: "loose", attempts: 2, score: 0.75, speed: 12000 });
    expect(sightSkill("holes", a).score).toBeNull();
    expect(weakestSkills(a, 1)).toEqual([{ key: "motif:pin:0", accuracy: 0.25, attempts: 4 }]);
  });
  it("estimates a rating", () => {
    expect(estimateRating(1200, [])).toEqual({ rating: 1200, attempts: 0, provisional: true });
    expect(estimateRating(1200, run("fork", 2, "1111")).rating).toBeGreaterThan(1250);
    expect(estimateRating(1200, run("fork", 2, "0000")).rating).toBeLessThan(1150);
    expect(estimateRating(1200, run("fork", 2, "1"), () => 2000).rating).toBeGreaterThan(estimateRating(1200, run("fork", 2, "1"), () => 800).rating);
  });
  it("picks something new and close", () => {
    const items = [800, 1190, 1210, 1230, 1900].map((rating, i) => ({ id: `${i}`, rating }));
    expect(pickUnseen(items, ["1"], 1200, () => 0)!.id).toBe("2");
    expect(pickUnseen(items, items.map((i) => i.id), 1200, () => 0)).toBeNull();
    const many = Array.from({ length: 50 }, (_, i) => ({ id: `${i}`, rating: 1000 + i * 20 }));
    for (const r of [0, 0.5, 0.999]) expect(Math.abs(pickUnseen(many, [], 1400, () => r)!.rating - 1400)).toBeLessThan(100);
    expect(pickUnseen([{ id: "q" }], [], 1200, () => 0.5)!.id).toBe("q");
  });
});

describe("planSession", () => {
  const kinds = (p: SessionPlan) => p.steps.map((s) => s.kind);
  const plain = (p: SessionPlan) => {
    for (const s of p.steps) expect(s.reason).toMatch(/^[A-Z0-9][^!.\u2013\u2014]*\.$/);
    for (const s of p.steps) expect(s.reason).not.toMatch(/undefined|NaN|null/);
  };
  it("works from nothing and fits the time", () => {
    for (const m of [10, 20, 30] as const) {
      const p = planSession({ now: NOW, settings: { sessionMinutes: m } });
      expect(p.date).toBe("2026-12-27");
      expect(kinds(p)).toEqual(["sight", "ladder", "mixed", "structure"]);
      expect(p.steps[0]).toMatchObject({ drill: "loose" });
      expect(p.steps[1]).toMatchObject({ motif: "hanging", rung: 0 });
      expect((p.steps[2] as { skills: SkillKey[] }).skills.length).toBeGreaterThanOrEqual(2);
      expect(Math.abs(estimateMinutes(p.steps, m) - m)).toBeLessThanOrEqual(1.5);
      plain(p);
    }
  });
  it("says why, from the data", () => {
    const attempts = [...run("fork", 0, "1111"), ...run("fork", 1, "111"), ...run("fork", 1, "1101010110", { mode: "mixed" })];
    const p = planSession({ now: NOW, settings: { sessionMinutes: 20 }, attempts, motifs: ["fork"] });
    expect(p.steps[1].reason).toBe("You find forks when told, but miss 4 in 10 when nobody says they are there.");
  });
  it("brings due ideas back, one key per motif", () => {
    const cards = (["motif:fork:1", "motif:fork:0", "motif:pin:0"] as SkillKey[]).map((k, i) => ({ ...newCard(k, NOW), due: NOW - (4 - i) * DAY }));
    const p = planSession({ now: NOW, settings: { sessionMinutes: 20 }, attempts: run("fork", 0, "10"), cards });
    const mixed = p.steps[2] as { skills: SkillKey[]; reason: string };
    expect(mixed.skills.slice(0, 2)).toEqual(["motif:fork:1", "motif:pin:0"]);
    expect(mixed.reason).toMatch(/^2 ideas are due/);
  });
  it("steps back a rung after repeated failures", () => {
    const attempts = [...run("fork", 0, "1111"), ...run("fork", 1, "1111"), ...run("fork", 2, "0000")];
    const rung = (a: Attempt[]) => (planSession({ now: NOW, settings: { sessionMinutes: 20 }, attempts: a, motifs: ["fork"] }).steps[1] as { rung: Rung }).rung;
    expect(rung(attempts)).toBe(1);
    // A good run on the easier rung reopens the harder one.
    expect(rung([...attempts, ...run("fork", 1, "1111")])).toBe(2);
  });
  it("opens a new idea only when the others are moving", () => {
    const go = (attempts: Attempt[]) => (planSession({ now: NOW, settings: { sessionMinutes: 20 }, attempts }).steps[1] as { motif: MotifId }).motif;
    expect(go(run("hanging", 0, "10"))).toBe("hanging");
    expect(go(run("hanging", 0, "1111"))).toBe("fork");
  });
  it("lets the user's own games lead, and replays a turning point once", () => {
    const fenBefore = "4k3/8/8/8/8/8/4P3/4K3 w - - 0 14";
    const moment = (lens: "king" | "lines") => ({ ply: 27, kind: "allowed" as const, motif: "pin" as const, lens, swing: 30, text: "" });
    const game = {
      id: "g", createdAt: NOW - DAY, source: "played", pgn: "", white: "", black: "", userColor: "w", result: "0-1",
      review: { accuracy: { w: 80, b: 80 }, moments: [moment("king"), moment("king")], moves: [{ ply: 27, fenBefore }] },
    } as unknown as GameRecord;
    const input = { now: NOW, settings: { sessionMinutes: 20 as const }, attempts: [at("structure:iqp", true, { mode: "structure", at: NOW - DAY })] };
    const p = planSession({ ...input, games: [game] });
    expect(p.steps[0]).toMatchObject({ drill: "escape" });
    expect(p.steps[1]).toMatchObject({ motif: "pin" });
    expect(p.steps[3]).toMatchObject({ kind: "playout", fen: fenBefore, side: "w", motif: "pin", reason: "Your game turned here on move 14, so play it again from that point." });
    plain(p);
    const replay = { ...game, id: "r", source: "playout", startFen: fenBefore, createdAt: NOW, review: undefined } as GameRecord;
    expect(kinds(planSession({ ...input, games: [game, replay] }))[3]).toBe("structure");
  });
  it("only offers what has content", () => {
    const p = planSession({ now: NOW, settings: { sessionMinutes: 10 }, motifs: ["skewer"], structures: [] });
    expect(kinds(p)).toEqual(["sight", "ladder", "mixed"]);
    expect(p.steps[1]).toMatchObject({ motif: "skewer" });
  });
  it("stays sensible over a simulated month", () => {
    const attempts: Attempt[] = [];
    let cards: SkillCard[] = [];
    let seed = 1;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const drills = new Set<string>();
    const motifs = new Set<string>();
    for (let d = 0; d < 30; d++) {
      const now = NOW + d * DAY;
      const p = planSession({ now, settings: { sessionMinutes: 20 }, attempts, cards });
      plain(p);
      expect(Math.abs(estimateMinutes(p.steps, 20, attempts) - 20)).toBeLessThanOrEqual(3);
      let t = now;
      const log = (skill: SkillKey, mode: Attempt["mode"]) => {
        const correct = rnd() < 0.8;
        const a: Attempt = { at: (t += 30000), skill, itemId: `${t}`, mode, correct, score: correct ? 1 : 0.4, ms: 15000, assisted: false };
        attempts.push(a);
        const card = cards.find((c) => c.key === skill) ?? newCard(skill, t);
        cards = [...cards.filter((c) => c.key !== skill), applyAttempt(card, a, t)];
      };
      for (const s of p.steps) {
        if (s.kind === "sight") { drills.add(s.drill); for (let i = 0; i < s.count; i++) log(`sight:${s.drill}`, "sight"); }
        if (s.kind === "ladder") { motifs.add(s.motif); for (let i = 0; i < s.count; i++) log(`motif:${s.motif}:${s.rung}`, "ladder"); }
        if (s.kind === "mixed") for (let i = 0; i < s.count; i++) log(s.skills[i % s.skills.length], "mixed");
        if (s.kind === "structure") log(`structure:${s.structure}`, "structure");
      }
    }
    expect(drills.size).toBe(8);
    expect(motifs.size).toBeGreaterThanOrEqual(5);
  });
});
