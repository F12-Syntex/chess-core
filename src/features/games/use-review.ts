"use client";
import { useEffect, useMemo, useState } from "react";
import { classifyMotif } from "@/core/motifs/detect";
import { buildReview, findMoments, gameAccuracy, movesFromPgn, type PlayedMove } from "@/core/review";
import type { Analysis, GameRecord } from "@/core/types";
import { saveGame } from "@/platform/db";
import { analyseGame } from "@/platform/engine";
import { structureOf, winFor } from "../play/chess";

/** Positions already analysed, so leaving in the middle costs nothing while the app is open. */
const partial = new Map<string, Analysis[]>();

export interface ReviewJob {
  moves: PlayedMove[] | null;
  /** Winning chances for the user, one per analysed position. */
  wins: number[];
  total: number;
  error: "unreadable" | "engine" | null;
  retry: () => void;
}

/** Analyses a game that has no review yet and saves the result with it. */
export function useReview(game: GameRecord, depth: number, ready: boolean): ReviewJob {
  const { id, pgn } = game;
  const moves = useMemo(() => {
    try { const m = movesFromPgn(pgn); return m.length ? m : null; } catch { return null; }
  }, [pgn]);
  const [wins, setWins] = useState<number[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const needed = !game.review && !!moves && ready;

  useEffect(() => {
    if (!needed || !moves) return;
    const stop = new AbortController();
    const fens = [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)];
    const done = partial.get(id) ?? [];
    const show = () => setWins(done.map((a) => winFor(a.lines[0], game.userColor, a.fen)));
    partial.set(id, done);
    setFailed(false);
    show();
    analyseGame(fens.slice(done.length), {
      depth, signal: stop.signal,
      onProgress: (_n, _total, latest) => { if (!stop.signal.aborted) { done.push(latest); show(); } },
    }).then(async () => {
      if (stop.signal.aborted) return;
      const reviewed = buildReview(moves, done);
      const structure = game.structure ?? structureOf(fens);
      await saveGame({
        ...game, ...(structure ? { structure } : {}),
        review: { moves: reviewed, moments: findMoments(reviewed, game.userColor, classifyMotif), accuracy: gameAccuracy(reviewed) },
      });
      partial.delete(id);
    }).catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  // The record only changes when the review lands, which ends this effect through `needed`.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, id, moves, depth, attempt]);

  return {
    moves, wins, total: (moves?.length ?? 0) + 1,
    error: moves ? (failed ? "engine" : null) : "unreadable",
    retry: () => setAttempt((n) => n + 1),
  };
}
