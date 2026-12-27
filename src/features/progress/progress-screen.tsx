"use client";
import { useEffect, useMemo, useState } from "react";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import type { Attempt, GameRecord, MotifId, Settings } from "@/core/types";
import { loadItemRatings, motifsIn } from "@/features/session/level";
import { nextStep, stepName } from "@/features/session/steps";
import { useToday } from "@/features/session/use-today";
import type { SessionRecord } from "@/platform/backup";
import { useAttempts, useGames, useSessions, useSettings } from "@/platform/hooks";
import { ButtonLink, Empty, List, Page, PageHeader, Row, Section, Shift, TransferCurve } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { BlinkChart } from "./blink-chart";
import { CalendarStrip } from "./calendar-strip";
import { blinkGames, blinkSentence, calendar, MIN_BLINK_GAMES, MIN_RATED, ratingView, seeing, transferLines, type SightCell } from "./measures";

export function ProgressScreen() {
  useWindowTitle("Progress");
  const { settings, ready } = useSettings();
  const attempts = useAttempts();
  const games = useGames();
  const sessions = useSessions();
  if (!ready || !attempts || !games || !sessions) return null;
  return <Loaded settings={settings} attempts={attempts} games={games} sessions={sessions} />;
}

/** Real ratings of the positions answered. Until they are read, distance stands in for them. */
function useItemRatings(attempts: Attempt[]) {
  const ids = motifsIn(attempts).join();
  const [ratings, setRatings] = useState<Map<string, number> | null>(null);
  useEffect(() => {
    let live = true;
    void loadItemRatings((ids ? ids.split(",") : []) as MotifId[]).then((r) => { if (live) setRatings(r); });
    return () => { live = false; };
  }, [ids]);
  return ratings;
}

const date = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

function Loaded({ settings, attempts, games, sessions }: { settings: Settings; attempts: Attempt[]; games: GameRecord[]; sessions: SessionRecord[] }) {
  const [now] = useState(() => Date.now());
  const ratings = useItemRatings(attempts);
  const motifs = useMemo(() => transferLines(attempts), [attempts]);
  const sight = useMemo(() => seeing(attempts, now), [attempts, now]);
  const blinks = useMemo(() => blinkGames(games), [games]);
  const rating = useMemo(() => (ratings ? ratingView(settings.rating, attempts, sessions, (id) => ratings.get(id)) : null), [ratings, settings.rating, attempts, sessions]);
  const weeks = useMemo(() => calendar(sessions, now), [sessions, now]);
  const scored = motifs.filter((m) => m.skill.transfer !== null);
  const weakest = scored.length > 1 ? MOTIF_BY_ID[scored[0].skill.motif].name : null;
  const recent = weeks.flatMap((w) => w.days).filter((d) => d.state !== "none").length;

  if (!attempts.length && !blinks.length && !sessions.length) {
    return (
      <Page width={720}>
        <PageHeader title="Progress" />
        <Empty title="Nothing to show yet" action={<ButtonLink href="/session/" variant="primary">Start a session</ButtonLink>}>
          After a session or two this page shows which ideas hold up when the position changes.
        </Empty>
      </Page>
    );
  }

  const rated = rating !== null && rating.attempts >= MIN_RATED;
  const waiting = [
    !motifs.length && { title: "Tactics", need: "Solve a few positions in a session." },
    !sight.lines.length && { title: "Board vision", need: sight.tries ? "Four answers in the same drill are enough to start." : "Do the first step of a session, or a drill in Board vision." },
    blinks.length < MIN_BLINK_GAMES && {
      title: "Help you needed in games",
      need: `Play ${MIN_BLINK_GAMES - blinks.length} ${blinks.length ? "more " : ""}${MIN_BLINK_GAMES - blinks.length === 1 ? "game" : "games"}, and hold Space when you want help seeing the board.`,
    },
    rating !== null && !rated && {
      title: "Rating",
      need: `Solve ${MIN_RATED - rating.attempts} more ${MIN_RATED - rating.attempts === 1 ? "position" : "positions"} without help.`,
    },
    !recent && { title: "Sessions", need: "Start one from Today." },
  ].filter((x) => !!x);

  return (
    <Page width={720}>
      <PageHeader title="Progress" />
      <DoNext weakest={weakest} />

      {motifs.length > 0 && (
        <Section title="Tactics" className="mb-14">
          <p className="-mt-2 mb-4 max-w-[60ch] text-ink-2">
            {scored.length
              ? "How often each idea works for you in positions you have not seen, out of 100. Weakest first. The line falls where the position stops looking familiar."
              : "The ideas you have met so far. Each one gets a score out of 100 once there are enough answers."}
          </p>
          <List>
            {motifs.map(({ skill, sentence }) => (
              <Row
                key={skill.motif} href={`/patterns/motif/?id=${skill.motif}`} title={MOTIF_BY_ID[skill.motif].name} detail={sentence}
                trail={skill.transfer !== null && (
                  <span className="flex shrink-0 items-center gap-5">
                    <TransferCurve values={skill.accuracy} width={148} height={40} />
                    <span className="tnum w-8 text-right text-head">{skill.transfer}</span>
                  </span>
                )}
              />
            ))}
          </List>
          {scored.length > 0 && <div className="mt-2 flex justify-end pr-[82px]"><p className="flex w-[148px] justify-between text-tiny text-ink-3"><span>Familiar</span><span>Unrelated</span></p></div>}
        </Section>
      )}

      {sight.lines.length > 0 && (
        <Section title="Board vision" className="mb-14">
          <p className="-mt-2 mb-4 max-w-[60ch] text-ink-2">
            {sight.comparableFrom === null
              ? "How much you found in each drill, and how long the ones you solved took. The hollow dot is your first week, the solid one the last seven days."
              : `How much you found in each drill, and how long the ones you solved took. From ${date(sight.comparableFrom)} this compares your first week with your latest.`}
          </p>
          <table className="tnum w-full border-collapse text-left">
            <thead>
              <tr className="text-small text-ink-3 [&>th]:pb-2 [&>th]:font-medium">
                <th scope="col">Drill</th>
                <th scope="col" className="w-[220px]"><span className="flex justify-between px-2"><span>0%</span><span>100%</span></span></th>
                {sight.comparableFrom === null && <th scope="col" className="w-[132px] text-right">First week</th>}
                <th scope="col" className="w-[132px] text-right">{sight.comparableFrom === null ? "Last seven days" : "So far"}</th>
              </tr>
            </thead>
            <tbody>
              {sight.lines.map((l) => (
                <tr key={l.drill} className="border-t border-line [&>*]:py-3">
                  <th scope="row" className="font-semibold">{l.name}</th>
                  <td><Shift from={sight.comparableFrom === null && l.first ? l.first.score * 100 : null} to={l.last ? l.last.score * 100 : null} /></td>
                  {sight.comparableFrom === null && <SightValue cell={l.first} quiet />}
                  <SightValue cell={l.last} />
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {blinks.length >= MIN_BLINK_GAMES && (
        <Section title="Help you needed in games" className="mb-14">
          <p className="-mt-2 max-w-[60ch] text-ink-2">{blinkSentence(blinks)}</p>
          <BlinkChart games={blinks} />
        </Section>
      )}

      {rated && (
        <Section title="Rating" className="mb-14">
          <p className="-mt-2 max-w-[60ch] text-ink-2">
            <span className="tnum">
              {rating.provisional
                ? <>About <b className="font-semibold text-ink">{rating.rating}</b>, but that is still a rough guess from {rating.attempts} answers. </>
                : <>About <b className="font-semibold text-ink">{rating.rating}</b>. </>}
              It could be anywhere from {rating.low} to {rating.high}.
            </span>{" "}
            It comes from the positions you solve here, not from games against people.
          </p>
        </Section>
      )}

      {recent > 0 && (
        <Section title="Sessions" className="mb-14">
          <p className="-mt-2 mb-5 text-ink-2">{recent === 1 ? "One day" : `${recent} days`} in the last eight weeks.{weeks.some((w) => w.days.some((d) => d.state === "part")) && " An outline means the session was not finished."}</p>
          <CalendarStrip weeks={weeks} />
        </Section>
      )}

      {waiting.length > 0 && (
        <Section title="Shown once there is more to go on">
          <List>{waiting.map((w) => <Row key={w.title} title={w.title} detail={w.need} />)}</List>
        </Section>
      )}
    </Page>
  );
}

/** One thing to do now. The rest of the page is there to look at. */
function DoNext({ weakest }: { weakest: string | null }) {
  const today = useToday();
  if (!today) return <div className="mb-14 h-[104px]" />;
  const next = nextStep(today.plan, today.done);
  const step = next < 0 ? null : today.plan.steps[next];
  return (
    <section className="mb-14 flex items-center gap-8 rounded-[18px] bg-well px-6 py-5">
      <div className="min-w-0 flex-1">
        <h2 className="text-head">{step ? `Next: ${stepName(step)}` : "Next: play a game"}</h2>
        <p className="mt-1 text-ink-2">
          {step ? step.reason : "Today's session is done. A game shows whether it sticks."}
          {weakest && ` Your weakest tactic so far is ${weakest.toLowerCase()}.`}
        </p>
      </div>
      <ButtonLink href={step ? "/session/" : "/play/"} variant="primary">{!step ? "Play" : today.done.length ? "Continue" : "Start"}</ButtonLink>
    </section>
  );
}

function SightValue({ cell, quiet }: { cell: SightCell | null; quiet?: boolean }) {
  if (!cell) return <td className="text-right text-small text-ink-3">Too few to say</td>;
  return (
    <td className="text-right">
      <span className={quiet ? "text-ink-2" : "font-semibold"}>{Math.round(cell.score * 100)}%</span>
      <span className="inline-block w-[52px] text-small text-ink-2">{cell.ms === null ? "" : `${Math.max(1, Math.round(cell.ms / 1000))} s`}</span>
    </td>
  );
}
