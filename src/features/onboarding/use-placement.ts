"use client";
import { Chess } from "chess.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { estimateRating, pickUnseen } from "@/core/learn";
import { explainExercise, MOTIF_VIEW, motifFen, motifScene } from "@/core/motifs/detect";
import { loadMotifPack } from "@/core/pack";
import type { Attempt, Color, Exercise, MotifId, MotifPack, Rung, Scene, SkillKey, Uci } from "@/core/types";
import { getCard, recordAttempt } from "@/platform/db";
import { playSound } from "@/platform/sound";

/**
 * Eight positions from four ideas at different distances, never named. Only distances past the first example are
 * used, so that the first session still starts each idea from the beginning.
 */
const ORDER: [MotifId, Rung][] = [
  ["hanging", 1], ["fork", 1], ["pin", 1], ["discovered", 1], ["fork", 2], ["hanging", 3], ["discovered", 2], ["pin", 3],
];
export const PLACEMENT_SIZE = ORDER.length;

const sanOf = (fen: string, uci: Uci) => new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }).san;

export interface PlacementView {
  state: "loading" | "failed" | "solving" | "answered" | "finished";
  index: number;
  results: (boolean | null)[];
  side: Color;
  fen: string;
  lastMove: Uci | null;
  scene?: Scene;
  /** After an answer. */
  title: string;
  text: string;
  rating: number;
}

const EMPTY: PlacementView = { state: "loading", index: 0, results: [], side: "w", fen: "", lastMove: null, title: "", text: "", rating: 1200 };

export function usePlacement(start: number) {
  const [view, setView] = useState<PlacementView>(EMPTY);
  const packs = useRef(new Map<MotifId, MotifPack>());
  const answers = useRef<Attempt[]>([]);
  const ratings = useRef(new Map<string, number>());
  const current = useRef<{ ex: Exercise; since: number } | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (ms: number, run: () => void) => { timers.current.push(setTimeout(run, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const level = useRef(start);
  const estimate = () => estimateRating(level.current, answers.current, (id) => ratings.current.get(id)).rating;

  const show = useCallback(async (index: number) => {
    const [motif, rung] = ORDER[index];
    const key: SkillKey = `motif:${motif}:${rung}`;
    const pool = packs.current.get(motif)!.exercises.filter((e) => e.rung === rung);
    const seen = (await getCard(key))?.seen ?? [];
    const ex = pickUnseen(pool, seen, estimate(), Math.random) ?? pool[0];
    ratings.current.set(ex.id, ex.rating);
    current.current = null;
    const base = { state: "solving" as const, index, side: ex.fen.split(" ")[1] as Color, scene: undefined, title: "", text: "" };
    const ready = () => {
      setView((v) => ({ ...v, ...base, fen: ex.fen, lastMove: ex.setup?.uci ?? null }));
      current.current = { ex, since: performance.now() };
    };
    if (!ex.setup) return ready();
    setView((v) => ({ ...v, ...base, fen: ex.setup!.fenBefore, lastMove: null }));
    later(650, () => { ready(); playSound("move"); });
    // Everything read here lives in refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const begin = useCallback(async () => {
    answers.current = [];
    level.current = start;
    setView({ ...EMPTY, results: ORDER.map(() => null), rating: start });
    try {
      const ids = [...new Set(ORDER.map(([m]) => m))];
      (await Promise.all(ids.map(loadMotifPack))).forEach((p) => packs.current.set(p.motif, p));
      await show(0);
    } catch {
      setView((v) => ({ ...v, state: "failed" }));
    }
  }, [show, start]);

  /** Null means "show me". */
  const answer = useCallback((uci: Uci | null) => {
    const now = current.current;
    if (!now) return;
    current.current = null;
    const { ex, since } = now;
    const played = uci ? new Chess(ex.fen) : null;
    if (uci) played!.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const correct = uci !== null && (uci === ex.line[0] || played!.isCheckmate());
    const attempt: Omit<Attempt, "id"> = {
      at: Date.now(), skill: `motif:${ex.motif}:${ex.rung}`, itemId: ex.id, mode: "mixed",
      correct, score: correct ? 1 : 0, ms: Math.round(performance.now() - since), assisted: false,
    };
    answers.current.push(attempt);
    void recordAttempt(attempt).catch(() => {});
    const best = sanOf(ex.fen, ex.line[0]);
    const mine = uci ? sanOf(ex.fen, uci) : null;

    const reveal = () => {
      const after = MOTIF_VIEW[ex.motif] === "after";
      const last = after ? ex.line[ex.keyPly] : ex.keyPly ? ex.line[ex.keyPly - 1] : (ex.setup?.uci ?? null);
      setView((v) => ({
        ...v, state: "answered", fen: motifFen(ex), lastMove: last, scene: motifScene(ex), rating: estimate(),
        results: v.results.map((r, i) => (i === v.index ? correct : r)),
        title: correct ? `${mine} is the move` : `The move was ${best}`, text: explainExercise(ex),
      }));
    };
    playSound(correct ? "right" : "wrong");
    if (!uci) return reveal();
    setView((v) => ({ ...v, fen: played!.fen(), lastMove: uci }));
    later(correct ? 350 : 700, reveal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const next = useCallback(() => {
    if (view.state !== "answered") return;
    if (view.index + 1 < PLACEMENT_SIZE) void show(view.index + 1);
    else setView((v) => ({ ...v, state: "finished", scene: undefined }));
  }, [show, view.state, view.index]);

  return { view, begin, answer, next };
}
