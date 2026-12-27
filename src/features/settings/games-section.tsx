"use client";
import { useEffect, useState } from "react";
import type { Settings } from "@/core/types";
import { getDesktop, type GameSite } from "@/platform/desktop";
import { List, Row, Section, Switch } from "@/ui/kit";
import { useStatus, type ReviewState, type SyncState } from "../background/status";
import { plural } from "../play/words";

const SITES: { site: GameSite; name: string }[] = [
  { site: "lichess", name: "Lichess" },
  { site: "chesscom", name: "Chess.com" },
];

export function syncWords(user: string, sync: SyncState | undefined): string {
  if (!user) return "Type your name there and your games arrive on their own.";
  if (!sync) return "New games arrive when the app starts and every few hours.";
  if (sync.state === "busy") return "Looking for new games.";
  if (sync.state === "failed") return sync.text;
  return sync.added ? `${plural(sync.added, "new game")} added.` : "Up to date.";
}

export function reviewWords(on: boolean, { state, left }: ReviewState): string {
  if (!on) return "Off. A game is reviewed when you open it.";
  if (state === "battery") return `Waiting until the computer is plugged in. ${plural(left, "game")} to go.`;
  if (state === "mining") return `Turning your games into exercises. ${plural(left, "game")} to go.`;
  if (state === "busy") return `Working through them in the background. ${plural(left, "game")} to go.`;
  return left ? "Goes on when you are not playing or in a session." : "New games are reviewed and turned into exercises on their own.";
}

export function GamesSection({ settings, set }: { settings: Settings; set: (patch: Partial<Settings>) => void }) {
  const { sync, review } = useStatus();
  return (
    <Section title="Your games" className="mb-12">
      <List>
        {getDesktop().isDesktop && SITES.map(({ site, name }) => (
          <Row key={site} title={name} detail={<span role="status">{syncWords(settings[site], sync[site])}</span>}
            trail={<NameField label={`Your name on ${name}`} value={settings[site]} onSave={(user) => set({ [site]: user })} />} />
        ))}
        <Row title="Review new games" detail={<span role="status">{reviewWords(settings.autoReview, review)}</span>} trail={
          <Switch label="Review new games" checked={settings.autoReview} onCheckedChange={(autoReview) => set({ autoReview })} />
        } />
      </List>
    </Section>
  );
}

/** Saved on Enter or when the field is left, so a half-typed name is never looked up. */
function NameField({ label, value, onSave }: { label: string; value: string; onSave: (name: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => { const name = text.trim(); setText(name); if (name !== value) onSave(name); };
  return (
    <input
      aria-label={label} placeholder="Name" value={text} maxLength={40} spellCheck={false} autoComplete="off" autoCapitalize="off"
      onChange={(e) => setText(e.target.value)} onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") commit(); if (e.key === "Escape") setText(value); }}
      className="h-9 w-[200px] shrink-0 rounded-[10px] bg-well px-3 text-body shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-3 focus-visible:shadow-[inset_0_0_0_1.5px_var(--ink)] focus-visible:outline-none"
    />
  );
}
