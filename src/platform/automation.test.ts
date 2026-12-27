/** Updates, daily backups and game downloads. No test here touches the network. */
import { EventEmitter } from "node:events";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { AppUpdater } from "electron-updater";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { writeBackup } from "../../electron/backups";
import { GameFetcher } from "../../electron/games";
import { Updates } from "../../electron/updates";
import type { UpdateState } from "./desktop";
import { importPgn } from "./pgn";

const pgn = (n: number, white = "Tester_One") =>
  `[Event "Rated blitz"]\n[White "${white}"]\n[Black "Tester_Two"]\n[Result "1-0"]\n[Round "${n}"]\n\n1. e4 { [%clk 0:05:00] } 1... e5 2. Nf3 1-0\n`;
const month = (games: object[]) => Response.json({ games });
const game = (end: string, n: number, rules = "chess") => ({
  rules,
  pgn: pgn(n),
  end_time: Date.parse(end) / 1000,
});

function fetcher(answer: (url: string) => Response | Promise<Response>, now = () => 1_000_000) {
  const calls: { url: string; init: RequestInit }[] = [];
  const games = new GameFetcher({
    now,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return answer(url);
    },
  });
  return { games, calls };
}

describe("game downloads", () => {
  it("asks Lichess for the latest games, then only for newer ones", async () => {
    const { games, calls } = fetcher(() => new Response(`${pgn(1)}\n\n${pgn(2)}`));
    const text = await games.fetchGames({ site: "lichess", user: "Tester_One" });
    expect(importPgn(text).games).toHaveLength(2);
    await games.fetchGames({ site: "lichess", user: "Tester_One", since: 1700000000123.7 });

    const [first, second] = calls.map((c) => new URL(c.url));
    expect(first.origin + first.pathname).toBe("https://lichess.org/api/games/user/Tester_One");
    expect(Object.fromEntries(first.searchParams)).toMatchObject({ max: "50", sort: "dateDesc", clocks: "true" });
    expect(first.searchParams.has("since")).toBe(false);
    expect(Object.fromEntries(second.searchParams)).toMatchObject({ max: "200", sort: "dateAsc", since: "1700000000123" });
    expect(calls[0].init).toMatchObject({
      credentials: "omit",
      redirect: "error",
      headers: { Accept: "application/x-chess-pgn" },
    });
  });

  it("walks Chess.com months, keeps standard chess after the date, oldest first", async () => {
    const { games, calls } = fetcher((url) => {
      if (url.endsWith("/archives")) {
        const base = "https://api.chess.com/pub/player/x/games";
        return Response.json({ archives: [`${base}/2026/09`, `${base}/2026/11`, `${base}/2026/10`, "https://evil.example/2026/13", 5] });
      }
      if (url.endsWith("2026/10")) return month([game("2026-10-20", 3), game("2026-10-02", 1), game("2026-10-21", 9, "bughouse")]);
      return month([game("2026-11-05", 4)]);
    });
    const text = await games.fetchGames({ site: "chesscom", user: "Tester_One", since: Date.parse("2026-10-10") });
    expect(importPgn(text).games.map((g) => g.headers.Round)).toEqual(["3", "4"]);
    const base = "https://api.chess.com/pub/player/tester_one/games";
    expect(calls.map((c) => c.url)).toEqual([`${base}/archives`, `${base}/2026/10`, `${base}/2026/11`]);
  });

  it("starts from the newest Chess.com month the first time and stops at fifty", async () => {
    const { games, calls } = fetcher((url) =>
      url.endsWith("/archives")
        ? Response.json({ archives: ["a/2026/01", "a/2026/02"] })
        : month(Array.from({ length: 60 }, (_, i) => game(`2026-02-01T00:${String(i).padStart(2, "0")}:00Z`, i))),
    );
    const list = importPgn(await games.fetchGames({ site: "chesscom", user: "ab" })).games;
    expect(list).toHaveLength(50);
    expect(list.at(-1)?.headers.Round).toBe("59");
    expect(calls).toHaveLength(2);
  });

  it("refuses bad names, sites and dates before any request", async () => {
    const { games, calls } = fetcher(() => new Response(""));
    for (const user of ["../../etc", "a", "a b", "name?x=1", "a/b", "x".repeat(40), "", 5, null, "ünï"]) {
      await expect(games.fetchGames({ site: "lichess", user })).rejects.toThrow("not a valid Lichess name");
    }
    await expect(games.fetchGames({ site: "example.com", user: "abc" })).rejects.toThrow("Unknown site");
    await expect(games.fetchGames({ site: "lichess", user: "abc", since: -1 })).rejects.toThrow("date");
    await expect(games.fetchGames(undefined)).rejects.toThrow("Unknown site");
    expect(calls).toHaveLength(0);
  });

  it("goes quiet after a 429, for as long as it was asked and at least a minute", async () => {
    let now = 0;
    let status = 429;
    const { games, calls } = fetcher(
      () => new Response("", { status, headers: status === 429 ? { "retry-after": "90" } : {} }),
      () => now,
    );
    const ask = (site = "lichess") => games.fetchGames({ site, user: "abc" });
    await expect(ask()).rejects.toThrow("Lichess asked for a pause");
    now = 89_000;
    await expect(ask()).rejects.toThrow("asked for a pause");
    expect(calls).toHaveLength(1);
    now = 91_000;
    status = 200;
    await expect(ask()).resolves.toBe("");
    expect(calls).toHaveLength(2);
  });

  it("never has two requests running", async () => {
    let running = 0;
    let most = 0;
    const { games } = fetcher(async () => {
      most = Math.max(most, ++running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return new Response("");
    });
    await Promise.all([1, 2, 3].map(() => games.fetchGames({ site: "lichess", user: "abc" })));
    expect(most).toBe(1);
  });

  it("says what went wrong in one sentence", async () => {
    const say = async (answer: () => Response | Promise<Response>) =>
      fetcher(answer).games.fetchGames({ site: "lichess", user: "abc" }).then(() => "", (e: Error) => e.message);
    expect(await say(() => new Response("", { status: 404 }))).toBe("There is no player called abc on Lichess.");
    expect(await say(() => new Response("", { status: 500 }))).toBe("Lichess is not answering properly right now.");
    expect(await say(() => Promise.reject(new TypeError("offline")))).toBe("Could not reach Lichess.");
    expect(await say(() => new Response("", { headers: { "content-length": "999999999" } }))).toBe("The answer was too large.");
    const endless = new ReadableStream({ pull: (c) => c.enqueue(new Uint8Array(4 * 1024 * 1024)) });
    expect(await say(() => new Response(endless))).toBe("The answer was too large.");
    const { games } = fetcher(() => new Response("<html>"));
    await expect(games.fetchGames({ site: "chesscom", user: "abc" })).rejects.toThrow("not answering properly");
  });
});

describe("daily backups", () => {
  let dir: string;
  beforeEach(async () => {
    dir = path.join(await fs.mkdtemp(path.join(os.tmpdir(), "chess-core-")), "backups");
  });
  afterEach(() => fs.rm(path.dirname(dir), { recursive: true, force: true }));
  const data = (n: number) => JSON.stringify({ format: "chess-core", version: 1, attempts: new Array(n).fill(0), games: [] });

  it("writes one file a day and keeps the last seven, touching nothing else", async () => {
    await fs.mkdir(dir);
    await fs.writeFile(path.join(dir, "mine.json"), "x");
    for (let d = 1; d <= 9; d++) expect(await writeBackup(dir, data(d), new Date(2026, 11, d, 9))).toBe(true);
    expect(await writeBackup(dir, data(12), new Date(2026, 11, 9, 20))).toBe(true);
    const files = (await fs.readdir(dir)).sort();
    expect(files).toHaveLength(8);
    expect(files[0]).toBe("chess-core-2026-12-03.json");
    expect(files).toContain("mine.json");
    expect(await fs.readFile(path.join(dir, "chess-core-2026-12-09.json"), "utf8")).toBe(data(12));
  });

  it("does not let a reset or junk replace the day's backup", async () => {
    const now = new Date(2026, 11, 9);
    await writeBackup(dir, data(20), now);
    for (const bad of [data(0), data(3), "{", JSON.stringify({ format: "other" }), 7, undefined]) {
      expect(await writeBackup(dir, bad, now)).toBe(false);
    }
    expect(await fs.readFile(path.join(dir, "chess-core-2026-12-09.json"), "utf8")).toBe(data(20));
  });
});

describe("updates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function setup(enabled = true) {
    const updater = Object.assign(new EventEmitter(), {
      autoDownload: true,
      autoInstallOnAppQuit: true,
      checkForUpdates: vi.fn(() => Promise.reject(new Error("offline"))),
    });
    const seen: UpdateState[] = [];
    const updates = new Updates(updater as unknown as AppUpdater, enabled, (s) => seen.push(s));
    return { updater, updates, seen };
  }

  it("checks by itself, downloads and waits for the app to close", () => {
    const { updater, updates, seen } = setup();
    expect(updater.checkForUpdates).not.toHaveBeenCalled();
    vi.advanceTimersByTime(20_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    updater.emit("update-available", { version: "1.2.3" });
    updater.emit("download-progress", { percent: 40.2 });
    updater.emit("download-progress", { percent: 40.4 });
    updater.emit("update-downloaded", { version: "1.2.3" });
    expect(seen).toEqual([
      { status: "checking" },
      { status: "downloading", version: "1.2.3", percent: 0 },
      { status: "downloading", version: "1.2.3", percent: 40 },
      { status: "ready", version: "1.2.3" },
    ]);
    updater.emit("error", new Error("late"));
    vi.advanceTimersByTime(24 * 60 * 60_000);
    expect(updates.current.status).toBe("ready");
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(updater.autoInstallOnAppQuit).toBe(true);
  });

  it("tries again after failing offline", () => {
    const { updater, updates } = setup();
    vi.advanceTimersByTime(20_000);
    updater.emit("error", new Error("offline"));
    expect(updates.current.status).toBe("failed");
    vi.advanceTimersByTime(6 * 60 * 60_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("stays off when turned off, even in the middle of a download", () => {
    const { updater, updates } = setup();
    vi.advanceTimersByTime(20_000);
    updater.emit("update-available", { version: "2.0.0" });
    updates.setEnabled(false);
    updater.emit("update-downloaded", { version: "2.0.0" });
    vi.advanceTimersByTime(24 * 60 * 60_000);
    expect(updates.current).toEqual({ status: "off" });
    expect(updater.autoInstallOnAppQuit).toBe(false);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(1);
    updates.setEnabled(true);
    vi.advanceTimersByTime(20_000);
    expect(updater.checkForUpdates).toHaveBeenCalledTimes(2);
  });

  it("does nothing where this copy cannot update itself", () => {
    const updates = new Updates(null, true, () => {});
    updates.setEnabled(true);
    expect(updates.current).toEqual({ status: "unsupported" });
  });
});
