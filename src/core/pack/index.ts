/**
 * Loads the bundled position pack from /pack, and adds what the mine made from the learner's own games.
 * Everything is local, and each file is read once.
 */
import type { Mined } from "../mine/generate";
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

let mined: (() => Promise<Mined>) | null = null;
/** Says where the learner's own positions are kept. Called once by the app. */
export function setMinedSource(read: (() => Promise<Mined>) | null): void {
  mined = read;
}
/** The bundled pack is always enough, so trouble here is never the learner's. */
const readMined = async (): Promise<Mined> => {
  const none = { exercises: [], foils: [], quiet: [] };
  return mined ? mined().catch(() => none) : none;
};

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
/** The pack as it ships, without the learner's own positions. */
export const loadBundledMotif = (id: MotifId): Promise<MotifPack> => load<MotifPack>(`motif-${id}`);
export async function loadMotifPack(id: MotifId): Promise<MotifPack> {
  const [pack, own] = await Promise.all([loadBundledMotif(id), readMined()]);
  const mine = <T extends { motif: MotifId }>(list: T[]) => list.filter((x) => x.motif === id);
  return { ...pack, exercises: [...pack.exercises, ...mine(own.exercises)], foils: [...pack.foils, ...mine(own.foils)] };
}
export const loadStructures = (): Promise<Structure[]> => load<Structure[]>("structures");
export const loadSightPositions = (): Promise<SightPosition[]> => load<SightPosition[]>("sight");
export async function loadQuiet(): Promise<QuietPosition[]> {
  const [quiet, own] = await Promise.all([load<QuietPosition[]>("quiet"), readMined()]);
  return [...quiet, ...own.quiet];
}

/** For tests. */
export const clearPackCache = (): void => cache.clear();
