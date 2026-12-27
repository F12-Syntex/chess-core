"use client";
import { Check as Tick } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { joinWords } from "@/core/motifs/detect";
import { MOTIF_PLURAL, toWorkOn } from "@/core/learn";
import { loadStructures } from "@/core/pack";
import { STRUCTURE_BY_ID, STRUCTURES } from "@/core/structures/content";
import type { Color, MotifId, Structure, StructureId } from "@/core/types";
import { cn } from "@/lib/utils";
import { useAttempts, useGames, useSettings } from "@/platform/hooks";
import { inspectPosition } from "@/platform/uci";
import { Board } from "@/ui/board";
import { Button, Dialog, Panel, Segmented, Slider, Stage, Switch } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { useWindowTitle } from "@/ui/shell/title-store";
import { START_FEN } from "./chess";
import { readLive, writeLive, type LiveGame } from "./live-game";
import { MatchView, PlayingPanel } from "./match-view";
import { MoveList } from "./move-list";
import { keepGame, newGameId } from "./save";
import { useBlink } from "./use-blink";
import { useKeys } from "./use-keys";
import { useMatch } from "./use-match";
import { endingDetail, endingTitle, plural, strengthWords } from "./words";

type From = "start" | "structure" | "fen";
type SideChoice = Color | "any";
/** Chosen last, for as long as the app is open. */
const last: { rating: number | null; side: SideChoice; chances: boolean } = { rating: null, side: "w", chances: true };
/** What to leave chances for before anything has been practised. */
const FIRST_AIMS: MotifId[] = ["hanging", "fork"];

export function PlayScreen() {
  const params = useSearchParams();
  const query = params.toString();
  const [game, setGame] = useState<LiveGame | null>(null);
  const [waiting, setWaiting] = useState<LiveGame | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const live = readLive();
    setGame(query ? null : live);
    setWaiting(live);
    setReady(true);
  }, [query]);
  if (!ready) return null;
  if (game) {
    return (
      <Game
        key={game.id} game={game} onNew={() => { setWaiting(null); setGame(null); }}
      />
    );
  }
  return <Setup key={query} fen={params.get("fen")} side={params.get("side")} structure={params.get("structure")} waiting={waiting} onStart={setGame} />;
}

/* --------------------------------------------------------------- setting up */

function readFen(text: string): { fen: string } | { error: string } {
  const clean = text.trim();
  try {
    const { legal } = inspectPosition(clean);
    if (!legal) return { error: "The game is already over in that position." };
    return { fen: clean.split(/\s+/).length === 6 ? clean : `${[...clean.split(/\s+/), "w", "-", "-", "0", "1"].slice(0, 6).join(" ")}` };
  } catch (e) {
    return { error: e instanceof Error && e.message.startsWith("That position") ? e.message : "That is not a position I can read. Paste a FEN, for example from an analysis board." };
  }
}

function Setup({ fen: fenParam, side: sideParam, structure: structureParam, waiting, onStart }: {
  fen: string | null; side: string | null; structure: string | null; waiting: LiveGame | null; onStart: (g: LiveGame) => void;
}) {
  const { settings } = useSettings();
  const attempts = useAttempts();
  const aims = useMemo(() => { const w = attempts ? toWorkOn(attempts) : []; return w.length ? w : FIRST_AIMS; }, [attempts]);
  const [chances, setChances] = useState(last.chances);
  const known = structureParam && structureParam in STRUCTURE_BY_ID ? (structureParam as StructureId) : null;
  const [picked, setPicked] = useState<number | null>(last.rating);
  const rating = picked ?? Math.max(600, Math.min(2600, Math.round(settings.rating / 50) * 50));
  const [side, setSide] = useState<SideChoice>(sideParam === "w" || sideParam === "b" ? sideParam : last.side);
  const [from, setFrom] = useState<From>(known ? "structure" : fenParam ? "fen" : "start");
  const [structure, setStructure] = useState<StructureId>(known ?? "carlsbad");
  // A position that came with the link belongs to its structure until another one is chosen.
  const [given, setGiven] = useState(known ? fenParam : null);
  const [text, setText] = useState(known ? "" : fenParam ?? "");
  const [pack, setPack] = useState<Structure[] | null | undefined>(undefined);
  const [turn, setTurn] = useState(() => Math.floor(Math.random() * 6));
  useWindowTitle("Play");
  useEffect(() => { loadStructures().then(setPack, () => setPack(null)); }, []);

  const start = useMemo((): { fen: string; side: Color; error?: string; blocked?: boolean } => {
    const view: Color = side === "b" ? "b" : "w";
    if (from === "start") return { fen: START_FEN, side: view };
    if (from === "fen") {
      if (!text.trim()) return { fen: "8/8/8/8/8/8/8/8", side: view, blocked: true };
      const read = readFen(text);
      return "fen" in read ? { fen: read.fen, side: view } : { fen: "8/8/8/8/8/8/8/8", side: view, error: read.error, blocked: true };
    }
    if (given) return { fen: given, side: view };
    const all = pack?.find((s) => s.id === structure)?.playouts ?? [];
    const fit = side === "any" ? all : all.filter((p) => p.side === side);
    const one = fit[turn % (fit.length || 1)];
    if (one) return { fen: one.fen, side: one.side };
    return { fen: STRUCTURE_BY_ID[structure].skeleton, side: view, blocked: true, error: pack === null ? "The positions could not be read. Start from the usual position instead." : undefined };
  }, [from, text, side, structure, given, pack, turn]);

  const begin = () => {
    if (start.blocked) return;
    last.rating = rating;
    last.side = side;
    last.chances = chances;
    const mine: Color = side === "any" && from !== "structure" ? (Math.random() < 0.5 ? "w" : "b") : start.side;
    onStart({ id: newGameId(), startFen: start.fen, side: mine, rating, ...(chances ? { aims } : {}), moves: [], blinks: 0, at: Date.now(), ...(from === "structure" ? { structure } : {}) });
  };
  useKeys({ Enter: begin });

  return (
    <Stage
      board={<Board fen={start.fen} orientation={start.side} label="Starting position" />}
      panel={
        <Panel
          title="Play Stockfish"
          footer={<><Button variant="primary" onClick={begin} disabled={start.blocked}>Start</Button>{waiting && <Button onClick={() => onStart(waiting)}>Back to your game</Button>}</>}
        >
          <div className="flex flex-col gap-7 pb-2 pr-2">
            <div>
              <div className="flex items-baseline justify-between"><h2 className="text-head">Strength</h2><span className="tnum text-body text-ink-2">{rating}</span></div>
              <Slider className="mt-2" label="Strength" min={600} max={2600} step={50} value={[rating]} valueText={`${rating}. ${strengthWords(rating)}`} onValueChange={([v]) => setPicked(v)} />
              <p className="mt-2 min-h-[19px] text-small text-ink-2">{strengthWords(rating)}</p>
            </div>
            <div className="flex items-start justify-between gap-5">
              <div>
                <h2 className="text-head">Leave me chances</h2>
                <p className="mt-1 text-small text-ink-2">Its mistakes more often allow {joinWords(aims.map((m) => MOTIF_PLURAL[m]))}, so you can use what you practise.</p>
              </div>
              <Switch label="Leave me chances" checked={chances} onCheckedChange={setChances} />
            </div>
            <div>
              <h2 className="mb-2.5 text-head">Your side</h2>
              <Segmented label="Your side" className="w-full" options={[{ value: "w", label: "White" }, { value: "b", label: "Black" }, { value: "any", label: "Either" }]} value={side} onChange={(v: SideChoice) => { setSide(v); setGiven(null); }} />
            </div>
            <div>
              <h2 className="mb-2.5 text-head">Start from</h2>
              <Segmented label="Start from" className="w-full" options={[{ value: "start", label: "Move one" }, { value: "structure", label: "Pawn plan" }, { value: "fen", label: "Position" }]} value={from} onChange={setFrom} />
              {from === "structure" && (
                <motion.div {...rise} role="radiogroup" aria-label="Pawn plan" className="-mx-1 mt-3">
                  {STRUCTURES.map((s) => (
                    <button key={s.id} type="button" role="radio" aria-checked={s.id === structure} onClick={() => { setStructure(s.id); setGiven(null); setTurn((n) => n + 1); }}
                      className={cn("flex h-9 w-full items-center justify-between rounded-[10px] px-3 text-left font-medium transition-colors duration-150", s.id === structure ? "text-ink" : "text-ink-2 hover:bg-hover hover:text-ink")}>
                      {s.name}{s.id === structure && <Tick size={15} weight="bold" />}
                    </button>
                  ))}
                </motion.div>
              )}
              {from === "fen" && (
                <motion.div {...rise} className="mt-3">
                  <textarea
                    value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} rows={3} aria-label="Position as FEN" placeholder="Paste a FEN"
                    className="w-full resize-none rounded-[12px] bg-well px-3.5 py-3 text-small shadow-[inset_0_0_0_1px_var(--line)] placeholder:text-ink-3 focus-visible:shadow-[inset_0_0_0_1.5px_var(--ink)] focus-visible:outline-none"
                  />
                </motion.div>
              )}
              {start.error && <p role="alert" className="mt-2 text-small text-ink-2">{start.error}</p>}
            </div>
          </div>
        </Panel>
      }
    />
  );
}

/* --------------------------------------------------------------- the game */

function Game({ game, onNew }: { game: LiveGame; onNew: () => void }) {
  const router = useRouter();
  const { settings } = useSettings();
  const games = useGames();
  const match = useMatch({ startFen: game.startFen, side: game.side, rating: game.rating, aims: game.aims, lookAgain: settings.lookAgain, initialMoves: game.moves });
  const { ending } = match;
  const blink = useBlink({ fen: match.fen, side: game.side, enabled: !ending, initialCount: game.blinks });
  const [asking, setAsking] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  useWindowTitle(ending ? "Game over" : `Stockfish ${game.rating}`);

  useEffect(() => {
    if (!ending && match.moves.length) writeLive({ ...game, moves: match.moves, blinks: blink.count });
  }, [ending, match.moves, blink.count, game]);

  const kept = useRef(false);
  useEffect(() => {
    if (!ending || kept.current) return;
    kept.current = true;
    writeLive(null);
    keepGame({
      id: game.id, source: "played", startFen: game.startFen, side: game.side, rating: game.rating, at: game.at,
      sans: match.sans, fens: match.fens, result: ending.result, blinks: blink.count, structure: game.structure, name: settings.displayName,
    }).then(setSaved, () => setSaved(null));
  }, [ending, game, match.sans, match.fens, blink.count, settings.displayName]);

  const review = () => { if (saved) router.push(`/games/review/?id=${encodeURIComponent(saved)}`); };
  useKeys({ z: !ending && match.canTakeBack && match.takeBack, Enter: ending && (saved ? review : onNew) });

  const before = (games ?? []).filter((g) => g.source === "played" && g.id !== game.id && g.blinks !== undefined && g.createdAt < game.at).slice(0, 5);
  const usual = before.length >= 3 ? Math.round((before.reduce((n, g) => n + g.blinks!, 0) / before.length) * 10) / 10 : null;

  return (
    <>
      <MatchView
        match={match} blink={blink} side={game.side}
        panel={ending ? (
          <Panel
            title={endingTitle(ending, game.side)}
            help={[endingDetail(ending), `${plural(Math.ceil(match.sans.length / 2), "move")}, you used the board views ${blink.count === 1 ? "once" : `${blink.count} times`}.`, usual !== null && `Your last ${before.length} games averaged ${usual}.`].filter(Boolean).join(" ")}
            footer={saved
              ? <><Button variant="primary" onClick={review}>Review the game</Button><Button onClick={onNew}>New game</Button></>
              : <Button variant="primary" onClick={onNew}>New game</Button>}
          >
            <motion.div {...rise}>
              <MoveList startFen={game.startFen} sans={match.sans} />
            </motion.div>
          </Panel>
        ) : (
          <PlayingPanel
            match={match} blinks={blink.count} startFen={game.startFen} title={`Stockfish ${game.rating}`}
            actions={<><Button variant="quiet" onClick={match.offerDraw} disabled={!match.userTurn}>Offer draw</Button><Button variant="quiet" onClick={() => setAsking(true)}>Resign</Button></>}
          />
        )}
      />
      <Dialog
        open={asking && !ending} onOpenChange={setAsking} title="Resign this game?" description="It is saved, and you can review it."
        footer={<><Button variant="quiet" onClick={() => setAsking(false)}>Keep playing</Button><Button variant="primary" onClick={() => { setAsking(false); match.resign(); }}>Resign</Button></>}
      />
    </>
  );
}

