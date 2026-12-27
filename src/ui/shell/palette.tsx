"use client";
/** Grouped list with keys, after https://21st.dev/@sarmaasis/components/command-palette. Built on cmdk. */
import { Command } from "cmdk";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { Dialog as RDialog } from "radix-ui";
import { useRouter } from "next/navigation";
import { Kbd } from "../kit";
import { NAV } from "./nav";

export interface PaletteItem { group: string; label: string; hint?: string; href: string; icon?: React.ReactNode; keywords?: string[] }

/** Whole phrase first, then the start of any word. Nothing scattered. */
function match(value: string, search: string, keywords: string[] = []): number {
  const q = search.trim().toLowerCase();
  const name = value.toLowerCase();
  if (name.startsWith(q)) return 1;
  if (` ${name}`.includes(` ${q}`)) return 0.9;
  return keywords.some((k) => ` ${k.toLowerCase()}`.includes(` ${q}`)) ? 0.5 : 0;
}

export function Palette({ open, onOpenChange, items }: { open: boolean; onOpenChange: (o: boolean) => void; items: PaletteItem[] }) {
  const router = useRouter();
  const all: PaletteItem[] = [...NAV.map((n) => ({ group: "Go to", label: n.label, href: n.href, icon: n.icon })), ...items];
  const groups = [...new Set(all.map((i) => i.group))];
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/20 data-[state=open]:animate-[fade_.15s_ease-out] dark:bg-black/45" />
        <RDialog.Content aria-describedby={undefined} className="fixed left-1/2 top-[14vh] z-50 w-[min(560px,calc(100vw-48px))] -translate-x-1/2 overflow-hidden rounded-[18px] bg-raised shadow-pop data-[state=open]:animate-[pop_.2s_var(--ease-out-soft)]">
          <RDialog.Title className="sr-only">Find</RDialog.Title>
          <Command loop filter={match} className="flex max-h-[56vh] flex-col">
            <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-5">
              <MagnifyingGlass size={18} weight="bold" className="text-ink-3" />
              <Command.Input autoFocus placeholder="Find a drill, pattern or structure" className="h-full flex-1 bg-transparent text-[16px] placeholder:text-ink-3 focus-visible:outline-none" />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="scroll-area min-h-0 flex-1 p-2">
              <Command.Empty className="px-4 py-10 text-center text-ink-2">Nothing matches that.</Command.Empty>
              {groups.map((g) => (
                <Command.Group key={g} heading={g} className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-small [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-ink-3">
                  {all.filter((i) => i.group === g).map((i) => (
                    <Command.Item key={i.href + i.label} value={i.label} keywords={i.keywords} onSelect={() => { onOpenChange(false); router.push(i.href); }}
                      className="flex h-10 items-center gap-3 rounded-[10px] px-3 text-ink-2 data-[selected=true]:bg-hover data-[selected=true]:text-ink">
                      <span className="grid size-5 place-items-center">{i.icon}</span>
                      <span className="shrink-0 font-medium text-ink">{i.label}</span>
                      {i.hint && <span className="ml-auto truncate pl-6 text-small text-ink-3">{i.hint}</span>}
                    </Command.Item>
                  ))}
                </Command.Group>
              ))}
            </Command.List>
          </Command>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
