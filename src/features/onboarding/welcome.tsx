"use client";
import { AnimatePresence, motion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import type { Scene, Settings, Square } from "@/core/types";
import { describeLens, getLens } from "@/core/vision";
import { useKeys } from "@/features/session/use-keys";
import { useSettings } from "@/platform/hooks";
import { playSound } from "@/platform/sound";
import { Board, pieceName, readPieces } from "@/ui/board";
import { Button, Panel, Pips, Stage } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { useWindowTitle } from "@/ui/shell/title-store";
import { Choices } from "./choices";
import { PLACEMENT_SIZE, usePlacement } from "./use-placement";

/** A real position with White to move. Two of Black's pieces have nobody behind them. */
const FEN = "2rq1rk1/pb2bpp1/4pn1p/2p1n3/4N3/2PBB2P/PPQ2PP1/R2R2K1 w - - 0 15";
const FIELD = getLens("control").compute(FEN, "w").field;
const LOOSE = getLens("loose").compute(FEN, "w").marks;

const LEVELS = [
  { value: 900, label: "Under 1000" },
  { value: 1100, label: "1000 to 1200" },
  { value: 1350, label: "1200 to 1500" },
  { value: 1600, label: "Over 1500" },
  { value: 1200, label: "I am not sure" },
];
const LENGTHS: { value: Settings["sessionMinutes"]; label: string; detail: string }[] = [
  { value: 10, label: "10 minutes", detail: "A few positions of each kind" },
  { value: 20, label: "20 minutes", detail: "Enough for one idea to settle" },
  { value: 30, label: "30 minutes", detail: "More positions and a longer finish" },
];

type Step = "look" | "level" | "placement" | "length";

/** What the learner's eye went to. */
function noticed(sq: Square): string {
  const p = readPieces(FEN).find((x) => x.square === sq);
  if (!p) return `You looked at ${sq}, an empty square.`;
  return `You went to the ${p.color === "w" ? "white" : "black"} ${pieceName(p.type)} on ${sq}.`;
}

export function Welcome({ onLeave }: { onLeave: () => void }) {
  const router = useRouter();
  const { save } = useSettings();
  const [step, setStep] = useState<Step>("look");
  const [tap, setTap] = useState<Square | null>(null);
  const [rings, setRings] = useState(false);
  const [level, setLevel] = useState(1200);
  const [minutes, setMinutes] = useState<Settings["sessionMinutes"]>(20);
  const { view, begin, answer, next } = usePlacement(level);
  const placed = step === "length" && view.state === "finished";
  const inPlacement = step === "placement" && view.fen !== "";

  useWindowTitle("Welcome", step === "placement" ? view.results.filter((r) => r !== null).length / PLACEMENT_SIZE : null);

  // Control opens first and the loose pieces a moment later, so that each can be read on its own.
  useEffect(() => {
    if (!tap) return;
    const t = setTimeout(() => { setRings(true); playSound("reveal"); }, 1500);
    return () => clearTimeout(t);
  }, [tap]);

  const look = (sq: Square) => { if (!tap) { setTap(sq); playSound("reveal"); } };
  const place = () => { setStep("placement"); void begin(); };
  const start = async (go: boolean) => {
    await save({ onboarded: true, sessionMinutes: minutes, rating: placed ? Math.round(view.rating / 10) * 10 : level });
    if (go) router.push("/session/");
    else onLeave();
  };
  // The last position is answered, so the set is over.
  useEffect(() => { if (step === "placement" && view.state === "finished") setStep("length"); }, [step, view.state]);

  const scene: Scene | undefined = useMemo(() => {
    if (step !== "look" && step !== "length") return undefined;
    return tap ? { field: FIELD, marks: rings ? LOOSE : [], lines: [] } : undefined;
  }, [step, tap, rings]);

  const primary = step === "look" ? tap && (() => setStep("level"))
    : step === "level" ? place
    : step === "length" ? () => void start(true)
    : view.state === "answered" && next;
  useKeys({
    enter: primary || undefined,
    escape: step === "level" ? () => setStep("look") : step === "length" && !placed ? () => setStep("level") : undefined,
  });

  return (
    <Stage
      board={inPlacement ? (
        <Board
          fen={view.fen} orientation={view.side} scene={view.scene} lastMove={view.lastMove}
          movable={view.state === "solving" ? view.side : false} onMove={(u) => answer(u)}
        />
      ) : (
        <Board fen={FEN} scene={scene} onTap={step === "look" && !tap ? look : undefined} taps={step === "look" && tap && !rings ? { [tap]: "picked" } : undefined} />
      )}
      panel={
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step === "look" ? `look${!!tap}` : step} {...rise} className="h-full">
            {step === "look" && !tap && <Panel title={<span className="text-display">What do you notice first?</span>} help="White is to move. Tap the piece or square your eye goes to." />}
            {step === "look" && tap && (
              <Panel
                title={<span className="text-display">This is what you will learn to see</span>}
                footer={<Button variant="primary" size="lg" className="w-full" onClick={() => setStep("level")}>Continue</Button>}
              >
                <div className="flex flex-col gap-4 text-ink-2">
                  <p>{noticed(tap)}</p>
                  <p>The colour shows who controls each part of the board. Blue is yours and orange is theirs.</p>
                  {rings && <motion.p {...rise}>The rings mark pieces that nobody defends. {describeLens("loose", FEN, "w")} Most tactics start there.</motion.p>}
                </div>
              </Panel>
            )}
            {step === "level" && (
              <Panel
                title={<span className="text-display">Where are you now?</span>}
                help="Pick your rating online or at your club. Then try eight positions, so the first session starts at the right place."
                footer={
                  <>
                    <Button variant="primary" size="lg" className="w-full" onClick={place}>Try eight positions</Button>
                    <Button variant="quiet" className="w-full" onClick={() => setStep("length")}>Skip and use this level</Button>
                  </>
                }
              >
                <Choices label="Your level" options={LEVELS} value={level} onChange={setLevel} />
              </Panel>
            )}
            {step === "placement" && <PlacementPanel view={view} onNext={next} onShow={() => answer(null)} onSkip={() => setStep("length")} onRetry={() => void begin()} />}
            {step === "length" && (
              <Panel
                title={<span className="text-display">How long is a session?</span>}
                help={placed
                  ? `You found ${view.results.filter(Boolean).length} of ${PLACEMENT_SIZE}, so your positions start near ${Math.round(view.rating / 10) * 10}.`
                  : "One session a day is the plan. You can change the length in Settings."}
                footer={
                  <>
                    <Button variant="primary" size="lg" className="w-full" onClick={() => void start(true)}>Start the first session</Button>
                    <Button variant="quiet" className="w-full" onClick={() => void start(false)}>Look around first</Button>
                  </>
                }
              >
                <Choices label="Session length" options={LENGTHS} value={minutes} onChange={setMinutes} />
              </Panel>
            )}
          </motion.div>
        </AnimatePresence>
      }
    />
  );
}

function PlacementPanel({ view, onNext, onShow, onSkip, onRetry }: {
  view: ReturnType<typeof usePlacement>["view"]; onNext: () => void; onShow: () => void; onSkip: () => void; onRetry: () => void;
}) {
  if (view.state === "loading") return null;
  if (view.state === "failed") {
    return (
      <Panel
        title="The positions could not be read" help="You can go on with the level you picked."
        footer={<><Button variant="primary" onClick={onSkip}>Go on</Button><Button variant="quiet" onClick={onRetry}>Try again</Button></>}
      />
    );
  }
  const answered = view.state === "answered";
  return (
    <Panel
      above={<Pips total={PLACEMENT_SIZE} results={view.results} current={view.index} />}
      title={answered ? view.title : `${view.side === "w" ? "White" : "Black"} to move`}
      help={answered ? undefined : "Find the strongest move and play it."}
      footer={answered
        ? <Button variant="primary" size="lg" className="w-full" onClick={onNext}>{view.index + 1 < PLACEMENT_SIZE ? "Next" : "Done"}</Button>
        : <><Button variant="quiet" onClick={onShow}>Show me</Button><Button variant="quiet" className="ml-auto" onClick={onSkip}>Skip the rest</Button></>}
    >
      {answered && <p className="text-ink-2">{view.text}</p>}
    </Panel>
  );
}
