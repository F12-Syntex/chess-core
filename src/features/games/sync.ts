import type { GameRecord } from "@/core/types";
import type { GameSite } from "@/platform/desktop";
import { readPgn, toRecords } from "./import-games";

/** How far one name on one site has been read. */
export interface SyncCursor {
  /** When the newest game seen so far was started. */
  at: number;
  /** Ids seen lately. A site may send the last game again, and one the learner deleted must stay deleted. */
  ids: string[];
}

export interface SyncDeps {
  fetch: (request: { site: GameSite; user: string; since?: number }) => Promise<string>;
  /** Returns how many were new. */
  add: (games: GameRecord[]) => Promise<number>;
  read: () => Promise<SyncCursor | undefined>;
  write: (cursor: SyncCursor) => Promise<void>;
}

const MAX_ROUNDS = 20;
const REMEMBER = 500;

/** Brings in the games one name has played since last time. Returns how many were new. */
export async function syncSite(site: GameSite, user: string, deps: SyncDeps, signal?: AbortSignal): Promise<number> {
  let cursor = await deps.read();
  let added = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    signal?.throwIfAborted();
    const since = cursor?.at;
    const text = await deps.fetch({ site, user, since });
    signal?.throwIfAborted();
    const seen = new Set(cursor?.ids);
    const fresh = toRecords(readPgn(text).games, user, null).filter((g) => !seen.has(g.id));
    if (!fresh.length) break;
    added += await deps.add(fresh);
    // Games come in the order they ended, and a slow one may have started long ago. Never go back.
    const at = Math.min(Date.now(), Math.max(since ?? 0, ...fresh.map((g) => g.createdAt)));
    cursor = { at, ids: [...(cursor?.ids ?? []), ...fresh.map((g) => g.id)].slice(-REMEMBER) };
    await deps.write(cursor);
    if (since === undefined || at <= since) break;
  }
  return added;
}
