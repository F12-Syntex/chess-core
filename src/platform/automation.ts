"use client";

/** Work the app does on its own. Mount these once, in the shell. */
import { useEffect } from "react";
import { getDb, hasStorage, exportAll } from "./db";
import { getDesktop } from "./desktop";

const FIRST_BACKUP = 30_000;
const BACKUP_EVERY = 60 * 60_000;

/**
 * Changes when there is something new to save. Cheap to read, so the hourly check costs nothing
 * on a quiet day. The date is part of it: a new day gets its own file.
 */
async function backupMark(now: Date): Promise<string | null> {
  const db = getDb();
  const [attempts, games, last] = await Promise.all([
    db.attempts.count(),
    db.games.count(),
    db.attempts.toCollection().last(),
  ]);
  return attempts + games === 0 ? null : `${now.toDateString()} ${attempts} ${games} ${last?.id ?? 0}`;
}

/** Keeps today's backup file current. Does nothing in a browser. */
export function useAutoBackup(): void {
  useEffect(() => {
    const desktop = getDesktop();
    if (!desktop.isDesktop || !hasStorage()) return;
    let saved: string | null = null;
    let busy = false;
    const run = async () => {
      if (busy) return;
      busy = true;
      try {
        const mark = await backupMark(new Date());
        if (mark && mark !== saved && (await desktop.autoBackup(await exportAll()))) saved = mark;
      } catch (error) {
        console.warn("Backup skipped", error);
      } finally {
        busy = false;
      }
    };
    const first = setTimeout(run, FIRST_BACKUP);
    const repeat = setInterval(run, BACKUP_EVERY);
    return () => {
      clearTimeout(first);
      clearInterval(repeat);
    };
  }, []);
}
