"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Uci } from "@/core/types";
import { playSound } from "@/platform/sound";
import { playUci } from "./moves";

export interface Frame { fen: string; last: Uci | null }

export interface Script {
  /** False once something else has taken over the board, or the screen is gone. */
  alive: () => boolean;
  wait: (ms: number) => Promise<boolean>;
  show: (fen: string, last?: Uci | null) => void;
  /** Plays moves one after another from the position on the board. */
  play: (line: Uci[], gap?: number, onPly?: (i: number) => void) => Promise<boolean>;
}

/** One board, driven by short scripts. Starting a script ends the one before it. */
export function usePlayer(initial: string) {
  const [frame, setFrame] = useState<Frame>({ fen: initial, last: null });
  const run = useRef(0);
  const at = useRef(initial);
  useEffect(() => () => { run.current++; }, []);

  const begin = useCallback((): Script => {
    const id = ++run.current;
    const alive = () => run.current === id;
    const wait = (ms: number) => new Promise<boolean>((done) => setTimeout(() => done(alive()), ms));
    const show = (fen: string, last: Uci | null = null) => {
      if (!alive()) return;
      at.current = fen;
      setFrame({ fen, last });
    };
    const play = async (line: Uci[], gap = 620, onPly?: (i: number) => void) => {
      for (let i = 0; i < line.length; i++) {
        if (i && !(await wait(gap))) return false;
        if (!alive()) return false;
        const p = playUci(at.current, line[i]);
        if (!p) return alive();
        show(p.fen, p.uci);
        // A page opened directly has no click yet, and the browser refuses sound until there is one.
        if (navigator.userActivation?.hasBeenActive ?? true) playSound(p.sound);
        onPly?.(i);
      }
      return alive();
    };
    return { alive, wait, show, play };
  }, []);

  return useMemo(() => ({ ...frame, begin }), [frame, begin]);
}
