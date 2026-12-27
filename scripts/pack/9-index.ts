/** Step 9. Counts, sources and licences. */
import fs from "node:fs";
import type { MotifId, MotifPack, QuietPosition, Structure, StructureId } from "../../src/core/types";
import type { PackIndex, SightPosition } from "../../src/core/pack";
import { ladderOf } from "../../src/core/mine/rules";
import { MOTIFS } from "../../src/core/motifs/content";
import { OUT, data, readJson, writeJson } from "./env";
import { previousIndex } from "./previous";

// Without a full build there are no new cuts, so the ones in use stay.
const before = previousIndex();
const cuts = fs.existsSync(data("cuts.json")) ? readJson<Record<string, number[]>>(data("cuts.json")) : null;
const motifs = {} as PackIndex["motifs"];
for (const { id } of MOTIFS) {
  const p = readJson<MotifPack>(`${OUT}/motif-${id}.json`);
  motifs[id as MotifId] = {
    file: `motif-${id}.json`,
    exercises: p.exercises.length,
    rungs: [0, 1, 2, 3, 4].map((r) => p.exercises.filter((e) => e.rung === r).length),
    foils: p.foils.length,
    cuts: cuts?.[id] ?? before?.motifs[id as MotifId]?.cuts ?? ladderOf(p).cuts,
  };
}
const structures = {} as PackIndex["structures"];
for (const s of readJson<Structure[]>(`${OUT}/structures.json`))
  structures[s.id as StructureId] = { games: s.games.length, questions: s.questions.length, playouts: s.playouts.length };

const index: PackIndex = {
  version: 1,
  motifs,
  structures,
  sight: readJson<SightPosition[]>(`${OUT}/sight.json`).length,
  quiet: readJson<QuietPosition[]>(`${OUT}/quiet.json`).length,
  sources: [
    {
      name: "Lichess puzzle database",
      url: "https://database.lichess.org/#puzzles",
      licence: "CC0 1.0",
      licenceUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
      usedFor: "Motif exercises and foils",
      attribution: "Puzzles from the Lichess open database. Exercise ids are Lichess puzzle ids.",
    },
    {
      name: "Lichess broadcast games, July to November 2026",
      url: "https://database.lichess.org/#broadcasts",
      licence: "CC BY-SA 4.0",
      licenceUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
      usedFor: "Structure games, questions and playouts, sight positions, quiet positions, some foils",
      attribution:
        "Games from Lichess broadcasts, licensed under CC BY-SA 4.0. Positions were selected and annotated for Chess Core. The parts of this pack built from them stay under CC BY-SA 4.0.",
    },
  ],
};
writeJson(`${OUT}/index.json`, index);
console.log("index written");
