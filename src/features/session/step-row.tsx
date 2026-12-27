"use client";
import type { SessionStep } from "@/core/types";
import { cn } from "@/lib/utils";
import { Check } from "@/ui/kit";
import { stepTask } from "./guide";
import { stepName } from "./steps";

/** One line of the plan. A finished step keeps only its name. */
export function StepRow({ step, done, active, minutes, brief = done, task }: {
  step: SessionStep; done: boolean; active?: boolean; minutes: number;
  /** Name only. */
  brief?: boolean;
  /** Say what to do instead of why. */
  task?: boolean;
}) {
  return (
    <li className="flex gap-3.5 py-2.5">
      <Check done={done} active={active} size={22} className="mt-px" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <span className={cn("min-w-0 flex-1 font-semibold transition-colors duration-200", done && "text-ink-3")}>{stepName(step)}</span>
          {!brief && <span className="tnum shrink-0 text-small text-ink-3">{minutes} min</span>}
        </div>
        {!brief && <p className="mt-0.5 text-small text-ink-2">{task ? stepTask(step) : step.reason}</p>}
      </div>
      {done && <span className="sr-only">Finished</span>}
    </li>
  );
}
