"use client";
import { CaretRight } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { MOTIF_PLURAL } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { explainMoment, HABITS, type Habit } from "@/core/review";
import { Board } from "@/ui/board";
import { Button, Check, Panel, Stage } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useKeys } from "../play/use-keys";
import type { Reviewed } from "./review-screen";

/** After the last turning point: one thing to remember, and where to practise it. */
export function Lesson({ game, results, above, graph, onMoment, onMoves }: {
  game: Reviewed; results: (boolean | null)[]; above: React.ReactNode; graph: (ply: number) => React.ReactNode; onMoment: (index: number) => void; onMoves: () => void;
}) {
  const router = useRouter();
  const { moves, moments } = game.review;
  useWindowTitle("What to take from this");
  const seen = useMemo(() => moments.map((m) => ({ m, move: moves[m.ply - 1], x: explainMoment(moves[m.ply - 1], m.kind) })), [moments, moves]);
  // The habit that comes up most. When they are all different, the one that cost the most.
  const habit = useMemo(() => {
    const by = new Map<Habit, { n: number; swing: number }>();
    for (const { m, x } of seen) { const h = by.get(x.habit) ?? { n: 0, swing: 0 }; by.set(x.habit, { n: h.n + 1, swing: h.swing + m.swing }); }
    return [...by].sort((a, b) => b[1].n - a[1].n || b[1].swing - a[1].swing)[0];
  }, [seen]);
  const worst = [...seen].sort((a, b) => b.m.swing - a.m.swing)[0];
  const motif = [...seen].filter((s) => s.m.motif).sort((a, b) => b.m.swing - a.m.swing)[0]?.m.motif;
  const practise = () => router.push(`/patterns/motif/?id=${motif}&mode=ladder`);
  useKeys({ Enter: motif ? practise : onMoves, Escape: () => router.push("/games/") });
  return (
    <Stage
      board={<Board fen={worst.m.kind === "missed" ? worst.move.fenBefore : worst.move.fenAfter} orientation={game.userColor} scene={worst.x.scene} label="The move that cost the most" />}
      under={graph(worst.m.ply)}
      panel={
        <Panel
          above={above} title="What to take from this" help={HABITS[habit[0]]}
          footer={motif
            ? <><Button variant="primary" onClick={practise}>Practise {MOTIF_PLURAL[motif]}</Button><Button onClick={onMoves}>Whole game</Button></>
            : <Button variant="primary" onClick={onMoves}>Whole game</Button>}
        >
          <p className="text-ink-2">{habit[1].n > 1 ? `That would have helped ${habit[1].n} of ${moments.length} times in this game.` : "It fits the move that cost you the most in this game."}</p>
          <h2 className="mt-6 text-head">{moments.length === 1 ? "The turning point" : "The turning points"}</h2>
          <ul className="-mx-2 mt-1.5">
            {seen.map(({ m, move, x }, i) => (
              <li key={m.ply}>
                <button type="button" onClick={() => onMoment(i)} className="flex w-full items-center gap-3 rounded-[11px] px-2 py-2 text-left transition-colors duration-150 hover:bg-hover">
                  <Check done={results[i] === true} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="tnum block font-semibold">Move {move.fenBefore.split(" ")[5]}, {move.san}</span>
                    <span className="block text-small text-ink-2">{m.motif ? MOTIF_BY_ID[m.motif].name : x.prize ? `${m.kind === "missed" ? "Missed" : "Lost"} ${x.prize}` : "A weaker position"}<span className="sr-only">{results[i] ? ", you found it" : ""}</span></span>
                  </span>
                  <CaretRight size={14} className="shrink-0 text-ink-3" />
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      }
    />
  );
}
