"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { explainExercise, motifFen, motifScene, MOTIF_VIEW } from "@/core/motifs/detect";
import { lensFor } from "@/core/review";
import type { Attempt, LensId, Scene } from "@/core/types";
import { getLens } from "@/core/vision";
import { from, playUci, sanOf, sideName, to, turnOf } from "@/features/see/lib/moves";
import { BoardPad, KeyTip, Rise, RiseText, StageLoading, StageMessage, useProgress, type Recap } from "@/features/see/lib/parts";
import { useKeys } from "@/features/see/lib/use-keys";
import { useLens } from "@/features/see/lib/use-lens";
import { useLoad } from "@/features/see/lib/use-load";
import { cap, list, plural, word } from "@/features/see/lib/words";
import { recordAttempt } from "@/platform/db";
import { playSound } from "@/platform/sound";
import { Board } from "@/ui/board";
import { Button, LENS_ITEMS, LensDock, Panel, Pips, Stage } from "@/ui/kit";
import type { RunnerProps } from "../runners";
import { noun } from "./lib/motif-words";
import { buildMixed, type MixedItem } from "./lib/pick";
import { useSolve, type Outcome, type Puzzle } from "./lib/use-solve";

type Props = RunnerProps<"mixed"> & { recap?: Recap };

export function MixedRunner(props: Props) {
  const { skills, count } = props.step;
  const { data, error, retry } = useLoad(() => buildMixed(skills, count), `${skills.join()}|${count}`);
  if (error || data?.length === 0) return <StageMessage title="Nothing to mix yet" help={error ?? "There are no positions left for these tactics."} action="Try again" onAction={retry} />;
  if (!data) return <StageLoading />;
  return <Mixed {...props} items={data} />;
}

interface Now { index: number; none: boolean; helped: boolean; outcome: Outcome | null; settled: boolean }
interface Result { item: MixedItem; correct: boolean }
const fresh = (index: number): Now => ({ index, none: false, helped: false, outcome: null, settled: false });

/** Only a position with an idea has a line. In the others the solver plays one move, and it is judged below. */
const puzzleOf = (it: MixedItem): Puzzle => ({ id: it.id, fen: it.fen, line: it.kind === "motif" ? it.ex.line : [] });

function Mixed({ onProgress, onDone, doneLabel = "Done", recap, items }: Props & { items: MixedItem[] }) {
  const [now, setNow] = useState<Now>(() => fresh(0));
  const [results, setResults] = useState<Result[]>([]);
  const [ended, setEnded] = useState(false);
  const item = items[now.index];
  const hollow = useMemo(() => items.some((i) => i.kind !== "motif"), [items]);
  const saved = useRef(new Set<string>());

  const settle = (outcome: Outcome) => {
    if (saved.current.has(item.id)) return;
    saved.current.add(item.id);
    const attempt: Omit<Attempt, "id"> = {
      at: Date.now(), skill: item.skill, itemId: item.id,
      // Transfer and "found without being told" are about finding the idea, so positions without one are kept as judgements.
      mode: item.kind === "motif" ? "mixed" : "judge",
      correct: outcome.correct, score: outcome.score, ms: outcome.ms, assisted: now.helped,
    };
    void recordAttempt(attempt);
    setResults((r) => [...r, { item, correct: outcome.correct }]);
    setNow((n) => ({ ...n, outcome }));
    look.clear();
    playSound(outcome.correct ? "right" : "wrong");
    void show(outcome);
  };
  const solve = useSolve((_, o) => settle(o));
  const { open, begin } = solve;
  const look = useLens(solve.fen, turnOf(item.fen));

  const show = async (o: Outcome) => {
    const s = begin();
    const done = () => setNow((n) => ({ ...n, settled: true }));
    if (item.kind === "motif") {
      const { ex } = item;
      if (!o.correct) {
        if (!(await s.wait(950))) return;
        s.show(ex.line.slice(0, o.ply).reduce((f, u) => playUci(f, u)?.fen ?? f, ex.fen));
        if (!(await s.wait(450)) || !(await s.play(ex.line.slice(o.ply), 640))) return;
      }
      if (!(await s.wait(o.correct ? 700 : 900))) return;
      s.show(motifFen(ex), MOTIF_VIEW[ex.motif] === "after" ? ex.line[ex.keyPly] : null);
      done();
    } else if (item.kind === "foil") {
      // The tempting move and what is wrong with it, then back to the position.
      if (!(await s.wait(1000))) return;
      s.show(item.fen);
      if (!(await s.wait(500)) || !(await s.play([item.foil.tempting, ...item.foil.refutation], 760))) return;
      done();
    } else {
      if (!(await s.wait(1000))) return;
      s.show(item.fen);
      done();
    }
  };

  useEffect(() => { void open(puzzleOf(items[now.index])); }, [open, items, now.index]);

  const move = (uci: string) => {
    if (item.kind === "motif") { void solve.move(solve.fen, uci); return; }
    const p = playUci(solve.fen, uci);
    if (!p) return;
    const s = begin();
    s.show(p.fen, p.uci);
    playSound(p.sound);
    const sound = item.kind === "quiet" ? item.quiet.good.some((g) => g.uci === p.uci) : p.uci === item.foil.better || (now.none && p.uci !== item.foil.tempting);
    solve.finish({ correct: sound, slip: p.uci, ply: 0, score: sound ? 1 : now.none ? 0.5 : 0 });
  };
  const none = () => { if (solve.phase === "solve" && !now.outcome) { solve.decide(); setNow({ ...now, none: !now.none }); } };
  const help = () => { if (solve.phase === "solve" && !now.helped) setNow({ ...now, helped: true }); };

  const over = !!now.outcome;
  const last = now.index >= items.length - 1;
  useProgress(ended ? 1 : (now.index + (over ? 1 : 0)) / items.length, onProgress);
  const summary = useMemo(() => summarise(results), [results]);
  const next = () => {
    look.clear();
    begin();
    if (!last) { setNow(fresh(now.index + 1)); return; }
    setEnded(true);
    onDone(summary);
  };

  useKeys({ Enter: ended ? recap?.again : over && next, h: !over && help, n: !over && none });

  const say = over ? reveal(item, now.outcome!, now.none) : null;
  if (ended && recap) return <MixedRecap results={results} summary={summary} recap={recap} />;

  const side = turnOf(item.fen);
  const slip = now.outcome && !now.outcome.correct && now.outcome.slip && solve.last === now.outcome.slip && !now.settled ? to(now.outcome.slip) : null;
  const scene: Scene | undefined = look.lens ? look.scene : now.settled ? sceneOf(item) : undefined;

  return (
    <Stage
      board={
        <BoardPad swap={item.id}>
          <Board
            fen={solve.fen} orientation={side} lastMove={solve.last} scene={scene} taps={slip ? { [slip]: "wrong" } : undefined}
            movable={solve.phase === "solve" ? side : false} onMove={move}
          />
        </BoardPad>
      }
      under={(over || now.helped) && <Rise><LensDock items={LENS_ITEMS} value={look.lens} onChange={look.setLens} note={look.note} /></Rise>}
      panel={
        <Panel
          above={<Pips total={items.length} current={now.index} results={results.map((r) => r.correct)} />}
          title={<RiseText key={`${item.id}${over}${now.none}`}>{say ? say.title : now.none ? "Then play a calm move" : `${sideName(side)} to move`}</RiseText>}
          help={over ? undefined : now.none ? "One of the best quiet moves counts." : hollow ? "There may be an idea here, or nothing at all." : "Nobody says what to look for this time."}
          footer={over
            ? <Button variant="primary" onClick={next}>{last ? (recap ? "Finish" : doneLabel) : "Next"}</Button>
            : <>
                <KeyTip label={now.none ? "There is something" : "No tactic in this position"} k="N"><Button onClick={none} disabled={solve.phase !== "solve"}>{now.none ? "Look for an idea again" : "Nothing here"}</Button></KeyTip>
                {!now.helped && <KeyTip label="Counts as solved with help" k="H"><Button variant="quiet" onClick={help} disabled={solve.phase !== "solve"}>Use a board view</Button></KeyTip>}
              </>}
        >
          {say ? (
            <Rise key={`said${item.id}`} delay={0.06} className="flex flex-col gap-3">
              <p className="text-body">{say.text}</p>
              {say.more && <p className="text-body text-ink-2">{say.more}</p>}
            </Rise>
          ) : now.helped && !look.lens && <Rise><p className="text-body text-ink-2">Pick a view below the board, or press 1 to 7.</p></Rise>}
        </Panel>
      }
    />
  );
}

const lensOf = (item: MixedItem): LensId | null => (item.kind === "motif" ? lensFor(item.ex.fen, item.ex.line) : null);

function reveal(item: MixedItem, o: Outcome, none: boolean): { title: string; text: string; more?: string } {
  if (item.kind === "motif") {
    const { ex } = item;
    const first = sanOf(ex.fen, ex.line[0]);
    const lens = getLens(lensOf(item)!).name.toLowerCase();
    const name = noun(ex.motif);
    return {
      title: o.correct ? `That was ${name}` : `There was ${name}`,
      text: `${o.correct ? "" : `${first} was the way in. `}${explainExercise(ex)}`,
      more: `The ${lens} view would have shown it. ${MOTIF_BY_ID[ex.motif].question}`,
    };
  }
  const played = o.slip ? sanOf(item.fen, o.slip) : "";
  if (item.kind === "foil") {
    const { foil } = item;
    const tempting = sanOf(foil.fen, foil.tempting), better = sanOf(foil.fen, foil.better);
    return {
      title: o.correct ? "Right, the idea fails here" : `${played} does not hold up`,
      text: `${tempting} looks like ${noun(foil.motif)}. ${foil.why}`,
      more: o.slip === foil.better ? `${better} was the sound move.` : `${better} is the sound move.`,
    };
  }
  const calm = item.quiet.good.slice(0, 3).map((g) => sanOf(item.fen, g.uci));
  return {
    title: o.correct ? "Right, nothing was here" : none ? "Nothing here, but not that move" : "There was nothing here",
    text: o.correct ? `${played} is a good quiet move.` : `${played} is not one of the best quiet moves.`,
    more: `${plural(calm.length, "The calm move is", "Calm moves are")} ${list(calm)}.`,
  };
}

function sceneOf(item: MixedItem): Scene {
  if (item.kind === "motif") return motifScene(item.ex);
  if (item.kind === "foil") return { marks: [], lines: [] };
  return { marks: [], lines: item.quiet.good.slice(0, 3).map((g, i) => ({ from: from(g.uci), to: to(g.uci), tone: "mine", kind: "arrow", weight: 0.8 - i * 0.3 })) };
}

function summarise(results: Result[]) {
  const correct = results.filter((r) => r.correct).length;
  const real = results.filter((r) => r.item.kind === "motif"), empty = results.filter((r) => r.item.kind !== "motif");
  const found = real.filter((r) => r.correct).length, left = empty.filter((r) => r.correct).length;
  const parts = [real.length && `You found ${found} of ${real.length} ideas without being told`, empty.length && `${real.length ? "" : "You "}left ${left} of ${empty.length} empty positions alone`].filter(Boolean);
  return { correct, total: results.length, headline: `${parts.join(", and ")}.` };
}

function MixedRecap({ results, summary, recap }: { results: Result[]; summary: ReturnType<typeof summarise>; recap: Recap }) {
  const missed = results.filter((r) => !r.correct);
  const at = (missed[0] ?? results[0]).item;
  const empty = missed.filter((r) => r.item.kind === "quiet").length;
  const names = [...new Set(missed.flatMap((r) => (r.item.kind === "motif" ? noun(r.item.ex.motif) : r.item.kind === "foil" ? `${noun(r.item.foil.motif)} that fails` : [])))];
  if (empty) names.push(empty === 1 ? "a position with nothing in it" : `${word(empty)} positions with nothing in them`);
  const text = at.kind === "motif" ? explainExercise(at.ex) : at.kind === "foil" ? at.foil.why : `Calm moves were enough: ${list(at.quiet.good.slice(0, 3).map((g) => sanOf(at.fen, g.uci)))}.`;
  return (
    <Stage
      board={<BoardPad><Board fen={at.kind === "motif" ? motifFen(at.ex) : at.fen} orientation={turnOf(at.fen)} scene={at.kind === "foil" ? { marks: [], lines: [{ from: from(at.foil.tempting), to: to(at.foil.tempting), tone: "mine", kind: "arrow" }] } : sceneOf(at)} /></BoardPad>}
      panel={
        <Panel
          title={<RiseText>{summary.correct} of {summary.total} right</RiseText>} help={summary.headline}
          footer={<><Button variant="primary" onClick={recap.again}>Go again</Button>{recap.exit}</>}
        >
          <Rise delay={0.08} className="border-t border-line pt-5">
            <h2 className="text-head">{missed.length ? "Worth a second look" : "One of them again"}</h2>
            <p className="mt-1.5 text-body text-ink-2">{text}</p>
            {missed.length > 0 && <p className="mt-3 text-body text-ink-2">{cap(`you missed ${list(names)}.`)}</p>}
          </Rise>
        </Panel>
      }
    />
  );
}
