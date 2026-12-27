"use client";
import { Check, X } from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { gradeSight, type SightResponse } from "@/core/sight";
import type { Color, LensId, PieceSymbol, Scene, SightDrillId, SightGrade, SightItem, Square } from "@/core/types";
import { getLens } from "@/core/vision";
import { cn } from "@/lib/utils";
import { recordAttempt } from "@/platform/db";
import { useSettings } from "@/platform/hooks";
import { playSound } from "@/platform/sound";
import { Board, Piece, pieceName, readPieces, type TapState } from "@/ui/board";
import { Button, Kbd, LENS_ITEMS, LensDock, Panel, Pips, Stage } from "@/ui/kit";
import { spring } from "@/ui/motion";
import type { RunnerProps } from "../runners";
import { numbered, withPieces } from "./lib/moves";
import { BoardPad, KeyTip, Rise, RiseText, StageLoading, StageMessage, TimeBar, useProgress, type Recap } from "./lib/parts";
import { useSightQueue } from "./lib/sight-queue";
import { ask, summarise, verdict, type SightResult } from "./lib/sight-words";
import { useKeys } from "./lib/use-keys";
import { useLens } from "./lib/use-lens";
import { usePlayer } from "./lib/use-player";
import { word } from "./lib/words";

const EMPTY = "8/8/8/8/8/8/8/8";
const LOOK_AGAIN_MS = 2000;
/** Drills whose reveal is exactly what the lens draws. */
const SAME_AS_LENS: Partial<Record<SightDrillId, LensId>> = { loose: "loose", escape: "king", holes: "holes", skeleton: "skeleton" };
type Tray = { type: PieceSymbol; color: Color }[];
type Placed = { square: Square; type: PieceSymbol; color: Color };

interface Answering {
  id: string;
  /** look: the position is shown before it is taken away. listen: moves are still being read out. */
  phase: "setup" | "look" | "listen" | "answer" | "shown";
  picks: Square[];
  placed: Placed[];
  tray: Tray;
  hold: number | null;
  heard: number;
  hint: boolean;
  /** Options taken away by a hint. */
  out: number[];
  choice: number | null;
  grade: SightGrade | null;
  exposure: number;
}
const fresh = (item: SightItem): Answering => ({
  id: item.id, phase: "setup", picks: [], placed: [], hold: 0, heard: 0, hint: false, out: [], choice: null, grade: null, exposure: 0,
  tray: item.answer.kind === "rebuild" ? [...item.answer.pieces].sort((a, b) => a.color.localeCompare(b.color) || "qrbnp".indexOf(a.type) - "qrbnp".indexOf(b.type)).map(({ type, color }) => ({ type, color })) : [],
});

export function SightRunner({ step, onProgress, onDone, doneLabel = "Done", recap }: RunnerProps<"sight"> & { recap?: Recap }) {
  const { items, total, error, retry } = useSightQueue(step.drill, step.count);
  const { settings } = useSettings();
  const [index, setIndex] = useState(0);
  const [results, setResults] = useState<SightResult[]>([]);
  const [ended, setEnded] = useState(false);
  const [state, setState] = useState<Answering | null>(null);
  const player = usePlayer(EMPTY);
  const { begin } = player;
  const started = useRef(0);
  const saved = useRef(new Set<string>());
  const item: SightItem | undefined = items[index];
  const patch = useCallback((p: Partial<Answering>) => setState((s) => (s ? { ...s, ...p } : s)), []);
  const reading = settings.reducedMotion ? 700 : 1000;

  const open = useCallback(async (it: SightItem) => {
    const s = begin();
    setState(fresh(it));
    const go = () => { started.current = performance.now(); patch({ phase: "answer" }); };
    if (it.setup) {
      s.show(it.setup.fenBefore);
      if (!(await s.wait(750))) return;
      await s.play([it.setup.uci]);
      if (s.alive()) { s.show(it.fen, it.setup.uci); go(); }
    } else if (it.answer.kind === "rebuild") {
      s.show(it.fenAfter!);
      patch({ phase: "look", exposure: it.exposeMs ?? 6000 });
      if (!(await s.wait(it.exposeMs ?? 6000))) return;
      s.show(it.fen);
      go();
    } else if (it.sanLine) {
      s.show(it.fen);
      started.current = performance.now();
      patch({ phase: "listen" });
      for (let i = 1; i <= it.sanLine.length; i++) {
        if (!(await s.wait(i === 1 ? 500 : reading))) return;
        patch({ heard: i });
      }
      if (await s.wait(500)) patch({ phase: "answer" });
    } else {
      s.show(it.fen);
      go();
    }
  }, [begin, patch, reading]);

  const opener = useRef(open);
  useEffect(() => { opener.current = open; });
  useEffect(() => { if (item) void opener.current(item); }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const current = state && item && state.id === item.id ? state : null;
  const shown = current?.phase === "shown";
  const summary = useMemo(() => (ended ? summarise(step.drill, results) : null), [ended, results, step.drill]);
  useProgress(ended ? 1 : (index + (shown ? 1 : 0)) / Math.max(1, total), onProgress);

  const commit = (response: SightResponse) => {
    if (!current || !item || current.phase !== "answer") return;
    const ms = Math.round(performance.now() - started.current);
    const grade = gradeSight(item, response);
    patch({ phase: "shown", grade, choice: response.kind === "choice" ? response.choice : null });
    playSound(grade.passed ? "right" : "wrong");
    if (!saved.current.has(item.id)) {
      saved.current.add(item.id);
      setResults((r) => [...r, { item, grade, ms, assisted: current.hint }]);
      void recordAttempt({ at: Date.now(), skill: `sight:${step.drill}`, itemId: item.id, mode: "sight", correct: grade.passed, score: grade.score, ms, assisted: current.hint });
    }
    const s = begin();
    if (item.answer.kind === "rebuild") s.show(item.fenAfter!);
    if (item.drill === "skeleton") s.show(item.fenAfter!);
    if (item.sanLine) void replay(item);
  };

  /** Now the moves happen on the board. */
  const replay = async (it: SightItem) => {
    const s = begin();
    if (!(await s.wait(450))) return;
    const { Chess } = await import("chess.js");
    const c = new Chess(it.fen);
    const line = it.sanLine!.map((san) => c.move(san).lan);
    await s.play(line, 480);
  };

  const check = () => {
    if (!current || !item || current.phase !== "answer") return;
    if (item.answer.kind === "squares") {
      if (!current.picks.length && item.drill !== "loose") return;
      commit({ kind: "squares", squares: current.picks });
    } else if (item.answer.kind === "rebuild") {
      if (current.placed.length) commit({ kind: "rebuild", pieces: current.placed });
    }
  };
  const choose = (i: number) => { if (item?.answer.kind === "choice" && !current?.out.includes(i)) commit({ kind: "choice", choice: i }); };

  const last = index >= total - 1;
  const next = () => {
    if (!shown || (!last && !items[index + 1])) return;
    if (!last) { setIndex(index + 1); return; }
    begin();
    setEnded(true);
    const { correct, total: n, headline } = summarise(step.drill, results);
    onDone({ correct, total: n, headline });
  };

  const hint = async () => {
    if (!current || !item || current.phase !== "answer") return;
    if (item.answer.kind === "choice") {
      if (current.hint) return;
      const wrong = item.answer.options.map((_, i) => i).filter((i) => i !== (item.answer as { correct: number }).correct);
      patch({ hint: true, out: wrong.sort(() => Math.random() - 0.5).slice(0, item.answer.options.length - 2) });
    } else if (item.answer.kind === "squares") {
      patch({ hint: true });
    } else {
      patch({ hint: true, phase: "look", exposure: LOOK_AGAIN_MS });
      const s = begin();
      s.show(item.fenAfter!);
      if (!(await s.wait(LOOK_AGAIN_MS))) return;
      s.show(item.fen);
      patch({ phase: "answer" });
    }
  };

  const tap = (sq: Square) => {
    if (!current || !item || current.phase !== "answer") return;
    if (item.answer.kind === "squares") {
      patch({ picks: current.picks.includes(sq) ? current.picks.filter((x) => x !== sq) : [...current.picks, sq] });
      return;
    }
    if (item.answer.kind !== "rebuild") return;
    const there = current.placed.find((p) => p.square === sq);
    if (there) {
      const tray = [...current.tray, { type: there.type, color: there.color }];
      patch({ placed: current.placed.filter((p) => p !== there), tray, hold: tray.length - 1 });
      return;
    }
    const occupied = readPieces(item.fen).some((p) => p.square === sq);
    const piece = current.hold === null ? undefined : current.tray[current.hold];
    if (!piece || occupied) return;
    const tray = current.tray.filter((_, i) => i !== current.hold);
    // The same kind of piece stays in hand while there is one.
    const same = tray.findIndex((p) => p.type === piece.type && p.color === piece.color);
    patch({ placed: [...current.placed, { square: sq, ...piece }], tray, hold: tray.length ? Math.max(0, same) : null });
    playSound("move");
  };

  useKeys({
    Enter: ended ? recap?.again : shown ? next : check,
    h: () => void hint(),
    ...Object.fromEntries([1, 2, 3, 4].map((n) => [String(n), current?.phase === "answer" && item?.answer.kind === "choice" && (() => choose(n - 1))])),
  });

  const look = useLens(player.fen.includes(" ") ? player.fen : `${player.fen} w - - 0 1`, item?.orientation ?? "w");
  const { clear } = look;
  useEffect(() => clear(), [item?.id, clear]);

  if (error) return <StageMessage title="Nothing to show" help={error} action="Try again" onAction={retry} />;
  if (ended && summary && recap) return <SightRecap drill={step.drill} summary={summary} recap={recap} />;
  if (!item || !current) return <StageLoading />;

  const native = SAME_AS_LENS[item.drill] ?? null;
  const dockValue = look.lens;
  const settled = !item.sanLine || sameSpot(player.fen, item.fenAfter!);
  const reveal: Scene | undefined = shown && settled ? revealScene(item, current.grade!) : undefined;
  const taps = !shown
    ? Object.fromEntries(current.picks.map((s) => [s, "picked" as TapState]))
    : look.lens ? undefined : gradeTaps(current.grade!);
  const fen = item.answer.kind === "rebuild" && current.phase === "answer" ? withPieces(item.fen, current.placed) : player.fen;
  const { title, help } = ask(item);
  const said = current.grade && verdict(item, current.grade);
  const looking = current.phase === "look";

  return (
    <Stage
      board={
        <BoardPad swap={item.id}>
          <Board
            fen={fen} orientation={item.orientation} lastMove={player.last}
            scene={look.lens ? look.scene : reveal}
            onTap={!shown && item.answer.kind !== "choice" ? tap : undefined}
            taps={taps}
          />
        </BoardPad>
      }
      under={
        shown ? <Rise><LensDock items={LENS_ITEMS} value={dockValue} onChange={look.setLens} note={look.note} /></Rise>
          : looking ? <TimeBar key={`${item.id}${current.hint}`} ms={current.exposure} />
          : item.answer.kind === "rebuild" && current.phase === "answer" ? <PieceTray tray={current.tray} hold={current.hold} onHold={(hold) => patch({ hold })} />
          : null
      }
      panel={
        <Panel
          above={<Pips total={total} current={index} results={results.map((r) => r.grade.passed)} />}
          title={<RiseText key={`${item.id}${shown}${looking}`}>{said ? said.title : looking ? "Look at how it fits together" : title}</RiseText>}
          help={shown ? (item.answer.kind === "choice" ? title : undefined) : looking ? "Some of these pieces are about to go." : help}
          footer={shown
            ? <Button variant="primary" onClick={next} disabled={!last && !items[index + 1]}>{last ? (recap ? "Finish" : doneLabel) : "Next"}</Button>
            : <>
                {item.answer.kind !== "choice" && (
                  <Button variant="primary" onClick={check} disabled={current.phase !== "answer" || (item.answer.kind === "rebuild" ? !current.placed.length : !current.picks.length && item.drill !== "loose")}>
                    {item.drill === "loose" && !current.picks.length ? "None are loose" : "Check"}
                  </Button>
                )}
                {(!current.hint || item.answer.kind === "rebuild") && (
                  <KeyTip label={HINT[item.answer.kind]} k="H"><Button variant="quiet" onClick={() => void hint()} disabled={current.phase !== "answer"}>{item.answer.kind === "rebuild" ? "Look again" : "Hint"}</Button></KeyTip>
                )}
              </>}
        >
          {item.sanLine && <Moves fen={item.fen} sans={item.sanLine} heard={shown ? item.sanLine.length : current.heard} />}
          {item.answer.kind === "choice" && (current.phase === "answer" || shown) && (
            <Rise key={item.id}><Options options={item.answer.options} correct={item.answer.correct} chosen={current.choice} out={current.out} shown={shown} onChoose={choose} /></Rise>
          )}
          {!shown && current.hint && item.answer.kind === "squares" && (
            <Rise><p className="text-body text-ink-2">{item.answer.squares.length ? `There ${item.answer.squares.length === 1 ? "is" : "are"} ${word(item.answer.squares.length)} to find.` : "There is nothing to find here."}</p></Rise>
          )}
          {shown && (
            <Rise key={`explain${item.id}`} delay={0.06} className="flex flex-col gap-3">
              <p className="text-body">{item.explain}</p>
              {said?.key && <p className="text-small text-ink-2">{said.key}</p>}
              {native && !look.lens && !current.grade!.passed && <p className="text-small text-ink-2">In a game, the {getLens(native).name.toLowerCase()} lens shows the same thing.</p>}
            </Rise>
          )}
        </Panel>
      }
    />
  );
}

const HINT = { squares: "How many there are", choice: "Take two answers away", rebuild: "See it for two more seconds" } as const;

const sameSpot = (a: string, b: string) => a.split(" ")[0] === b.split(" ")[0];

function gradeTaps(g: SightGrade): Partial<Record<Square, TapState>> {
  return Object.fromEntries([...g.hits.map((s) => [s, "hit"]), ...g.missed.map((s) => [s, "missed"]), ...g.wrong.map((s) => [s, "wrong"])]);
}

/** Answer marks already ring their squares, so the reveal only adds what they do not say. */
function revealScene(item: SightItem, g: SightGrade): Scene {
  const marked = new Set([...g.hits, ...g.missed, ...g.wrong]);
  const scene = { ...item.reveal, marks: item.reveal.marks.filter((m) => !marked.has(m.square)) };
  if (item.drill === "skeleton") scene.dim = getLens("skeleton").compute(item.fenAfter!, item.orientation).dim;
  return scene;
}

/** Moves read out one at a time. */
function Moves({ fen, sans, heard }: { fen: string; sans: string[]; heard: number }) {
  return (
    <p className="mb-6 flex flex-wrap gap-x-2.5 gap-y-1 text-title tnum" aria-live="polite">
      {numbered(fen, sans).map((m, i) => (
        <motion.span key={i} initial={false} animate={{ opacity: i < heard ? 1 : 0, y: i < heard ? 0 : 6 }} transition={{ duration: 0.24 }} aria-hidden={i >= heard}>{m.text}</motion.span>
      ))}
    </p>
  );
}

function Options({ options, correct, chosen, out, shown, onChoose }: { options: string[]; correct: number; chosen: number | null; out: number[]; shown: boolean; onChoose: (i: number) => void }) {
  return (
    <ul className="mb-5 flex flex-col gap-2 p-px">
      {options.map((o, i) => {
        const right = shown && i === correct, wrong = shown && i === chosen && i !== correct;
        return (
          <li key={o}>
            <button
              type="button" disabled={shown || out.includes(i)} onClick={() => onChoose(i)}
              className={cn("flex h-11 w-full items-center gap-3 rounded-[11px] px-3 text-left font-medium transition-[background-color,opacity,box-shadow] duration-150",
                shown ? (right || wrong ? "bg-well" : "text-ink-3") : "bg-raised shadow-card hover:bg-well active:bg-press", out.includes(i) && "opacity-35")}
            >
              {right ? <Check size={16} weight="bold" className="mx-[2.5px] text-good-text" aria-label="Right answer" /> : wrong ? <X size={16} weight="bold" className="mx-[2.5px] text-bad-text" aria-label="Your answer" /> : <Kbd className={cn(shown && "opacity-60")}>{i + 1}</Kbd>}
              <span>{o}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function PieceTray({ tray, hold, onHold }: { tray: Tray; hold: number | null; onHold: (i: number) => void }) {
  if (!tray.length) return <Rise><p className="text-small text-ink-2">Every piece is on the board.</p></Rise>;
  return (
    <Rise>
      <div role="toolbar" aria-label="Pieces to put back" className="flex gap-0.5 rounded-[15px] bg-raised p-[4px] shadow-card">
        {tray.map((p, i) => (
          <button key={i} type="button" aria-pressed={hold === i} aria-label={`${p.color === "w" ? "White" : "Black"} ${pieceName(p.type)}`} onClick={() => onHold(i)} className="relative grid size-[42px] place-items-center rounded-[11px] hover:bg-hover">
            {hold === i && <motion.span layoutId="tray-hold" transition={spring} className="absolute inset-0 rounded-[11px] bg-press shadow-[inset_0_0_0_2px_var(--ink)]" />}
            <span className="relative size-9"><Piece type={p.type} color={p.color} /></span>
          </button>
        ))}
      </div>
    </Rise>
  );
}

function SightRecap({ drill, summary, recap }: { drill: SightDrillId; summary: ReturnType<typeof summarise>; recap: Recap }) {
  const { look } = summary;
  const perfect = !look || look.grade.score >= 1;
  return (
    <Stage
      board={look && (
        <BoardPad swap="recap">
          <Board
            fen={look.item.fenAfter ?? look.item.fen} orientation={look.item.orientation} lastMove={look.item.setup?.uci}
            scene={revealScene(look.item, look.grade)} taps={gradeTaps(look.grade)}
          />
        </BoardPad>
      )}
      panel={
        <Panel
          title={<RiseText>{summary.correct} of {summary.total} right</RiseText>}
          help={[drill === "line" || drill === "skeleton" ? null : summary.headline, summary.pace].filter(Boolean).join(" ")}
          footer={<><Button variant="primary" onClick={recap.again}>Go again</Button>{recap.exit}</>}
        >
          {look && (
            <Rise delay={0.08} className="border-t border-line pt-5">
              <h2 className="text-head">{perfect ? "This one took you longest" : "Worth a second look"}</h2>
              {look.item.answer.kind === "choice" && <p className="mt-1.5 text-body text-ink-2">{ask(look.item).title}</p>}
              {look.item.sanLine && <p className="mt-1.5 text-body text-ink-2 tnum">{numbered(look.item.fen, look.item.sanLine).map((m) => m.text).join(" ")}</p>}
              <p className="mt-1.5 text-body text-ink-2">{look.item.explain}</p>
              {verdict(look.item, look.grade).key && drill !== "line" && <p className="mt-3 text-small text-ink-3">{verdict(look.item, look.grade).key}</p>}
            </Rise>
          )}
        </Panel>
      }
    />
  );
}
