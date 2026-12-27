"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionStep } from "@/core/types";
import { LadderRunner } from "@/features/patterns/ladder-runner";
import { MixedRunner } from "@/features/patterns/mixed-runner";
import { PlayoutRunner } from "@/features/play/playout-runner";
import type { StepSummary } from "@/features/runners";
import { SightRunner } from "@/features/see/sight-runner";
import { StructureRunner } from "@/features/structures/structure-runner";
import type { SessionRecord } from "@/platform/backup";
import { completeStep, getSettings, listAttempts, saveSettings, startSession } from "@/platform/db";
import { Button, Dialog } from "@/ui/kit";
import { useTitleStore, useWindowTitle } from "@/ui/shell/title-store";
import { Between } from "./between";
import { End } from "./end";
import { levelAfter, loadItemRatings, motifsIn, type LevelChange } from "./level";
import { nextStep, stepName } from "./steps";
import { useKeys } from "./use-keys";
import { useToday, type Today } from "./use-today";

type Phase =
  | { kind: "run"; index: number }
  | { kind: "between"; index: number; summary: StepSummary }
  | { kind: "end"; level?: LevelChange | null };

/** Runs once, when the last step closes the session. A level that cannot be moved must not hold up the end. */
async function moveLevel(record: SessionRecord): Promise<LevelChange | null> {
  try {
    const own = (await listAttempts(record.startedAt)).filter((a) => a.at <= (record.finishedAt ?? Infinity));
    const ratings = await loadItemRatings(motifsIn(own));
    const change = levelAfter((await getSettings()).rating, own, (id) => ratings.get(id));
    if (change) await saveSettings({ rating: change.to });
    return change;
  } catch {
    return null;
  }
}

export function SessionScreen() {
  // The session belongs to the day it was opened on, even if midnight passes while it runs.
  const [date, setDate] = useState<string | null>(null);
  const today = useToday(date);
  const [error, setError] = useState(false);
  const plan = today?.plan;

  useEffect(() => {
    if (!plan || date) return;
    startSession(plan).then((r) => setDate(r.date), () => setError(true));
  }, [plan, date]);

  if (error) return <Failed onRetry={() => setError(false)} />;
  return date && today?.record ? <Running today={today} /> : <Waiting />;
}

function Waiting() {
  useWindowTitle("Session");
  return null;
}

function Failed({ onRetry }: { onRetry: () => void }) {
  useWindowTitle("Session");
  return (
    <div className="grid h-full place-items-center">
      <div className="max-w-[420px] px-8 text-center">
        <h1 className="text-title">The session could not be saved</h1>
        <p className="mt-2 text-ink-2">There may be no space left on this computer. Free some up, then try again.</p>
        <Button variant="primary" className="mt-6" onClick={onRetry}>Try again</Button>
      </div>
    </div>
  );
}

function Running({ today }: { today: Today }) {
  const router = useRouter();
  const { plan, done, date } = today;
  const total = plan.steps.length;
  const [phase, setPhase] = useState<Phase>(() => {
    const index = nextStep(plan, done);
    return index < 0 ? { kind: "end" } : { kind: "run", index };
  });
  const [part, setPart] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const finished = useRef(new Set<number>());

  const title = phase.kind === "run" ? stepName(plan.steps[phase.index]) : phase.kind === "between" ? "Session" : "What moved";
  const progress = phase.kind === "end" ? null : Math.min(1, (done.length + (phase.kind === "run" && !done.includes(phase.index) ? part : 0)) / total);
  useSessionTitle(title, progress);

  const leave = useCallback(() => router.push("/"), [router]);
  useKeys({ escape: phase.kind === "run" ? () => setLeaving(true) : leave });

  const finish = async (index: number, summary: StepSummary) => {
    if (finished.current.has(index)) return;
    finished.current.add(index);
    const record = await completeStep(date, index);
    const over = record && nextStep(record.plan, record.done) < 0;
    const level = over ? await moveLevel(record) : null;
    setPart(0);
    setPhase(over ? { kind: "end", level } : { kind: "between", index, summary });
  };

  if (phase.kind === "end") return <End today={today} level={phase.level} onDone={leave} />;
  if (phase.kind === "between") {
    return <Between today={today} index={phase.index} summary={phase.summary} onLeave={leave} onNext={(index) => setPhase({ kind: "run", index })} />;
  }
  return (
    <>
      <Runner key={phase.index} step={plan.steps[phase.index]} onProgress={setPart} onDone={(s) => void finish(phase.index, s)} />
      <Dialog
        open={leaving} onOpenChange={setLeaving} title="Leave the session?"
        description="Finished steps are kept. This one starts again with new positions when you come back."
        footer={<><Button onClick={leave}>Leave</Button><Button variant="primary" autoFocus onClick={() => setLeaving(false)}>Stay</Button></>}
      />
    </>
  );
}

/** Runners may name themselves too. Inside a session the step name and the session's progress win. */
function useSessionTitle(title: string, progress: number | null) {
  useWindowTitle(title, progress);
  useEffect(() => {
    const hold = () => {
      const s = useTitleStore.getState();
      if (s.title !== title || s.progress !== progress) s.set({ title, progress });
    };
    hold();
    return useTitleStore.subscribe(hold);
  }, [title, progress]);
}

function Runner({ step, onProgress, onDone }: { step: SessionStep; onProgress: (p: number) => void; onDone: (s: StepSummary) => void }) {
  const shared = { onProgress, onDone, doneLabel: "Next" };
  switch (step.kind) {
    case "sight": return <SightRunner step={step} {...shared} />;
    case "ladder": return <LadderRunner step={step} {...shared} />;
    case "mixed": return <MixedRunner step={step} {...shared} />;
    case "structure": return <StructureRunner step={step} {...shared} />;
    case "playout": return <PlayoutRunner step={step} {...shared} />;
  }
}
