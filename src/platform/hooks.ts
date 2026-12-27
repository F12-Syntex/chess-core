"use client";

/**
 * Live data for screens. Lists are `undefined` until the first read finishes and while
 * pages are prerendered, so a screen can tell "still loading" from "nothing yet".
 */
import { useLiveQuery } from "dexie-react-hooks";
import type { Attempt, GameRecord, Settings, SkillCard, SkillKey } from "@/core/types";
import type { SessionRecord } from "./backup";
import {
  DEFAULT_SETTINGS,
  getGame,
  getSession,
  getSettings,
  hasStorage,
  listAttempts,
  listAttemptsFor,
  listCards,
  listGames,
  listSessions,
  saveSettings,
} from "./db";

function useStored<T>(read: () => Promise<T>, deps: unknown[] = []): T | undefined {
  return useLiveQuery(() => (hasStorage() ? read() : undefined), deps);
}

export interface SettingsHandle {
  settings: Settings;
  /** False until stored settings are read. `settings` holds the defaults before that. */
  ready: boolean;
  save: (patch: Partial<Settings>) => Promise<Settings>;
}

export function useSettings(): SettingsHandle {
  const stored = useStored(getSettings);
  return { settings: stored ?? DEFAULT_SETTINGS, ready: stored !== undefined, save: saveSettings };
}

/** Oldest first. Give a skill to get only its answers. */
export function useAttempts(skill?: SkillKey): Attempt[] | undefined {
  return useStored(() => (skill ? listAttemptsFor(skill) : listAttempts()), [skill]);
}

/** Soonest due first. */
export function useCards(): SkillCard[] | undefined {
  return useStored(listCards);
}

/** Newest first. */
export function useGames(): GameRecord[] | undefined {
  return useStored(listGames);
}

/** `undefined` while loading, `null` when there is no such game. */
export function useGame(id: string | null): GameRecord | null | undefined {
  return useStored(async () => (id ? ((await getGame(id)) ?? null) : null), [id]);
}

/** Newest first. */
export function useSessions(): SessionRecord[] | undefined {
  return useStored(listSessions);
}

/** `undefined` while loading, `null` when that day has no session. */
export function useSession(date: string): SessionRecord | null | undefined {
  return useStored(async () => (await getSession(date)) ?? null, [date]);
}
