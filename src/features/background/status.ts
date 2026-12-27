"use client";
import { create } from "zustand";
import type { GameSite } from "@/platform/desktop";

export type SyncState = { state: "busy" } | { state: "done"; added: number } | { state: "failed"; text: string };

interface Status {
  sync: Partial<Record<GameSite, SyncState>>;
  review: { state: "idle" | "busy" | "battery"; left: number };
}

/** What the app is doing on its own right now. Written by the background hooks, read by Settings. */
export const useStatus = create<Status>(() => ({ sync: {}, review: { state: "idle", left: 0 } }));

export function setSync(site: GameSite, state: SyncState | undefined): void {
  useStatus.setState((s) => ({ sync: { ...s.sync, [site]: state } }));
}
