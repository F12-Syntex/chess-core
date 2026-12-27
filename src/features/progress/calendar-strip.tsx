import { cn } from "@/lib/utils";
import type { CalendarDay, CalendarWeek } from "./measures";

const WORDS: Record<CalendarDay["state"], string> = { finished: "session finished", part: "session begun", none: "no session" };

/** Days in a row, weeks apart. The marks are the same boxes as in today's checklist. */
export function CalendarStrip({ weeks }: { weeks: CalendarWeek[] }) {
  return (
    <ol className="flex justify-between gap-3">
      {weeks.map((w) => (
        <li key={w.label} className="min-w-0 flex-1">
          <ol className="flex gap-[3px]">
            {Array.from({ length: 7 }, (_, i) => {
              const d = w.days[i];
              return (
                <li
                  key={i} title={d && `${d.label}, ${WORDS[d.state]}`} aria-label={d && `${d.label}, ${WORDS[d.state]}`} aria-hidden={!d}
                  className={cn("aspect-square min-w-0 flex-1 rounded-[30%]", !d ? "" : d.state === "finished" ? "bg-ink" : d.state === "part" ? "shadow-[inset_0_0_0_1.75px_var(--ink)]" : "bg-hover")}
                />
              );
            })}
          </ol>
          <p className="mt-2 text-tiny text-ink-3">{w.label}</p>
        </li>
      ))}
    </ol>
  );
}
