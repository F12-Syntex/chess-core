"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { mineGame } from "@/core/mine/generate";
import { ladderOf } from "@/core/mine/rules";
import { loadBundledMotif } from "@/core/pack";
import { getDb, hasStorage, listUnmined, saveMined } from "@/platform/db";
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

/** Reviews games one at a time, the newest first, then turns them into exercises, while nobody needs the engine. */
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
  // Reviews come first. They are what the learner sees in the list.
  const unmined = useLiveQuery(async () => (hasStorage() ? (await listUnmined()).filter((id) => !skip.has(id)) : []), [skip]);
  const review = waiting?.[0];
  const mine = waiting && !review ? unmined?.[0] : undefined;
  const next = review ?? mine;
  const left = (review ? waiting : unmined)?.length ?? 0;
  const on = ready && settings.autoReview && !quiet && !battery && !!next;
  const depth = settings.engineDepth;

  useEffect(() => {
    if (!on || !next) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const game = await getDb().games.get(next);
        if (!game || stop.signal.aborted) return;
        if (game.review) {
          const items = await mineGame(getBackgroundEngine(), game.id, game.review.moves, {
            ladder: async (motif) => ladderOf(await loadBundledMotif(motif)), signal: stop.signal,
          });
          stop.signal.throwIfAborted();
          await saveMined(game.id, items);
          return;
        }
        const moves = movesOf(game.pgn);
        if (!moves) throw new Error("This game cannot be read.");
        await reviewGame(game, moves, { depth, signal: stop.signal, engine: getBackgroundEngine() });
      } catch {
        if (!stop.signal.aborted) setSkip((s) => new Set(s).add(next));
      }
    }, CALM);
    return () => { stop.abort(); clearTimeout(timer); };
  }, [on, next, !!review, depth]);

  // Between two games the engine stays warm. When the work stops, it goes at once.
  useEffect(() => (on ? releaseBackgroundEngine : undefined), [on]);

  useEffect(() => {
    useStatus.setState({ review: { state: battery && next ? "battery" : !on ? "idle" : review ? "busy" : "mining", left } });
  }, [on, !!review, !!next, battery, left]);
}
