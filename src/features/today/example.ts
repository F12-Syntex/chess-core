"use client";
import { useEffect, useState } from "react";
import { loadMotifPack, loadSightPositions, loadStructures } from "@/core/pack";
import { explainExercise, motifFen, motifScene } from "@/core/motifs/detect";
import type { Color, Scene, SessionStep, Uci } from "@/core/types";
import { describeLens, getLens, whatChanged } from "@/core/vision";
import { getDrill } from "@/core/sight/drills";

/** A solved picture of what a step is about, so that the task is clear before it starts. */
export interface Example {
  fen: string;
  side: Color;
  scene?: Scene;
  lastMove?: Uci | null;
  caption: string;
}

const sideOf = (fen: string) => fen.split(" ")[1] as Color;
const LIKE = "You will get positions like this one.";
/** What the marks on the board stand for, where that is not obvious. */
const KEY: Partial<Record<string, string>> = {
  loose: "Rings mark the loose pieces, blue for yours and orange for theirs.",
  contact: "Arrows show what can be taken.",
  escape: "Dots mark where a king can step.",
  holes: "Marked squares can never be defended by a pawn again.",
};

async function read(step: SessionStep): Promise<Example | null> {
  switch (step.kind) {
    case "sight": {
      const list = (await loadSightPositions()).filter((p) => p.phase === "middlegame");
      if (step.drill === "delta") {
        for (const p of list) {
          const side = sideOf(p.fen);
          const { sentence, ...scene } = whatChanged(p.setup.fenBefore, p.setup.uci, side);
          const arrows = scene.lines.filter((l) => l.kind === "arrow").length;
          if (arrows >= 1 && arrows <= 2 && scene.marks.length >= 3 && scene.marks.length <= 5) return { fen: p.fen, side, scene, lastMove: p.setup.uci, caption: sentence };
        }
      }
      const key = KEY[step.drill];
      if (!key) return list[0] ? { fen: list[0].fen, side: sideOf(list[0].fen), lastMove: list[0].setup.uci, caption: LIKE } : null;
      const { lens } = getDrill(step.drill);
      // A clear picture has a few things to see, not one and not ten.
      for (const p of list) {
        const side = sideOf(p.fen);
        const scene = getLens(lens).compute(p.fen, side);
        const n = lens === "tension" ? scene.lines.length : scene.marks.length;
        if (n >= 2 && n <= 5) return { fen: p.fen, side, scene, caption: `${key} ${describeLens(lens, p.fen, side)}` };
      }
      return null;
    }
    case "ladder": {
      const ex = (await loadMotifPack(step.motif)).anchors[0];
      return { fen: motifFen(ex), side: sideOf(ex.fen), scene: motifScene(ex), caption: explainExercise(ex) };
    }
    case "mixed": {
      const p = (await loadSightPositions()).filter((x) => x.phase === "middlegame")[7];
      return p ? { fen: p.fen, side: sideOf(p.fen), lastMove: p.setup.uci, caption: LIKE } : null;
    }
    case "structure": {
      const s = (await loadStructures()).find((x) => x.id === step.structure);
      return s ? { fen: `${s.skeleton} w - - 0 1`, side: "w", caption: s.picture } : null;
    }
    case "playout":
      return { fen: step.fen, side: step.side, caption: "This is where you start." };
  }
}

/** `undefined` while loading, `null` when there is nothing to show. */
export function useExample(step: SessionStep | null): Example | null | undefined {
  const [got, setGot] = useState<{ step: SessionStep; example: Example | null }>();
  useEffect(() => {
    if (!step) return;
    let live = true;
    read(step).catch(() => null).then((example) => { if (live) setGot({ step, example }); });
    return () => { live = false; };
  }, [step]);
  if (!step) return null;
  return got?.step === step ? got.example : undefined;
}
