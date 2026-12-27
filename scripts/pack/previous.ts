/** The pack that is in use now. Learners' history refers to its ids, so its items go first in a rebuild. */
import fs from "node:fs";
import type { MotifId, MotifPack } from "../../src/core/types";
import type { PackIndex } from "../../src/core/pack";
import { MOTIFS } from "../../src/core/motifs/content";
import { PREV, readJson } from "./env";

const read = <T>(name: string): T | null => (fs.existsSync(`${PREV}/${name}`) ? readJson<T>(`${PREV}/${name}`) : null);

export const previousPack = (id: MotifId): MotifPack | null => read<MotifPack>(`motif-${id}.json`);
export const previousIndex = (): PackIndex | null => read<PackIndex>("index.json");

/** Ids of all exercises and anchors in use, with their motif. */
export function previousIds(): Map<string, MotifId> {
  const out = new Map<string, MotifId>();
  for (const { id } of MOTIFS) {
    const p = previousPack(id);
    for (const e of p ? [...p.anchors, ...p.exercises] : []) out.set(e.id, id);
  }
  return out;
}
