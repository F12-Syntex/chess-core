/** Everything the app remembers, in IndexedDB. Call these from effects and handlers, never while rendering. */
import Dexie, { type Table } from "dexie";
import { applyAttempt, newCard } from "@/core/learn";
import type { Mined } from "@/core/mine/generate";
import type { Attempt, GameRecord, SessionPlan, Settings, SkillCard, SkillKey } from "@/core/types";
import {
  cleanSettings,
  DEFAULT_SETTINGS,
  parseBackup,
  type Backup,
  type SessionRecord,
} from "./backup";
import { gameKey } from "./pgn";

export { DEFAULT_SETTINGS, type SessionRecord } from "./backup";

interface KeyValue {
  key: string;
  value: unknown;
}

/**
 * What the mine made out of one game, or nothing if there was nothing in it. It can always be made again,
 * so it is not part of a backup.
 */
interface MinedRow extends Mined {
  game: string;
  rules: number;
}
/** Goes up when the mine gets better. Every game is then mined again. */
const MINE_RULES = 1;

class ChessCoreDb extends Dexie {
  attempts!: Table<Attempt, number>;
  cards!: Table<SkillCard, SkillKey>;
  games!: Table<GameRecord, string>;
  sessions!: Table<SessionRecord, string>;
  kv!: Table<KeyValue, string>;
  mined!: Table<MinedRow, string>;

  constructor() {
    super("chess-core");
    this.version(1).stores({
      attempts: "++id, at, skill, [skill+at]",
      cards: "key, due",
      games: "id, createdAt, source",
      sessions: "date",
      kv: "key",
    });
    this.version(2).stores({ mined: "game" });
  }
}

let instance: ChessCoreDb | null = null;

/** False while pages are prerendered. */
export const hasStorage = () => typeof indexedDB !== "undefined";

export function getDb(): ChessCoreDb {
  if (!hasStorage()) throw new Error("Storage is not available here.");
  return (instance ??= new ChessCoreDb());
}

/* ------------------------------ attempts ------------------------------ */

/** Saves one answer and moves the memory card for its skill. Returns the updated card. */
export function recordAttempt(attempt: Omit<Attempt, "id">): Promise<SkillCard> {
  const db = getDb();
  return db.transaction("rw", db.attempts, db.cards, async () => {
    await db.attempts.add({ ...attempt });
    const card = (await db.cards.get(attempt.skill)) ?? newCard(attempt.skill, attempt.at);
    const next = applyAttempt(card, attempt, attempt.at);
    await db.cards.put(next);
    return next;
  });
}

/** Oldest first. */
export function listAttempts(since = 0): Promise<Attempt[]> {
  return getDb().attempts.where("at").aboveOrEqual(since).sortBy("at");
}

export function listAttemptsFor(skill: SkillKey): Promise<Attempt[]> {
  return getDb().attempts.where("[skill+at]").between([skill, Dexie.minKey], [skill, Dexie.maxKey]).toArray();
}

export function listCards(): Promise<SkillCard[]> {
  return getDb().cards.orderBy("due").toArray();
}

export function getCard(key: SkillKey): Promise<SkillCard | undefined> {
  return getDb().cards.get(key);
}

/* ------------------------------ settings ------------------------------ */

let cached: Settings | null = null;

/** Last known settings without waiting. Defaults until the first read finishes. */
export function peekSettings(): Settings {
  if (!cached && hasStorage()) void getSettings().catch(() => {});
  return cached ?? DEFAULT_SETTINGS;
}

export async function getSettings(): Promise<Settings> {
  const row = await getDb().kv.get("settings");
  return (cached = cleanSettings(row?.value));
}

/** Merges the change into what is stored. */
export function saveSettings(patch: Partial<Settings>): Promise<Settings> {
  const db = getDb();
  return db.transaction("rw", db.kv, async () => {
    const row = await db.kv.get("settings");
    const next = cleanSettings({ ...cleanSettings(row?.value), ...patch });
    await db.kv.put({ key: "settings", value: next });
    return (cached = next);
  });
}

/* -------------------------------- notes ------------------------------- */

/** Small facts the app keeps for itself, such as how far a sync got. */
export async function readNote<T>(key: string): Promise<T | undefined> {
  return (await getDb().kv.get(`note:${key}`))?.value as T | undefined;
}

export async function writeNote(key: string, value: unknown): Promise<void> {
  await getDb().kv.put({ key: `note:${key}`, value });
}

/* -------------------------------- games ------------------------------- */

export async function saveGame(game: GameRecord): Promise<void> {
  await getDb().games.put(game);
}

/** For imports. Games already here, by id or by what was played, are left alone. Returns how many were new. */
export function addGames(games: GameRecord[]): Promise<number> {
  const db = getDb();
  return db.transaction("rw", db.games, async () => {
    const known = await db.games.bulkGet(games.map((g) => g.id));
    const near = await db.games.where("createdAt").anyOf(games.map((g) => g.createdAt)).toArray();
    const here = new Set(near.map(gameKey));
    const fresh = new Map(games.filter((g, i) => !known[i] && !here.has(gameKey(g))).map((g) => [gameKey(g), g]));
    await db.games.bulkAdd([...fresh.values()]);
    return fresh.size;
  });
}

/** Adds to a game that is still here. Does nothing when it was deleted in the meantime. */
export async function updateGame(id: string, change: Partial<Omit<GameRecord, "id">>): Promise<void> {
  await getDb().games.update(id, change);
}

/** Newest first. */
export function listGames(): Promise<GameRecord[]> {
  return getDb().games.orderBy("createdAt").reverse().toArray();
}

export function getGame(id: string): Promise<GameRecord | undefined> {
  return getDb().games.get(id);
}

export async function deleteGame(id: string): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.games, db.mined, () => Promise.all([db.games.delete(id), db.mined.delete(id)]));
}

/* -------------------------------- mine -------------------------------- */

/** Reviewed games the mine has not been through yet, the newest first. */
export async function listUnmined(): Promise<string[]> {
  const db = getDb();
  const done = new Set((await db.mined.toArray()).filter((r) => r.rules === MINE_RULES).map((r) => r.game));
  const games = await db.games.orderBy("createdAt").reverse().filter((g) => !!g.review && !done.has(g.id)).toArray();
  return games.map((g) => g.id);
}

/** Does nothing when the game was deleted in the meantime. */
export function saveMined(game: string, items: Mined): Promise<void> {
  const db = getDb();
  return db.transaction("rw", db.games, db.mined, async () => {
    if (await db.games.get(game)) await db.mined.put({ game, rules: MINE_RULES, ...items });
  });
}

export async function listMined(): Promise<Mined> {
  if (!hasStorage()) return { exercises: [], foils: [], quiet: [] };
  const rows = await getDb().mined.toArray();
  return {
    exercises: rows.flatMap((r) => r.exercises),
    foils: rows.flatMap((r) => r.foils),
    quiet: rows.flatMap((r) => r.quiet),
  };
}

/* ------------------------------ sessions ------------------------------ */

/** Starts the session for `plan.date`, or returns the one already begun that day. */
export function startSession(plan: SessionPlan, now = Date.now()): Promise<SessionRecord> {
  const db = getDb();
  return db.transaction("rw", db.sessions, async () => {
    const existing = await db.sessions.get(plan.date);
    if (existing) return existing;
    const record: SessionRecord = { date: plan.date, plan, done: [], startedAt: now };
    await db.sessions.add(record);
    return record;
  });
}

/** Marks one step finished. The session closes itself after the last one. */
export function completeStep(
  date: string,
  step: number,
  now = Date.now(),
): Promise<SessionRecord | undefined> {
  const db = getDb();
  return db.transaction("rw", db.sessions, async () => {
    const session = await db.sessions.get(date);
    if (!session) return undefined;
    if (step in session.plan.steps && !session.done.includes(step)) {
      session.done = [...session.done, step].sort((a, b) => a - b);
      if (session.done.length === session.plan.steps.length) session.finishedAt ??= now;
      await db.sessions.put(session);
    }
    return session;
  });
}

export function getSession(date: string): Promise<SessionRecord | undefined> {
  return getDb().sessions.get(date);
}

/** Newest first. */
export function listSessions(): Promise<SessionRecord[]> {
  return getDb().sessions.reverse().toArray();
}

/* ------------------------------- backup ------------------------------- */

export async function exportAll(): Promise<string> {
  const db = getDb();
  const backup = await db.transaction("r", db.tables, async (): Promise<Backup> => {
    const [settings, attempts, cards, games, sessions] = await Promise.all([
      db.kv.get("settings"),
      db.attempts.toArray(),
      db.cards.toArray(),
      db.games.toArray(),
      db.sessions.toArray(),
    ]);
    return {
      format: "chess-core",
      version: 1,
      exportedAt: Date.now(),
      settings: cleanSettings(settings?.value),
      attempts,
      cards,
      games,
      sessions,
    };
  });
  return JSON.stringify(backup);
}

/** Replaces everything with the backup. Throws a readable message and changes nothing if it is not valid. */
export async function importAll(json: string): Promise<void> {
  const backup = parseBackup(json);
  const db = getDb();
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
    await Promise.all([
      db.kv.put({ key: "settings", value: backup.settings }),
      db.attempts.bulkAdd(backup.attempts),
      db.cards.bulkAdd(backup.cards),
      db.games.bulkAdd(backup.games),
      db.sessions.bulkAdd(backup.sessions),
    ]);
  });
  cached = backup.settings;
}

/** Forgets everything, settings included. */
export async function resetAll(): Promise<void> {
  const db = getDb();
  await db.transaction("rw", db.tables, async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });
  cached = DEFAULT_SETTINGS;
}
