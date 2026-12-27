/** Two hand picked, very clear puzzles per motif. The first one is the reference for distance. */
import type { MotifId } from "../../src/core/types";

export const ANCHORS: Record<MotifId, [string, string]> = {
  hanging: ["HKSrV", "jNwEc"],
  fork: ["0MwR1", "oHCXV"],
  pin: ["KsUXH", "HXFgL"],
  skewer: ["rHcuS", "qoUnW"],
  discovered: ["93gLW", "1efnj"],
  "double-check": ["D9mnM", "OK4vR"],
  "remove-defender": ["E34bn", "UV1C5"],
  deflection: ["LzIoM", "OIka0"],
  attraction: ["Akup4", "eaokh"],
  trapped: ["mv9rW", "LQbps"],
  "back-rank": ["aXY8U", "TD3Xt"],
  intermezzo: ["wHLem", "8QeUd"],
  xray: ["8d3NW", "UVmsq"],
  promotion: ["tAN3v", "QIsag"],
};
