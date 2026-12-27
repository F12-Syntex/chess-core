"use client";
/** Structure and masked sliding thumb from https://21st.dev/@ddoemonn/components/segmented-control, restyled. */
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { useContext, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { BoardPrefsContext } from "../board";
import { spring } from "../motion";

export interface SegmentedOption<T extends string> { value: T; label: string }

export function Segmented<T extends string>({ options, value, onChange, label, className, size = "md" }: {
  options: SegmentedOption<T>[]; value: T; onChange: (v: T) => void; label: string; className?: string; size?: "sm" | "md";
}) {
  const n = options.length;
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  const template = `repeat(${n}, minmax(0, 1fr))`;
  const { reduced } = useContext(BoardPrefsContext);
  const pos = useMotionValue(index);
  const thumb = useTransform(pos, (v) => `${v * 100}%`);
  const mask = useTransform(pos, (v) => `${v * -100}%`);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  useEffect(() => {
    if (reduced) { pos.set(index); return; }
    const c = animate(pos, index, spring);
    return () => c.stop();
  }, [index, pos, reduced]);
  const seg = cn("text-center font-semibold whitespace-nowrap", size === "sm" ? "px-3 py-[5px] text-[13px] leading-[18px]" : "px-4 py-[7px] text-small");
  const go = (i: number) => { const k = (i + n) % n; refs.current[k]?.focus(); onChange(options[k].value); };
  return (
    <div role="radiogroup" aria-label={label} className={cn("relative inline-block rounded-[12px] bg-well p-[3px] shadow-[inset_0_0_0_1px_var(--line)]", className)}>
      <div className="relative grid" style={{ gridTemplateColumns: template }}>
        {options.map((o) => <span key={o.value} aria-hidden className={cn(seg, "text-ink-2")}>{o.label}</span>)}
        <motion.div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden rounded-[9px] bg-raised shadow-card" style={{ width: `${100 / n}%`, x: thumb }}>
          <motion.div className="absolute inset-0" style={{ x: mask }}>
            <div className="absolute inset-y-0 left-0 grid" style={{ width: `${n * 100}%`, gridTemplateColumns: template }}>
              {options.map((o) => <span key={o.value} className={cn(seg, "text-ink")}>{o.label}</span>)}
            </div>
          </motion.div>
        </motion.div>
        <div className="absolute inset-0 grid" style={{ gridTemplateColumns: template }}>
          {options.map((o, i) => (
            <button
              key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={i === index} aria-label={o.label}
              tabIndex={i === index ? 0 : -1} onClick={() => onChange(o.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); go(i + 1); }
                if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); go(i - 1); }
              }}
              className="rounded-[9px]"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
