"use client";
import { useEffect, useMemo, useState } from "react";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import type { Attempt, GameRecord, MotifId, Settings } from "@/core/types";
import { loadItemRatings, motifsIn } from "@/features/session/level";
import type { SessionRecord } from "@/platform/backup";
import { useAttempts, useGames, useSessions, useSettings } from "@/platform/hooks";
import { ButtonLink, Empty, List, Page, PageHeader, Row, Section, TransferCurve } from "@/ui/kit";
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
    !motifs.length && { title: "Transfer", need: "Solve a few positions in Patterns or in a session." },
    !sight.lines.length && { title: "Seeing", need: sight.tries ? "Four answers in the same drill are enough to start." : "Do one of the drills in See." },
    blinks.length < MIN_BLINK_GAMES && {
      title: "Blinks per game",
      need: `Play ${MIN_BLINK_GAMES - blinks.length} ${blinks.length ? "more " : ""}${MIN_BLINK_GAMES - blinks.length === 1 ? "game" : "games"}, and hold Space whenever you want to look through a lens.`,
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

      {motifs.length > 0 && (
        <Section title="Transfer" className="mb-14">
          <p className="-mt-2 mb-4 max-w-[60ch] text-ink-2">
            How often an idea still works for you as the position looks less like the first example. Weakest first, out of 100.
          </p>
          <List>
            {motifs.map(({ skill, sentence }) => (
              <Row
                key={skill.motif} href={`/patterns/motif/?id=${skill.motif}`} title={MOTIF_BY_ID[skill.motif].name} detail={sentence}
                trail={
                  <span className="flex shrink-0 items-center gap-5">
                    <TransferCurve values={skill.accuracy} width={148} height={40} />
                    <span className="tnum w-8 text-right text-head">{skill.transfer ?? ""}</span>
                  </span>
                }
              />
            ))}
          </List>
          <div className="mt-2 flex justify-end pr-[82px]"><p className="flex w-[148px] justify-between text-tiny text-ink-3"><span>Familiar</span><span>Unrelated</span></p></div>
        </Section>
      )}

      {sight.lines.length > 0 && (
        <Section title="Seeing" className="mb-14">
          <p className="-mt-2 mb-4 max-w-[60ch] text-ink-2">
            {sight.comparableFrom === null
              ? "How much you found in each drill, and how long it took. Your first week against the last seven days."
              : `How much you found in each drill, and how long it took. From ${date(sight.comparableFrom)} this compares your first week with your latest.`}
          </p>
          <table className="tnum w-full border-collapse text-left">
            <thead>
              <tr className="text-small text-ink-3 [&>th]:pb-2 [&>th]:font-medium">
                <th scope="col">Drill</th>
                {sight.comparableFrom === null && <th scope="col" className="w-[160px] text-right">First week</th>}
                <th scope="col" className="w-[160px] text-right">{sight.comparableFrom === null ? "Last seven days" : "So far"}</th>
              </tr>
            </thead>
            <tbody>
              {sight.lines.map((l) => (
                <tr key={l.drill} className="border-t border-line [&>*]:py-3">
                  <th scope="row" className="font-semibold">{l.name}</th>
                  {sight.comparableFrom === null && <SightValue cell={l.first} quiet />}
                  <SightValue cell={l.last} />
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {blinks.length >= MIN_BLINK_GAMES && (
        <Section title="Blinks per game" className="mb-14">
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
        <Section title="Not enough yet">
          <List>{waiting.map((w) => <Row key={w.title} title={w.title} detail={w.need} />)}</List>
        </Section>
      )}
    </Page>
  );
}

function SightValue({ cell, quiet }: { cell: SightCell | null; quiet?: boolean }) {
  if (!cell) return <td className="text-right text-small text-ink-3">Too few to say</td>;
  return (
    <td className="text-right">
      <span className={quiet ? "text-ink-2" : "font-semibold"}>{Math.round(cell.score * 100)}%</span>
      <span className="inline-block w-[68px] text-small text-ink-2">{cell.ms === null ? "" : `${Math.max(1, Math.round(cell.ms / 1000))} s`}</span>
    </td>
  );
}
