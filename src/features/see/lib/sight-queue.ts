"use client";
import { useEffect, useState } from "react";
import type { SightDrillId, SightItem } from "@/core/types";
import { loadSightPositions, type SightPosition } from "@/core/pack";
import { makeSightItem } from "@/core/sight";
import { shuffle } from "@/core/sight/util";
import { getCard, getSettings } from "@/platform/db";

const rng = Math.random;

/** "What changed" uses the move that was really played whenever that makes a fair question. */
function make(drill: SightDrillId, p: SightPosition, rating: number): SightItem | null {
  try {
    if (drill === "delta") return makeSightItem("delta", p.setup.fenBefore, rng, rating, { line: [p.setup.uci] });
    return makeSightItem(drill, p.fen, rng, rating);
  } catch {
    return null;
  }
}

const breathe = () => new Promise((r) => setTimeout(r));

export interface SightQueue { items: SightItem[]; total: number; error?: string; retry: () => void }

/** Fills in the background, so the first question shows at once. Seen questions only return when nothing else is left. */
export function useSightQueue(drill: SightDrillId, count: number): SightQueue {
  const [tries, setTries] = useState(0);
  const [state, setState] = useState<{ items: SightItem[]; total: number; error?: string }>({ items: [], total: count });
  useEffect(() => {
    let live = true;
    void (async () => {
      setState({ items: [], total: count });
      try {
        const [all, card, settings] = await Promise.all([loadSightPositions(), getCard(`sight:${drill}`), getSettings()]);
        const seen = new Set(card?.seen ?? []);
        const items: SightItem[] = [];
        const spare: SightItem[] = [];
        let since = performance.now();
        for (const p of shuffle(all, rng)) {
          if (!live || items.length >= count) break;
          const item = make(drill, p, settings.rating);
          if (item && !items.some((x) => x.id === item.id)) {
            if (seen.has(item.id)) spare.push(item);
            else { items.push(item); setState({ items: [...items], total: count }); }
          }
          if (performance.now() - since > 12) { await breathe(); since = performance.now(); }
        }
        if (!live) return;
        const full = [...items, ...spare.slice(0, count - items.length)];
        setState({ items: full, total: full.length, error: full.length ? undefined : "No position in the pack fits this drill." });
      } catch {
        if (live) setState({ items: [], total: count, error: "The positions could not be read from disk." });
      }
    })();
    return () => { live = false; };
  }, [drill, count, tries]);
  return { ...state, retry: () => setTries((n) => n + 1) };
}
