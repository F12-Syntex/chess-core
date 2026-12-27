"use client";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import type { StepSummary } from "@/features/runners";
import { Button } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { StepRow } from "./step-row";
import { nextStep, stepMinutes } from "./steps";
import { useKeys } from "./use-keys";
import type { Today } from "./use-today";

/** One quiet page between two steps: what the last one showed, and what comes next. */
export function Between({ today, index, summary, onNext, onLeave }: {
  today: Today; index: number; summary: StepSummary; onNext: (index: number) => void; onLeave: () => void;
}) {
  const { plan, attempts } = today;
  const done = today.done.includes(index) ? today.done : [...today.done, index];
  const next = nextStep(plan, done);
  // The box arrives empty and is then ticked, so that the tick is seen.
  const [ticked, setTicked] = useState(false);
  useEffect(() => { const t = setTimeout(() => setTicked(true), 260); return () => clearTimeout(t); }, []);
  const go = () => onNext(next);
  useKeys({ enter: next >= 0 && go });
  if (next < 0) return null;
  return (
    <div className="scroll-area grid h-full place-items-center">
      <motion.div {...rise} className="w-full max-w-[504px] px-8 pb-16 pt-8">
        <h1 className="text-title">{summary.headline}</h1>
        {summary.total > 0 && <p className="tnum mt-1.5 text-ink-2">{summary.correct} of {summary.total} right.</p>}
        <ul className="mt-7 border-t border-line pt-4">
          <StepRow step={plan.steps[index]} done={ticked} minutes={stepMinutes(plan.steps[index], plan, attempts)} brief />
          <StepRow step={plan.steps[next]} done={false} active task minutes={stepMinutes(plan.steps[next], plan, attempts)} />
        </ul>
        <div className="mt-8 flex items-center gap-2">
          <Button variant="primary" size="lg" onClick={go}>Continue</Button>
          <Button variant="quiet" size="lg" onClick={onLeave}>Stop here for now</Button>
        </div>
      </motion.div>
    </div>
  );
}
