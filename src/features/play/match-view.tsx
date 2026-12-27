"use client";
import { ArrowUUpLeft } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState } from "react";
import type { Color, LensId } from "@/core/types";
import { getLens } from "@/core/vision";
import { Board } from "@/ui/board";
import { Button, LensIcon, Panel, Stage } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { other } from "./chess";
import { MoveList } from "./move-list";
import type { Blink } from "./use-blink";
import { useKeys } from "./use-keys";
import type { Match } from "./use-match";
import { plural } from "./words";

/** Board, dock and panel for any game against the engine. A held back move takes over the panel. */
export function MatchView({ match, blink, side, panel }: { match: Match; blink: Blink; side: Color; panel: React.ReactNode }) {
  const [view, setView] = useState<Color>(side);
  const { pending } = match;
  const again = () => { if (pending) blink.suggest(pending.lens); match.lookAgain(); };
  useKeys({
    f: () => setView(other(view)),
    Enter: pending && again,
    Escape: pending && again,
  });
  return (
    <Stage
      board={
        <Board
          fen={match.fen} orientation={view} lastMove={match.lastMove} scene={blink.scene}
          movable={match.ending || pending ? false : side} onMove={(uci) => match.tryMove(uci)}
        />
      }
      under={match.ending ? undefined : blink.dock}
      panel={pending ? <LookAgain lens={pending.lens} onAgain={again} onPlay={match.playAnyway} /> : panel}
    />
  );
}

function LookAgain({ lens, onAgain, onPlay }: { lens: LensId; onAgain: () => void; onPlay: () => void }) {
  const { name, question } = getLens(lens);
  return (
    <Panel
      title="Look again" help={`This move gives a lot away. Try the ${name.toLowerCase()} view.`}
      footer={<><Button variant="primary" onClick={onAgain}>Take another look</Button><Button onClick={onPlay}>Play it anyway</Button></>}
    >
      <motion.div {...rise} className="flex items-start gap-3 pt-1">
        <span className="mt-px text-ink"><LensIcon id={lens} size={22} /></span>
        <p className="text-body">{question}<span className="mt-1 block text-ink-2">Your piece goes back. Then hold Space to look.</span></p>
      </motion.div>
    </Panel>
  );
}

/** What the panel says while a game is running. */
export function PlayingPanel({ match, blinks, startFen, title, state, actions }: {
  match: Match; blinks: number; startFen: string; title: string; state?: string; actions?: React.ReactNode;
}) {
  const status = match.failed ? "The engine did not answer." : match.note ?? (match.userTurn ? "Your move." : "Stockfish is thinking.");
  return (
    <Panel
      title={<span className="flex items-baseline justify-between gap-4"><span className="truncate">{title}</span>{blinks > 0 && <span className="tnum shrink-0 text-small font-normal tracking-normal text-ink-3">{plural(blinks, "look")}</span>}</span>}
      help={`${status}${state && !match.failed ? ` ${state}` : ""}`}
      footer={
        match.failed
          ? <Button variant="primary" onClick={match.retry}>Try again</Button>
          : <><Button onClick={match.takeBack} disabled={!match.canTakeBack} title="Take back (Z)"><ArrowUUpLeft size={16} weight="bold" />Take back</Button>{actions}</>
      }
    >
      {match.sans.length < 2
        ? <p className="max-w-[34ch] text-body text-ink-2">Stuck? Hold Space and the board shows you something, such as which pieces nobody guards. Keys 1 to 7 choose what it shows.</p>
        : <MoveList startFen={startFen} sans={match.sans} />}
    </Panel>
  );
}
