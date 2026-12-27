"use client";
import { useCallback, useRef, useState } from "react";
import type { Uci } from "@/core/types";
import { playSound } from "@/platform/sound";
import { from, playUci } from "@/features/see/lib/moves";
import { usePlayer } from "@/features/see/lib/use-player";

export interface Outcome {
  correct: boolean;
  /** Share of the solver's moves that were right. */
  score: number;
  ms: number;
  /** The wrong move, when there was one. */
  slip?: Uci;
  /** Moves of the line played before it ended. */
  ply: number;
}
export interface Puzzle { id: string; fen: string; line: Uci[]; setup?: { fenBefore: string; uci: Uci } }

/** Playing a line out by moving, with the other side answering. */
export function useSolve(onEnd: (puzzle: Puzzle, outcome: Outcome) => void) {
  const player = usePlayer("8/8/8/8/8/8/8/8");
  const { begin } = player;
  const [phase, setPhase] = useState<"setup" | "solve" | "reply" | "over">("setup");
  const [ply, setPly] = useState(0);
  const puzzle = useRef<Puzzle | null>(null);
  const clock = useRef({ start: 0, first: 0 });
  const end = useRef(onEnd);
  end.current = onEnd;

  const open = useCallback(async (p: Puzzle) => {
    puzzle.current = p;
    const s = begin();
    setPhase("setup");
    setPly(0);
    if (p.setup) {
      s.show(p.setup.fenBefore);
      if (!(await s.wait(620))) return;
      const m = playUci(p.setup.fenBefore, p.setup.uci);
      if (m) playSound(m.sound);
      s.show(p.fen, p.setup.uci);
    } else s.show(p.fen);
    if (!s.alive()) return;
    clock.current = { start: performance.now(), first: 0 };
    setPhase("solve");
  }, [begin]);

  /** The time that counts is the time to the first decision. */
  const decide = useCallback(() => { clock.current.first ||= performance.now(); }, []);

  const finish = useCallback((o: Pick<Outcome, "correct" | "slip" | "ply"> & { score?: number }) => {
    const p = puzzle.current!;
    decide();
    setPhase("over");
    const mine = Math.ceil(p.line.length / 2) || 1;
    end.current(p, { ...o, score: o.score ?? (o.correct ? 1 : Math.floor(o.ply / 2) / mine), ms: Math.round(clock.current.first - clock.current.start) });
  }, [decide]);

  const move = useCallback(async (fen: string, uci: Uci) => {
    const p = puzzle.current;
    const m = playUci(fen, uci);
    if (!p || !m) return;
    decide();
    const s = begin();
    s.show(m.fen, m.uci);
    playSound(m.sound);
    // Any mate is as good as the one in the book.
    if (m.uci !== p.line[ply] && !m.mate) { finish({ correct: false, slip: m.uci, ply }); return; }
    if (m.mate || ply + 1 >= p.line.length) { finish({ correct: true, ply: ply + 1 }); return; }
    setPhase("reply");
    if (!(await s.wait(520))) return;
    if (!(await s.play([p.line[ply + 1]]))) return;
    if (ply + 2 >= p.line.length) { finish({ correct: true, ply: ply + 2 }); return; }
    setPly(ply + 2);
    setPhase("solve");
  }, [begin, decide, finish, ply]);

  /** Gives up on the rest of the line. */
  const concede = useCallback(() => finish({ correct: false, ply }), [finish, ply]);

  const next = puzzle.current?.line[ply];
  return { fen: player.fen, last: player.last, begin, phase, ply, open, move, concede, decide, finish, nextFrom: next ? from(next) : null };
}
