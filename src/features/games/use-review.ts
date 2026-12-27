"use client";
import { useEffect, useMemo, useState } from "react";
import type { PlayedMove } from "@/core/review";
import type { GameRecord } from "@/core/types";
import { winFor } from "../play/chess";
import { movesOf, reviewGame } from "./review-game";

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
  const moves = useMemo(() => movesOf(pgn), [pgn]);
  const [wins, setWins] = useState<number[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const needed = !game.review && !!moves && ready;

  useEffect(() => {
    if (!needed || !moves) return;
    const stop = new AbortController();
    setFailed(false);
    reviewGame(game, moves, {
      depth, signal: stop.signal,
      onProgress: (done) => setWins(done.map((a) => winFor(a.lines[0], game.userColor, a.fen))),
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
