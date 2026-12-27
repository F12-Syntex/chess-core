"use client";
import { useEffect } from "react";
import { addGames, readNote, writeNote } from "@/platform/db";
import { getDesktop, type GameSite } from "@/platform/desktop";
import { useSettings } from "@/platform/hooks";
import { syncSite } from "../games/sync";
import { setSync } from "./status";

const FIRST = 4_000;
const EVERY = 3 * 60 * 60_000;
const AFTER_FAILURE = 30 * 60_000;

/** Brings in new games at the start and every few hours. Off while there is no name. */
function useSite(site: GameSite, user: string, ready: boolean): void {
  useEffect(() => {
    if (!ready || !user || !getDesktop().isDesktop) return;
    const stop = new AbortController();
    const note = `sync:${site}:${user.toLowerCase()}`;
    let timer: ReturnType<typeof setTimeout>;
    let busy = false;
    let failed = false;
    const run = async () => {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      setSync(site, { state: "busy" });
      try {
        const added = await syncSite(site, user, {
          fetch: (request) => getDesktop().fetchGames(request),
          add: addGames,
          read: () => readNote(note),
          write: (cursor) => writeNote(note, cursor),
        }, stop.signal);
        failed = false;
        if (!stop.signal.aborted) setSync(site, { state: "done", added });
      } catch (error) {
        failed = true;
        if (!stop.signal.aborted) setSync(site, { state: "failed", text: sentence(error) });
      }
      busy = false;
      if (!stop.signal.aborted) timer = setTimeout(run, failed ? AFTER_FAILURE : EVERY);
    };
    const online = () => { if (failed) void run(); };
    timer = setTimeout(run, FIRST);
    addEventListener("online", online);
    return () => {
      stop.abort();
      clearTimeout(timer);
      removeEventListener("online", online);
      setSync(site, undefined);
    };
  }, [site, user, ready]);
}

/** Electron puts its own words in front of an error that crosses from the main process. */
function sentence(error: unknown): string {
  const text = error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, "") : "";
  return text || "The games could not be fetched.";
}

export function useGameSync(): void {
  const { settings, ready } = useSettings();
  useSite("lichess", settings.lichess, ready);
  useSite("chesscom", settings.chesscom, ready);
}
