"use client";
import { cn } from "@/lib/utils";

/**
 * Every screen with a board uses this. The board is as large as the window allows and never moves
 * between screens. The panel on the right holds one thing at a time.
 */
export function Stage({ board, under, panel, side, className }: {
  board: React.ReactNode;
  /** Row under the board, usually the lens dock. */
  under?: React.ReactNode;
  panel: React.ReactNode;
  /** Narrow column left of the board, for an evaluation bar. */
  side?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex h-full min-h-0 justify-center gap-8 px-8 py-6 xl:gap-12", className)}>
      <div className="flex min-h-0 min-w-0 shrink-0 flex-col items-center justify-center gap-4">
        <div className="flex items-stretch gap-3">
          {side}
          <div className="@container" style={{ width: `min(calc(100dvh - 44px - ${under ? 156 : 88}px), calc(100vw - var(--sidebar-w) - 440px), 860px)` }}>{board}</div>
        </div>
        {under && <div className="flex h-[52px] items-center justify-center">{under}</div>}
      </div>
      <aside className="flex min-h-0 w-[372px] min-w-[300px] shrink flex-col justify-center">{panel}</aside>
    </div>
  );
}
