"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Welcome } from "@/features/onboarding/welcome";
import { stepTask } from "@/features/session/guide";
import { nextStep, stepMinutes, stepName } from "@/features/session/steps";
import { StepRow } from "@/features/session/step-row";
import { useKeys } from "@/features/session/use-keys";
import { useToday, type Today } from "@/features/session/use-today";
import { useSessions, useSettings } from "@/platform/hooks";
import { Board } from "@/ui/board";
import { Button, Panel, Stage } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useExample } from "./example";
import { OverviewView } from "./overview-view";
import { PlanView } from "./plan-view";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export function TodayScreen() {
  const { settings, ready } = useSettings();
  // Welcome stays up until it says it is finished, so nothing flashes past while the session opens.
  const [welcome, setWelcome] = useState<boolean | null>(null);
  if (ready && welcome === null) setWelcome(!settings.onboarded);
  if (welcome === null) return null;
  return welcome ? <Welcome onLeave={() => setWelcome(false)} /> : <Loaded />;
}

function Loaded() {
  const today = useToday();
  const { settings } = useSettings();
  useWindowTitle("Today");
  if (!today) return null;
  if (settings.todayLook === "plan") return <PlanView key={today.date} today={today} />;
  if (settings.todayLook === "overview") return <OverviewView key={today.date} today={today} />;
  return <TodayView key={today.date} today={today} />;
}

function TodayView({ today }: { today: Today }) {
  const router = useRouter();
  const sessions = useSessions();
  const { plan, done, attempts } = today;
  const next = nextStep(plan, done);
  const step = next >= 0 ? plan.steps[next] : null;
  const example = useExample(step);
  const start = () => router.push(step ? "/session/" : "/play/");
  useKeys({ enter: start });

  const minutes = (i: number) => stepMinutes(plan.steps[i], plan, attempts);
  const isNew = sessions !== undefined && !sessions.some((s) => s.finishedAt);

  return (
    <Stage
      board={example === undefined ? null : (
        <Board fen={example?.fen ?? START} orientation={example?.side ?? "w"} scene={example?.scene} lastMove={example?.lastMove} label={step ? "Example" : "Chess board"} />
      )}
      under={example && (
        <p className="text-balance text-center text-small text-ink-2" style={{ width: "var(--board)" }}><b className="mr-1.5 font-semibold text-ink">Example</b>{example.caption}</p>
      )}
      panel={step ? (
        <Panel
          above={<span className="tnum text-small text-ink-2">Today, step {next + 1} of {plan.steps.length}</span>}
          title={<span className="text-display">{stepName(step)}</span>}
          help={stepTask(step)}
          footer={<Button variant="primary" size="lg" className="w-full" onClick={start}>{done.length ? "Continue" : "Start"}, about {minutes(next)} min</Button>}
        >
          <h2 className="text-head">Why this one</h2>
          <p className="mt-1 text-ink-2">{step.reason}</p>
          {next + 1 < plan.steps.length && (
            <>
              <h2 className="mt-6 text-head">Then</h2>
              <ol className="mt-1">
                {plan.steps.map((s, i) => i > next && (
                  <li key={i} className="flex justify-between gap-3 py-1 text-ink-2"><span>{stepName(s)}</span><span className="tnum shrink-0 text-small text-ink-3">{minutes(i)} min</span></li>
                ))}
              </ol>
            </>
          )}
          {isNew && (
            <div className="mt-6 border-t border-line pt-5">
              <h2 className="text-head">How you improve here</h2>
              <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-ink-2">
                <li>Do this session once a day.</li>
                <li>Play a game, here or online.</li>
                <li>Go through your mistakes in Games. They come back in later sessions.</li>
              </ol>
            </div>
          )}
        </Panel>
      ) : (
        <Panel
          above={<span className="text-small text-ink-2">Today is done</span>}
          title={<span className="text-display">Now play a game</span>}
          help="Use what you practised. Afterwards the app shows you the few moves that decided the game."
          footer={<Button variant="primary" size="lg" className="w-full" onClick={start}>Play a game</Button>}
        >
          <ul>{plan.steps.map((s, i) => <StepRow key={i} step={s} done minutes={0} />)}</ul>
          <p className="mt-5 border-t border-line pt-4 text-ink-2">The next session is ready tomorrow. <Link href="/progress/" className="-my-1 inline-block rounded py-1 font-medium text-ink underline decoration-line-strong underline-offset-[3px]">See your progress</Link></p>
        </Panel>
      )}
    />
  );
}
