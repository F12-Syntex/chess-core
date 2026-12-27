"use client";
import { Chess } from "chess.js";
import { useMemo, useState } from "react";
import type { Color, LensId } from "@/core/types";
import { describeLens, getLens } from "@/core/vision";
import { Board } from "@/ui/board";
import { Button, Check, EvalBar, Kbd, LENS_ITEMS, LensDock, List, Panel, Pips, Row, Segmented, Slider, Stage, Switch, TransferCurve } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";

/** Every part of the design system on one board. Development only, not linked from the app. */
const FEN = "r2q1rk1/pp2bppp/2n1bn2/3p4/3N4/2N1B1P1/PP2PPBP/R2Q1RK1 w - - 6 12";

export default function Lab() {
  const [lens, setLens] = useState<string | null>("control");
  const [seg, setSeg] = useState<"a" | "b" | "c">("a");
  const [fen, setFen] = useState(FEN);
  const [last, setLast] = useState<string | null>(null);
  const [o, setO] = useState<Color>("w");
  useWindowTitle("Lab", 0.4);
  const scene = useMemo(() => (lens ? getLens(lens as LensId).compute(fen, o) : undefined), [lens, fen, o]);
  return (
    <Stage
      side={<EvalBar win={58} orientation={o} />}
      board={<Board fen={fen} orientation={o} scene={scene} lastMove={last} movable="both" onMove={(u) => { const c = new Chess(fen); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); setLast(u); setFen(c.fen()); }} />}
      under={<LensDock items={LENS_ITEMS} value={lens} onChange={setLens} note={lens ? describeLens(lens as LensId, fen, o) : undefined} />}
      panel={
        <Panel
          above={<Pips total={8} results={[true, false, true, null]} current={3} />}
          title="Which pieces are loose?" help="Tap every piece that nobody defends."
          footer={<><Button variant="primary">Check</Button><Button onClick={() => setO(o === "w" ? "b" : "w")}>Flip</Button><Button variant="quiet">Skip</Button></>}
        >
          <div className="flex flex-col gap-6">
            <TransferCurve values={[1, 0.8, 0.6, null, null]} current={2} width={240} height={64} labels />
            <Segmented label="Demo" options={[{ value: "a", label: "Compare" }, { value: "b", label: "Stretch" }, { value: "c", label: "Judge" }]} value={seg} onChange={setSeg} />
            <List><Row lead={<Check done />} title="Loose pieces" detail="8 positions" onClick={() => {}} /><Row lead={<Check done={false} active />} title="Fork, further away" detail="You solve these when told" onClick={() => {}} /></List>
            <div className="flex items-center gap-4"><Switch label="Demo switch" defaultChecked /><Slider label="Strength" defaultValue={[40]} /><Kbd>Space</Kbd></div>
          </div>
        </Panel>
      }
    />
  );
}
