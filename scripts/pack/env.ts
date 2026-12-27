/**
 * Shared paths and small helpers for the offline pack build.
 * Set PACK_DATA to the folder that holds puzzles.csv.zst and bc_*.pgn.zst.
 */
import fs from "node:fs";
import path from "node:path";
import { StringDecoder } from "node:string_decoder";
import zlib from "node:zlib";

export const DATA = process.env.PACK_DATA ?? path.resolve(".pack-cache");
/** Where the new pack is written. The full build points this at a staging folder. */
export const OUT = path.resolve(process.env.PACK_OUT ?? "public/pack");
/** The pack that learners have now. Items that still pass keep their place and their id. */
export const PREV = path.resolve("public/pack");
export const data = (name: string) => path.join(DATA, name);

/**
 * Lichess dumps are written by pzstd: a 12 byte skippable frame that holds the size
 * of the next frame, then that frame. Node stops at the skippable frame, so walk them here.
 */
export async function* zstdLines(file: string): AsyncGenerator<string> {
  const fd = fs.openSync(file, "r");
  const decoder = new StringDecoder("utf8");
  const head = Buffer.alloc(12);
  let pos = 0;
  let rest = "";
  try {
    while (fs.readSync(fd, head, 0, 12, pos) === 12) {
      if (head.readUInt32LE(0) !== 0x184d2a50 || head.readUInt32LE(4) !== 4) throw new Error(`Unexpected frame in ${file}`);
      const size = head.readUInt32LE(8);
      const frame = Buffer.alloc(size);
      fs.readSync(fd, frame, 0, size, pos + 12);
      pos += 12 + size;
      const lines = (rest + decoder.write(zlib.zstdDecompressSync(frame))).split("\n");
      rest = lines.pop() ?? "";
      yield* lines;
    }
    if (rest) yield rest;
  } finally {
    fs.closeSync(fd);
  }
}

export const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // Write then rename, so a screen that is being built never reads half a file.
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(value));
  fs.renameSync(`${file}.tmp`, file);
}

export function readJsonl<T>(file: string): T[] {
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as T);
}

/** Small deterministic random generator, so a rebuild gives the same pack. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(list: T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
