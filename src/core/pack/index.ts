/** Loads the bundled position pack from /pack. Everything is local, and each file is read once. */
import type { MotifId, MotifPack, Phase, QuietPosition, Structure, StructureId, Uci } from "../types";

/** A real position for perception drills. */
export interface SightPosition {
  id: string;
  fen: string;
  phase: Phase;
  structure?: StructureId;
  /** The move that led here. Used by the "what changed" drill. */
  setup: { fenBefore: string; uci: Uci; san: string };
}

export interface PackSource {
  name: string;
  url: string;
  licence: string;
  licenceUrl: string;
  usedFor: string;
  attribution: string;
}

export interface PackIndex {
  version: number;
  /** `cuts` are the distances where rungs 1 to 4 begin. */
  motifs: Record<MotifId, { file: string; exercises: number; rungs: number[]; foils: number; cuts?: number[] }>;
  structures: Record<StructureId, { games: number; questions: number; playouts: number }>;
  sight: number;
  quiet: number;
  sources: PackSource[];
}

const cache = new Map<string, Promise<unknown>>();

function load<T>(name: string): Promise<T> {
  const hit = cache.get(name);
  if (hit) return hit as Promise<T>;
  const job = fetch(`/pack/${name}.json`).then((res) => {
    if (!res.ok) throw new Error(`Could not read the position pack (${name}, ${res.status})`);
    return res.json() as Promise<T>;
  });
  cache.set(name, job);
  // A failed read must not stick.
  job.catch(() => cache.delete(name));
  return job;
}

export const loadPackIndex = (): Promise<PackIndex> => load<PackIndex>("index");
export const loadMotifPack = (id: MotifId): Promise<MotifPack> => load<MotifPack>(`motif-${id}`);
export const loadStructures = (): Promise<Structure[]> => load<Structure[]>("structures");
export const loadSightPositions = (): Promise<SightPosition[]> => load<SightPosition[]>("sight");
export const loadQuiet = (): Promise<QuietPosition[]> => load<QuietPosition[]>("quiet");

/** For tests. */
export const clearPackCache = (): void => cache.clear();
