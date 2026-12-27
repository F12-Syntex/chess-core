"use client";
import { setMinedSource } from "@/core/pack";
import { useAutoBackup } from "@/platform/automation";
import { listMined } from "@/platform/db";
import { useAutoReview } from "./use-auto-review";
import { useGameSync } from "./use-game-sync";

setMinedSource(listMined);

/** Everything the app does on its own. Mounted once, beside the pages, so it goes on while they change. */
export function Background() {
  useAutoBackup();
  useGameSync();
  useAutoReview();
  return null;
}
