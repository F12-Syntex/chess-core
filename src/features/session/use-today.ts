"use client";
import { useEffect, useMemo, useState } from "react";
import { planSession, type PlayoutOption } from "@/core/learn";
import { loadStructures } from "@/core/pack";
import type { Attempt, GameRecord, SessionPlan, StructureId } from "@/core/types";
import type { SessionRecord } from "@/platform/backup";
import { useAttempts, useCards, useGames, useSessions, useSettings } from "@/platform/hooks";

/** YYYY-MM-DD in local time. */
export function localDate(at = Date.now()): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Null while prerendering. Moves on when the day does, even if the window stays open. */
export function useLocalDate(): string | null {
  const [date, setDate] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setDate(localDate());
    read();
    const timer = setInterval(read, 60_000);
    addEventListener("focus", read);
    return () => { clearInterval(timer); removeEventListener("focus", read); };
  }, []);
  return date;
}

interface Content { structures: StructureId[]; playouts: PlayoutOption[] }

/** What can end a session. If the file cannot be read, the session simply has no last step. */
function useContent(): Content | undefined {
  const [content, setContent] = useState<Content>();
  useEffect(() => {
    let live = true;
    loadStructures().then(
      (all) => live && setContent({
        structures: all.map((s) => s.id),
        playouts: all.flatMap((s) => s.playouts.map((p) => ({ ...p, structure: s.id }))),
      }),
      () => live && setContent({ structures: [], playouts: [] }),
    );
    return () => { live = false; };
  }, []);
  return content;
}

export interface Today {
  date: string;
  plan: SessionPlan;
  /** Null until the session has been started. */
  record: SessionRecord | null;
  done: number[];
  attempts: Attempt[];
  games: GameRecord[];
}

/** Today's plan and how far it has come. Undefined while loading. Pin a date to stay with that day past midnight. */
export function useToday(pinned?: string | null): Today | undefined {
  const now = useLocalDate();
  const date = pinned ?? now;
  const { settings, ready } = useSettings();
  const attempts = useAttempts();
  const cards = useCards();
  const games = useGames();
  const sessions = useSessions();
  const content = useContent();
  const { sessionMinutes } = settings;

  return useMemo(() => {
    if (!date || !ready || !attempts || !cards || !games || !sessions || !content) return undefined;
    const record = sessions.find((s) => s.date === date) ?? null;
    const plan = record?.plan ?? planSession({ now: Date.now(), settings: { sessionMinutes }, attempts, cards, games, ...content });
    return { date, plan, record, done: record?.done ?? [], attempts, games };
  }, [date, ready, attempts, cards, games, sessions, content, sessionMinutes]);
}
