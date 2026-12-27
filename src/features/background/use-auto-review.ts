"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { getDb, hasStorage } from "@/platform/db";
import { getBackgroundEngine, releaseBackgroundEngine } from "@/platform/engine";
import { useSettings } from "@/platform/hooks";
import { movesOf, reviewGame } from "../games/review-game";
import { useStatus } from "./status";

/** Screens where the learner is playing, reviewing or in a session. The machine is theirs there. */
export const needsQuiet = (path: string) => /^\/(play|session|games\/review)(\/|$)/.test(path);

/** Long enough for a screen to open and settle first. */
const CALM = 3_000;

/** True while the machine runs on its battery. */
function useOnBattery(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    let battery: (EventTarget & { charging: boolean }) | undefined;
    const read = () => { if (live && battery) setOn(!battery.charging); };
    const ask = (navigator as { getBattery?: () => Promise<EventTarget & { charging: boolean }> }).getBattery;
    ask?.call(navigator).then((b) => { battery = b; read(); b.addEventListener("chargingchange", read); }, () => {});
    return () => { live = false; battery?.removeEventListener("chargingchange", read); };
  }, []);
  return on;
}

/** Reviews games one at a time, the newest first, while nobody needs the engine. */
export function useAutoReview(): void {
  const { settings, ready } = useSettings();
  const quiet = needsQuiet(usePathname());
  const battery = useOnBattery();
  /** Games that cannot be read, or that the engine failed on. Left for the review screen to explain. */
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const waiting = useLiveQuery(async () => {
    if (!hasStorage()) return [];
    const games = await getDb().games.orderBy("createdAt").reverse().filter((g) => !g.review).toArray();
    return games.filter((g) => !skip.has(g.id)).map((g) => g.id);
  }, [skip]);
  const left = waiting?.length ?? 0;
  const next = waiting?.[0];
  const on = ready && settings.autoReview && !quiet && !battery && !!next;
  const depth = settings.engineDepth;

  useEffect(() => {
    if (!on || !next) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const game = await getDb().games.get(next);
        if (!game || game.review || stop.signal.aborted) return;
        const moves = movesOf(game.pgn);
        if (!moves) throw new Error("This game cannot be read.");
        await reviewGame(game, moves, { depth, signal: stop.signal, engine: getBackgroundEngine() });
      } catch {
        if (!stop.signal.aborted) setSkip((s) => new Set(s).add(next));
      }
    }, CALM);
    return () => { stop.abort(); clearTimeout(timer); };
  }, [on, next, depth]);

  // Between two games the engine stays warm. When the work stops, it goes at once.
  useEffect(() => (on ? releaseBackgroundEngine : undefined), [on]);

  useEffect(() => {
    useStatus.setState({ review: { state: on ? "busy" : battery && left ? "battery" : "idle", left } });
  }, [on, battery, left]);
}
