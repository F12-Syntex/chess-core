"use client";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { StageLoading, StageMessage } from "@/features/see/lib/parts";
import { useKeys } from "@/features/see/lib/use-keys";
import { useLoad } from "@/features/see/lib/use-load";
import { ButtonLink } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { mixedSkills } from "./lib/pick";
import { MixedRunner } from "./mixed-runner";

const COUNT = 10;

export function MixedScreen() {
  const router = useRouter();
  const [round, setRound] = useState(0);
  const [progress, setProgress] = useState(0);
  useWindowTitle("Mixed set", progress < 1 ? progress : null);
  useKeys({ Escape: () => router.push("/patterns/") });
  // Read again for every set, so it follows what the last one showed.
  const { data: skills, error, retry } = useLoad(() => mixedSkills(), String(round));
  const step = useMemo(() => skills && { kind: "mixed" as const, skills, count: COUNT, reason: "" }, [skills]);
  if (error) return <StageMessage title="Nothing to mix yet" help={error} action="Try again" onAction={retry} />;
  if (!step) return <StageLoading />;
  return (
    <MixedRunner
      key={round} step={step} onProgress={setProgress} onDone={() => {}}
      recap={{ again: () => { setProgress(0); setRound((r) => r + 1); }, exit: <ButtonLink href="/patterns/" variant="quiet">All patterns</ButtonLink> }}
    />
  );
}
