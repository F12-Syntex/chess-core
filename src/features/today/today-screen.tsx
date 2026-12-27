"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { LensId } from "@/core/types";
import { describeLens, getLens } from "@/core/vision";
import { Welcome } from "@/features/onboarding/welcome";
import { minutesLeft, nextStep, stepMinutes } from "@/features/session/steps";
import { StepRow } from "@/features/session/step-row";
import { useKeys } from "@/features/session/use-keys";
import { useToday, type Today } from "@/features/session/use-today";
import { useSettings } from "@/platform/hooks";
import { Board } from "@/ui/board";
import { Button, ButtonLink, LENS_ITEMS, LensDock, Panel, Stage } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useDayPosition } from "./position";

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
  useWindowTitle("Today");
  return today ? <TodayView key={today.date} today={today} /> : null;
}

function TodayView({ today }: { today: Today }) {
  const router = useRouter();
  const { plan, done, attempts, date } = today;
  const position = useDayPosition(date, today.games);
  const [chosen, setChosen] = useState<string | null>();
  const [flipped, setFlipped] = useState(false);

  const next = nextStep(plan, done);
  const start = () => router.push("/session/");
  useKeys({ enter: next >= 0 && start, f: () => setFlipped((f) => !f) });

  const fen = position?.fen ?? START;
  const side = position?.side ?? "w";
  const lens = chosen === undefined ? (position?.lens ?? null) : chosen;
  const scene = useMemo(() => (lens ? getLens(lens as LensId).compute(fen, side) : undefined), [lens, fen, side]);
  const day = new Date(`${date}T12:00:00`);
  const left = minutesLeft(plan, done, attempts);

  return (
    <Stage
      board={position === undefined ? null : (
        <Board fen={fen} orientation={flipped ? (side === "w" ? "b" : "w") : side} scene={scene} lastMove={position?.lastMove} label="Position for today" />
      )}
      under={position === undefined ? null : (
        <LensDock items={LENS_ITEMS} value={lens} onChange={setChosen} note={lens ? describeLens(lens as LensId, fen, side) : undefined} />
      )}
      panel={
        <Panel
          title={<span className="text-display">{day.toLocaleDateString("en-GB", { weekday: "long" })}</span>}
          help={<>{day.toLocaleDateString("en-GB", { day: "numeric", month: "long" })}{next >= 0 && <span className="tnum">, about {left} minutes{done.length ? " left" : ""}</span>}</>}
          footer={next >= 0
            ? <Button variant="primary" size="lg" className="w-full" onClick={start}>{done.length ? "Continue" : "Start"}</Button>
            : (
              <>
                <p className="mb-2 w-full text-body text-ink-2">Today is done. The next session is ready tomorrow.</p>
                <ButtonLink href="/play/">Play a game</ButtonLink>
                <ButtonLink href="/progress/" variant="quiet">See what has changed</ButtonLink>
              </>
            )}
        >
          <ul>
            {plan.steps.map((s, i) => (
              <StepRow key={i} step={s} done={done.includes(i)} active={i === next} minutes={stepMinutes(s, plan, attempts)} />
            ))}
          </ul>
          {position && (
            <p className="mt-5 border-t border-line pt-4 text-small text-ink-3">
              {position.about}{" "}
              <Link href={position.href} className="-my-1 inline-block rounded py-1 font-medium text-ink-2 underline decoration-line-strong underline-offset-[3px] hover:text-ink">{position.link}</Link>
            </p>
          )}
        </Panel>
      }
    />
  );
}
