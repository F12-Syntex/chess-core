"use client";
import { useEffect, useMemo, useState } from "react";
import { loadSightPositions, type SightPosition } from "@/core/pack";
import type { Color, GameRecord, LensId, Uci } from "@/core/types";
import { getLens } from "@/core/vision";

export interface DayPosition {
  fen: string;
  side: Color;
  lens: LensId;
  lastMove: Uci | null;
  /** Where it comes from, one sentence. */
  about: string;
  href: string;
  link: string;
}

/** The lenses that nearly always have something to show. */
const DAILY: LensId[] = ["control", "loose", "lines", "tension", "king"];

const dayNumber = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** A turning point from the last few games, a different one each day. */
function fromGames(games: GameRecord[], day: number): DayPosition | null {
  const all = games.slice(0, 5).flatMap((g) => (g.review?.moments ?? []).map((m) => ({ g, m })));
  if (!all.length) return null;
  const { g, m } = all[day % all.length];
  const i = g.review!.moves.findIndex((x) => x.ply === m.ply);
  const move = g.review!.moves[i];
  if (!move) return null;
  const allowed = m.kind === "allowed";
  const fen = allowed ? move.fenAfter : move.fenBefore;
  const rival = g.userColor === "w" ? g.black : g.white;
  return {
    fen, side: g.userColor, lens: m.lens,
    lastMove: allowed ? move.uci : (g.review!.moves[i - 1]?.uci ?? null),
    about: `On the board is move ${move.fenBefore.split(" ")[5]} of your game with ${rival || "your opponent"}.`,
    href: `/games/review/?id=${encodeURIComponent(g.id)}&ply=${m.ply}`, link: "Open the review",
  };
}

function fromPack(list: SightPosition[], day: number): DayPosition | null {
  const middle = list.filter((x) => x.phase === "middlegame");
  const p = middle[(day * 37) % middle.length];
  if (!p) return null;
  const side = p.fen.split(" ")[1] as Color;
  // Start from a different lens each day, and pass over any that would be empty here.
  const order = DAILY.map((_, i) => DAILY[(day + i) % DAILY.length]);
  const lens = order.find((id) => {
    const s = getLens(id).compute(p.fen, side);
    return s.field || (id === "loose" ? s.marks : s.lines).length >= 2;
  }) ?? "control";
  return {
    fen: p.fen, side, lens, lastMove: p.setup.uci,
    about: `On the board is a position for today, ${side === "w" ? "White" : "Black"} to move.`,
    href: `/see/explore/?fen=${encodeURIComponent(p.fen)}`, link: "Explore it",
  };
}

/** `undefined` while loading, `null` when there is nothing to show. */
export function useDayPosition(date: string, games: GameRecord[]): DayPosition | null | undefined {
  const day = dayNumber(date);
  const own = useMemo(() => fromGames(games, day), [games, day]);
  const [pack, setPack] = useState<SightPosition[]>();
  useEffect(() => {
    if (own) return;
    let live = true;
    loadSightPositions().then((l) => live && setPack(l), () => live && setPack([]));
    return () => { live = false; };
  }, [own]);
  const other = useMemo(() => (pack ? fromPack(pack, day) : undefined), [pack, day]);
  return own ?? other;
}
