"use client";
import { motion } from "motion/react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { easeOut } from "../motion";

/**
 * Transfer curve. Five steps from "looks the same" to "looks nothing like it".
 * Height is accuracy at that distance. Untested steps stay as dots.
 */
export function TransferCurve({ values, current, width = 132, height = 36, labels, className }: {
  values: (number | null)[]; current?: number; width?: number; height?: number; labels?: boolean; className?: string;
}) {
  const pad = 5;
  const step = (width - pad * 2) / 4;
  const y = (v: number) => height - pad - v * (height - pad * 2);
  const pts = values.map((v, i) => (v === null ? null : { x: pad + i * step, y: y(v) }));
  const known = pts.filter((p) => p !== null);
  const d = known.map((p, i) => `${i ? "L" : "M"}${p.x} ${p.y}`).join(" ");
  const text = values.map((v, i) => `step ${i + 1}: ${v === null ? "not tested" : Math.round(v * 100) + " percent"}`).join(", ");
  return (
    <figure className={cn("inline-block", className)} role="img" aria-label={`Accuracy as positions get less familiar. ${text}`}>
      <svg width={width} height={height} className="block overflow-visible">
        <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="var(--line)" strokeWidth={1} />
        {known.length > 1 && <motion.path d={`${d} L${known.at(-1)!.x} ${height - pad} L${known[0].x} ${height - pad} Z`} fill="var(--ink)" initial={{ opacity: 0 }} animate={{ opacity: 0.07 }} />}
        {known.length > 1 && <motion.path d={d} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.6, ease: easeOut }} />}
        {pts.map((p, i) => p
          ? <circle key={i} cx={p.x} cy={p.y} r={i === current ? 4.5 : 3} fill="var(--ink)" stroke="var(--sheet)" strokeWidth={i === current ? 2 : 1} />
          : <circle key={i} cx={pad + i * step} cy={height - pad} r={i === current ? 3.5 : 2.25} fill={i === current ? "var(--sheet)" : "var(--ink-4)"} stroke={i === current ? "var(--ink)" : "none"} strokeWidth={1.75} />)}
      </svg>
      {labels && <figcaption className="mt-1.5 flex justify-between text-tiny text-ink-3" style={{ width }}><span>Looks the same</span><span>Looks unrelated</span></figcaption>}
    </figure>
  );
}

/** Position in a set. Solid: right. Hollow: missed. Pale: still to come. */
export function Pips({ total, results, current, className }: { total: number; results: (boolean | null)[]; current: number; className?: string }) {
  return (
    <div className={cn("flex items-center gap-1.5", className)} role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={current} aria-label="Progress in this set">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={cn("h-[7px] rounded-full transition-all duration-300 ease-out-soft", i === current ? "w-5 bg-ink" : "w-[7px]", i !== current && (results[i] === true ? "bg-ink" : results[i] === false ? "shadow-[inset_0_0_0_1.5px_var(--ink)]" : "bg-ink-4"))} />
      ))}
    </div>
  );
}

/** White's share of the win, drawn beside the board. */
export function EvalBar({ win, orientation, className }: { win: number; orientation: "w" | "b"; className?: string }) {
  return (
    <div className={cn("relative w-[8px] overflow-hidden rounded-full bg-[#2a2d33] shadow-[0_0_0_1px_var(--line)]", className)} role="img" aria-label={`White's winning chances ${Math.round(win)} percent`}>
      <div className="absolute inset-x-0 bg-white transition-[height] duration-500 ease-out-soft" style={{ height: `${win}%`, [orientation === "w" ? "bottom" : "top"]: 0 }} />
    </div>
  );
}

/**
 * Win chances across a game, from the user's side. The dashed middle is an even game: dark above it is time spent
 * better, pale below it is time spent worse. Point anywhere to read the move, press to go there.
 */
export function WinGraph({ values, current, onSelect, moments = [], names, height = 120, className }: {
  /** 0..100 after each ply, index 0 is the start. */
  values: number[]; current: number;
  /** Left out while the graph is only there to look at. */
  onSelect?: (ply: number) => void; moments?: { ply: number; label: string }[];
  /** What was played at each ply, index 0 is the start. */
  names?: string[]; height?: number; className?: string;
}) {
  const clip = useId();
  const [over, setOver] = useState<number | null>(null);
  const W = 1000, H = 100, n = Math.max(1, values.length - 1);
  const X = (i: number) => (i / n) * W, Y = (v: number) => H - v;
  const line = values.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join(" ");
  const area = `${line} L${W} 50 L0 50 Z`;
  const plyAt = (e: React.PointerEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(); return Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))); };
  return (
    <div className={cn("relative", className)} style={{ height }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("absolute inset-0 size-full overflow-visible rounded-[12px] bg-well", onSelect && "cursor-pointer")} role="img"
        aria-label={`Your winning chances through the game, now ${Math.round(values[current] ?? 50)} percent`}
        onPointerMove={(e) => onSelect && setOver(plyAt(e))} onPointerLeave={() => setOver(null)} onPointerDown={(e) => onSelect?.(plyAt(e))}>
        <clipPath id={clip}><rect x={0} y={0} width={W} height={50} /></clipPath>
        <path d={area} fill="var(--ink)" opacity={0.08} />
        <path d={area} fill="var(--ink)" opacity={0.2} clipPath={`url(#${clip})`} />
        <line x1={0} x2={W} y1={50} y2={50} stroke="var(--line-strong)" strokeWidth={1} strokeDasharray="4 6" vectorEffect="non-scaling-stroke" />
        <path d={line} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        {over !== null && over !== current && <line x1={X(over)} x2={X(over)} y1={0} y2={H} stroke="var(--ink-4)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
        <line x1={X(current)} x2={X(current)} y1={0} y2={H} stroke="var(--ink)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      {moments.map((m) => (
        <button key={m.ply} type="button" aria-label={m.label} onClick={() => onSelect?.(m.ply)} onPointerEnter={() => setOver(m.ply)} onPointerLeave={() => setOver(null)}
          className="absolute size-[15px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-sheet bg-ink transition-transform hover:scale-125"
          style={{ left: `${(m.ply / n) * 100}%`, top: `${100 - (values[m.ply] ?? 50)}%` }} />
      ))}
      {over !== null && (
        <span aria-hidden className="tnum pointer-events-none absolute bottom-full z-10 mb-1.5 whitespace-nowrap rounded-[8px] bg-ink px-2 py-1 text-tiny font-medium text-on-ink"
          style={{ left: `clamp(56px, ${(over / n) * 100}%, calc(100% - 56px))`, transform: "translateX(-50%)" }}>
          {names?.[over] && `${names[over]}, `}{Math.round(values[over])}%
        </span>
      )}
    </div>
  );
}

/** One measure at two times, on a scale from 0 to 100. Hollow is before, solid is now. */
export function Shift({ from, to, className }: { from: number | null; to: number | null; className?: string }) {
  const at = (v: number) => `${Math.max(0, Math.min(100, v))}%`;
  return (
    <span aria-hidden className={cn("relative block h-4 px-2", className)}>
      <span className="relative block h-full">
        <span className="absolute inset-x-0 top-1/2 h-px bg-line-strong" />
        {from !== null && to !== null && <motion.span className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-ink" initial={{ opacity: 0 }} animate={{ opacity: 1 }} style={{ left: at(Math.min(from, to)), width: at(Math.abs(to - from)) }} />}
        {from !== null && <span className="absolute top-1/2 size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-sheet shadow-[inset_0_0_0_2px_var(--ink)]" style={{ left: at(from) }} />}
        {to !== null && <span className="absolute top-1/2 size-[13px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink shadow-[0_0_0_2px_var(--sheet)]" style={{ left: at(to) }} />}
      </span>
    </span>
  );
}
