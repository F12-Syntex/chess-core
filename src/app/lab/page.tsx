"use client";
import { useState } from "react";
import type { Color, LensId, Scene, Square } from "@/core/types";
import { Board } from "@/ui/board";
import { Button, Check, EvalBar, Kbd, LensDock, LensIcon, List, Pips, Row, Segmented, Slider, Stage, Switch, TransferCurve } from "@/ui/kit";

const FEN = "r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N2N2/PP2BPPP/R1BQ1RK1 w - - 0 9";
function fakeField(): number[] {
  return Array.from({ length: 64 }, (_, i) => { const x = i % 8, y = Math.floor(i / 8); return Math.max(-1, Math.min(1, (y - 3.5) / 4 + Math.sin(x * 1.3 + y) * 0.35)); });
}
const SCENES: Partial<Record<LensId, Scene>> = {
  control: { field: fakeField(), marks: [], lines: [] },
  loose: { marks: [{ square: "c4", tone: "mine", kind: "glow" }, { square: "c4", tone: "mine", kind: "ring", label: "1 v 1" }, { square: "b7", tone: "theirs", kind: "ring", weight: 0.5 }], lines: [] },
  tension: { marks: [], lines: [{ from: "c4", to: "d5", tone: "mine", kind: "arrow" }, { from: "d5", to: "c4", tone: "theirs", kind: "arrow", weight: 0.6 }, { from: "c6", to: "d4", tone: "theirs", kind: "arrow", weight: 0.4 }] },
  lines: { marks: [], lines: [{ from: "e2", to: "a6", tone: "mine", kind: "ray" }, { from: "d8", to: "d5", tone: "theirs", kind: "ray" }, { from: "d5", to: "d1", tone: "theirs", kind: "xray" }] },
  holes: { marks: [{ square: "e5", tone: "key", kind: "fill" }, { square: "b5", tone: "mine", kind: "fill", weight: 0.5 }], lines: [{ from: "f3", to: "e5", tone: "mine", kind: "arrow" }] },
  skeleton: { marks: [{ square: "d4", tone: "key", kind: "ring" }], lines: [], dim: ["a8", "c8", "d8", "f8", "g8", "e7", "c6", "f6", "c3", "f3", "e2", "a1", "c1", "d1", "f1", "g1"] as Square[] },
};
const ITEMS = (["control", "loose", "tension", "lines", "holes", "king", "skeleton"] as LensId[]).map((id, i) => ({ id, name: id[0].toUpperCase() + id.slice(1), hint: "who owns each square", key: String(i + 1), icon: <LensIcon id={id} /> }));

export default function Lab() {
  const [lens, setLens] = useState<string | null>("control");
  const [seg, setSeg] = useState<"a" | "b" | "c">("a");
  const [fen, setFen] = useState(FEN);
  const [last, setLast] = useState<string | null>(null);
  const [o, setO] = useState<Color>("w");
  return (
    <Stage
      side={<EvalBar win={58} orientation={o} />}
      board={<Board fen={fen} orientation={o} scene={lens ? SCENES[lens as LensId] : undefined} lastMove={last} movable="both" onMove={(u) => { setLast(u); import("chess.js").then(({ Chess }) => { const c = new Chess(fen); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); setFen(c.fen()); }); }} />}
      under={<LensDock items={ITEMS} value={lens} onChange={setLens} />}
      panel={
        <div className="flex flex-col gap-6">
          <div><h1 className="text-title">Which pieces are loose?</h1><p className="mt-1 text-ink-2">Tap every piece that nothing defends. Then look again.</p></div>
          <Pips total={8} results={[true, false, true, null]} current={3} />
          <TransferCurve values={[1, 0.8, 0.6, null, null]} current={2} width={240} height={64} labels />
          <Segmented label="Demo" options={[{ value: "a", label: "Compare" }, { value: "b", label: "Stretch" }, { value: "c", label: "Judge" }]} value={seg} onChange={setSeg} />
          <List><Row lead={<Check done />} title="Loose pieces" detail="8 positions" onClick={() => {}} /><Row lead={<Check done={false} active />} title="Fork, further away" detail="You solve these when told" onClick={() => {}} /></List>
          <div className="flex items-center gap-4"><Switch label="x" defaultChecked /><Slider label="Strength" defaultValue={[40]} /><Kbd>Space</Kbd></div>
          <div className="flex gap-2"><Button variant="primary">Check</Button><Button onClick={() => setO(o === "w" ? "b" : "w")}>Flip</Button><Button variant="quiet">Skip</Button></div>
        </div>
      }
    />
  );
}
