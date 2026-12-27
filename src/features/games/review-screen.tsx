"use client";
import { TrashSimple } from "@phosphor-icons/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { GameRecord } from "@/core/types";
import { useGame, useSettings } from "@/platform/hooks";
import { Board } from "@/ui/board";
import { Button, ButtonLink, Empty, IconButton, Page, PageHeader, Panel, Segmented, Stage, WinGraph } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { useKeys } from "../play/use-keys";
import { BackLink } from "../structures/study-screen";
import { Browse } from "./browse";
import { DeleteDialog } from "./games-screen";
import { Moments } from "./moments";
import { Lesson } from "./lesson";
import { useReview } from "./use-review";
import { opponentOf } from "./words";

export type Reviewed = GameRecord & { review: NonNullable<GameRecord["review"]> };

export function ReviewScreen() {
  const params = useSearchParams();
  const id = params.get("id");
  const ply = Number(params.get("ply"));
  const game = useGame(id);
  const { settings, ready } = useSettings();
  if (game === undefined) return null;
  if (game === null) {
    return (
      <Page>
        <PageHeader title="Review" />
        <Empty title="This game is not here any more" action={<ButtonLink variant="primary" href="/games/">All games</ButtonLink>} />
      </Page>
    );
  }
  if (game.review) return <Ready key={game.id} game={game as Reviewed} startPly={params.has("ply") && Number.isInteger(ply) ? ply : null} rating={settings.rating} />;
  return <Reading key={game.id} game={game} depth={settings.engineDepth} ready={ready} />;
}

/* --------------------------------------------------------------- analysing */

function Reading({ game, depth, ready }: { game: GameRecord; depth: number; ready: boolean }) {
  const router = useRouter();
  const job = useReview(game, depth, ready);
  const done = job.wins.length;
  useWindowTitle(`Against ${opponentOf(game)}`, job.error ? null : done / job.total);
  useKeys({ Escape: () => router.push("/games/"), Enter: job.error === "engine" && job.retry });
  const at = Math.max(0, done - 1);
  const move = job.moves?.[at - 1];
  // The part still to come is a flat line, so the graph grows from left to right.
  const values = Array.from({ length: job.total }, (_, i) => job.wins[i] ?? job.wins.at(-1) ?? 50);
  const back = <BackLink href="/games/">Games</BackLink>;
  if (job.error === "unreadable") {
    return (
      <Stage
        board={<Board fen={game.startFen ?? "8/8/8/8/8/8/8/8"} orientation={game.userColor} />}
        panel={<Panel above={back} title="This game cannot be read" help="Its moves do not fit together. Import it again from the source." footer={<ButtonLink variant="primary" href="/games/">All games</ButtonLink>} />}
      />
    );
  }
  return (
    <Stage
      board={<Board fen={move?.fenAfter ?? job.moves![0].fenBefore} orientation={game.userColor} lastMove={move?.uci ?? null} />}
      under={<div style={{ width: "var(--board)" }}><WinGraph values={values} current={at} height={44} /></div>}
      panel={
        <Panel
          above={back} title={job.error ? "The engine stopped" : "Reading your game"}
          help={job.error ? "What it has read so far is kept." : <span className="tnum" aria-live="off">{`Position ${Math.min(done + 1, job.total)} of ${job.total}.`}</span>}
          footer={job.error ? <Button variant="primary" onClick={job.retry}>Go on</Button> : <Button onClick={() => router.push("/games/")}>Stop</Button>}
        >
          {!job.error && <p className="max-w-[36ch] text-body text-ink-2">Stockfish looks at every position. Then you get the few moments that decided the game, one at a time.</p>}
        </Panel>
      }
    />
  );
}

/* ------------------------------------------------------------------ ready */

type View = "moments" | "moves" | "lesson";

function Ready({ game, startPly, rating }: { game: Reviewed; startPly: number | null; rating: number }) {
  const router = useRouter();
  const { moves, moments } = game.review;
  const linked = moments.findIndex((m) => m.ply === startPly);
  const [view, setView] = useState<View>(!moments.length || (startPly !== null && linked < 0) ? "moves" : "moments");
  const [index, setIndex] = useState(Math.max(0, linked));
  const [ply, setPly] = useState(Math.max(0, Math.min(moves.length, startPly ?? 0)));
  const [results, setResults] = useState<(boolean | null)[]>([]);
  const [removing, setRemoving] = useState(false);

  const values = useMemo(() => {
    const pov = (w: number) => (game.userColor === "w" ? w : 100 - w);
    return [pov(moves[0]?.winBefore ?? 50), ...moves.map((m) => pov(m.winAfter))];
  }, [moves, game.userColor]);

  const names = useMemo(() => ["Start", ...moves.map((m) => `${m.fenBefore.split(" ")[5]}${m.color === "w" ? "." : "..."} ${m.san}`)], [moves]);
  const pick = (p: number) => {
    const i = moments.findIndex((m) => m.ply === p);
    if (i >= 0 && view !== "moves") { setIndex(i); setView("moments"); }
    else { setPly(p); setView("moves"); }
  };
  const graph = (current: number, onSelect = pick) => (
    <div style={{ width: "var(--board)" }}>
      <WinGraph values={values} current={current} onSelect={onSelect} height={44} names={names} moments={moments.map((m) => ({ ply: m.ply, label: `Move ${moves[m.ply - 1].fenBefore.split(" ")[5]}` }))} />
    </div>
  );
  const above = (
    <>
      <BackLink href="/games/">Games</BackLink>
      <span className="flex items-center gap-1.5">
        {moments.length > 0 && <Segmented size="sm" label="View" options={[{ value: "moments", label: "Moments" }, { value: "moves", label: "Moves" }]} value={view === "moves" ? "moves" : "moments"} onChange={(v) => setView(v)} />}
        <IconButton label="Delete this game" size={30} onClick={() => setRemoving(true)}><TrashSimple size={16} /></IconButton>
      </span>
    </>
  );
  return (
    <>
      {view === "moments" ? (
        <Moments
          game={game} index={index} results={results} above={above} graph={graph} rating={rating}
          onResult={(i, ok) => setResults((r) => { const c = Array.from({ length: moments.length }, (_, k) => r[k] ?? null); c[i] = ok; return c; })}
          onNext={() => { if (index + 1 < moments.length) setIndex(index + 1); else setView("lesson"); }}
        />
      ) : view === "lesson" ? (
        <Lesson game={game} results={results} above={above} graph={graph} onMoment={(i) => { setIndex(i); setView("moments"); }} onMoves={() => { setPly(moments.at(-1)!.ply); setView("moves"); }} />
      ) : (
        <Browse game={game} ply={ply} onPly={setPly} above={above} graph={graph} />
      )}
      <DeleteDialog game={removing ? game : null} onClose={() => setRemoving(false)} onDeleted={() => router.push("/games/")} />
    </>
  );
}
