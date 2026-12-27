"use client";
/** Sliding selection from https://21st.dev/@ruixen.ui/components/toolbar-dock, rebuilt for lenses. */
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { cn, isTyping } from "@/lib/utils";
import { spring } from "../motion";

export interface DockItem { id: string; name: string; hint: string; key: string; icon: React.ReactNode }

/**
 * Icons never move. The line underneath names the lens and says what it found, or, while you point at
 * another lens, what that one is for.
 */
export function LensDock({ items, value, onChange, note, className, label = "Board views", keys = true, names = true }: {
  items: DockItem[]; value: string | null; onChange: (id: string | null) => void;
  /** What the active lens found, one sentence. Shown even when there is nothing to draw. */
  note?: string;
  className?: string; label?: string;
  /** Listen for each item's key. */
  keys?: boolean;
  /** Names under the icons. Off where there is no room. */
  names?: boolean;
}) {
  const [hover, setHover] = useState<string | null>(null);
  const active = items.find((i) => i.id === value);
  const pointed = items.find((i) => i.id === hover && i.id !== value);
  const shown = pointed ?? active;
  const text = pointed ? pointed.hint : note ?? active?.hint;

  useEffect(() => {
    if (!keys) return;
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const it = items.find((i) => i.key === e.key);
      if (it) { e.preventDefault(); onChange(value === it.id ? null : it.id); }
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [items, keys, onChange, value]);

  return (
    <div className={cn("relative inline-flex", className)} onPointerLeave={() => setHover(null)}>
      <div role="toolbar" aria-label={label} className="flex gap-0.5 rounded-[15px] bg-raised p-[5px] shadow-card">
        {items.map((it) => {
          const on = value === it.id;
          return (
            <button
              key={it.id} type="button" aria-label={`${it.name}. ${it.hint}`} aria-pressed={on}
              onPointerEnter={() => setHover(it.id)} onFocus={(e) => e.currentTarget.matches(":focus-visible") && setHover(it.id)} onBlur={() => setHover(null)}
              onClick={() => { setHover(null); onChange(on ? null : it.id); }}
              className={cn("relative flex flex-col items-center justify-center gap-0.5 rounded-[10px] transition-colors duration-150", names ? "h-[42px] w-[60px]" : "h-[38px] w-[44px]", on ? "text-on-ink" : "text-ink-2 hover:text-ink")}
            >
              {on && <motion.span layoutId={`lens-${label}`} transition={spring} className="absolute inset-0 rounded-[10px] bg-ink" />}
              <span className="relative">{it.icon}</span>
              {names && <span aria-hidden className="relative text-[11px] font-medium leading-[13px]">{it.name.split(" ")[0]}</span>}
            </button>
          );
        })}
      </div>
      <div className="pointer-events-none absolute left-1/2 top-full mt-1.5 flex w-[var(--board,480px)] -translate-x-1/2 justify-center" aria-live="polite">
        <AnimatePresence mode="popLayout" initial={false}>
          {shown && (
            <motion.p key={shown.id + text} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} className="text-balance text-center text-small text-ink-2">
              <b className="mr-2 font-semibold text-ink">{shown.name}</b>{text}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
