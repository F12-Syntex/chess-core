"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MOTIFS as ORDER } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { motifFen, motifScene } from "@/core/motifs/detect";
import { loadMotifPack } from "@/core/pack";
import type { Color, MotifId, MotifSkill, Scene } from "@/core/types";
import { Board } from "@/ui/board";
import { Section } from "@/ui/kit";
import { standing } from "./lib/motif-words";

interface Picture { fen: string; side: Color; scene: Scene }

/** Every tactic as a solved board, because the shape is what has to be remembered. */
export function Pictures({ skills }: { skills: Map<MotifId, MotifSkill> | undefined }) {
  const [boards, setBoards] = useState<Partial<Record<MotifId, Picture>>>({});
  useEffect(() => {
    let live = true;
    for (const m of ORDER)
      loadMotifPack(m).then(({ anchors: [ex] }) => {
        if (live) setBoards((b) => ({ ...b, [m]: { fen: motifFen(ex), side: ex.fen.split(" ")[1] as Color, scene: motifScene(ex) } }));
      }, () => {});
    return () => { live = false; };
  }, []);
  // Met, and not found on your own yet. Weakest first, and never so many that it stops being advice.
  const work = ORDER.filter((m) => { const s = skills?.get(m); return s && s.accuracy.some((a) => a !== null) && (s.unprompted ?? 0) < 0.75; })
    .sort((a, b) => (skills!.get(a)!.unprompted ?? 1) - (skills!.get(b)!.unprompted ?? 1)).slice(0, 4);
  const rest = ORDER.filter((m) => !work.includes(m));
  const grid = (list: MotifId[]) => (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-6 gap-y-8">
      {list.map((m) => {
        const s = skills?.get(m), b = boards[m];
        return (
          <li key={m}>
            <Link href={`/patterns/motif/?id=${m}`} className="group block rounded-[12px]">
              <span className="block font-semibold">{MOTIF_BY_ID[m].name}</span>
              <span aria-hidden className="@container pointer-events-none mt-2 block aspect-square w-full overflow-hidden rounded-[10px] bg-well transition-transform duration-150 group-hover:-translate-y-0.5">
                {b && <Board mini fen={b.fen} orientation={b.side} scene={b.scene} />}
              </span>
              <span className="mt-2 block text-small text-ink-2">{(s && standing(s)) ?? MOTIF_BY_ID[m].idea}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
  if (!skills) return null;
  if (!work.length) return grid(rest);
  return (
    <>
      <Section title="Work on these">{grid(work)}</Section>
      <Section title="The others">{grid(rest)}</Section>
    </>
  );
}
