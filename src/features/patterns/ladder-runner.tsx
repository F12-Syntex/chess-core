"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motifSkill } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { explainExercise, motifFen, motifScene, MOTIF_VIEW } from "@/core/motifs/detect";
import { loadMotifPack } from "@/core/pack";
import { lensFor } from "@/core/review";
import type { Attempt, Exercise, LensId, MotifPack, Rung, Scene, SkillKey, Square } from "@/core/types";
import { getLens } from "@/core/vision";
import { recordAttempt } from "@/platform/db";
import { playSound } from "@/platform/sound";
import { Board } from "@/ui/board";
import { Button, LENS_ITEMS, LensDock, Panel, Pips, Stage, TransferCurve } from "@/ui/kit";
import { BoardPad, KeyTip, Rise, RiseText, StageLoading, StageMessage, useProgress, type Recap } from "@/features/see/lib/parts";
import { playUci, sanOf, sideName, to, turnOf } from "@/features/see/lib/moves";
import { useKeys } from "@/features/see/lib/use-keys";
import { useLens } from "@/features/see/lib/use-lens";
import { useLoad } from "@/features/see/lib/use-load";

import type { RunnerProps } from "../runners";
import { motifName, standing, task } from "./lib/motif-words";
import { Distance, WhatChanged } from "./lib/parts";
import { advise, loadKnown, pickExercise, type Known } from "./lib/pick";
import { useSolve, type Outcome, type Puzzle } from "./lib/use-solve";

type Props = RunnerProps<"ladder"> & { recap?: Recap; /** Sits above the pips, for a page that has its own way around. */ nav?: React.ReactNode };

export function LadderRunner(props: Props) {
  const { step, nav } = props;
  const { data, error, retry } = useLoad(() => Promise.all([loadMotifPack(step.motif), loadKnown()]), step.motif);
  if (error) return <StageMessage above={nav} title="Nothing to solve yet" help={error} action="Try again" onAction={retry} />;
  if (!data) return <StageLoading />;
  return <Ladder {...props} pack={data[0]} known={data[1]} />;
}

interface Now { ex: Exercise; hints: number; lens: LensId; outcome: Outcome | null; advice: ReturnType<typeof advise> | null; settled: boolean }

function Ladder({ step, onProgress, onDone, doneLabel = "Done", recap, nav, pack, known }: Props & { pack: MotifPack; known: Known }) {
  const { motif } = step;
  const info = MOTIF_BY_ID[motif];
  const [now, setNow] = useState<Now | null>(null);
  const [results, setResults] = useState<{ correct: boolean; rung: Rung }[]>([]);
  const [total, setTotal] = useState(step.count);
  const [ended, setEnded] = useState(false);
  const used = useRef(new Set<string>());
  const run = useRef<Attempt[]>([]);
  /** Where in `run` the current step began. */
  const since = useRef(0);
  const current = useRef<Now | null>(null);
  current.current = now;

  const onEnd = (p: Puzzle, outcome: Outcome) => {
    const n = current.current;
    if (!n || n.ex.id !== p.id || n.outcome) return;
    const attempt: Attempt = {
      at: Date.now(), skill: `motif:${motif}:${n.ex.rung}` as SkillKey, itemId: n.ex.id, mode: "ladder",
      correct: outcome.correct, score: outcome.score, ms: outcome.ms, assisted: n.hints > 0,
    };
    void recordAttempt(attempt);
    const before = [...known.attempts, ...run.current.slice(0, since.current)];
    run.current.push(attempt);
    const advice = advise(motif, n.ex.rung, before, run.current.slice(since.current));
    if (advice.change !== "stay") since.current = run.current.length;
    setResults((r) => [...r, { correct: outcome.correct, rung: n.ex.rung }]);
    setNow({ ...n, outcome, advice });
    look.clear();
    playSound(outcome.correct ? "right" : "wrong");
    void show(n.ex, outcome);
  };
  const solve = useSolve(onEnd);
  const { open, begin } = solve;
  const look = useLens(solve.fen, now ? turnOf(now.ex.fen) : "w");

  /** After a slip the answer plays out first. Then the board goes to the moment the idea happens. */
  const show = async (ex: Exercise, o: Outcome) => {
    const s = begin();
    if (!o.correct) {
      if (!(await s.wait(o.slip ? 950 : 150))) return;
      const at = ex.line.slice(0, o.ply).reduce((f, u) => replayFen(f, u), ex.fen);
      s.show(at);
      if (!(await s.wait(450))) return;
      if (!(await s.play(ex.line.slice(o.ply), 640))) return;
    }
    if (!(await s.wait(o.correct ? 700 : 900))) return;
    s.show(motifFen(ex), MOTIF_VIEW[ex.motif] === "after" ? ex.line[ex.keyPly] : null);
    setNow((n) => (n?.ex.id === ex.id ? { ...n, settled: true } : n));
  };

  const start = useCallback((rung: Rung) => {
    const ex = pickExercise(pack, rung, known.seen, used.current, known.rating);
    if (!ex) { setNow(null); setEnded(true); return; }
    used.current.add(ex.id);
    setNow({ ex, hints: 0, lens: lensFor(ex.fen, ex.line), outcome: null, advice: null, settled: false });
    void open({ id: ex.id, fen: ex.fen, line: ex.line, setup: ex.setup });
  }, [pack, known, open]);

  useEffect(() => {
    used.current = new Set();
    start(step.rung);
  }, [start, step.rung]);

  const done = results.length;
  useProgress(ended ? 1 : done / Math.max(1, total), onProgress);

  const over = !!now?.outcome;
  const last = done >= total;
  const goOn = () => { if (now?.advice) { look.clear(); start(now.advice.rung); } };
  const summary = useMemo(() => {
    const correct = results.filter((r) => r.correct).length;
    const far = Math.max(0, ...results.filter((r) => r.correct).map((r) => r.rung)) as Rung;
    const lead = `You solved ${correct} of ${results.length} ${results.length === 1 ? "position" : "positions"}`;
    const reach = correct ? `The furthest one was step ${far + 1} of 5.` : "Compare the two examples once more, then come back.";
    return { correct, total: results.length, reach, headline: correct && far > 0 ? `${lead}, as far out as step ${far + 1} of 5.` : `${lead}${results.length ? `, all at step ${results[0].rung + 1} of 5` : ""}.` };
  }, [results]);
  const finish = () => { begin(); look.clear(); setEnded(true); onDone(summary); };
  const next = () => (last ? finish() : goOn());

  const hint = () => {
    if (!now || over || solve.phase !== "solve" || now.hints >= 3) return;
    const hints = now.hints + 1;
    setNow({ ...now, hints });
    if (hints === 2) look.setLens(now.lens);
  };

  useKeys({ Enter: ended ? recap?.again : over && next, h: hint });

  if (ended && recap) return <LadderRecap {...{ nav, recap, motif, summary }} attempts={[...known.attempts, ...run.current]} at={now?.ex ?? pack.anchors[0]} />;
  if (!now) return <StageLoading />;

  const { ex, outcome, advice, hints } = now;
  const side = turnOf(ex.fen);
  const slipAt = outcome?.slip && solve.last === outcome.slip ? to(outcome.slip) : null;
  const keySquare: Square | null = !over && hints >= 3 ? solve.nextFrom : null;
  let scene: Scene | undefined = look.lens ? look.scene : now.settled ? motifScene(ex) : undefined;
  if (keySquare) scene = { field: scene?.field, dim: scene?.dim, lines: scene?.lines ?? [], marks: [...(scene?.marks ?? []).filter((m) => m.square !== keySquare), { square: keySquare, tone: "key", kind: "fill" }] };
  const answer = outcome && sanOf(ex.line.slice(0, outcome.correct ? 0 : outcome.ply).reduce(replayFen, ex.fen), ex.line[outcome.correct ? 0 : outcome.ply] ?? ex.line[0]);

  return (
    <Stage
      board={
        <BoardPad swap={ex.id}>
          <Board
            fen={solve.fen} orientation={side} lastMove={solve.last} scene={scene}
            taps={slipAt ? { [slipAt]: "wrong" } : undefined}
            movable={solve.phase === "solve" ? side : false} onMove={(u) => void solve.move(solve.fen, u)}
          />
        </BoardPad>
      }
      under={(over || hints >= 2) && <Rise><LensDock items={LENS_ITEMS} value={look.lens} onChange={look.setLens} note={look.note} /></Rise>}
      panel={
        <Panel
          above={<div className="flex w-full flex-col gap-4">{nav}<Pips total={total} current={over ? done - 1 : done} results={results.map((r) => r.correct)} /></div>}
          title={<RiseText key={`${ex.id}${over}`}>{outcome ? (outcome.correct ? `${answer} was the move` : `The move was ${answer}`) : task(motif)}</RiseText>}
          help={outcome ? undefined : `${sideName(side)} to move.`}
          footer={over
            ? <>
                <Button variant="primary" onClick={next}>{last ? (recap ? "Finish" : doneLabel) : outcome!.correct ? "Next" : advice?.change === "back" ? "One step closer" : "Another like this"}</Button>
                {last && !outcome!.correct && <Button variant="quiet" onClick={() => { setTotal(total + 1); goOn(); }}>One more like this</Button>}
              </>
            : <>
                {hints < 3 && <KeyTip label={["What to look for", "Open a board view", "Show the piece"][hints]} k="H"><Button onClick={hint} disabled={solve.phase !== "solve"}>{hints ? "Another hint" : "Hint"}</Button></KeyTip>}
                <Button variant="quiet" className={hints < 3 ? undefined : "-ml-4"} onClick={solve.concede} disabled={solve.phase !== "solve"}>Show the answer</Button>
              </>}
        >
          {outcome ? (
            <Rise key={`said${ex.id}`} delay={0.06} className="flex flex-col gap-5 [@media(max-height:780px)]:gap-4">
              <p className="text-body">{explainExercise(ex)}</p>
              <WhatChanged ex={ex} anchor={pack.anchors[0]} />
              <div className="border-t border-line pt-4">
                <Distance rung={advice?.rung ?? ex.rung} />
                {advice?.change === "up" && <p className="mt-3 text-small text-ink-2">Four of the last five were right, so the next one is further out.</p>}
                {advice?.change === "back" && <p className="mt-3 text-small text-ink-2">The last few were too far out, so the next one is closer to the example.</p>}
              </div>
            </Rise>
          ) : (
            <div className="flex flex-col gap-5">
              <Distance rung={ex.rung} />
              {hints >= 1 && <Rise className="border-t border-line pt-4"><p className="text-body">{info.cue}</p></Rise>}
              {hints >= 2 && <Rise><p className="text-body text-ink-2">The {getLens(now.lens).name.toLowerCase()} view is open on the board. {getLens(now.lens).question}</p></Rise>}
              {hints >= 3 && solve.nextFrom && <Rise><p className="text-body text-ink-2">The piece that moves stands on {solve.nextFrom}.</p></Rise>}
            </div>
          )}
        </Panel>
      }
    />
  );
}

const replayFen = (f: string, u: string) => playUci(f, u)?.fen ?? f;

function LadderRecap({ nav, recap, motif, summary, attempts, at }: {
  nav?: React.ReactNode; recap: Recap; motif: Exercise["motif"]; summary: { correct: number; total: number; reach: string }; attempts: Attempt[]; at: Exercise;
}) {
  const skill = motifSkill(motif, attempts);
  return (
    <Stage
      board={<BoardPad><Board fen={motifFen(at)} orientation={turnOf(at.fen)} scene={motifScene(at)} /></BoardPad>}
      panel={
        <Panel
          above={nav}
          title={<RiseText>{summary.correct} of {summary.total} right</RiseText>} help={summary.reach}
          footer={<><Button variant="primary" onClick={recap.again}>Go again</Button>{recap.exit}</>}
        >
          <Rise delay={0.08} className="border-t border-line pt-5">
            <h2 className="text-head">{motifName(motif)} so far</h2>
            <p className="mb-5 mt-1.5 text-body text-ink-2">{standing(skill)} {skill.transfer === null ? "The line fills in as you try positions further away." : ""}</p>
            <TransferCurve values={skill.accuracy} current={skill.rung} width={300} height={84} labels />
          </Rise>
        </Panel>
      }
    />
  );
}
