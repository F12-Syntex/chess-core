"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Color, LensId, Scene } from "@/core/types";
import { describeLens, getLens, LENSES } from "@/core/vision";
import { isTyping } from "@/lib/utils";
import { playSound } from "@/platform/sound";
import { LENS_ITEMS, LensDock } from "@/ui/kit";
import { dialogOpen, releaseBoard } from "./use-keys";

/** Space opens the lens used last, also in the next game. */
let last: LensId = "loose";

export interface Blink {
  lens: LensId | null;
  scene: Scene | undefined;
  count: number;
  dock: React.ReactNode;
  /** Makes Space open this one next. */
  suggest: (id: LensId) => void;
}

/** A look through a lens that lasts as long as the key or the button is held. */
export function useBlink({ fen, side, enabled, initialCount = 0 }: { fen: string; side: Color; enabled: boolean; initialCount?: number }): Blink {
  const [lens, setLens] = useState<LensId | null>(null);
  const [count, setCount] = useState(initialCount);
  const holding = useRef<string | null>(null);

  const open = useCallback((id: LensId, by: string) => {
    last = id;
    if (!holding.current) { setCount((n) => n + 1); playSound("reveal"); holding.current = by; }
    setLens(id);
  }, []);
  const close = useCallback(() => { holding.current = null; setLens(null); }, []);

  useEffect(() => {
    if (!enabled) { close(); return; }
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || dialogOpen()) return;
      const pick = LENSES.find((l) => l.key === e.key);
      if (e.key !== " " && !pick) return;
      // Space would also press whichever button has focus.
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      releaseBoard();
      open(pick?.id ?? last, e.key);
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === " " && holding.current) e.preventDefault();
      if (e.key === holding.current) close();
    };
    addEventListener("keydown", down, true);
    addEventListener("keyup", up, true);
    addEventListener("blur", close);
    return () => { removeEventListener("keydown", down, true); removeEventListener("keyup", up, true); removeEventListener("blur", close); };
  }, [enabled, open, close]);

  useEffect(() => {
    const done = () => { if (holding.current === "pointer") close(); };
    addEventListener("pointerup", done);
    addEventListener("pointercancel", done);
    return () => { removeEventListener("pointerup", done); removeEventListener("pointercancel", done); };
  }, [close]);

  const byPointer = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const scene = useMemo(() => (lens ? getLens(lens).compute(fen, side) : undefined), [lens, fen, side]);
  const note = useMemo(() => (lens ? describeLens(lens, fen, side) : undefined), [lens, fen, side]);

  const dock = (
    <div
      onPointerDownCapture={(e) => {
        const label = (e.target as Element).closest("button")?.getAttribute("aria-label");
        const item = LENSES.find((l) => label?.startsWith(`${l.name}.`));
        byPointer.current = true;
        if (item && enabled) open(item.id, "pointer");
      }}
    >
      <LensDock
        items={LENS_ITEMS} value={lens} keys={false} note={note} label="Hold to look"
        onChange={(id) => {
          // A press with the mouse is already handled above. This is Enter on a focused button.
          if (byPointer.current) { byPointer.current = false; return; }
          if (!id || !enabled) return;
          open(id as LensId, "enter");
          clearTimeout(timer.current);
          timer.current = setTimeout(close, 1500);
        }}
      />
    </div>
  );
  return { lens, scene, count, dock, suggest: (id) => { last = id; } };
}
