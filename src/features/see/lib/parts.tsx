"use client";
import { motion } from "motion/react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { Button, Kbd, Panel, Skeleton, Stage, Tooltip } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { useKeys } from "./use-keys";
import { useLate } from "./use-load";

/**
 * Holds the board. Clicking it does not take the keyboard, so Enter stays with the main button.
 * When `swap` changes, the new position fades in instead of the pieces flying to new squares.
 */
export function BoardPad({ swap, children, className, ...props }: React.ComponentProps<"div"> & { swap?: string | number }) {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    const el = ref.current!;
    el.dataset.still = "";
    const reduced = document.documentElement.dataset.motion === "reduced";
    if (!reduced) el.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    const t = setTimeout(() => { delete el.dataset.still; }, 60);
    return () => { clearTimeout(t); delete el.dataset.still; };
  }, [swap]);
  return (
    <div ref={ref} onMouseDown={(e) => e.preventDefault()} className={cn("size-full [&[data-still]_[data-piece]]:transition-none", className)} {...props}>
      {children}
    </div>
  );
}

/** Text that arrives. Give it a new key when what it says is new. */
export function Rise({ children, className, delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  return <motion.div {...rise} transition={{ ...rise.transition, delay }} className={className}>{children}</motion.div>;
}

/** The same for a title or a line of help, where only inline elements may go. */
export function RiseText({ children }: { children: React.ReactNode }) {
  return <motion.span {...rise} className="block">{children}</motion.span>;
}

/** The key lives in the tooltip, not on the button. */
export function KeyTip({ label, k, children }: { label: string; k: string; children: React.ReactNode }) {
  return <Tooltip content={<span className="flex items-center gap-2">{label}<Kbd className="bg-on-ink/15 text-on-ink shadow-none">{k}</Kbd></span>}>{children}</Tooltip>;
}

export function StageLoading() {
  const late = useLate();
  return <Stage board={late && <Skeleton className="size-full rounded-[14px]" />} panel={late && <div className="flex flex-col gap-3"><Skeleton className="h-7 w-3/5" /><Skeleton className="h-5 w-4/5" /></div>} />;
}

export function StageMessage({ title, help, action, onAction, above, board }: { title: string; help: string; action: string; onAction: () => void; above?: React.ReactNode; board?: React.ReactNode }) {
  useKeys({ Enter: onAction });
  return (
    <Stage
      board={board ?? <div className="size-full rounded-[14px] bg-well" />}
      panel={<Panel above={above} title={title} help={help} footer={<Button variant="primary" onClick={onAction}>{action}</Button>} />}
    />
  );
}

/** Time left to look, as a line that runs out. */
export function TimeBar({ ms }: { ms: number }) {
  return (
    <div aria-hidden className="h-[4px] overflow-hidden rounded-full bg-press" style={{ width: "var(--board)" }}>
      <motion.div className="h-full rounded-full bg-ink" initial={{ width: "100%" }} animate={{ width: "0%" }} transition={{ duration: ms / 1000, ease: "linear" }} />
    </div>
  );
}

/** Reports progress without asking the parent to keep its callback stable. */
export function useProgress(value: number, onProgress?: (p: number) => void) {
  const cb = useRef(onProgress);
  useEffect(() => { cb.current = onProgress; });
  useEffect(() => { cb.current?.(value); }, [value]);
}

/** What a runner shows after its last item when it stands on its own page. */
export interface Recap {
  again: () => void;
  /** Quiet way out, next to the main button. */
  exit: React.ReactNode;
}
