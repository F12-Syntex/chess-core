import { describe, expect, it } from "vitest";
import { applyAttempt, newCard } from "@/core/learn";
import type { Attempt } from "@/core/types";
import { cleanSettings, DEFAULT_SETTINGS, parseBackup } from "./backup";

const attempt: Attempt = {
  id: 1, at: 1000, skill: "motif:fork:2", itemId: "x", mode: "ladder",
  correct: true, score: 1, ms: 4000, assisted: false,
};
const good = () => ({
  format: "chess-core",
  version: 1,
  exportedAt: 5,
  settings: DEFAULT_SETTINGS,
  attempts: [attempt],
  cards: [applyAttempt(newCard("motif:fork:2", 1000), attempt, 1000)],
  games: [{ id: "g", createdAt: 1, source: "played", pgn: "1. e4 *", white: "a", black: "b", userColor: "w", result: "*" }],
  sessions: [{ date: "2026-12-27", plan: { date: "2026-12-27", minutes: 20, steps: [{ kind: "sight" }] }, done: [0], startedAt: 1 }],
});

describe("cleanSettings", () => {
  it("fills gaps, drops junk and clamps numbers", () => {
    expect(cleanSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(cleanSettings({ theme: "pink", rating: 99999, sound: "yes", sessionMinutes: 30, extra: 1 })).toEqual({
      ...DEFAULT_SETTINGS,
      rating: 3200,
      sessionMinutes: 30,
    });
  });
});

describe("parseBackup", () => {
  it("accepts what the app writes, real memory cards included", () => {
    const data = good();
    expect(parseBackup(JSON.stringify(data))).toEqual(JSON.parse(JSON.stringify(data)));
  });

  it.each([
    ["not json", "{", "not a Chess Core backup"],
    ["another file", "[]", "not a Chess Core backup"],
    ["a newer version", JSON.stringify({ ...good(), version: 2 }), "newer version"],
    ["missing rows", JSON.stringify({ ...good(), games: undefined }), "games in this backup"],
    ["a broken answer", JSON.stringify({ ...good(), attempts: [{ ...attempt, at: "now" }] }), "answers in this backup"],
    ["a broken card", JSON.stringify({ ...good(), cards: [{ key: "motif:fork:9", due: 1, seen: [], fsrs: {} }] }), "skills in this backup"],
  ])("refuses %s", (_name, json, message) => {
    expect(() => parseBackup(json)).toThrow(message);
  });
});
