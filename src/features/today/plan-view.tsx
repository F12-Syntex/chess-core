"use client";
import { Check as Tick } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { stepTask } from "@/features/session/guide";
import { nextStep, stepMinutes, stepName } from "@/features/session/steps";
import { useKeys } from "@/features/session/use-keys";
import type { Today } from "@/features/session/use-today";
import { cn } from "@/lib/utils";
import { Board } from "@/ui/board";
import { Button, Page, PageHeader } from "@/ui/kit";
import { useExample } from "./example";

/** The whole session as a path. The step to do now is open, the others say why they are there. */
export function PlanView({ today: { plan, done, attempts } }: { today: Today }) {
  const router = useRouter();
  const next = nextStep(plan, done);
  const example = useExample(next < 0 ? null : plan.steps[next]);
  const start = () => router.push(next >= 0 ? "/session/" : "/play/");
  useKeys({ enter: start });
  const minutes = plan.steps.map((s) => stepMinutes(s, plan, attempts));
  const left = minutes.reduce((n, m, i) => (done.includes(i) ? n : n + m), 0);
  return (
    <Page width={760}>
      <PageHeader title="Today" lead={next < 0 ? "Everything is done. Play a game and use what you practised." : done.length ? `About ${left} minutes left.` : `${plan.steps.length} steps, about ${left} minutes.`} />
      <ol>
        {plan.steps.map((step, i) => {
          const finished = done.includes(i), now = i === next;
          return (
            <li key={i} className={cn("relative flex gap-5", now ? "pb-9" : "pb-6")}>
              {i < plan.steps.length - 1 && <span aria-hidden className="absolute bottom-1 left-[13px] top-9 w-px bg-line-strong" />}
              <span aria-hidden className={cn("tnum mt-px grid size-[27px] shrink-0 place-items-center rounded-full text-small font-semibold", now ? "bg-ink text-on-ink" : "bg-hover text-ink-2")}>
                {finished ? <Tick size={14} weight="bold" /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className={cn(now ? "text-title" : "text-head", finished && "text-ink-3")}>{stepName(step)}{finished && <span className="sr-only">, finished</span>}</h2>
                  {!finished && !now && <span className="tnum shrink-0 text-small text-ink-3">{minutes[i]} min</span>}
                </div>
                {!finished && <p className="mt-1 max-w-[52ch] text-ink-2">{now ? stepTask(step) : step.reason}</p>}
                {now && (
                  <>
                    <h3 className="mt-4 text-head">Why this one</h3>
                    <p className="mt-0.5 max-w-[52ch] text-ink-2">{step.reason}</p>
                    <Button variant="primary" size="lg" className="mt-5" onClick={start}>{`${done.length ? "Continue" : "Start"}, about ${minutes[i]} min`}</Button>
                  </>
                )}
              </div>
              {now && (
                <figure className="w-[208px] shrink-0">
                  <div aria-hidden className="@container pointer-events-none aspect-square overflow-hidden rounded-[10px] bg-well">
                    {example && <Board mini fen={example.fen} orientation={example.side} scene={example.scene} lastMove={example.lastMove} />}
                  </div>
                  {example && <figcaption className="mt-2 text-small text-ink-2"><b className="mr-1.5 font-semibold text-ink">Example</b>{example.caption}</figcaption>}
                </figure>
              )}
            </li>
          );
        })}
      </ol>
      {next < 0 && <Button variant="primary" size="lg" className="mt-4" onClick={start}>Play a game</Button>}
    </Page>
  );
}
