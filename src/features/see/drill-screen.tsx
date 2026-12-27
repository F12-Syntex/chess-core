"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { getDrill, SIGHT_DRILLS } from "@/core/sight";
import type { SightDrillId } from "@/core/types";
import { ButtonLink, Empty, Page } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useKeys } from "./lib/use-keys";
import { SightRunner } from "./sight-runner";

const COUNT = 12;

export function DrillScreen() {
  const id = useSearchParams().get("id");
  const known = SIGHT_DRILLS.some((d) => d.id === id);
  if (!known) return <Page><Empty title="There is no drill with that name" action={<ButtonLink href="/see/" variant="primary">See all drills</ButtonLink>} /></Page>;
  return <Drill key={id} id={id as SightDrillId} />;
}

function Drill({ id }: { id: SightDrillId }) {
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [progress, setProgress] = useState(0);
  const step = useMemo(() => ({ kind: "sight" as const, drill: id, count: COUNT, reason: "" }), [id]);
  useWindowTitle(getDrill(id).name, progress < 1 ? progress : null);
  useKeys({ Escape: () => router.push("/see/") });
  return (
    <SightRunner
      key={round} step={step} onProgress={setProgress} onDone={() => {}}
      recap={{ again: () => { setProgress(0); setRound((r) => r + 1); }, exit: <ButtonLink href="/see/" variant="quiet">All drills</ButtonLink> }}
    />
  );
}
