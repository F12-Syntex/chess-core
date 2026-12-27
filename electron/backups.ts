/** One backup file a day, the last seven kept. Plain Node, so it is tested in a temporary folder. */
import fs from "node:fs/promises";
import path from "node:path";

const KEEP = 7;
const MAX_BYTES = 256 * 1024 * 1024;
const NAME = /^chess-core-\d{4}-\d{2}-\d{2}\.json$/;

/** How much is in a backup, or null when it is not one. */
function weigh(json: string): number | null {
  try {
    const v = JSON.parse(json) as Record<string, unknown> | null;
    if (v?.format !== "chess-core" || !Array.isArray(v.attempts) || !Array.isArray(v.games)) return null;
    return v.attempts.length + v.games.length;
  } catch {
    return null;
  }
}

function dayName(at: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `chess-core-${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}.json`;
}

/**
 * Returns true when today's file is up to date. Empty data is never saved, and today's file is
 * only replaced by one that holds at least as much, so a reset cannot wipe the day's backup.
 */
export async function writeBackup(dir: string, json: unknown, now = new Date()): Promise<boolean> {
  if (typeof json !== "string" || json.length > MAX_BYTES) return false;
  const size = weigh(json);
  if (!size) return false;

  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, dayName(now));
  const today = await fs.readFile(file, "utf8").catch(() => null);
  if (today !== null && (weigh(today) ?? 0) > size) return false;

  const temp = `${file}.tmp`;
  await fs.writeFile(temp, json, "utf8");
  await fs.rename(temp, file);

  const old = (await fs.readdir(dir)).filter((f) => NAME.test(f)).sort().slice(0, -KEEP);
  await Promise.all(old.map((f) => fs.rm(path.join(dir, f), { force: true })));
  return true;
}
