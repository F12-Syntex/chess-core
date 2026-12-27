"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { explainMoment, HABITS } from "@/core/review";
import { stepTask } from "@/features/session/guide";
import { nextStep, stepMinutes, stepName } from "@/features/session/steps";
import { useKeys } from "@/features/session/use-keys";
import type { Today } from "@/features/session/use-today";
import { useGames } from "@/platform/hooks";
import { Board } from "@/ui/board";
import { Button, Page } from "@/ui/kit";
import { useExample } from "./example";

/** The next step on top. Underneath, what follows it and the one mistake worth remembering. */
export function OverviewView({ today: { plan, done, attempts } }: { today: Today }) {
  const router = useRouter();
  const games = useGames();
  const next = nextStep(plan, done);
  const step = next < 0 ? null : plan.steps[next];
  const example = useExample(step);
  const start = () => router.push(step ? "/session/" : "/play/");
  useKeys({ enter: start });
  const then = plan.steps.map((s, i) => ({ s, i })).filter(({ i }) => i !== next && !done.includes(i));

  const mistake = useMemo(() => {
    const game = games?.find((g) => g.review?.moments.length);
    const m = game && [...game.review!.moments].sort((a, b) => b.swing - a.swing)[0];
    if (!m) return null;
    const move = game.review!.moves[m.ply - 1];
    return { game, fen: m.kind === "missed" ? move.fenBefore : move.fenAfter, san: move.san, missed: m.kind === "missed", x: explainMoment(move, m.kind) };
  }, [games]);

  return (
    <Page width={900}>
      <div className="flex items-start gap-10">
        <figure className="w-[300px] shrink-0">
          <div aria-hidden className="@container pointer-events-none aspect-square overflow-hidden rounded-[14px] bg-well">
            {example && <Board mini fen={example.fen} orientation={example.side} scene={example.scene} lastMove={example.lastMove} />}
          </div>
          {example && <figcaption className="mt-2 text-small text-ink-2"><b className="mr-1.5 font-semibold text-ink">Example</b>{example.caption}</figcaption>}
        </figure>
        <div className="min-w-0 flex-1 pt-4">
          <p className="tnum text-small text-ink-2">{step ? `Today, step ${next + 1} of ${plan.steps.length}` : "Today is done"}</p>
          <h1 className="mt-2 text-display">{step ? stepName(step) : "Now play a game"}</h1>
          <p className="mt-2 max-w-[48ch] text-ink-2">{step ? stepTask(step) : "Use what you practised. Afterwards the app shows you the few moves that decided the game."}</p>
          {step && <p className="mt-3 max-w-[48ch] text-ink-2">{step.reason}</p>}
          <Button variant="primary" size="lg" className="mt-6" onClick={start}>{step ? `${done.length ? "Continue" : "Start"}, about ${stepMinutes(step, plan, attempts)} min` : "Play a game"}</Button>
        </div>
      </div>
      <div className="mt-9 grid grid-cols-2 gap-10 border-t border-line pt-7">
        {then.length > 0 && (
          <section>
            <h2 className="text-head">Then</h2>
            <ol className="mt-1.5">
              {then.map(({ s, i }) => <li key={i} className="flex items-baseline justify-between gap-3 py-1 text-ink-2"><span>{stepName(s)}</span><span className="tnum shrink-0 text-small text-ink-3">{stepMinutes(s, plan, attempts)} min</span></li>)}
            </ol>
          </section>
        )}
        {mistake && (
          <section className="flex gap-5">
            <div aria-hidden className="@container pointer-events-none size-[136px] shrink-0 overflow-hidden rounded-[10px]">
              <Board mini fen={mistake.fen} orientation={mistake.game.userColor} scene={mistake.x.scene} />
            </div>
            <div className="min-w-0">
              <h2 className="text-head">Biggest mistake in your last game</h2>
              <p className="mt-1 text-small text-ink-2">{mistake.x.prize && <>{mistake.missed ? `Instead of ${mistake.san} you could have won ${mistake.x.prize}. ` : `${mistake.san} lost ${mistake.x.prize}. `}</>}{HABITS[mistake.x.habit]}</p>
              <Link href={`/games/review/?id=${encodeURIComponent(mistake.game.id)}`} className="mt-1.5 inline-block rounded py-1 text-small font-medium underline decoration-line-strong underline-offset-[3px]">Go through it</Link>
            </div>
          </section>
        )}
      </div>
    </Page>
  );
}
