"use client";
import { CaretLeft, CaretRight } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Color, LensId, Scene, Square } from "@/core/types";
import { describeLens, getLens } from "@/core/vision";
import { playSound } from "@/platform/sound";
import { Board } from "@/ui/board";
import { Button, IconButton, LENS_ITEMS, LensDock, Panel, Stage } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { followLine, lineText, moveNumber, other, turnOf } from "../play/chess";
import { MoveList, VERDICT_WORDS } from "../play/move-list";
import { useKeys } from "../play/use-keys";
import type { Reviewed } from "./review-screen";
import { accuracyFor, opponentOf } from "./words";

/** The whole game, move by move, through any lens. */
export function Browse({ game, ply, onPly, above, graph }: {
  game: Reviewed; ply: number; onPly: (p: number) => void; above: React.ReactNode; graph: (current: number, onSelect?: (p: number) => void) => React.ReactNode;
}) {
  const router = useRouter();
  const { moves, moments } = game.review;
  const [lens, setLens] = useState<LensId | null>(null);
  const [engine, setEngine] = useState(false);
  const [view, setView] = useState<Color>(game.userColor);
  useWindowTitle(`Against ${opponentOf(game)}`);
  const move = moves[ply - 1];
  const fen = move?.fenAfter ?? moves[0].fenBefore;
  const best = moves[ply]?.bestLine ?? [];
  const over = ply === moves.length && !moves[ply - 1]?.punish.length;

  // Holding an arrow key asks for more steps than the screen can draw, so steps are gathered per frame.
  // Every change of move goes through here, which keeps `target` ahead of what is drawn.
  const target = useRef(ply);
  const drawn = useRef(ply);
  const frame = useRef(0);
  useEffect(() => () => { cancelAnimationFrame(frame.current); frame.current = 0; }, []);
  const go = (p: number) => {
    target.current = Math.max(0, Math.min(moves.length, p));
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const to = target.current, from = drawn.current;
      if (to === from) return;
      drawn.current = to;
      if (to === from + 1) { const san = moves[from].san; playSound(/[+#]/.test(san) ? "check" : san.includes("x") ? "capture" : "move"); }
      onPly(to);
    });
  };
  const step = (by: number) => go(target.current + by);
  const playOn = () => router.push(`/play/?fen=${encodeURIComponent(fen)}&side=${game.userColor}`);
  useKeys({
    ArrowRight: () => step(1), ArrowLeft: () => step(-1), Home: () => go(0), End: () => go(moves.length),
    f: () => setView(other(view)), e: () => setEngine(!engine), Enter: over ? null : playOn,
    Escape: () => (lens ? setLens(null) : router.push("/games/")),
  });

  const line = useMemo(() => followLine(fen, best.length ? best : moves[ply - 1]?.punish ?? [], 7), [fen, best, moves, ply]);
  const scene = useMemo((): Scene | undefined => {
    const base = lens ? getLens(lens).compute(fen, game.userColor) : undefined;
    const first = engine ? line.ucis[0] : undefined;
    if (!first) return base;
    return {
      field: base?.field, dim: base?.dim, marks: base?.marks ?? [],
      lines: [...(base?.lines ?? []), { from: first.slice(0, 2) as Square, to: first.slice(2, 4) as Square, tone: turnOf(fen) === game.userColor ? "mine" : "theirs", kind: "arrow" }],
    };
  }, [lens, engine, fen, line, game.userColor]);

  const them = other(game.userColor);
  let help: string;
  if (!move) help = `You played with ${Math.round(accuracyFor(game))}% accuracy, they with ${Math.round(accuracyFor(game, them))}%.${moments.length ? "" : " No single move decided this game."}`;
  else {
    const better = move.verdict !== "best" && move.verdict !== "good" ? followLine(move.fenBefore, move.bestLine, 1).sans[0] : undefined;
    help = `${VERDICT_WORDS[move.verdict]}${better ? `. ${better} was better.` : "."}`;
  }
  return (
    <Stage
      board={<Board fen={fen} orientation={view} lastMove={move?.uci ?? null} scene={scene} />}
      under={graph(ply, go)}
      panel={
        <Panel
          above={above} title={move ? `${moveNumber(move.fenBefore)} ${move.san}` : "The whole game"} help={help}
          footer={<>
            <Button variant="primary" onClick={playOn} disabled={over}>Play from here</Button>
            <Button onClick={() => setEngine(!engine)} aria-pressed={engine} title="Engine line (E)">{engine ? "Hide line" : "Engine line"}</Button>
            <span className="ml-auto flex">
              <IconButton label="Back one move (Left)" onClick={() => step(-1)} disabled={ply === 0}><CaretLeft size={17} weight="bold" /></IconButton>
              <IconButton label="Forward one move (Right)" onClick={() => step(1)} disabled={ply === moves.length}><CaretRight size={17} weight="bold" /></IconButton>
            </span>
          </>}
        >
          <div className="flex h-full min-h-[220px] flex-col">
            <div className={lens ? "shrink-0 pb-[56px]" : "shrink-0 pb-4"} style={{ "--board": "330px" } as React.CSSProperties}>
              <LensDock names={false} items={LENS_ITEMS} value={lens} onChange={(id) => { if (id) playSound("reveal"); setLens(id as LensId | null); }} note={lens ? describeLens(lens, fen, game.userColor) : undefined} />
            </div>
            {engine && <p data-selectable className="tnum mb-4 shrink-0 text-body text-ink-2">{line.sans.length ? lineText(fen, line.sans) : "The game is over here."}</p>}
            <div className="scroll-area -mr-1 min-h-0 flex-1">
              <MoveList startFen={moves[0].fenBefore} sans={moves.map((m) => m.san)} verdicts={moves.map((m) => m.verdict)} current={ply} onSelect={go} />
            </div>
          </div>
        </Panel>
      }
    />
  );
}
