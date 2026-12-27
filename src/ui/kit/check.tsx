"use client";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";
import { easeOut } from "../motion";

/** Soft square that fills with ink and draws its tick. */
export function Check({ done, active, size = 24, className }: { done: boolean; active?: boolean; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center rounded-[30%] transition-colors duration-200", done ? "bg-ink" : active ? "shadow-[inset_0_0_0_2px_var(--ink)]" : "shadow-[inset_0_0_0_1.75px_var(--ink-4)]", className)}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 24 24" className="size-full" fill="none">
        <motion.path d="M7 12.6 10.6 16 17 8.8" stroke="var(--on-ink)" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"
          initial={false} animate={{ pathLength: done ? 1 : 0, opacity: done ? 1 : 0 }} transition={{ duration: 0.28, ease: easeOut }} />
      </svg>
    </span>
  );
}
