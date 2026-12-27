"use client";
import { motion } from "motion/react";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { motifFen, motifScene } from "@/core/motifs/detect";
import type { Exercise, Rung } from "@/core/types";
import { turnOf } from "@/features/see/lib/moves";
import { cap } from "@/features/see/lib/words";
import { cn } from "@/lib/utils";
import { Board } from "@/ui/board";
import { springSoft } from "@/ui/motion";
import { STEP } from "./motif-words";

/** How far this is from the first example. Five steps, and a marker that travels. */
export function Distance({ rung, className }: { rung: Rung; className?: string }) {
  return (
    <div className={className} role="img" aria-label={`Step ${rung + 1} of 5. ${STEP[rung]}.`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-body font-semibold">{STEP[rung]}</p>
        <p className="tnum text-small text-ink-3">Step {rung + 1} of 5</p>
      </div>
      <div className="relative mx-[7px] mt-3.5 h-[14px]">
        <span className="absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-press" />
        <motion.span className="absolute left-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full bg-ink" initial={false} animate={{ width: `${rung * 25}%` }} transition={springSoft} />
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className={cn("absolute top-1/2 size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-300", i <= rung ? "bg-ink" : "bg-ink-4")} style={{ left: `${i * 25}%` }} />
        ))}
        <motion.span className="absolute top-1/2 -ml-[7px] size-[14px] -translate-y-1/2 rounded-full border-[3px] border-ink bg-sheet" initial={false} animate={{ left: `${rung * 25}%` }} transition={springSoft} />
      </div>
    </div>
  );
}

/** What is different this time, next to the example it came from. */
export function WhatChanged({ ex, anchor }: { ex: Exercise; anchor: Exercise }) {
  return (
    <section className="border-t border-line pt-4">
      <h2 className="text-head">What changed</h2>
      <div className="mt-3 flex gap-4">
        <div className="size-[136px] shrink-0 [@media(max-height:780px)]:size-[92px]">
          <Board mini fen={motifFen(anchor)} orientation={turnOf(anchor.fen)} scene={motifScene(anchor)} label={`The first example of ${MOTIF_BY_ID[anchor.motif].name.toLowerCase()}`} />
        </div>
        <div className="min-w-0 flex-1 text-small text-ink-2">
          <p>Compared with the first example:</p>
          <ul className="mt-1.5 flex flex-col gap-1 text-ink">
            {(ex.changed.length ? ex.changed : ["only where the pieces stand"]).map((c) => <li key={c}>{cap(c)}</li>)}
          </ul>
        </div>
      </div>
    </section>
  );
}
