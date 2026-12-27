"use client";
import { cn } from "@/lib/utils";

/**
 * Every screen with a board uses this. The board is as large as the window allows and never moves
 * between screens. The panel is exactly as tall as the board: its title sits on the board's top edge
 * and its buttons on the bottom edge.
 */
export function Stage({ board, under, panel, side, className }: {
  board: React.ReactNode;
  /** Row under the board, usually the lens dock. */
  under?: React.ReactNode;
  panel: React.ReactNode;
  /** Sits in the margin left of the board without moving it, for an evaluation bar. */
  side?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn("flex h-full min-h-0 items-start justify-center gap-8 px-8 pt-6 xl:gap-12", className)}
      style={{ "--board": "min(calc(100dvh - 44px - 142px), calc(100vw - var(--sidebar-w) - 440px), 860px)" } as React.CSSProperties}
    >
      <div className="flex shrink-0 flex-col items-center gap-3">
        <div className="relative" style={{ width: "var(--board)", height: "var(--board)" }}>
          {side && <div className="absolute inset-y-0 -left-[18px] flex">{side}</div>}
          <div className="@container size-full">{board}</div>
        </div>
        <div className="flex h-[52px] items-center justify-center">{under}</div>
      </div>
      <aside className="flex w-[372px] min-w-[300px] shrink flex-col" style={{ height: "var(--board)" }}>{panel}</aside>
    </div>
  );
}

/** Title on the top edge, actions on the bottom edge, one thing in between. The middle scrolls if it must. */
export function Panel({ title, help, above, children, footer }: {
  title: React.ReactNode; help?: React.ReactNode;
  /** Pips or a back link, above the title. */
  above?: React.ReactNode;
  children?: React.ReactNode; footer?: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      {above && <div className="mb-4 flex min-h-5 shrink-0 items-center justify-between">{above}</div>}
      {/* The title says how an answer went, so it is read out when it changes. */}
      <div aria-live="polite" className="shrink-0">
        <h1 className="text-title">{title}</h1>
        {help && <p className="mt-1.5 text-body text-ink-2">{help}</p>}
      </div>
      <div className="scroll-area -mr-3 mt-5 min-h-0 flex-1 pr-1">{children}</div>
      {footer && <div className="mt-4 flex shrink-0 flex-wrap items-center gap-2">{footer}</div>}
    </div>
  );
}
