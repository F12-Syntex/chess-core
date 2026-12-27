"use client";
import { CaretLeft } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { STRUCTURE_BY_ID } from "@/core/structures/content";
import type { StructureId } from "@/core/types";
import { ButtonLink, Empty, Page, PageHeader } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { StructureStudy } from "./study";

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="-ml-2 inline-flex items-center gap-1 rounded-[9px] py-0.5 pl-1.5 pr-2.5 text-small font-medium text-ink-2 transition-colors duration-150 hover:bg-hover hover:text-ink">
      <CaretLeft size={14} weight="bold" />{children}
    </Link>
  );
}

export function StudyScreen() {
  const id = useSearchParams().get("id");
  if (!id || !(id in STRUCTURE_BY_ID)) {
    return (
      <Page>
        <PageHeader title="Structures" />
        <Empty title="There is no structure by that name" action={<ButtonLink href="/structures/" variant="primary">See all twelve</ButtonLink>} />
      </Page>
    );
  }
  return <Study key={id} id={id as StructureId} />;
}

function Study({ id }: { id: StructureId }) {
  const router = useRouter();
  const [progress, setProgress] = useState(0);
  useWindowTitle(STRUCTURE_BY_ID[id].name, progress);
  return <StructureStudy id={id} onProgress={setProgress} onDone={() => router.push("/structures/")} back={<BackLink href="/structures/">Structures</BackLink>} />;
}
