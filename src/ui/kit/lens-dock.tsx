"use client";
/** Sliding label rail from https://21st.dev/@ruixen.ui/components/toolbar-dock, rebuilt for lenses. */
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { spring } from "../motion";

export interface DockItem { id: string; name: string; hint: string; key: string; icon: React.ReactNode }

export function LensDock({ items, value, onChange, className, label = "Lenses" }: {
  items: DockItem[]; value: string | null; onChange: (id: string | null) => void; className?: string; label?: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const last = useRef(0);
  if (hover !== null) last.current = hover;
  const shown = items[last.current];
  return (
    <div className={cn("relative inline-flex", className)} onPointerLeave={() => setHover(null)}>
      <motion.div
        aria-hidden
        className="pointer-events-none absolute bottom-full left-0 z-20 mb-2.5 w-0"
        initial={false}
        animate={{ x: 6 + last.current * 42 + 20, opacity: hover === null ? 0 : 1, y: hover === null ? 4 : 0 }}
        transition={spring}
      >
        <span className="absolute bottom-0 flex w-max -translate-x-1/2 items-center gap-2.5 rounded-[11px] bg-ink py-1.5 pl-3 pr-2 text-small font-medium text-on-ink shadow-pop">
          <span><b className="font-semibold">{shown?.name}</b><span className="opacity-70"> {shown?.hint}</span></span>
          <span className="grid size-5 place-items-center rounded-[6px] bg-on-ink/15 text-[11px] font-semibold">{shown?.key}</span>
        </span>
      </motion.div>
      <div role="toolbar" aria-label={label} className="glass flex gap-0.5 rounded-[16px] p-1.5">
        {items.map((it, i) => {
          const on = value === it.id;
          return (
            <button
              key={it.id} type="button" aria-label={`${it.name}: ${it.hint}`} aria-pressed={on}
              onPointerEnter={() => setHover(i)} onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHover(i)} onBlur={() => setHover(null)}
              onClick={() => onChange(on ? null : it.id)}
              className={cn("relative grid size-10 place-items-center rounded-[11px] transition-colors duration-150", on ? "text-on-ink" : "text-ink-2 hover:text-ink")}
            >
              {on && <motion.span layoutId={`lens-${label}`} transition={spring} className="absolute inset-0 rounded-[11px] bg-ink" />}
              <span className="relative">{it.icon}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
