"use client";
import { useCallback, useMemo, useState } from "react";
import type { Color, LensId, Scene } from "@/core/types";
import { describeLens, getLens } from "@/core/vision";
import { playSound } from "@/platform/sound";

/** A lens over one position. */
export function useLens(fen: string, me: Color) {
  const [lens, set] = useState<LensId | null>(null);
  const setLens = useCallback((id: string | null) => { set(id as LensId | null); if (id) playSound("reveal"); }, []);
  const seen = useMemo((): { scene?: Scene; note?: string } => {
    if (!lens) return {};
    try { return { scene: getLens(lens).compute(fen, me), note: describeLens(lens, fen, me) }; } catch { return {}; }
  }, [lens, fen, me]);
  return { lens, setLens, clear: useCallback(() => set(null), []), ...seen };
}
