"use client";
import { useEffect, useRef } from "react";
import type { Verdict } from "@/core/types";
import { cn } from "@/lib/utils";
import { turnOf } from "./chess";

const GLYPH: Partial<Record<Verdict, string>> = { inaccuracy: "?!", mistake: "?", blunder: "??" };
export const VERDICT_WORDS: Record<Verdict, string> = {
  best: "The best move", good: "A sound move", inaccuracy: "A small slip", mistake: "A mistake", blunder: "A big mistake",
};

/** Moves in two columns. `current` counts plies: 0 is the start, 1 is after the first move. */
export function MoveList({ startFen, sans, current, onSelect, verdicts, className }: {
  startFen: string; sans: string[]; current?: number; onSelect?: (ply: number) => void; verdicts?: Verdict[]; className?: string;
}) {
  const box = useRef<HTMLOListElement>(null);
  const at = current ?? sans.length;
  useEffect(() => {
    // Scrolls only its own panel, never the page.
    const area = box.current?.closest<HTMLElement>(".scroll-area");
    if (!area) return;
    const follow = () => {
      const el = box.current?.querySelector<HTMLElement>(`[data-ply="${at}"]`);
      if (!el) { if (at === 0) area.scrollTop = 0; return; }
      const r = el.getBoundingClientRect(), a = area.getBoundingClientRect();
      if (r.bottom > a.bottom - 8) area.scrollTop += r.bottom - a.bottom + 40;
      else if (r.top < a.top + 8) area.scrollTop -= a.top - r.top + 40;
    };
    follow();
    // The panel gets shorter when a lens note or the engine line opens.
    const watch = new ResizeObserver(follow);
    watch.observe(area);
    return () => watch.disconnect();
  }, [at, sans.length]);

  const shift = turnOf(startFen) === "b" ? 1 : 0;
  const first = Number(startFen.split(" ")[5]) || 1;
  const rows = Math.ceil((sans.length + shift) / 2);
  const cell = (ply: number) => {
    const san = sans[ply - 1];
    if (ply < 1) return <span className="px-2 text-ink-3">…</span>;
    if (!san) return <span />;
    const mark = verdicts?.[ply - 1] ? GLYPH[verdicts[ply - 1]] : undefined;
    const inner = <>{san}{mark && <span className="ml-1 font-normal text-ink-3">{mark}</span>}</>;
    const cls = cn("rounded-[8px] px-2 py-[3px] text-left font-medium", ply === at && "bg-press");
    return onSelect
      ? <button type="button" data-ply={ply} aria-current={ply === at || undefined} aria-label={mark ? `${san}, ${VERDICT_WORDS[verdicts![ply - 1]].toLowerCase()}` : san} onClick={() => onSelect(ply)} className={cn(cls, "transition-colors duration-150 hover:bg-hover")}>{inner}</button>
      : <span data-ply={ply} className={cls}>{inner}</span>;
  };
  return (
    <ol ref={box} className={cn("tnum text-body", className)} aria-label="Moves">
      {Array.from({ length: rows }, (_, r) => (
        <li key={r} className="grid grid-cols-[34px_1fr_1fr] items-center gap-x-1 py-px">
          <span className="text-small text-ink-3">{first + r}</span>
          {cell(r * 2 + 1 - shift)}
          {cell(r * 2 + 2 - shift)}
        </li>
      ))}
    </ol>
  );
}
