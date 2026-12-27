"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { STRUCTURES } from "@/core/structures/content";
import { useCards } from "@/platform/hooks";
import { Board } from "@/ui/board";
import { ButtonLink, Check, Page, PageHeader } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useKeys } from "../play/use-keys";

export function StructuresScreen() {
  const router = useRouter();
  const cards = useCards();
  useWindowTitle("Structures");
  const card = (id: string) => cards?.find((c) => c.key === `structure:${id}`);
  // Something new first, then whatever is due the longest.
  const next = cards && (STRUCTURES.find((s) => !card(s.id)) ?? [...STRUCTURES].sort((a, b) => card(a.id)!.due - card(b.id)!.due)[0]);
  const href = next ? `/structures/study/?id=${next.id}` : null;
  useKeys({ Enter: href ? () => router.push(href) : null });
  const done = STRUCTURES.filter((s) => card(s.id)).length;
  return (
    <Page width={1000}>
      <PageHeader
        title="Structures"
        lead="Pieces come and go, the pawns stay. Know the picture and you know the plan."
        action={href && next && <ButtonLink variant="primary" href={href} title={next.name}>{done === STRUCTURES.length ? "Go over one again" : done ? "Study the next one" : "Start with the first"}</ButtonLink>}
      />
      <ul className="grid grid-cols-3 gap-x-8 gap-y-9 min-[1240px]:grid-cols-4">
        {STRUCTURES.map((s) => (
          <li key={s.id}>
            <Link href={`/structures/study/?id=${s.id}`} className="group block rounded-[12px] outline-offset-8">
              <Board mini fen={s.skeleton} label={`${s.name}, pawns only`} className="transition-transform duration-200 ease-out-soft group-hover:scale-[1.015]" />
              <span className="mt-3 flex items-center justify-between gap-2">
                <span className="truncate font-semibold">{s.name}</span>
                {card(s.id) && <span className="shrink-0" title="Studied"><Check done size={18} /><span className="sr-only">Studied</span></span>}
              </span>
              <span className="mt-0.5 block text-small text-ink-2">{s.arises[0]}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  );
}
