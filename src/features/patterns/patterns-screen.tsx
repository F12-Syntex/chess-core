"use client";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { MOTIF_PLURAL, MOTIFS as ORDER, motifSkill, toWorkOn } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { useKeys } from "@/features/see/lib/use-keys";
import { useAttempts, useSettings } from "@/platform/hooks";
import { ButtonLink, List, Page, PageHeader, Row, TransferCurve } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { Pictures } from "./pictures";
import { standing } from "./lib/motif-words";

export function PatternsScreen() {
  const router = useRouter();
  const attempts = useAttempts();
  const { settings, ready } = useSettings();
  useWindowTitle("Tactics");
  const skills = useMemo(() => attempts && new Map(ORDER.map((m) => [m, motifSkill(m, attempts)])), [attempts]);
  const weakest = attempts && toWorkOn(attempts, 1)[0];
  const first = weakest ? `/patterns/motif/?id=${weakest}&mode=ladder` : "/patterns/mixed/";
  useKeys({ Enter: () => router.push(first) });
  return (
    <Page>
      <PageHeader
        title="Tactics"
        lead="Fourteen ideas. Learn each one from two positions, then follow it into positions that look less and less alike. A mixed set never says what to look for."
        action={
          <div className="flex shrink-0 gap-2">
            {weakest && <ButtonLink href={first} variant="primary">Practise {MOTIF_PLURAL[weakest]}</ButtonLink>}
            <ButtonLink href="/patterns/mixed/" variant={weakest ? "secondary" : "primary"}>{weakest ? "Mixed set" : "Start a mixed set"}</ButtonLink>
          </div>
        }
      />
      {!ready ? null : settings.tacticsLook === "pictures" ? <Pictures skills={skills} attempts={attempts} /> : <>
      {/* The axis only means something once a line is drawn. */}
      {skills && [...skills.values()].some((s) => s.accuracy.some((a) => a !== null)) && (
        <div className="mb-1 flex justify-end pr-[30px]">
          <p className="flex w-[132px] justify-between text-tiny text-ink-3"><span>Looks alike</span><span>Unrelated</span></p>
        </div>
      )}
      <div className="h-px bg-line" />
      <List>
        {ORDER.map((m) => {
          const s = skills?.get(m);
          return (
            <Row
              key={m} href={`/patterns/motif/?id=${m}`} title={MOTIF_BY_ID[m].name} className="py-3.5"
              detail={skills ? ((s && standing(s)) ?? MOTIF_BY_ID[m].idea) : " "}
              trail={<span className="h-9 w-[132px] shrink-0">{s && s.accuracy.some((a) => a !== null) && <TransferCurve values={s.accuracy} current={s.rung} />}</span>}
            />
          );
        })}
      </List>
      </>}
    </Page>
  );
}
