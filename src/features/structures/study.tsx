"use client";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { loadStructures } from "@/core/pack";
import { structureHit } from "@/core/structures/classify";
import { STRUCTURE_BY_ID } from "@/core/structures/content";
import type { Color, Scene, SkillKey, Square, Structure, StructureGame, StructureId, StructureQuestion } from "@/core/types";
import { cn } from "@/lib/utils";
import { getCard, recordAttempt } from "@/platform/db";
import { playSound } from "@/platform/sound";
import { Board, type TapState } from "@/ui/board";
import { Button, ButtonLink, Panel, Pips, Segmented, Stage } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { followSan, sideName } from "../play/chess";
import { MoveList } from "../play/move-list";
import { useKeys } from "../play/use-keys";
import type { StepSummary } from "../runners";
import { answerScene, pickGames, pickQuestions, squaresOfPieces } from "./pick";
import { eventLine, outcomeLine, playerName } from "./words";

type Stage_ = "picture" | "ask" | "squares" | "plans" | "games" | "play";
const FULL: Stage_[] = ["picture", "ask", "squares", "plans", "games", "play"];
const SHORT: Stage_[] = ["picture", "ask", "plans"];

export interface StudyProps {
  id: StructureId;
  /** The short form is one step of a daily session: the picture, two questions, one plan. */
  short?: boolean;
  onProgress?: (p: number) => void;
  onDone?: (s: StepSummary) => void;
  doneLabel?: string;
  /** Sits above the panel title. */
  back?: React.ReactNode;
}

interface Loaded { structure: Structure; questions: StructureQuestion[]; games: StructureGame[]; seen: number; missing: boolean }

export function StructureStudy(props: StudyProps) {
  const { id, short } = props;
  const [data, setData] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      const [pack, card] = await Promise.all([loadStructures().catch(() => null), getCard(`structure:${id}`).catch(() => undefined)]);
      if (!live) return;
      const found = pack?.find((s) => s.id === id);
      const structure: Structure = found ?? { ...STRUCTURE_BY_ID[id], games: [], questions: [], playouts: [] };
      const seen = card?.seen ?? [];
      setData({ structure, questions: pickQuestions(structure.questions, seen, short ? 2 : 4), games: pickGames(structure, 3), seen: seen.length, missing: !found });
    })();
    return () => { live = false; };
  }, [id, short]);
  if (!data) return null;
  return <Flow key={id} {...props} data={data} />;
}

function Flow({ data, short, onProgress, onDone, doneLabel = "Done", back }: StudyProps & { data: Loaded }) {
  const { structure: s, questions, games } = data;
  const stages = useMemo(() => (short ? SHORT : FULL).filter((k) =>
    (k !== "ask" || questions.length) && (k !== "games" || games.length) && (k !== "play" || s.playouts.length)), [short, questions, games, s]);
  const plans = useMemo(() => (short ? [s.plans[data.seen % s.plans.length]] : s.plans), [short, s, data.seen]);
  const [at, setAt] = useState<{ stage: number; item: number }>({ stage: 0, item: 0 });
  const [results, setResults] = useState<boolean[]>([]);
  const stage = stages[at.stage];

  const size = (k: Stage_) => (k === "ask" ? questions.length : k === "plans" ? plans.length : k === "games" ? games.length : 1);
  const total = stages.reduce((n, k) => n + size(k), 0);
  const passed = stages.slice(0, at.stage).reduce((n, k) => n + size(k), 0) + at.item;
  useEffect(() => { onProgress?.(passed / total); }, [passed, total, onProgress]);

  const sent = useRef(false);
  const finish = () => {
    if (sent.current) return;
    sent.current = true;
    onProgress?.(1);
    const right = results.filter(Boolean).length;
    const missed = questions.find((_, i) => results[i] === false);
    const headline = !questions.length ? `The ${s.name} positions could not be read, so there were no questions.`
      : missed ? `${s.name}: ${right} of ${results.length} squares found. ${missed.explain}`
        : `${s.name}: ${right} of ${results.length} squares found.`;
    onDone?.({ correct: right, total: results.length, headline });
  };
  const next = () => {
    if (at.item + 1 < size(stage)) setAt({ ...at, item: at.item + 1 });
    else if (at.stage + 1 < stages.length) setAt({ stage: at.stage + 1, item: 0 });
    else finish();
  };
  const goTo = (k: Stage_) => { const i = stages.indexOf(k); if (i >= 0) setAt({ stage: i, item: 0 }); };
  const last = at.stage === stages.length - 1 && at.item === size(stage) - 1;
  const nextLabel = last ? doneLabel : "Next";

  if (stage === "ask") {
    return (
      <Ask
        key={questions[at.item].id} q={questions[at.item]} skill={`structure:${s.id}`} nextLabel={nextLabel} onNext={next} back={back}
        pips={<Pips total={questions.length} results={questions.map((_, i) => results[i] ?? null)} current={at.item} />}
        onAnswer={(ok) => setResults((r) => { const c = [...r]; c[at.item] = ok; return c; })}
      />
    );
  }
  if (stage === "squares") return <Squares s={s} back={back} onNext={next} />;
  if (stage === "plans") return <Plans s={s} plans={plans} item={at.item} onItem={(item) => setAt({ ...at, item })} back={back} onNext={next} nextLabel={nextLabel} />;
  if (stage === "games") return <RealGame key={games[at.item].id} s={s} game={games[at.item]} back={back} onNext={next} nextLabel={at.item + 1 < games.length ? "Next game" : "Play it out"} />;
  if (stage === "play") return <PlayIt s={s} back={back} />;
  return (
    <Picture
      s={s} back={back} onNext={next} missing={data.missing}
      extra={!short && data.seen > 0 ? <><Button onClick={() => goTo("plans")}>Plans</Button>{games.length > 0 && <Button onClick={() => goTo("games")}>Games</Button>}</> : null}
    />
  );
}

/* ----------------------------------------------------------------- picture */

function Picture({ s, back, onNext, extra, missing }: { s: Structure; back?: React.ReactNode; onNext: () => void; extra: React.ReactNode; missing: boolean }) {
  useKeys({ Enter: onNext });
  return (
    <Stage
      board={<Board fen={s.skeleton} label={`${s.name}, pawns only`} />}
      panel={
        <Panel above={back} title={s.name} help={s.picture} footer={<><Button variant="primary" onClick={onNext}>{missing ? "Next" : "Find the squares"}</Button>{extra}</>}>
          <motion.div {...rise}>
            <h2 className="text-head">Where it comes from</h2>
            <ul className="mt-1.5 text-body text-ink-2">{s.arises.map((a) => <li key={a} className="py-0.5">{a}</li>)}</ul>
            {missing && <p className="mt-6 text-body text-ink-2">The positions for this structure could not be read. The plans still work.</p>}
          </motion.div>
        </Panel>
      }
    />
  );
}

/* --------------------------------------------------------------- questions */

function Ask({ q, skill, onAnswer, onNext, nextLabel, pips, back }: {
  q: StructureQuestion; skill: SkillKey; onAnswer: (ok: boolean) => void; onNext: () => void; nextLabel: string; pips: React.ReactNode; back?: React.ReactNode;
}) {
  const [picked, setPicked] = useState<Square | null>(null);
  const [told, setTold] = useState<boolean | null>(null);
  const [hint, setHint] = useState(false);
  const begun = useRef(0);
  useEffect(() => { begun.current = Date.now(); }, []);

  const check = () => {
    if (!picked || told !== null) return;
    const ok = q.squares.includes(picked);
    setTold(ok);
    playSound(ok ? "right" : "wrong");
    onAnswer(ok);
    void recordAttempt({ at: Date.now(), skill, itemId: q.id, mode: "structure", correct: ok, score: ok ? 1 : 0, ms: Date.now() - begun.current, assisted: hint }).catch(() => {});
  };
  const showHint = () => { if (told === null) { setHint(true); playSound("reveal"); } };
  useKeys({ Enter: told === null ? check : onNext, h: showHint, Escape: () => { if (told === null) setPicked(null); } });

  const taps: Partial<Record<Square, TapState>> = {};
  if (told === null) { if (picked) taps[picked] = "picked"; }
  else {
    for (const sq of q.squares) taps[sq] = sq === picked ? "hit" : "missed";
    if (picked && !told) taps[picked] = "wrong";
  }
  const scene: Scene | undefined = told !== null ? { marks: [], lines: answerScene(q).lines } : hint ? { marks: [], lines: [], dim: squaresOfPieces(q.fen) } : undefined;
  const others = q.squares.filter((sq) => sq !== picked);
  return (
    <Stage
      board={<Board fen={q.fen} orientation={q.side} scene={scene} taps={taps} onTap={(sq) => { if (told === null) setPicked(sq); }} />}
      panel={
        <Panel
          above={<>{back ?? pips}{back && pips}</>} title={q.prompt} help={told === null ? "Tap the square." : undefined}
          footer={told === null
            ? <><Button variant="primary" onClick={check} disabled={!picked}>Check</Button><Button variant="quiet" onClick={showHint} disabled={hint} title="Hint (H)">Pawns only</Button></>
            : <Button variant="primary" onClick={onNext}>{nextLabel}</Button>}
        >
          {told !== null && (
            <motion.div {...rise} aria-live="polite">
              <p className="text-head">{told ? `${picked} is the square.` : `${picked} is not it. The square is ${others.join(" or ")}.`}</p>
              <p className="mt-1.5 text-body text-ink-2">{q.explain}</p>
            </motion.div>
          )}
        </Panel>
      }
    />
  );
}

/* ------------------------------------------------------- squares and plans */

function Squares({ s, back, onNext }: { s: Structure; back?: React.ReactNode; onNext: () => void }) {
  const [over, setOver] = useState<Square | null>(null);
  useKeys({ Enter: onNext });
  const scene: Scene = { marks: s.keySquares.map((k) => ({ square: k.square, tone: k.tone, kind: "fill", weight: over && over !== k.square ? 0 : 1 })), lines: [] };
  return (
    <Stage
      board={<Board fen={s.skeleton} scene={scene} />}
      panel={
        <Panel above={back} title="The squares that matter" help="Point at a line to see its square alone." footer={<Button variant="primary" onClick={onNext}>See the plans</Button>}>
          <motion.ul {...rise} onPointerLeave={() => setOver(null)} className="-mx-3">
            {s.keySquares.map((k) => (
              <li key={k.square} onPointerEnter={() => setOver(k.square)} className="flex gap-4 rounded-[12px] px-3 py-2.5 transition-colors duration-150 hover:bg-hover">
                <span className="w-6 shrink-0 font-semibold">{k.square}</span><span className="text-ink-2">{k.note}</span>
              </li>
            ))}
          </motion.ul>
        </Panel>
      }
    />
  );
}

function Plans({ s, plans, item, onItem, back, onNext, nextLabel }: {
  s: Structure; plans: Structure["plans"]; item: number; onItem: (i: number) => void; back?: React.ReactNode; onNext: () => void; nextLabel: string;
}) {
  const plan = plans[item];
  const single = plans.length === 1;
  useKeys({ Enter: onNext, ArrowRight: item + 1 < plans.length && (() => onItem(item + 1)), ArrowLeft: item > 0 && (() => onItem(item - 1)) });
  return (
    <Stage
      board={<Board fen={s.skeleton} orientation={plan.side} scene={plan.scene} />}
      panel={
        <Panel
          above={back} title={single ? plan.title : "Plans"} help={single ? `A plan for ${sideName(plan.side)}.` : "Blue arrows are yours."}
          footer={<Button variant="primary" onClick={onNext}>{single ? nextLabel : item + 1 < plans.length ? "Next plan" : nextLabel}</Button>}
        >
          {single ? <motion.p {...rise} className="text-body">{plan.text}</motion.p> : (
            <>
              <Segmented
                label="Side" className="w-full" options={[{ value: "w", label: "White" }, { value: "b", label: "Black" }]} value={plan.side}
                onChange={(v: Color) => onItem(Math.max(0, plans.findIndex((p) => p.side === v)))}
              />
              <div className="-mx-3 mt-4">
                {plans.map((p, i) => p.side === plan.side && (
                  <button key={p.title} type="button" aria-expanded={i === item} onClick={() => onItem(i)} className={cn("block w-full rounded-[12px] px-3 py-2.5 text-left transition-colors duration-150", i !== item && "text-ink-2 hover:bg-hover hover:text-ink")}>
                    <span className="block font-semibold">{p.title}</span>
                    {i === item && <motion.span {...rise} className="mt-1 block text-body text-ink-2">{p.text}</motion.span>}
                  </button>
                ))}
              </div>
            </>
          )}
        </Panel>
      }
    />
  );
}

/* -------------------------------------------------------------- real games */

/** Hides everything but the pawns, and lets the pieces fade in over them. */
const PAWNS_ONLY = "[&_[data-piece]:not([data-piece$=p])]:!opacity-0";
const FADE = "[&_[data-piece]]:!duration-[420ms]";

function RealGame({ s, game, back, onNext, nextLabel }: { s: Structure; game: StructureGame; back?: React.ReactNode; onNext: () => void; nextLabel: string }) {
  const line = useMemo(() => followSan(game.fen, game.continuation), [game]);
  const side = useMemo(() => structureHit(game.fen)?.side ?? "w", [game]);
  const [bare, setBare] = useState(true);
  const [fading, setFading] = useState(true);
  const [step, setStep] = useState(0);
  const end = line.sans.length;
  useEffect(() => {
    const a = setTimeout(() => setBare(false), 1100);
    const b = setTimeout(() => setFading(false), 1700);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  const go = (n: number) => {
    const to = Math.max(0, Math.min(end, n));
    if (to === step) return;
    setBare(false);
    setFading(false);
    setStep(to);
    if (to === step + 1) { const san = line.sans[step]; playSound(/[+#]/.test(san) ? "check" : san.includes("x") ? "capture" : "move"); }
  };
  const toggle = () => { setFading(true); setBare((b) => !b); };
  const forward = step < end ? () => go(step + 1) : onNext;
  useKeys({ Enter: forward, ArrowRight: () => go(step + 1), ArrowLeft: () => go(step - 1), Home: () => go(0), End: () => go(end), h: toggle });
  return (
    <Stage
      board={<div className={cn("size-full", fading && FADE, bare && PAWNS_ONLY)}><Board fen={line.fens[step]} orientation={side} lastMove={line.ucis[step - 1] ?? null} label={`${playerName(game.white)} against ${playerName(game.black)}`} /></div>}
      under={
        <Button variant="quiet" size="sm" onClick={toggle} title="Show or hide the pieces (H)">{bare ? "Show the pieces" : "Pawns only"}</Button>
      }
      panel={
        <Panel
          above={back} title={`${playerName(game.white)} against ${playerName(game.black)}`} help={`${eventLine(game)}. ${outcomeLine(game.result)}`}
          footer={<>
            <Button variant="primary" onClick={forward}>{step < end ? "Next move" : nextLabel}</Button>
            {step < end && <Button variant="quiet" onClick={onNext}>{nextLabel}</Button>}
          </>}
        >
          <motion.div {...rise}>
            <p className="mb-4 text-body text-ink-2">
              {side === "w" ? `The same pawns as the ${s.name} picture. Watch where the pieces go.` : `Here Black has White's part of the ${s.name} picture, so the board is turned round.`}
            </p>
            <MoveList startFen={game.fen} sans={line.sans} current={step} onSelect={go} />
          </motion.div>
        </Panel>
      }
    />
  );
}

/* ---------------------------------------------------------------- play out */

function PlayIt({ s, back }: { s: Structure; back?: React.ReactNode }) {
  const [side, setSide] = useState<Color>("w");
  const [n, setN] = useState(0);
  const fit = s.playouts.filter((p) => p.side === side);
  const all = fit.length ? fit : s.playouts;
  const p = all[n % all.length];
  return (
    <Stage
      board={<Board fen={p.fen} orientation={p.side} />}
      panel={
        <Panel
          above={back} title="Now play it" help="The same pawns, with Stockfish on the other side. The position is level."
          footer={<>
            <ButtonLink variant="primary" href={`/play/?fen=${encodeURIComponent(p.fen)}&side=${p.side}&structure=${s.id}`}>Play it out</ButtonLink>
            {all.length > 1 && <Button onClick={() => setN(n + 1)}>Another position</Button>}
          </>}
        >
          <Segmented label="Your side" className="w-full" options={[{ value: "w", label: "White" }, { value: "b", label: "Black" }]} value={side} onChange={(v: Color) => { setSide(v); setN(0); }} />
        </Panel>
      }
    />
  );
}
