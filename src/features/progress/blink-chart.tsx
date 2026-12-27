"use client";
import { Tooltip } from "@/ui/kit";
import type { BlinkGame } from "./measures";

const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

/** One dot per game, oldest on the left. Only the first and last carry a number, the rest show theirs when pointed at. */
export function BlinkChart({ games }: { games: BlinkGame[] }) {
  const top = Math.max(4, ...games.map((g) => g.blinks));
  const x = (i: number) => (i / Math.max(1, games.length - 1)) * 100;
  const y = (n: number) => 100 - (n / top) * 100;
  const d = games.map((g, i) => `${i ? "L" : "M"}${x(i)} ${y(g.blinks)}`).join(" ");
  return (
    <div>
      <div className="relative mx-3 mb-3 mt-12 h-24">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
          <line x1={0} x2={100} y1={100} y2={100} stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
          <path d={d} fill="none" stroke="var(--ink)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <ul aria-label="Blinks per game, oldest first">
          {games.map((g, i) => {
            const end = i === 0 || i === games.length - 1;
            return (
              <li key={g.id} className="absolute size-7 -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(i)}%`, top: `${y(g.blinks)}%` }}>
                <Tooltip content={<span className="tnum">{g.blinks} {g.blinks === 1 ? "blink" : "blinks"} against {g.rival || "an unnamed opponent"}, {day(g.at)}</span>}>
                  <button type="button" aria-label={`${g.blinks} against ${g.rival || "an unnamed opponent"}, ${day(g.at)}`} className="group grid size-full place-items-center rounded-full">
                    <span className="size-[9px] rounded-full bg-ink shadow-[0_0_0_2px_var(--sheet)] transition-transform duration-150 group-hover:scale-125" />
                  </button>
                </Tooltip>
                {end && <span aria-hidden className="tnum pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 text-small font-semibold">{g.blinks}</span>}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mx-3 flex justify-between text-tiny text-ink-3"><span>{day(games[0].at)}</span><span>{day(games.at(-1)!.at)}</span></div>
    </div>
  );
}
