"use client";
import { useMemo } from "react";
import { sightSkill } from "@/core/learn";
import { SIGHT_DRILLS } from "@/core/sight";
import type { Attempt, SightDrill } from "@/core/types";
import { getLens } from "@/core/vision";
import { useAttempts } from "@/platform/hooks";
import { Board } from "@/ui/board";
import { ButtonLink, LensIcon, List, Page, PageHeader, Row, Section } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useRouter } from "next/navigation";
import { useKeys } from "./lib/use-keys";
import { lower, word } from "./lib/words";

const SHOWN = "r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R1BQ1RK1 w - - 0 9";

/** One never tried comes first, then the weakest, then the one left alone the longest. */
function pickNext(attempts: Attempt[]): { drill: SightDrill; why: string } {
  const all = SIGHT_DRILLS.map((drill) => ({
    drill, skill: sightSkill(drill.id, attempts), last: attempts.filter((a) => a.skill === `sight:${drill.id}`).at(-1)?.at ?? 0,
  }));
  const untried = all.filter((x) => !x.last);
  if (untried.length === all.length) return { drill: all[0].drill, why: "Start with loose pieces, because most tactics begin there." };
  if (untried.length) return { drill: untried[0].drill, why: `You have not tried ${lower(untried[0].drill.name)} yet.` };
  const weak = all.filter((x) => (x.skill.score ?? 1) < 0.75).sort((a, b) => (a.skill.score ?? 1) - (b.skill.score ?? 1))[0];
  if (weak) return { drill: weak.drill, why: `${weak.drill.name} is your lowest lately, at ${Math.round((weak.skill.score ?? 0) * 100)} percent.` };
  const old = [...all].sort((a, b) => a.last - b.last)[0];
  return { drill: old.drill, why: `${old.drill.name} is the one you have left alone the longest.` };
}

export function SeeScreen() {
  const router = useRouter();
  const attempts = useAttempts();
  useWindowTitle("Board vision");
  const next = useMemo(() => (attempts ? pickNext(attempts) : null), [attempts]);
  const href = next ? `/see/drill/?id=${next.drill.id}` : "/see/";
  const scene = useMemo(() => getLens("control").compute(SHOWN, "w"), []);
  useKeys({ Enter: next && (() => router.push(href)) });

  return (
    <Page>
      <PageHeader
        title="Board vision"
        lead={<>Short drills for noticing what is on the board before you think about a move. <span className="block min-h-[22px]">{next?.why}</span></>}
        action={<ButtonLink href={href} variant="primary" aria-disabled={!next}>{next ? `Start ${lower(next.drill.name)}` : "Start"}</ButtonLink>}
      />
      <Section>
        <div className="flex items-center gap-8 border-y border-line py-7">
          <div className="size-[196px] shrink-0"><Board fen={SHOWN} scene={scene} coordinates={false} className="rounded-[12px]" label="A position seen through the control lens" /></div>
          <div className="min-w-0">
            <h2 className="text-title">Look at any position</h2>
            <p className="mt-1.5 max-w-[44ch] text-body text-ink-2">Seven ways to look at any board. Play moves for both sides and watch what each one changes, or paste a position or a game of your own.</p>
            <ButtonLink href="/see/explore/" className="mt-4">Open the explorer</ButtonLink>
          </div>
        </div>
      </Section>
      <Section title={`${word(SIGHT_DRILLS.length)[0].toUpperCase()}${word(SIGHT_DRILLS.length).slice(1)} drills`} aside={attempts?.some((a) => a.mode === "sight") ? "Lately" : undefined}>
        <List>
          {SIGHT_DRILLS.map((d) => {
            const s = attempts && sightSkill(d.id, attempts);
            return (
              <Row
                key={d.id} href={`/see/drill/?id=${d.id}`} title={d.name} detail={d.trains}
                lead={<span className="grid size-9 shrink-0 place-items-center text-ink"><LensIcon id={d.lens} size={24} /></span>}
                trail={<span className="tnum shrink-0 text-body text-ink-2">{s ? (s.score === null ? <span className="text-small text-ink-3">Not tried</span> : `${Math.round(s.score * 100)}%`) : ""}</span>}
              />
            );
          })}
        </List>
      </Section>
    </Page>
  );
}
