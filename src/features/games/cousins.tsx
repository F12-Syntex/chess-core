"use client";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { pickUnseen } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { explainExercise, motifFen, motifScene } from "@/core/motifs/detect";
import { loadMotifPack } from "@/core/pack";
import type { Color, Exercise, MotifId, Rung, Scene, Square, StructureId, Uci } from "@/core/types";
import { getCard, recordAttempt } from "@/platform/db";
import { playSound } from "@/platform/sound";
import { Board } from "@/ui/board";
import { Button, Panel, Pips, Stage } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { useWindowTitle } from "@/ui/shell/title-store";
import { after, sideName, turnOf } from "../play/chess";
import { useKeys } from "../play/use-keys";

const COUNT = 3;

/** Three positions with the same idea that look nothing like the game and nothing like each other. */
async function choose(motif: MotifId, rating: number, structure?: StructureId): Promise<Exercise[]> {
  const [pack, ...cards] = await Promise.all([loadMotifPack(motif), ...([0, 1, 2, 3, 4] as Rung[]).map((r) => getCard(`motif:${motif}:${r}`).catch(() => undefined))]);
  const seen = cards.flatMap((c) => c?.seen ?? []);
  const out: Exercise[] = [];
  const far = pack.exercises.filter((x) => x.rung >= 1);
  for (const rungs of [[1, 2], [2, 3], [3, 4]]) {
    const left = far.filter((x) => !out.includes(x));
    const fits = [
      left.filter((x) => rungs.includes(x.rung) && x.structure !== structure && !out.some((o) => o.structure === x.structure && o.phase === x.phase)),
      left.filter((x) => rungs.includes(x.rung)),
      left,
    ];
    let next: Exercise | null = null;
    for (const f of fits) next ??= pickUnseen(f, seen, rating, Math.random);
    next ??= pickUnseen(left, [], rating, Math.random);
    if (next) out.push(next);
  }
  return out.slice(0, COUNT);
}

export function Cousins({ motif, structure, rating, last, onDone }: { motif: MotifId; structure?: StructureId; rating: number; last: boolean; onDone: () => void }) {
  const [items, setItems] = useState<Exercise[] | null | undefined>(undefined);
  const [at, setAt] = useState(0);
  const [results, setResults] = useState<(boolean | null)[]>([]);
  useWindowTitle(MOTIF_BY_ID[motif].name, items?.length ? at / items.length : null);
  useEffect(() => {
    let live = true;
    choose(motif, rating, structure).then((x) => { if (live) setItems(x); }, () => { if (live) setItems(null); });
    return () => { live = false; };
  }, [motif, rating, structure]);
  const broken = items === null || items?.length === 0;
  useKeys({ Enter: broken && onDone });
  if (items === undefined) return null;
  if (broken || !items) {
    return <Stage board={<Board fen="8/8/8/8/8/8/8/8" />} panel={<Panel title="No positions to show" help="The position pack could not be read. The rest of the review still works." footer={<Button variant="primary" onClick={onDone}>Go on</Button>} />} />;
  }
  return (
    <Solve
      key={items[at].id} ex={items[at]} pips={<Pips total={items.length} results={items.map((_, i) => results[i] ?? null)} current={at} />}
      nextLabel={at + 1 < items.length ? "Next" : last ? "See the whole game" : "Next moment"}
      onResult={(ok) => setResults((r) => { const c = [...r]; c[at] = ok; return c; })}
      onNext={() => { if (at + 1 < items.length) setAt(at + 1); else onDone(); }}
    />
  );
}

function Solve({ ex, pips, nextLabel, onResult, onNext }: { ex: Exercise; pips: React.ReactNode; nextLabel: string; onResult: (ok: boolean) => void; onNext: () => void }) {
  const side: Color = turnOf(ex.fen);
  const [pos, setPos] = useState<{ fen: string; last: Uci | null; k: number }>({ fen: ex.setup?.fenBefore ?? ex.fen, last: null, k: ex.setup ? -1 : 0 });
  const [told, setTold] = useState<boolean | null>(null);
  const [answer, setAnswer] = useState("");
  const [hint, setHint] = useState(false);
  const begun = useRef(0);
  const first = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    begun.current = Date.now();
    if (!ex.setup) return;
    timer.current = setTimeout(() => {
      const m = after(ex.setup!.fenBefore, ex.setup!.uci);
      playSound(m?.check ? "check" : m?.capture ? "capture" : "move");
      setPos({ fen: ex.fen, last: ex.setup!.uci, k: 0 });
      begun.current = Date.now();
    }, 550);
    return () => clearTimeout(timer.current);
  }, [ex]);

  const finish = (ok: boolean) => {
    setTold(ok);
    onResult(ok);
    playSound(ok ? "right" : "wrong");
    void recordAttempt({
      at: Date.now(), skill: `motif:${ex.motif}:${ex.rung}`, itemId: ex.id, mode: "ladder", correct: ok, score: ok ? 1 : 0,
      ms: first.current ?? Date.now() - begun.current, assisted: hint,
    }).catch(() => {});
  };
  const attempt = (uci: Uci) => {
    if (told !== null || pos.k < 0) return;
    const m = after(pos.fen, uci);
    if (!m) return;
    first.current ??= Date.now() - begun.current;
    const wanted = ex.line[pos.k];
    if (uci !== wanted && !m.mate) { setAnswer(after(pos.fen, wanted)?.san ?? ""); finish(false); return; }
    setPos({ fen: m.fen, last: uci, k: -1 });
    const reply = ex.line[pos.k + 1];
    if (m.mate || !reply) { finish(true); return; }
    playSound(m.check ? "check" : m.capture ? "capture" : "move");
    const k = pos.k + 2;
    timer.current = setTimeout(() => {
      const r = after(m.fen, reply);
      if (!r) return;
      playSound(r.check ? "check" : r.capture ? "capture" : "move");
      setPos({ fen: r.fen, last: reply, k });
      if (!ex.line[k]) finish(true);
    }, 500);
  };
  const showHint = () => { if (told === null && pos.k >= 0 && !hint) { setHint(true); playSound("reveal"); } };
  useKeys({ Enter: told !== null && onNext, h: showHint });

  const wanted = pos.k >= 0 ? ex.line[pos.k] : undefined;
  const scene: Scene | undefined = told !== null ? motifScene(ex)
    : hint && wanted ? { marks: [{ square: wanted.slice(0, 2) as Square, tone: "key", kind: "ring" }], lines: [] } : undefined;
  const motif = MOTIF_BY_ID[ex.motif];
  // "Instead of" compares with the first picture of the ladder, which is not on show here.
  const changed = ex.changed.filter((c) => !c.includes("instead of"));
  return (
    <Stage
      board={<Board fen={told !== null ? motifFen(ex) : pos.fen} orientation={side} scene={scene} lastMove={told !== null ? null : pos.last} movable={told === null && pos.k >= 0 ? side : false} onMove={(uci) => attempt(uci)} />}
      panel={
        <Panel
          above={pips} title={told === null ? `${sideName(side)} to move` : told ? "That is the one" : `The move was ${answer}`}
          help={told === null ? `${motif.name} again, and it looks different here.` : explainExercise(ex)}
          footer={told === null
            ? <Button onClick={showHint} disabled={hint} title="Hint (H)">Hint</Button>
            : <Button variant="primary" onClick={onNext}>{nextLabel}</Button>}
        >
          {told === null && hint && <motion.p {...rise} className="text-body text-ink-2">{motif.question}</motion.p>}
          {told !== null && changed.length > 0 && (
            <motion.p {...rise}><b className="font-semibold">What was different</b><span className="block text-ink-2">{changed.map(sentence).join(" ")}</span></motion.p>
          )}
        </Panel>
      }
    />
  );
}

const sentence = (s: string) => `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
