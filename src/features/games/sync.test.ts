import { describe, expect, it } from "vitest";
import { gameKey } from "@/platform/pgn";
import type { GameRecord } from "@/core/types";
import { syncSite, type SyncCursor, type SyncDeps } from "./sync";

const pgn = (n: number, day = 1, white = "Tester_One") =>
  `[Event "Rated blitz"]\n[White "${white}"]\n[Black "Tester_Two"]\n[Result "1-0"]\n[Round "${n}"]\n[UTCDate "2026.03.${String(day).padStart(2, "0")}"]\n[UTCTime "10:00:${String(n % 60).padStart(2, "0")}"]\n\n1. e4 e5 2. Nf3 1-0\n`;
const at = (n: number, day = 1) => Date.UTC(2026, 2, day, 10, 0, n);

function setup(answers: string[], cursor?: SyncCursor) {
  const asked: (number | undefined)[] = [];
  const saved: GameRecord[] = [];
  const box = { cursor };
  const deps: SyncDeps = {
    fetch: async ({ since }) => { asked.push(since); return answers.shift() ?? ""; },
    add: async (games) => { saved.push(...games); return games.length; },
    read: async () => box.cursor,
    write: async (c) => { box.cursor = c; },
  };
  return { deps, asked, saved, box };
}

describe("game sync", () => {
  it("takes the latest games once the first time and remembers where it was", async () => {
    const { deps, asked, saved, box } = setup([[pgn(2), pgn(1)].join("\n\n"), pgn(9)]);
    expect(await syncSite("lichess", "tester_one", deps)).toBe(2);
    expect(asked).toEqual([undefined]);
    expect(saved.every((g) => g.userColor === "w")).toBe(true);
    expect(box.cursor?.at).toBe(at(2));
  });

  it("asks again from the last game until nothing new comes", async () => {
    const { deps, asked, saved } = setup([pgn(1), pgn(2), pgn(2)], { at: 5, ids: [] });
    expect(await syncSite("lichess", "Tester_One", deps)).toBe(2);
    expect(asked).toEqual([5, at(1), at(2)]);
    expect(saved).toHaveLength(2);
  });

  it("does not bring back the last game after it was deleted", async () => {
    const { deps, saved, box } = setup([pgn(1), pgn(1)]);
    await syncSite("chesscom", "Tester_One", deps);
    await syncSite("chesscom", "Tester_One", deps);
    expect(box.cursor?.ids).toHaveLength(1);
    expect(saved).toHaveLength(1);
  });

  it("leaves out games the name did not play, and an answer with no games", async () => {
    const { deps, saved, box } = setup([pgn(1, 1, "Somebody")]);
    expect(await syncSite("lichess", "Nobody_Here", deps)).toBe(0);
    expect(await syncSite("lichess", "Nobody_Here", deps)).toBe(0);
    expect(saved).toHaveLength(0);
    expect(box.cursor).toBeUndefined();
  });

  it("adds nothing once it is stopped", async () => {
    const { deps, saved } = setup([pgn(1)]);
    const stop = new AbortController();
    const fetch = deps.fetch;
    deps.fetch = async (r) => { const text = await fetch(r); stop.abort(); return text; };
    await expect(syncSite("lichess", "Tester_One", deps, stop.signal)).rejects.toThrow();
    expect(saved).toHaveLength(0);
  });

  it("knows the same game from two sources", async () => {
    const { deps, saved } = setup([pgn(1), pgn(1).replace("Rated blitz", "Blitz game"), pgn(3)], { at: 1, ids: [] });
    await syncSite("lichess", "Tester_One", deps);
    expect(gameKey(saved[0])).toBe(gameKey(saved[1]));
    expect(gameKey(saved[0])).not.toBe(gameKey({ ...saved[0], createdAt: 7 }));
  });
});
