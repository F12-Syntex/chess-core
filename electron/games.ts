/**
 * Downloads a player's public games from Lichess or Chess.com. The network call is passed in,
 * so this file has no Electron imports and is tested without a network.
 */
import type { GameSite } from "../src/platform/desktop";

export const GAME_HOSTS = ["lichess.org", "api.chess.com"];

const SITES: Record<GameSite, { name: string; user: RegExp }> = {
  lichess: { name: "Lichess", user: /^[A-Za-z0-9][A-Za-z0-9_-]{1,29}$/ },
  chesscom: { name: "Chess.com", user: /^[A-Za-z0-9][A-Za-z0-9_-]{1,24}$/ },
};

/** Without a starting point, only the latest games. With one, the oldest new games first. */
const FIRST_FETCH = 50;
const PER_FETCH = 200;
/** Month files to open on Chess.com per call. */
const MAX_MONTHS = 6;
const MAX_BYTES = 32 * 1024 * 1024;
const TIMEOUT = 60_000;
/** Lichess asks for a full minute of quiet after a 429. */
const MIN_PAUSE = 60_000;
const MAX_PAUSE = 60 * 60_000;

export interface GameRequest {
  site: GameSite;
  user: string;
  /** Milliseconds. Only games after this moment. */
  since?: number;
}

export interface GameFetcherDeps {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now?: () => number;
}

/** Throws on anything that is not a site we know and a name that site could have issued. */
export function checkRequest(value: unknown): GameRequest {
  const v = (value ?? {}) as Record<string, unknown>;
  if (v.site !== "lichess" && v.site !== "chesscom") throw new Error("Unknown site.");
  const { name, user } = SITES[v.site];
  if (typeof v.user !== "string" || !user.test(v.user)) {
    throw new Error(`That is not a valid ${name} name.`);
  }
  const { since } = v;
  if (since !== undefined && (typeof since !== "number" || !Number.isFinite(since) || since < 0)) {
    throw new Error("The start date is not valid.");
  }
  return { site: v.site, user: v.user, since: since === undefined ? undefined : Math.floor(since) };
}

async function readLimited(response: Response): Promise<string> {
  if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) {
    throw new Error("The answer was too large.");
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("The answer was too large.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

export class GameFetcher {
  private readonly pausedUntil = new Map<GameSite, number>();
  private last: Promise<unknown> = Promise.resolve();
  private readonly now: () => number;

  constructor(private readonly deps: GameFetcherDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** PGN text, empty when there is nothing new. One request at a time, across both sites. */
  fetchGames(value: unknown): Promise<string> {
    const run = this.last.then(() => {
      const request = checkRequest(value);
      return request.site === "lichess" ? this.lichess(request) : this.chesscom(request);
    });
    this.last = run.catch(() => {});
    return run;
  }

  private async get(site: GameSite, user: string, url: string, accept: string): Promise<string> {
    const { name } = SITES[site];
    if ((this.pausedUntil.get(site) ?? 0) > this.now()) {
      throw new Error(`${name} asked for a pause. New games will come later.`);
    }
    let response: Response;
    try {
      response = await this.deps.fetch(url, {
        headers: { Accept: accept },
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT),
      });
    } catch {
      throw new Error(`Could not reach ${name}.`);
    }
    if (response.ok) {
      try {
        return await readLimited(response);
      } catch (error) {
        if ((error as Error).message === "The answer was too large.") throw error;
        throw new Error(`The connection to ${name} was lost.`);
      }
    }
    await response.body?.cancel().catch(() => {});
    if (response.status === 429) {
      const seconds = Number(response.headers.get("retry-after"));
      const wait = Number.isFinite(seconds) ? seconds * 1000 : 0;
      const pause = Math.min(MAX_PAUSE, Math.max(MIN_PAUSE, wait));
      this.pausedUntil.set(site, this.now() + pause);
      throw new Error(`${name} asked for a pause. New games will come later.`);
    }
    if (response.status === 404 || response.status === 410) {
      throw new Error(`There is no player called ${user} on ${name}.`);
    }
    throw new Error(`${name} is not answering properly right now.`);
  }

  private lichess({ user, since }: GameRequest): Promise<string> {
    const query = new URLSearchParams({
      max: String(since === undefined ? FIRST_FETCH : PER_FETCH),
      sort: since === undefined ? "dateDesc" : "dateAsc",
      perfType: "ultraBullet,bullet,blitz,rapid,classical,correspondence",
      clocks: "true",
      evals: "false",
      opening: "false",
    });
    if (since !== undefined) query.set("since", String(since));
    const url = `https://lichess.org/api/games/user/${encodeURIComponent(user)}?${query}`;
    return this.get("lichess", user, url, "application/x-chess-pgn");
  }

  private async chesscom({ user, since }: GameRequest): Promise<string> {
    const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.toLowerCase())}/games`;
    const parse = async (url: string): Promise<Record<string, unknown>> => {
      const text = await this.get("chesscom", user, url, "application/json");
      try {
        const value: unknown = JSON.parse(text);
        if (value && typeof value === "object") return value as Record<string, unknown>;
      } catch {
        // Reported below.
      }
      throw new Error("Chess.com is not answering properly right now.");
    };

    const { archives } = await parse(`${base}/archives`);
    // Only the month is taken from the answer. The address is always built here.
    const months = (Array.isArray(archives) ? archives : [])
      .map((a) => /\/(\d{4}\/(?:0[1-9]|1[0-2]))$/.exec(String(a))?.[1])
      .filter((m): m is string => m !== undefined)
      .sort();

    const wanted: { at: number; pgn: string }[] = [];
    const collect = async (month: string) => {
      const { games } = await parse(`${base}/${month}`);
      for (const g of Array.isArray(games) ? (games as Record<string, unknown>[]) : []) {
        if (g?.rules !== "chess" || typeof g.pgn !== "string" || typeof g.end_time !== "number") continue;
        const at = g.end_time * 1000;
        if (since === undefined || at > since) wanted.push({ at, pgn: g.pgn.trim() });
      }
    };

    if (since === undefined) {
      for (const month of months.slice(-MAX_MONTHS).reverse()) {
        await collect(month);
        if (wanted.length >= FIRST_FETCH) break;
      }
    } else {
      const d = new Date(since);
      const from = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      for (const month of months.filter((m) => m >= from).slice(0, MAX_MONTHS)) {
        await collect(month);
        if (wanted.length >= PER_FETCH) break;
      }
    }
    wanted.sort((a, b) => a.at - b.at);
    const list = since === undefined ? wanted.slice(-FIRST_FETCH) : wanted.slice(0, PER_FETCH);
    return list.map((g) => g.pgn).join("\n\n");
  }
}
