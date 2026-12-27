"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { explainExercise, motifFen, motifScene, MOTIF_VIEW } from "@/core/motifs/detect";
import { motifSkill } from "@/core/learn";
import { loadMotifPack } from "@/core/pack";
import { shuffle } from "@/core/sight/util";
import type { Exercise, Foil, MotifId, MotifPack, Rung, Scene, SkillKey, Uci } from "@/core/types";
import { from, playUci, sanOf, sideName, to, turnOf } from "@/features/see/lib/moves";
import { BoardPad, KeyTip, Rise, RiseText, StageLoading, StageMessage, useProgress, type Recap } from "@/features/see/lib/parts";
import { useKeys } from "@/features/see/lib/use-keys";
import { useLens } from "@/features/see/lib/use-lens";
import { useLoad } from "@/features/see/lib/use-load";
import { usePlayer } from "@/features/see/lib/use-player";
import { recordAttempt } from "@/platform/db";
import { playSound } from "@/platform/sound";
import { Board } from "@/ui/board";
import { Button, LENS_ITEMS, LensDock, Panel, Pips, Stage } from "@/ui/kit";
import { lowerName, noun } from "./lib/motif-words";
import { loadKnown, pickExercise } from "./lib/pick";

const COUNT = 8;

type Case = { id: string; fen: string; tempting: Uci; rung: Rung } & ({ works: true; ex: Exercise } | { works: false; foil: Foil });

async function build(motif: MotifId): Promise<{ cases: Case[]; pack: MotifPack }> {
  const [pack, known] = await Promise.all([loadMotifPack(motif), loadKnown()]);
  if (!pack.foils.length) return { cases: [], pack };
  const { rung } = motifSkill(motif, known.attempts);
  const unseen = shuffle(pack.foils.filter((f) => !known.seen.has(f.id)), Math.random);
  const seen = shuffle(pack.foils.filter((f) => known.seen.has(f.id)), Math.random);
  // Not always half and half, so the last answers cannot be worked out by counting.
  const wanted = COUNT / 2 + Math.floor(Math.random() * 3) - 1;
  const foils: Case[] = [...unseen, ...seen].slice(0, wanted).map((foil) => ({ id: foil.id, fen: foil.fen, tempting: foil.tempting, rung, works: false, foil }));
  const used = new Set<string>();
  const real: Case[] = [];
  // Only positions where the first move is the idea itself, since that is the move being judged.
  const direct = { ...pack, exercises: pack.exercises.filter((e) => e.keyPly === 0) };
  while (real.length < COUNT - foils.length) {
    const ex = pickExercise(direct, Math.floor(Math.random() * (rung + 1)) as Rung, known.seen, used, known.rating);
    if (!ex) break;
    used.add(ex.id);
    real.push({ id: ex.id, fen: ex.fen, tempting: ex.line[0], rung: ex.rung, works: true, ex });
  }
  return { cases: shuffle([...foils, ...real], Math.random), pack };
}

export function Judge({ motif, nav, onProgress, recap, onStretch }: { motif: MotifId; nav: React.ReactNode; onProgress?: (p: number) => void; recap: Recap; onStretch: () => void }) {
  const { data, error, retry } = useLoad(() => build(motif), motif);
  if (error) return <StageMessage above={nav} title="Nothing to judge yet" help={error} action="Try again" onAction={retry} />;
  if (!data) return <StageLoading />;
  if (!data.cases.length) return <NoCases example={data.pack.anchors[0]} {...{ motif, nav, onProgress, onStretch }} />;
  return <JudgeSet {...{ motif, nav, onProgress, recap }} cases={data.cases} />;
}

function NoCases({ motif, example, nav, onProgress, onStretch }: { motif: MotifId; example: Exercise; nav: React.ReactNode; onProgress?: (p: number) => void; onStretch: () => void }) {
  useProgress(1, onProgress);
  return (
    <StageMessage
      above={nav} title="No near misses here yet" help={`The pack has no positions where ${noun(motif)} looks right and fails.`} action="Go to Stretch" onAction={onStretch}
      board={<BoardPad><Board fen={motifFen(example)} orientation={turnOf(example.fen)} scene={motifScene(example)} /></BoardPad>}
    />
  );
}

function JudgeSet({ motif, nav, onProgress, recap, cases }: { motif: MotifId; nav: React.ReactNode; onProgress?: (p: number) => void; recap: Recap; cases: Case[] }) {
  const [index, setIndex] = useState(0);
  const [said, setSaid] = useState<boolean | null>(null);
  const [helped, setHelped] = useState(false);
  const [settled, setSettled] = useState(false);
  const [results, setResults] = useState<boolean[]>([]);
  const [ended, setEnded] = useState(false);
  const c = cases[index];
  const player = usePlayer(c.fen);
  const { begin } = player;
  const look = useLens(player.fen, turnOf(c.fen));
  const started = useRef(0);
  const over = said !== null;

  useEffect(() => { begin().show(cases[index].fen); started.current = performance.now(); }, [begin, cases, index]);
  useProgress(ended ? 1 : (index + (over ? 1 : 0)) / cases.length, onProgress);

  const answer = (yes: boolean) => {
    if (over || ended) return;
    const correct = yes === c.works;
    setSaid(yes);
    look.clear();
    setResults((r) => [...r, correct]);
    void recordAttempt({
      at: Date.now(), skill: `motif:${motif}:${c.rung}` as SkillKey, itemId: c.id, mode: "judge", correct, score: correct ? 1 : 0,
      ms: Math.round(performance.now() - started.current), assisted: helped,
    });
    playSound(correct ? "right" : "wrong");
    void show();
  };

  const show = useCallback(async () => {
    const s = begin();
    if (!(await s.wait(650))) return;
    if (c.works) {
      if (!(await s.play(c.ex.line, 680))) return;
      if (!(await s.wait(900))) return;
      s.show(motifFen(c.ex), MOTIF_VIEW[c.ex.motif] === "after" ? c.ex.line[c.ex.keyPly] : null);
    } else if (!(await s.play([c.tempting, ...c.foil.refutation], 760))) return;
    setSettled(true);
  }, [begin, c]);
  const again = () => { look.clear(); setSettled(false); begin().show(c.fen); void show(); };

  const last = index >= cases.length - 1;
  const next = () => {
    look.clear();
    if (last) { begin(); setEnded(true); return; }
    setSaid(null); setHelped(false); setSettled(false); setIndex(index + 1);
  };
  const help = () => { if (!over) setHelped(true); };

  useKeys({ Enter: ended ? recap.again : over && next, y: () => answer(true), n: () => answer(false), h: help });

  const summary = useMemo(() => {
    const right = results.filter(Boolean).length;
    const fooled = cases.filter((x, i) => !x.works && results[i] === false).length, doubted = cases.filter((x, i) => x.works && results[i] === false).length;
    const why = fooled && doubted ? "You missed some both ways." : fooled ? "Each slip was a yes to an idea that fails." : doubted ? "Each slip was a no to an idea that works." : "";
    return { right, why };
  }, [results, cases]);

  const san = sanOf(c.fen, c.tempting);
  const side = turnOf(c.fen);
  if (ended) {
    return (
      <Stage
        board={<BoardPad><Board fen={player.fen} orientation={side} lastMove={player.last} /></BoardPad>}
        panel={
          <Panel above={nav} title={<RiseText>{summary.right} of {cases.length} right</RiseText>} help={summary.why || `You told every ${lowerName(motif)} from its near miss.`}
            footer={<><Button variant="primary" onClick={recap.again}>Go again</Button>{recap.exit}</>}>
            <Rise delay={0.08} className="border-t border-line pt-5">
              <h2 className="text-head">When it fails</h2>
              <p className="mt-1.5 text-body text-ink-2">{MOTIF_BY_ID[motif].trap}</p>
            </Rise>
          </Panel>
        }
      />
    );
  }

  const idea: Scene = { marks: [], lines: [{ from: from(c.tempting), to: to(c.tempting), tone: "mine", kind: "arrow" }] };
  const scene = look.lens ? { ...look.scene!, lines: [...(look.scene?.lines ?? []), ...(over ? [] : idea.lines)] } : !over ? idea : settled && c.works ? motifScene(c.ex) : undefined;
  return (
    <Stage
      board={<BoardPad swap={c.id}><Board fen={player.fen} orientation={side} lastMove={player.last} scene={scene} /></BoardPad>}
      under={(over || helped) && <Rise><LensDock items={LENS_ITEMS} value={look.lens} onChange={look.setLens} note={look.note} /></Rise>}
      panel={
        <Panel
          above={<div className="flex w-full flex-col gap-4">{nav}<Pips total={cases.length} current={index} results={results} /></div>}
          title={<RiseText key={`${c.id}${over}`}>{!over ? "Does it work here?" : c.works ? `Yes, ${san} works` : `No, ${san} fails`}</RiseText>}
          help={over ? undefined : `${sideName(side)} wants to play ${san}. It looks like ${noun(motif)}.`}
          footer={over
            ? <><Button variant="primary" onClick={next}>{last ? "Finish" : "Next"}</Button><Button variant="quiet" onClick={again}>Play it again</Button></>
            : <>
                <KeyTip label="It works" k="Y"><Button className="min-w-[88px]" onClick={() => answer(true)}>Yes</Button></KeyTip>
                <KeyTip label="It fails" k="N"><Button className="min-w-[88px]" onClick={() => answer(false)}>No</Button></KeyTip>
                {!helped && <KeyTip label="Counts as answered with help" k="H"><Button variant="quiet" onClick={help}>Use a lens</Button></KeyTip>}
              </>}
        >
          {over && (
            <Rise key={`said${c.id}`} delay={0.06} className="flex flex-col gap-3">
              <p className="text-body">{c.works ? explainExercise(c.ex) : c.foil.why}</p>
              {!c.works && <p className="text-body text-ink-2">{sanOf(c.fen, c.foil.better)} is the sound move instead.</p>}
            </Rise>
          )}
        </Panel>
      }
    />
  );
}
