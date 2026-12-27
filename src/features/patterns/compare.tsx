"use client";
import { useMotionValue } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { motifFen, motifScene, MOTIF_VIEW } from "@/core/motifs/detect";
import { loadMotifPack } from "@/core/pack";
import type { Color, Exercise, MotifId, Scene, Square } from "@/core/types";
import { after, turnOf } from "@/features/see/lib/moves";
import { BoardPad, KeyTip, Rise, RiseText } from "@/features/see/lib/parts";
import { useKeys } from "@/features/see/lib/use-keys";
import { useLate, useLoad } from "@/features/see/lib/use-load";
import { usePlayer } from "@/features/see/lib/use-player";
import { lower } from "@/features/see/lib/words";
import { cn } from "@/lib/utils";
import { playSound } from "@/platform/sound";
import { Board, fromXY, pieceName, readPieces } from "@/ui/board";
import { Button, Empty, Skeleton } from "@/ui/kit";
import { autoPairs, lifts, needed, sharedRoles, type Pair, type Side } from "./lib/roles";
import { GAP, Threads, WIDE, type Thread } from "./threads";

/** Both boards and the space between them take the full width, unless the text underneath needs the height. */
const SIZE = { "--cb": `round(down, min(100dvh - 52px - 72px - 220px, (100vw - var(--sidebar-w) - 8px - 80px) / ${WIDE / 800}), 8px)` } as React.CSSProperties;

export function Compare({ motif, header, onStretch }: { motif: MotifId; header: React.ReactNode; onStretch: () => void }) {
  const { data: pack, error, retry } = useLoad(() => loadMotifPack(motif), motif);
  const late = useLate();
  return (
    <div className="scroll-area h-full" style={{ ...SIZE, scrollbarGutter: "auto" }}>
      <div className="mx-auto flex min-h-full flex-col px-10" style={{ boxSizing: "content-box", width: `calc(var(--cb) * ${WIDE / 800})` }}>
        <div className="flex h-[72px] shrink-0 items-center justify-between gap-6">{header}</div>
        {pack ? <Match motif={motif} pair={pack.anchors} onStretch={onStretch} />
          : error ? <Empty title="Nothing to compare yet" action={<Button variant="primary" onClick={retry}>Try again</Button>}>{error}</Empty>
          : late && <div className="flex justify-between">{[0, 1].map((i) => <Skeleton key={i} className="size-(--cb) rounded-[14px]" />)}</div>}
      </div>
    </div>
  );
}

interface State {
  phase: "arrive" | "match" | "seen" | "playing";
  role: number;
  pairs: Pair[];
  /** Which board was touched last for each pair, so its line grows that way. */
  ends: Side[];
  loose: { side: Side; square: Square } | null;
  wrong: { side: Side; square: Square; n: number } | null;
  misses: number;
}
const START: State = { phase: "arrive", role: 0, pairs: [], ends: [], loose: null, wrong: null, misses: 0 };

function Match({ motif, pair, onStretch }: { motif: MotifId; pair: [Exercise, Exercise]; onStretch: () => void }) {
  const info = MOTIF_BY_ID[motif];
  const roles = useMemo(() => sharedRoles(motif, pair), [motif, pair]);
  const lift = useMemo(() => lifts(roles, pair), [roles, pair]);
  const views = useMemo(() => pair.map(motifFen) as [string, string], [pair]);
  const sides = useMemo(() => pair.map((e) => turnOf(e.fen)) as [Color, Color], [pair]);
  const played = MOTIF_VIEW[motif] === "after";
  const starts = useMemo(() => pair.map((e) => after(e.fen, e.line, e.keyPly)) as [string, string], [pair]);
  const [s, set] = useState<State>(START);
  const [focus, setFocus] = useState<string | null>(null);
  const left = usePlayer(starts[0]), right = usePlayer(starts[1]);
  const { begin: beginLeft } = left, { begin: beginRight } = right;
  const px = useMotionValue(NaN), py = useMotionValue(NaN);
  const pointer = useMemo(() => ({ x: px, y: py }), [px, py]);

  /** Both boards start together, and the move that makes the idea lands on both at once. */
  useEffect(() => {
    const a = beginLeft(), b = beginRight();
    set(START);
    a.show(starts[0]); b.show(starts[1]);
    void (async () => {
      if (played) {
        if (!(await a.wait(900))) return;
        void a.play([pair[0].line[pair[0].keyPly]]);
        void b.play([pair[1].line[pair[1].keyPly]]);
        if (!(await a.wait(620))) return;
      } else if (!(await a.wait(300))) return;
      set((x) => ({ ...x, phase: "match" }));
    })();
  }, [beginLeft, beginRight, pair, starts, played]);

  const role = roles[s.role];
  const at = (side: Side, id: string) => pair[side].roles[id];
  const matched = (id: string) => s.pairs.filter((p) => p.role === id);
  const more = role ? needed(role.id, pair) - matched(role.id).length : 0;

  /** Adds pairs, then moves on to the next part when this one is complete. */
  const join = (add: Pair[], end: Side) => {
    const pairs = [...s.pairs, ...add];
    const full = pairs.filter((p) => p.role === role.id).length >= needed(role.id, pair);
    const last = full && s.role === roles.length - 1;
    set({ ...s, pairs, ends: [...s.ends, ...add.map(() => end)], loose: null, wrong: null, misses: 0, role: full ? s.role + 1 : s.role, phase: "match" });
    playSound("right");
    if (last) setTimeout(() => set((x) => (x.phase === "match" && x.pairs === pairs ? { ...x, phase: "seen" } : x)), 850);
  };

  const tap = (side: Side, square: Square) => {
    if (s.phase !== "match" || !role) return;
    const taken = s.pairs.some((p) => p.role === role.id && p.at[side] === square);
    if (taken) return;
    if (at(side, role.id).includes(square)) {
      if (s.loose && s.loose.side !== side) {
        const pairAt = (side === 0 ? [square, s.loose.square] : [s.loose.square, square]) as [Square, Square];
        join([{ role: role.id, at: pairAt }], side);
      } else {
        const same = s.loose?.square === square;
        set({ ...s, loose: same ? null : { side, square }, wrong: null });
        playSound("move");
      }
      return;
    }
    set({ ...s, wrong: { side, square, n: (s.wrong?.n ?? 0) + 1 }, misses: s.misses + 1 });
    playSound("wrong");
  };
  useEffect(() => {
    if (!s.wrong) return;
    const t = setTimeout(() => set((x) => ({ ...x, wrong: x.wrong === s.wrong ? null : x.wrong })), 2600);
    return () => clearTimeout(t);
  }, [s.wrong]);

  const showMe = () => { if (s.phase === "match" && role) join(autoPairs(role.id, pair, views, s.pairs), 1); };

  const playOut = async () => {
    const a = beginLeft(), b = beginRight();
    set({ ...s, phase: "playing" });
    a.show(starts[0]); b.show(starts[1]);
    if (!(await a.wait(700))) return;
    const lines = pair.map((e) => e.line.slice(e.keyPly));
    const longest = Math.max(...lines.map((l) => l.length));
    void b.play(lines[1], 900);
    if (!(await a.play(lines[0], 900))) return;
    if (!(await a.wait((longest - lines[0].length) * 900 + 1500))) return;
    a.show(views[0], played ? pair[0].line[pair[0].keyPly] : null); b.show(views[1], played ? pair[1].line[pair[1].keyPly] : null);
    set((x) => ({ ...x, phase: "seen" }));
  };

  useKeys({ Enter: s.phase === "seen" && onStretch, h: s.phase === "match" && showMe, p: s.phase === "seen" && (() => void playOut()) });

  const seen = s.phase === "seen", quiet = s.phase === "arrive" || s.phase === "playing";
  const lit = focus ?? (seen ? null : role?.id ?? roles.at(-1)!.id);
  const threads: Thread[] = quiet ? [] : s.pairs.flatMap((p, i) => {
    if (focus && p.role !== focus) return [];
    return [{ key: `${p.role}${p.at.join()}`, tone: roles.find((r) => r.id === p.role)!.tone, at: p.at, lift: [lift[`0${p.role}${p.at[0]}`], lift[`1${p.role}${p.at[1]}`]], end: s.ends[i], strong: seen ? !!focus : p.role === lit || i === s.pairs.length - 1 }];
  });

  const sceneFor = (side: Side): Scene | undefined => {
    if (quiet) return undefined;
    if (seen && !focus) return motifScene(pair[side]);
    const shown = roles.filter((r, i) => (focus ? r.id === focus : i < s.role || matched(r.id).length));
    const marks: Scene["marks"] = shown.flatMap((r, _) => {
      const complete = matched(r.id).length >= needed(r.id, pair);
      const list = complete ? at(side, r.id) : matched(r.id).map((p) => p.at[side]);
      return list.map((square) => ({ square, tone: r.tone, kind: "ring" as const }));
    });
    if (s.loose?.side === side) marks.push({ square: s.loose.square, tone: role.tone, kind: "ring" });
    return { marks: marks.filter((m, i) => marks.findIndex((o) => o.square === m.square) === i), lines: [] };
  };

  /** The part under the pointer once all are matched, so pointing at a piece leaves only its own line. */
  const partAt = (x: number, y: number): string | null => {
    const side: Side = x > 800 + GAP / 2 ? 1 : 0;
    const col = Math.floor((x - (side ? 800 + GAP : 0)) / 100), row = Math.floor(y / 100);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    const square = fromXY(col, row, sides[side]);
    return roles.find((r) => at(side, r.id).includes(square))?.id ?? null;
  };

  const frames = [left, right] as const;
  const says = message();
  function message(): string {
    if (s.phase === "arrive") return played ? "Watch the move land on both." : "You play from the bottom on both boards.";
    if (s.wrong) {
      const p = readPieces(views[s.wrong.side]).find((x) => x.square === s.wrong!.square);
      const who = p ? `The ${pieceName(p.type)} on ${s.wrong.square}` : `The square ${s.wrong.square}`;
      const other = roles.some((r) => r.id !== role?.id && at(s.wrong!.side, r.id).includes(s.wrong!.square));
      return other ? `${who} matters, but it plays a different part.` : `${who} does not play this part.`;
    }
    if (s.loose) return `Now find the same part on the ${s.loose.side === 0 ? "right" : "left"}.`;
    if (role && matched(role.id).length) return "There is one more on each board.";
    if (s.role === 0) return "Tap it on one board, then on the other. You play from the bottom on both.";
    return needed(role?.id ?? roles[0].id, pair) > 1 ? "There are two on each board." : "On both boards.";
  }

  return (
    <>
      <div
        className="relative flex shrink-0 justify-between"
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          px.set(((e.clientX - r.left) / r.width) * WIDE);
          py.set(((e.clientY - r.top) / r.height) * 800);
          if (seen) setFocus(partAt(px.get(), py.get()));
        }}
        onPointerLeave={() => setFocus(null)}
      >
        {([0, 1] as const).map((side) => (
          <BoardPad key={side} className="@container size-(--cb) shrink-0">
            <Board
              fen={frames[side].fen} orientation={sides[side]} lastMove={frames[side].last} scene={sceneFor(side)} coordinates={false}
              onTap={s.phase === "match" ? (sq) => tap(side, sq) : undefined}
              taps={s.wrong?.side === side ? { [s.wrong.square]: "wrong" } : undefined}
              label={`${side === 0 ? "Left" : "Right"} board, ${sides[side] === "w" ? "White" : "Black"} at the bottom`}
            />
          </BoardPad>
        ))}
        <Threads threads={threads} loose={s.loose && role && !quiet ? { ...s.loose, tone: role.tone, lift: lift[`${s.loose.side}${role.id}${s.loose.square}`] } : null} pointer={pointer} fens={views} orientations={sides} />
      </div>

      <div className="flex min-h-[220px] flex-1 flex-col pb-4 pt-4">
        {seen || s.phase === "playing" ? (
          <Rise key="seen" className="@container flex flex-1 flex-col">
            <h1 className="text-title" style={{ textWrap: "pretty" }}>{info.idea}</h1>
            <div className="mt-2 grid justify-between" style={{ gridTemplateColumns: "var(--cb) var(--cb)" }}>
              <p className="text-body text-ink-2"><b className="font-semibold text-ink">Look for it when you see this.</b> {info.cue}</p>
              <p className="text-body text-ink-2"><b className="font-semibold text-ink">It fails when this happens.</b> {info.trap}</p>
            </div>
            <div className="mt-auto flex items-center gap-2 pt-3">
              <Button variant="primary" onClick={onStretch}>Go to Stretch</Button>
              <KeyTip label="Watch both lines to the end" k="P"><Button onClick={() => void playOut()} disabled={!seen}>Play both out</Button></KeyTip>
              <RoleList roles={roles.map((r) => ({ id: r.id, label: r.label, done: true }))} current={focus} onPoint={setFocus} className="ml-auto @max-[900px]:hidden" />
            </div>
          </Rise>
        ) : (
          <div className="flex flex-1 flex-col">
            <h1 className="text-title"><RiseText key={s.phase + s.role}>{s.phase === "arrive" ? "Two positions, one idea" : role ? `Find ${lower(role.label)}` : "Every part has its match"}</RiseText></h1>
            <p className="mt-1.5 text-body text-ink-2" aria-live="polite"><RiseText key={says}>{role || s.phase === "arrive" ? says : "The boards look different. The parts are the same."}</RiseText></p>
            <div className="mt-auto flex h-10 items-center gap-2">
              {s.phase === "match" && role && <KeyTip label="Match this part for me" k="H"><Button variant={s.misses >= 2 ? "secondary" : "quiet"} className={cn(s.misses < 2 && "-ml-4")} onClick={showMe}>Show me</Button></KeyTip>}
              <RoleList roles={roles.map((r, i) => ({ id: r.id, label: r.label, done: i < s.role }))} current={role?.id ?? null} className="ml-auto" />
            </div>
          </div>
        )}
      </div>
    </>
  );
}

/** The parts in this idea. Once they are matched, pointing at one shows only its line. */
function RoleList({ roles, current, onPoint, className }: { roles: { id: string; label: string; done: boolean }[]; current: string | null; onPoint?: (id: string | null) => void; className?: string }) {
  return (
    <ul className={cn("flex min-w-0 items-center gap-5 whitespace-nowrap text-small", className)} onPointerLeave={() => onPoint?.(null)}>
      {roles.map((r) => {
        const name = <><span aria-hidden className={cn("size-[7px] shrink-0 rounded-full transition-colors duration-300", r.done ? "bg-ink" : r.id === current ? "shadow-[inset_0_0_0_2px_var(--ink)]" : "bg-ink-4")} />{r.label}</>;
        const look = cn("flex items-center gap-2 transition-colors duration-150", r.id === current ? "text-ink" : r.done ? "text-ink-2" : "text-ink-3");
        return (
          <li key={r.id}>
            {onPoint
              ? <button type="button" className={cn(look, "-mx-2 rounded-[8px] px-2 py-1 hover:text-ink")} onPointerEnter={() => onPoint(r.id)} onFocus={() => onPoint(r.id)} onBlur={() => onPoint(null)}>{name}</button>
              : <span className={look} aria-current={r.id === current ? "step" : undefined}>{name}</span>}
          </li>
        );
      })}
    </ul>
  );
}
