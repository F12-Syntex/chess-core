"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { classifyMotif } from "@/core/motifs/detect";
import { buildReview, findMoments, lensFor, THRESHOLDS } from "@/core/review";
import type { Analysis, Color, LensId, MotifId, Uci } from "@/core/types";
import { getEngine } from "@/platform/engine";
import { playSound } from "@/platform/sound";
import { after, replay, turnOf, winFor, type Ending } from "./chess";

/** Quick enough not to be felt, deep enough to see a lost piece. */
const GLANCE = { depth: 12, movetime: 800 };
/** The opponent never answers faster than this. */
const MIN_THINK = 550;

export interface MatchConfig {
  startFen: string;
  side: Color;
  rating: number;
  /** Tactics the opponent leaves chances for. Keep the same array between renders. */
  aims?: readonly MotifId[];
  /** Pause before a move that throws the game away. */
  lookAgain: boolean;
  /** Keep the user's winning chances at every turn, even when `lookAgain` is off. */
  evaluate?: boolean;
  initialMoves?: Uci[];
  initialEnding?: Ending | null;
}

export interface Match {
  moves: Uci[];
  sans: string[];
  fens: string[];
  /** What the board shows. Includes a move that is still being looked at. */
  fen: string;
  lastMove: Uci | null;
  userTurn: boolean;
  thinking: boolean;
  /** A move that loses a lot, held back until the user decides. */
  pending: { uci: Uci; lens: LensId } | null;
  /** The user's winning chances by number of moves played. Only at the user's turn. */
  wins: Record<number, number>;
  ending: Ending | null;
  note: string | null;
  failed: boolean;
  canTakeBack: boolean;
  tryMove: (uci: Uci) => void;
  playAnyway: () => void;
  lookAgain: () => void;
  takeBack: () => void;
  resign: () => void;
  offerDraw: () => void;
  stop: () => void;
  retry: () => void;
}

export function useMatch(cfg: MatchConfig): Match {
  const { startFen, side, rating, aims } = cfg;
  const watch = cfg.lookAgain || !!cfg.evaluate;
  const [moves, setMoves] = useState<Uci[]>(cfg.initialMoves ?? []);
  const [held, setHeld] = useState<{ uci: Uci; lens: LensId | null } | null>(null);
  const [called, setCalled] = useState<Ending | null>(cfg.initialEnding ?? null);
  const [wins, setWins] = useState<Record<number, number>>({});
  const [note, setNote] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const glance = useRef<{ fen: string; job: Promise<Analysis | null> } | null>(null);
  const check = useRef<AbortController | null>(null);
  const here = useRef("");

  const game = useMemo(() => replay(startFen, moves), [startFen, moves]);
  const fen = game.fens.at(-1)!;
  const ending = game.ending ?? called;
  const userTurn = !ending && turnOf(fen) === side;
  useEffect(() => { here.current = ending ? "" : fen; }, [fen, ending]);
  const shown = useMemo(() => (held ? after(fen, held.uci) : null), [held, fen]);

  const land = useCallback((from: string, uci: Uci, silent = false) => {
    const m = after(from, uci);
    if (!m) return;
    if (!silent) playSound(m.check ? "check" : m.capture ? "capture" : "move");
    setHeld(null);
    setNote(null);
    setMoves((list) => [...list, uci]);
  }, []);

  // The opponent.
  useEffect(() => {
    if (ending || userTurn) return;
    const stop = new AbortController();
    const begun = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    setFailed(false);
    getEngine().play(fen, rating, stop.signal, aims).then(
      (uci) => {
        if (stop.signal.aborted) return;
        timer = setTimeout(() => land(fen, uci), Math.max(0, MIN_THINK - (performance.now() - begun)));
      },
      () => { if (!stop.signal.aborted) setFailed(true); },
    );
    return () => { stop.abort(); clearTimeout(timer); };
  }, [fen, rating, aims, ending, userTurn, land, attempt]);

  // While the user thinks, find out what the position is worth, so their move can be judged at once.
  const ply = moves.length;
  useEffect(() => {
    if (!userTurn || !watch) return;
    const stop = new AbortController();
    const job = getEngine().analyse(fen, { ...GLANCE, signal: stop.signal }).catch(() => null);
    glance.current = { fen, job };
    void job.then((a) => {
      if (a && !stop.signal.aborted) setWins((w) => ({ ...w, [ply]: winFor(a.lines[0], side, fen) }));
    });
    return () => stop.abort();
  }, [fen, ply, userTurn, watch, side]);

  useEffect(() => () => check.current?.abort(), []);

  const tryMove = useCallback((uci: Uci) => {
    if (!userTurn || held) return;
    const m = after(fen, uci);
    if (!m) return;
    if (!cfg.lookAgain || m.mate) { land(fen, uci); return; }
    playSound(m.check ? "check" : m.capture ? "capture" : "move");
    setNote(null);
    setHeld({ uci, lens: null });
    const stop = new AbortController();
    check.current?.abort();
    check.current = stop;
    void (async () => {
      const before = glance.current?.fen === fen ? await glance.current.job : null;
      if (stop.signal.aborted) return;
      let lens: LensId | null = null;
      if (before?.lines[0] && before.lines[0].pv[0] !== uci) {
        const then = await getEngine().analyse(m.fen, { ...GLANCE, signal: stop.signal }).catch(() => null);
        if (stop.signal.aborted) return;
        if (then) lens = costly(fen, uci, m.fen, m.san, before, then, side);
      }
      if (lens) setHeld({ uci, lens });
      else land(fen, uci, true);
    })();
  }, [userTurn, held, fen, cfg.lookAgain, land, side]);

  const letGo = useCallback(() => { check.current?.abort(); setHeld(null); }, []);
  const played = moves.filter((_, i) => turnOf(game.fens[i]) === side).length;

  return {
    moves, sans: game.sans, fens: game.fens,
    fen: shown?.fen ?? fen,
    lastMove: held?.uci ?? moves.at(-1) ?? null,
    userTurn: userTurn && !held,
    thinking: !ending && !userTurn && !failed,
    pending: held?.lens ? { uci: held.uci, lens: held.lens } : null,
    wins, ending, note, failed,
    canTakeBack: !ending && (!!held || played > 0),
    tryMove,
    playAnyway: () => { if (held) land(fen, held.uci, true); },
    lookAgain: letGo,
    takeBack: () => {
      if (held) { letGo(); return; }
      if (ending || !played) return;
      const keep = moves.length - (userTurn ? 2 : 1);
      setNote(null);
      setMoves(moves.slice(0, keep));
      setWins((w) => Object.fromEntries(Object.entries(w).filter(([k]) => +k <= keep)));
    },
    resign: () => { letGo(); setCalled({ result: side === "w" ? "0-1" : "1-0", reason: "resign" }); },
    offerDraw: () => {
      if (!userTurn || held) return;
      setNote("Stockfish is thinking about it.");
      const at = fen;
      void (async () => {
        const known = wins[ply] ?? winFor((await getEngine().analyse(at, GLANCE).catch(() => null))?.lines[0], side, at);
        if (here.current !== at) return;
        const theirs = 100 - known;
        const late = Number(at.split(" ")[5]) >= 30;
        if (theirs <= 42 || (late && theirs <= 54)) setCalled({ result: "1/2-1/2", reason: "agreed" });
        else setNote("Stockfish plays on.");
      })();
    },
    stop: () => { letGo(); setCalled({ result: "*", reason: "stopped" }); },
    retry: () => setAttempt((n) => n + 1),
  };
}

/** The lens that would have shown the trouble, or null when the move is not that bad. */
function costly(fenBefore: string, uci: Uci, fenAfter: string, san: string, before: Analysis, then: Analysis, side: Color): LensId | null {
  const loss = winFor(before.lines[0], side, fenBefore) - winFor(then.lines[0], side, fenAfter);
  if (loss < THRESHOLDS.blunder) return null;
  const review = buildReview([{ san, uci, fenBefore, fenAfter }], [before, then]);
  return findMoments(review, side, classifyMotif, 1)[0]?.lens ?? lensFor(fenAfter, then.lines[0]?.pv ?? []);
}

