"use client";
import { ArrowsDownUp } from "@phosphor-icons/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadSightPositions } from "@/core/pack";
import type { Color, LensId, Scene, SightGrade, Square, Uci } from "@/core/types";
import { attackersScene, whatChanged } from "@/core/vision";
import { cn, isTyping } from "@/lib/utils";
import { playSound } from "@/platform/sound";
import { Board, fromXY, readPieces, type TapState } from "@/ui/board";
import { Button, Dialog, IconButton, LENS_ITEMS, LensDock, Panel, Stage, Switch } from "@/ui/kit";
import { useWindowTitle } from "@/ui/shell/title-store";
import { GUESS_ASK, gradeGuess } from "./lib/guess";
import { flip, numbered, playUci, sideName, turnOf } from "./lib/moves";
import { BoardPad, KeyTip, RiseText, StageLoading } from "./lib/parts";
import { readPosition, type Opened } from "./lib/read-position";
import { useKeys } from "./lib/use-keys";
import { useLens } from "./lib/use-lens";
import { cap, word } from "./lib/words";

const FALLBACK = "r2q1rk1/pp2bppp/2n1bn2/3p4/3N4/2N1B1P1/PP2PPBP/R2Q1RK1 w - - 6 12";
interface Game { id: number; start: string; moves: { uci: Uci; san: string; fen: string }[]; ply: number; name?: string }
let gameId = 0;

function gameFrom({ fen, moves, name }: Opened): Game {
  let at = fen;
  const played = moves.flatMap((u) => { const p = playUci(at, u); if (!p) return []; at = p.fen; return [{ uci: p.uci, san: p.san, fen: p.fen }]; });
  return { id: ++gameId, start: fen, moves: played, ply: 0, name };
}

export function ExplorerScreen() {
  const param = useSearchParams().get("fen");
  const [first, setFirst] = useState<{ game: Game; failed?: string } | null>(null);
  useEffect(() => {
    let live = true;
    const open = (g: Opened, failed?: string) => { if (live) setFirst({ game: gameFrom(g), failed }); };
    if (param) {
      const read = readPosition(param);
      if ("error" in read) open({ fen: FALLBACK, moves: [] }, read.error); else open(read);
    } else void another().then((fen) => open({ fen, moves: [] }));
    return () => { live = false; };
  }, [param]);
  if (!first) return <StageLoading />;
  return <Explorer key={first.game.id} first={first.game} failed={first.failed} />;
}

async function another(): Promise<string> {
  try {
    const all = await loadSightPositions();
    return all[Math.floor(Math.random() * all.length)].fen;
  } catch {
    return FALLBACK;
  }
}

function Explorer({ first, failed }: { first: Game; failed?: string }) {
  const router = useRouter();
  const [game, setGame] = useState(first);
  const [me, setMe] = useState<Color>(turnOf(first.start));
  const [guessing, setGuessing] = useState(false);
  const [guess, setGuess] = useState<{ lens: LensId; picks: Square[]; open: boolean } | null>(null);
  const [paste, setPaste] = useState<{ text: string; error?: string } | null>(null);
  const [at, setAt] = useState<Square | null>(null);
  useWindowTitle("Explorer");

  const now = game.ply ? game.moves[game.ply - 1] : null;
  const before = game.ply > 1 ? game.moves[game.ply - 2].fen : game.start;
  const fen = now?.fen ?? game.start;
  const look = useLens(fen, me);
  const change = useMemo(() => { try { return now ? whatChanged(before, now.uci, me) : null; } catch { return null; } }, [before, now, me]);

  const load = useCallback((g: Opened) => { const next = gameFrom(g); setGame(next); setMe(turnOf(next.start)); setGuess(null); setAt(null); }, []);
  const read = useCallback((text: string) => {
    const r = readPosition(text);
    if ("error" in r) setPaste({ text, error: r.error });
    else { setPaste(null); load(r); }
  }, [load]);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || document.querySelector("[role=dialog]")) return;
      const text = e.clipboardData?.getData("text") ?? "";
      if (text.trim()) { e.preventDefault(); read(text); }
    };
    addEventListener("paste", onPaste);
    return () => removeEventListener("paste", onPaste);
  }, [read]);

  const go = (ply: number) => { if (ply >= 0 && ply <= game.moves.length && !guess) setGame({ ...game, ply }); };
  const move = (uci: Uci) => {
    const p = playUci(fen, uci);
    if (!p) return;
    playSound(p.sound);
    setAt(null);
    // The same move as the game keeps the rest of the game.
    if (game.moves[game.ply]?.uci === p.uci) { setGame({ ...game, ply: game.ply + 1 }); return; }
    setGame({ ...game, moves: [...game.moves.slice(0, game.ply), { uci: p.uci, san: p.san, fen: p.fen }], ply: game.ply + 1 });
  };
  const pickLens = useCallback((id: string | null) => {
    if (id && guessing) { look.clear(); setGuess({ lens: id as LensId, picks: [], open: false }); return; }
    setGuess(null);
    look.setLens(id);
  }, [guessing, look]);
  const openGuess = () => {
    if (!guess || guess.open) return;
    look.setLens(guess.lens);
    setGuess({ ...guess, open: true });
  };
  const grade = guess?.open && look.scene ? gradeGuess(guess.lens, look.scene, guess.picks) : null;
  const marking = !!guess && !guess.open;
  const fresh = async () => load({ fen: await another(), moves: [] });

  useKeys({
    Enter: marking ? openGuess : guess ? () => { setGuess(null); } : () => void fresh(),
    Escape: guess ? () => { setGuess(null); look.clear(); } : look.lens ? look.clear : () => router.push("/see/"),
    ArrowLeft: () => go(game.ply - 1), ArrowRight: () => go(game.ply + 1), Home: () => go(0), End: () => go(game.moves.length),
    f: () => setMe(flip(me)),
  });

  /* Pointing at a piece for a moment shows everything that bears on its square. */
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pointed = useRef<Square | null>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const point = (sq: Square | null, held = false) => {
    if (sq === pointed.current && !held) return;
    pointed.current = sq;
    clearTimeout(timer.current);
    if (!sq || held || guess) { setAt(null); return; }
    const worth = look.lens === "control" || readPieces(fen).some((p) => p.square === sq);
    timer.current = setTimeout(() => setAt(worth ? sq : null), at ? 60 : 220);
  };

  const scene = useMemo((): Scene | undefined => {
    if (marking) return undefined;
    const base = look.scene;
    if (at) return { field: base?.field, ...attackersScene(fen, at, me) };
    if (change && (!look.lens || look.lens === "control")) return { field: base?.field, marks: change.marks, lines: change.lines };
    return base;
  }, [marking, look.scene, look.lens, at, change, fen, me]);
  const taps = guess
    ? grade
      ? Object.fromEntries([...grade.hits.map((s) => [s, "hit"]), ...grade.missed.map((s) => [s, "missed"]), ...grade.wrong.map((s) => [s, "wrong"])]) as Partial<Record<Square, TapState>>
      : Object.fromEntries(guess.picks.map((s) => [s, "picked" as TapState]))
    : undefined;
  const shownScene = grade && scene ? { ...scene, marks: scene.marks.filter((m) => !taps?.[m.square]) } : scene;

  const title = marking ? GUESS_ASK[guess!.lens].title
    : grade ? guessTitle(guess!.lens, grade)
    : now ? `What ${now.san} changed` : game.name ?? `${sideName(turnOf(fen))} to move`;
  const help = marking ? GUESS_ASK[guess!.lens].help
    : grade ? guessKey(grade)
    : now ? change?.sentence : failed ? `${failed} Here is another position instead.` : "Move for either side. Point at a piece to see what attacks and guards it.";

  return (
    <>
      <Stage
        board={
          <BoardPad
            swap={game.id}
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
              point(x < 0 || y < 0 || x > 7 || y > 7 ? null : fromXY(x, y, me), e.buttons > 0);
            }}
            onPointerLeave={() => point(null)}
          >
            <Board
              fen={fen} orientation={me} lastMove={now?.uci} scene={shownScene} taps={taps}
              movable={guess ? false : "both"} onMove={move}
              onTap={marking ? (sq) => setGuess({ ...guess!, picks: guess!.picks.includes(sq) ? guess!.picks.filter((s) => s !== sq) : [...guess!.picks, sq] }) : undefined}
            />
          </BoardPad>
        }
        under={<LensDock items={LENS_ITEMS} value={marking ? guess!.lens : look.lens} onChange={pickLens} note={marking ? "Closed until you have marked your squares." : look.note} />}
        panel={
          <Panel
            title={<RiseText key={title}>{title}</RiseText>}
            help={help && <RiseText key={help}>{help}</RiseText>}
            footer={
              marking ? <><Button variant="primary" onClick={openGuess}>Open the lens</Button><Button variant="quiet" onClick={() => setGuess(null)}>Cancel</Button></>
                : guess ? <Button variant="primary" onClick={() => setGuess(null)}>Go on looking</Button>
                : <>
                    <Button variant="primary" onClick={() => void fresh()}>Another position</Button>
                    <Button onClick={() => setPaste({ text: "" })}>Paste</Button>
                    <KeyTip label="Flip the board" k="F"><IconButton label="Flip the board" title={undefined} size={40} className="ml-auto" onClick={() => setMe(flip(me))}><ArrowsDownUp size={18} /></IconButton></KeyTip>
                  </>
            }
          >
            {!guess && (
              <div className="flex min-h-full flex-col">
                {game.moves.length > 0 && <MoveList game={game} onGo={go} />}
                <label className="mt-auto flex items-center gap-4 border-t border-line pt-4">
                  <span className="min-w-0 flex-1">
                    <span className="block text-body font-semibold">Guess first</span>
                    <span className="block text-small text-ink-2">Mark the squares yourself before a lens opens.</span>
                  </span>
                  <Switch label="Guess first" checked={guessing} onCheckedChange={setGuessing} />
                </label>
              </div>
            )}
          </Panel>
        }
      />
      <Dialog
        open={!!paste} onOpenChange={(o) => { if (!o) setPaste(null); }} title="Paste a position or a game"
        description="A FEN, or a whole PGN. You can also press Ctrl V with the board open."
        footer={<Button variant="primary" onClick={() => paste && read(paste.text)}>Open</Button>}
      >
        <textarea
          autoFocus aria-label="FEN or PGN" value={paste?.text ?? ""} spellCheck={false} rows={7}
          onChange={(e) => setPaste({ text: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey || !e.currentTarget.value.includes("\n")) && !e.shiftKey) { e.preventDefault(); read(e.currentTarget.value); } }}
          className="mt-1 w-full resize-none rounded-[12px] bg-well px-3.5 py-3 text-body shadow-[inset_0_0_0_1px_var(--line)] focus-visible:shadow-[inset_0_0_0_2px_var(--ink)] focus-visible:outline-none"
        />
        <p role="status" className="mt-2 min-h-[19px] text-small text-ink-2">{paste?.error}</p>
      </Dialog>
    </>
  );
}

function guessTitle(lens: LensId, g: SightGrade): string {
  const n = g.hits.length + g.missed.length;
  if (lens === "control") return g.hits.length + g.wrong.length ? `${cap(word(g.hits.length))} of ${word(g.hits.length + g.wrong.length)} are yours` : "This is what you control";
  if (!n) return g.wrong.length ? "There was nothing to mark" : "Right, there is nothing here";
  return g.missed.length ? `You found ${word(g.hits.length)} of ${word(n)}` : n === 1 ? "You found it" : `You found all ${word(n)}`;
}
const guessKey = (g: SightGrade) => [g.missed.length && "A dashed square is one you missed.", g.wrong.length && "A red square does not belong."].filter(Boolean).join(" ");

function MoveList({ game, onGo }: { game: Game; onGo: (ply: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }); }, [game.ply]);
  return (
    <div ref={box} className="-mx-1.5 mb-5 flex flex-wrap gap-x-0.5 gap-y-0.5" aria-label="Moves">
      {numbered(game.start, game.moves.map((m) => m.san)).map((m, i) => {
        const cut = m.text.lastIndexOf(" ") + 1;
        return (
          <span key={i} className="inline-flex items-center">
            {cut > 0 && <span className="tnum pl-1.5 text-small text-ink-3">{m.text.slice(0, cut).trim()}</span>}
            <button type="button" aria-current={game.ply === i + 1 ? "step" : undefined} onClick={() => onGo(i + 1)}
              className={cn("rounded-[7px] px-1.5 py-0.5 text-body font-medium transition-colors duration-150", game.ply === i + 1 ? "bg-ink text-on-ink" : i < game.ply ? "hover:bg-hover" : "text-ink-3 hover:bg-hover")}>
              {m.san}
            </button>
          </span>
        );
      })}
    </div>
  );
}
