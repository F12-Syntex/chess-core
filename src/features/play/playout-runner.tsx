"use client";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import type { Color, SkillKey } from "@/core/types";
import { recordAttempt } from "@/platform/db";
import { useSettings } from "@/platform/hooks";
import { playSound } from "@/platform/sound";
import { Button, Panel } from "@/ui/kit";
import { rise } from "@/ui/motion";
import type { RunnerProps, StepSummary } from "../runners";
import { sideName, turnOf, type Ending } from "./chess";
import { MatchView, PlayingPanel } from "./match-view";
import { MoveList } from "./move-list";
import { keepGame, newGameId } from "./save";
import { useBlink } from "./use-blink";
import { useKeys } from "./use-keys";
import { useMatch, type Match } from "./use-match";
import { endingDetail } from "./words";

const MAX_MOVES = 25;
/** Winning chances that count as a clear advantage, and how many moves in a row settle it. */
const CLEAR = 78;
const SETTLED = 8;

export function PlayoutRunner(props: RunnerProps<"playout">) {
  const { settings, ready } = useSettings();
  if (!ready) return null;
  return <Playout key={`${props.step.fen}${props.step.side}`} {...props} rating={settings.rating} lookAgain={settings.lookAgain} name={settings.displayName} />;
}

function Playout({ step, onProgress, onDone, doneLabel = "Done", rating, lookAgain, name }: RunnerProps<"playout"> & { rating: number; lookAgain: boolean; name: string }) {
  const { side } = step;
  const [begun] = useState(() => ({ id: newGameId(), at: Date.now(), rating: Math.max(600, Math.min(2600, Math.round(rating / 50) * 50)) }));
  const match = useMatch({ startFen: step.fen, side, rating: begun.rating, lookAgain, evaluate: true });
  const blink = useBlink({ fen: match.fen, side, enabled: !match.ending });
  const [helped, setHelped] = useState(false);
  const [done, setDone] = useState<{ held: boolean; summary: StepSummary } | null>(null);

  const ply = match.moves.length;
  const mine = match.fens.slice(0, ply).filter((f) => turnOf(f) === side).length;
  const now = match.wins[ply];
  const { ending, stop, userTurn } = match;

  const streak = settled(match.wins, ply);
  useEffect(() => {
    if (ending || !userTurn) return;
    if (streak || (mine >= MAX_MOVES && now !== undefined)) { stop(); return; }
    // Without an answer from the engine the limit still holds.
    if (mine >= MAX_MOVES) { const t = setTimeout(stop, 4000); return () => clearTimeout(t); }
  }, [ending, userTurn, streak, mine, now, stop]);

  useEffect(() => { onProgress?.(ending ? 1 : Math.min(0.98, mine / MAX_MOVES)); }, [ending, mine, onProgress]);

  const kept = useRef(false);
  useEffect(() => {
    if (!ending || kept.current) return;
    kept.current = true;
    const verdict = judge(match, ending, side, mine, !!streak);
    setDone({ held: verdict.held, summary: { correct: verdict.held ? 1 : 0, total: 1, headline: verdict.headline } });
    playSound(verdict.held ? "right" : "wrong");
    void keepGame({
      id: begun.id, source: "playout", startFen: step.fen, side, rating: begun.rating, at: begun.at, sans: match.sans, fens: match.fens,
      result: ending.result, blinks: blink.count, structure: step.structure, name,
    }).catch(() => {});
    if (step.structure && mine > 0) {
      void recordAttempt({
        at: Date.now(), skill: `structure:${step.structure}` as SkillKey, itemId: `playout:${step.fen}`, mode: "game",
        correct: verdict.held, score: verdict.held ? 1 : 0, ms: Date.now() - begun.at, assisted: helped || blink.count > 0,
      }).catch(() => {});
    }
  }, [ending, match, side, mine, streak, begun, step, blink.count, name, helped]);

  const sent = useRef(false);
  const finish = () => { if (!done || sent.current) return; sent.current = true; onDone(done.summary); };
  const takeBack = () => { setHelped(true); match.takeBack(); };
  useKeys({ Enter: done && finish, z: !ending && match.canTakeBack && takeBack });

  const cut = done?.summary.headline.indexOf(". ") ?? -1;
  return (
    <MatchView
      match={match} blink={blink} side={side}
      panel={done && ending ? (
        <Panel
          title={ending.reason === "checkmate" ? "Checkmate" : ending.result === "1/2-1/2" ? "A draw" : streak ? "This is settled" : "That is enough"}
          help={endingDetail(ending) ?? undefined}
          footer={<Button variant="primary" onClick={finish}>{doneLabel}</Button>}
        >
          <motion.div {...rise}>
            <p className="text-body">{cut > 0 ? done.summary.headline.slice(0, cut + 1) : done.summary.headline}</p>
            {cut > 0 && <p className="mt-1.5 text-body text-ink-2">{done.summary.headline.slice(cut + 2)}</p>}
            <MoveList className="mt-5" startFen={step.fen} sans={match.sans} />
          </motion.div>
        </Panel>
      ) : (
        <PlayingPanel
          match={{ ...match, takeBack }} blinks={blink.count} startFen={step.fen}
          title={`Play it out as ${sideName(side)}`}
          state={mine ? `Move ${Math.min(MAX_MOVES, mine + (match.userTurn ? 1 : 0))} of ${MAX_MOVES} at most.` : undefined}
          actions={<Button variant="quiet" onClick={() => match.stop()} disabled={!mine}>Stop here</Button>}
        />
      )}
    />
  );
}

/** "won" or "lost" when the last turns were all clearly one way. */
function settled(wins: Record<number, number>, ply: number): "won" | "lost" | null {
  const last = Array.from({ length: SETTLED }, (_, i) => wins[ply - i * 2]);
  if (last.every((w) => w !== undefined && w >= CLEAR)) return "won";
  if (last.every((w) => w !== undefined && w <= 100 - CLEAR)) return "lost";
  return null;
}

function standing(win: number): string {
  if (win >= 90) return "winning";
  if (win >= 70) return "clearly better";
  if (win >= 57) return "slightly better";
  if (win > 43) return "level";
  if (win > 30) return "slightly worse";
  if (win > 10) return "clearly worse";
  return "losing";
}

function judge(match: Match, ending: Ending, side: Color, moves: number, settledEarly: boolean): { held: boolean; headline: string } {
  const plies = Object.keys(match.wins).map(Number).sort((a, b) => a - b);
  const first = plies.length ? match.wins[plies[0]] : 50;
  const last = plies.length ? match.wins[plies.at(-1)!] : 50;
  const over = ending.result === "1/2-1/2" ? 50 : ending.result === "*" ? null : (ending.result === "1-0") === (side === "w") ? 100 : 0;
  const end = over ?? last;
  const held = end >= first - 10;
  const count = `${moves} ${moves === 1 ? "move" : "moves"}`;
  const from = standing(first), to = standing(end);

  let headline: string;
  if (over === 100) headline = `You started ${from} and won in ${count}.`;
  else if (over === 0) headline = `You started ${from} and lost in ${count}.`;
  else if (over === 50) headline = `You started ${from} and it ended in a draw.`;
  else if (settledEarly) headline = end > 50 ? `You were ${to} for ${SETTLED} moves in a row.` : `Stockfish was clearly better for ${SETTLED} moves in a row.`;
  else headline = from === to ? `You started ${from} and held it for ${count}.` : `You started ${from} and were ${to} after ${count}.`;

  // The single move that cost the most, when one stands out.
  let worst = { ply: -1, drop: 15 };
  plies.forEach((p, i) => {
    const next = i + 1 < plies.length ? match.wins[plies[i + 1]] : over ?? undefined;
    if (next !== undefined && match.wins[p] - next > worst.drop) worst = { ply: p, drop: match.wins[p] - next };
  });
  if (worst.ply >= 0 && match.sans[worst.ply]) headline += ` It turned on move ${match.fens[worst.ply].split(" ")[5]}, with ${match.sans[worst.ply]}.`;
  return { held, headline };
}

