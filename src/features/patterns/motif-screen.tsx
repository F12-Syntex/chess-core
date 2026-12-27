"use client";
import { CaretLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { motifSkill } from "@/core/learn";
import { MOTIFS } from "@/core/motifs/content";
import type { MotifId, Rung } from "@/core/types";
import { useKeys } from "@/features/see/lib/use-keys";
import { StageLoading } from "@/features/see/lib/parts";
import { useLoad } from "@/features/see/lib/use-load";
import { listAttempts } from "@/platform/db";
import { ButtonLink, Empty, Page, Segmented } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { Compare } from "./compare";
import { Judge } from "./judge";
import { LadderRunner } from "./ladder-runner";
import { motifName } from "./lib/motif-words";

const COUNT = 8;
type Mode = "compare" | "ladder" | "judge";
const MODES: { value: Mode; label: string }[] = [{ value: "compare", label: "Learn" }, { value: "ladder", label: "Practise" }, { value: "judge", label: "Spot the trap" }];

export function MotifScreen() {
  const q = useSearchParams();
  const id = q.get("id"), mode = q.get("mode");
  if (!MOTIFS.some((m) => m.id === id)) return <Page><Empty title="There is no tactic with that name" action={<ButtonLink href="/patterns/" variant="primary">See all tactics</ButtonLink>} /></Page>;
  return <Motif key={id} id={id as MotifId} mode={MODES.some((m) => m.value === mode) ? (mode as Mode) : "compare"} />;
}

function Motif({ id, mode }: { id: MotifId; mode: Mode }) {
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [progress, setProgress] = useState(0);
  useWindowTitle(motifName(id), mode !== "compare" && progress < 1 ? progress : null);
  useKeys({ Escape: () => router.push("/patterns/") });
  const setMode = (m: Mode) => { setProgress(0); router.replace(`/patterns/motif/?id=${id}&mode=${m}`, { scroll: false }); };
  const again = () => { setProgress(0); setRound((r) => r + 1); };

  const back = (
    <Link href="/patterns/" className="-ml-2 inline-flex items-center gap-1 rounded-[9px] py-1 pl-1.5 pr-2.5 text-small font-medium text-ink-2 hover:bg-hover hover:text-ink">
      <CaretLeft size={14} weight="bold" />Tactics
    </Link>
  );
  const nav = <div className="flex w-full items-center justify-between gap-3">{back}<Segmented size="sm" label="Ways to practise" options={MODES} value={mode} onChange={setMode} /></div>;
  const recap = { again, exit: <ButtonLink href="/patterns/" variant="quiet">All tactics</ButtonLink> };

  if (mode === "compare") return <Compare motif={id} header={nav} onStretch={() => setMode("ladder")} />;
  if (mode === "judge") return <Judge key={round} motif={id} nav={nav} onProgress={setProgress} recap={recap} onStretch={() => setMode("ladder")} />;
  return <Stretch key={round} id={id} {...{ nav, recap }} onProgress={setProgress} />;
}

/** Starts at the step the learner has opened up so far. */
function Stretch({ id, nav, recap, onProgress }: { id: MotifId; nav: React.ReactNode; recap: { again: () => void; exit: React.ReactNode }; onProgress: (p: number) => void }) {
  const { data: rung, error } = useLoad<Rung>(async () => motifSkill(id, await listAttempts()).rung, id);
  const at = error ? 0 : rung;
  const step = useMemo(() => (at === undefined ? null : { kind: "ladder" as const, motif: id, rung: at, count: COUNT, reason: "" }), [id, at]);
  if (!step) return <StageLoading />;
  return <LadderRunner step={step} nav={nav} recap={recap} onProgress={onProgress} onDone={() => {}} />;
}
