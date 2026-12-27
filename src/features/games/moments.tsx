"use client";
import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { unlockedRung } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { explainMoment, HABITS } from "@/core/review";
import type { Color, Moment, ReviewedMove, Scene, Uci } from "@/core/types";
import { getLens } from "@/core/vision";
import { getCard, listAttempts, recordAttempt } from "@/platform/db";
import { getEngine } from "@/platform/engine";
import { playSound } from "@/platform/sound";
import { Board } from "@/ui/board";
import { Button, LensIcon, Panel, Stage } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { useWindowTitle } from "@/ui/shell/title-store";
import { after, followLine, lineText, other, winFor } from "../play/chess";
import { useKeys } from "../play/use-keys";
import { Cousins } from "./cousins";
import type { Reviewed } from "./review-screen";
import { opponentOf } from "./words";

interface MomentsProps {
  game: Reviewed; index: number; results: (boolean | null)[]; above: React.ReactNode; graph: (current: number) => React.ReactNode; rating: number;
  onResult: (index: number, ok: boolean) => void; onNext: () => void;
}

/** Turning points, one at a time: the position first, then what was there, then the same idea elsewhere. */
export function Moments(props: MomentsProps) {
  const { game, index } = props;
  const [cousins, setCousins] = useState<number | null>(null);
  const moment = game.review.moments[index];
  if (cousins === index && moment.motif) {
    return <Cousins key={index} motif={moment.motif} structure={game.structure} rating={props.rating} last={index + 1 === game.review.moments.length} onDone={() => { setCousins(null); props.onNext(); }} />;
  }
  return <One key={index} {...props} moment={moment} onCousins={() => setCousins(index)} />;
}

type Phase = "ask" | "checking" | "told";

function One({ game, index, moment, above, graph, onResult, onNext, onCousins }: MomentsProps & { moment: Moment; onCousins: () => void }) {
  const { moves, moments } = game.review;
  const move = moves[moment.ply - 1];
  const missed = moment.kind === "missed";
  const fen = missed ? move.fenBefore : move.fenAfter;
  const line = missed ? move.bestLine : move.punish;
  const mover: Color = missed ? game.userColor : other(game.userColor);
  const before = missed ? moves[moment.ply - 2]?.uci ?? null : move.uci;
  const answer = useMemo(() => followLine(fen, line, 6), [fen, line]);
  const lens = getLens(moment.lens);
  const because = useMemo(() => explainMoment(move, moment.kind), [move, moment.kind]);
  const motif = moment.motif ? MOTIF_BY_ID[moment.motif] : null;

  useWindowTitle(`Against ${opponentOf(game)}`);
  const [phase, setPhase] = useState<Phase>("ask");
  const [tried, setTried] = useState<Uci | null>(null);
  const [verdict, setVerdict] = useState<"exact" | "also" | "no" | "shown">("no");
  const [hint, setHint] = useState(false);
  const [step, setStep] = useState(0);
  const [running, setRunning] = useState(false);
  const [view, setView] = useState<Color>(game.userColor);
  const begun = useRef(0);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => { begun.current = Date.now(); return () => stop.current?.abort(); }, []);

  const tell = (v: typeof verdict) => {
    const ok = v === "exact" || v === "also";
    setVerdict(v);
    setPhase("told");
    onResult(index, ok);
    playSound(ok ? "right" : v === "shown" ? "reveal" : "wrong");
    if (moment.motif) void remember(moment.motif, `${game.id}:${moment.ply}`, ok, Date.now() - begun.current, hint);
  };
  const attempt = (uci: Uci) => {
    if (phase !== "ask") return;
    const next = after(fen, uci);
    if (!next) return;
    setTried(uci);
    if (uci === line[0] || next.mate) { tell("exact"); return; }
    if (missed && uci === move.uci) { tell("no"); return; }
    playSound(next.check ? "check" : next.capture ? "capture" : "move");
    setPhase("checking");
    // Another move can be just as good, so ask before calling it wrong.
    const ctl = new AbortController();
    stop.current = ctl;
    getEngine().analyse(next.fen, { depth: 13, movetime: 1200, signal: ctl.signal }).then((a) => {
      if (!ctl.signal.aborted) tell(winFor(a.lines[0], mover, next.fen) >= worth(move, missed, mover) - 5 ? "also" : "no");
    }, () => { if (!ctl.signal.aborted) tell("no"); });
  };

  useEffect(() => {
    if (!running) return;
    if (step >= answer.sans.length) { setRunning(false); return; }
    const t = setTimeout(() => {
      const san = answer.sans[step];
      playSound(/[+#]/.test(san) ? "check" : san.includes("x") ? "capture" : "move");
      setStep(step + 1);
    }, step === 0 ? 250 : 850);
    return () => clearTimeout(t);
  }, [running, step, answer]);

  const told = phase === "told";
  const showHint = () => { if (phase === "ask" && !hint) { setHint(true); playSound("reveal"); } };
  const playLine = () => { setStep(0); setRunning(true); };
  const go = motif ? onCousins : onNext;
  const last = index + 1 === moments.length;
  const nextLabel = last ? "What to take from this" : "Next moment";
  useKeys({
    Enter: told && go, h: showHint, f: () => setView(other(view)),
    ArrowRight: told && (() => { setRunning(false); setStep(Math.min(answer.sans.length, step + 1)); }),
    ArrowLeft: told && (() => { setRunning(false); setStep(Math.max(0, step - 1)); }),
  });

  const scene = useMemo((): Scene | undefined => {
    if (told) return step > 0 ? undefined : because.scene;
    return hint ? lens.compute(fen, game.userColor) : undefined;
  }, [told, step, hint, lens, fen, because, game.userColor]);

  const shown = phase === "checking" && tried ? after(fen, tried)?.fen ?? fen : told ? answer.fens[step] : fen;
  const lastMove = phase === "checking" ? tried : told && step > 0 ? answer.ucis[step - 1] : before;
  const best = answer.sans[0] ?? "";
  const n = move.fenBefore.split(" ")[5];

  const title = !told ? (missed ? "What did you miss?" : "What did they get?")
    : verdict === "exact" ? `${best} is the move` : verdict === "also" ? "That works too" : `The move was ${best}`;
  const help = !told
    ? phase === "checking" ? "Checking your move." : missed ? `Move ${n}. You played ${move.san}. Find something better.` : `Move ${n}. You played ${move.san}. Find their best reply.`
    : because.prize ? (missed ? `You could have won ${because.prize}.` : `After ${move.san}, they can win ${because.prize}.`) : moment.text;
  return (
    <Stage
      board={<Board fen={shown} orientation={view} scene={scene} lastMove={lastMove} movable={phase === "ask" ? mover : false} onMove={(uci) => attempt(uci)} />}
      under={graph(missed ? moment.ply - 1 : moment.ply)}
      panel={
        <Panel
          above={above} title={title} help={help}
          footer={told ? (
            <>
              <Button variant="primary" onClick={go}>{motif ? "Try three like it" : nextLabel}</Button>
              {motif && <Button onClick={onNext}>{nextLabel}</Button>}
            </>
          ) : (
            <><Button onClick={showHint} disabled={hint || phase !== "ask"} title="Hint (H)">Hint</Button><Button variant="quiet" onClick={() => tell("shown")} disabled={phase !== "ask"}>Show me</Button></>
          )}
        >
          {(told || hint) && (
            <motion.div key={told ? "told" : "hint"} {...rise} className="flex flex-col gap-5">
              {!told && (
                <div className="flex gap-3">
                  <span className="mt-px"><LensIcon id={lens.id} size={21} /></span>
                  <p><b className="font-semibold">{lens.name}</b><span className="block text-ink-2">{lens.question}</span></p>
                </div>
              )}
              {told && (
                <div>
                  <h2 className="text-head">Why</h2>
                  <p className="mt-0.5 text-ink-2">{because.why ?? (because.prize ? "It takes a few moves. Play the line to see how." : "Nothing is lost at once. The position simply gets worse for you.")}</p>
                  <Chances values={because.chances} missed={missed} />
                </div>
              )}
              {told && <div><h2 className="text-head">Next time</h2><p className="mt-0.5 text-ink-2">{HABITS[because.habit]}</p></div>}
              {told && motif && <div><h2 className="text-head">{motif.name}</h2><p className="mt-0.5 text-ink-2">{motif.idea}</p></div>}
              {told && answer.sans.length > 1 && (
                <div>
                  <p data-selectable className="tnum text-ink-2">{lineText(fen, answer.sans)}</p>
                  <Button size="sm" variant="quiet" className="-ml-3 mt-1" onClick={playLine} disabled={running}>Play the line</Button>
                </div>
              )}
            </motion.div>
          )}
        </Panel>
      }
    />
  );
}

/** Winning chances before and after, as two bars on one scale. */
function Chances({ values: [before, after], missed }: { values: [number, number]; missed: boolean }) {
  return (
    <dl className="tnum mt-3 grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1.5 text-small">
      {([[missed ? "With the best move" : "Before your move", before], ["After your move", after]] as const).map(([label, v]) => (
        <div key={label} className="contents">
          <dt className="text-ink-2">{label}</dt>
          <dd aria-hidden className="h-[7px] overflow-hidden rounded-full bg-hover"><motion.span className="block h-full rounded-full bg-ink" initial={{ width: 0 }} animate={{ width: `${v}%` }} transition={{ duration: 0.5 }} /></dd>
          <dd className="text-right font-semibold">{v}%</dd>
        </div>
      ))}
      <p className="col-span-3 text-tiny text-ink-3">Your winning chances</p>
    </dl>
  );
}

/** What the position was worth to the side that has the chance. */
function worth(m: ReviewedMove, missed: boolean, mover: Color): number {
  const white = missed ? m.winBefore : m.winAfter;
  return mover === "w" ? white : 100 - white;
}

/** One answer per turning point. Coming back to it later is memory, not skill. */
async function remember(motif: NonNullable<Moment["motif"]>, itemId: string, correct: boolean, ms: number, assisted: boolean) {
  try {
    const cards = await Promise.all(([0, 1, 2, 3, 4] as const).map((r) => getCard(`motif:${motif}:${r}`)));
    if (cards.some((c) => c?.seen.includes(itemId))) return;
    const rung = unlockedRung(motif, await listAttempts());
    await recordAttempt({ at: Date.now(), skill: `motif:${motif}:${rung}`, itemId, mode: "game", correct, score: correct ? 1 : 0, ms, assisted });
  } catch { /* Practice goes on without the record. */ }
}
