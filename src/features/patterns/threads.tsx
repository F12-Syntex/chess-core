"use client";
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from "motion/react";
import { useContext, useEffect, useId } from "react";
import type { Color, Square, Tone } from "@/core/types";
import { BoardPrefsContext, readPieces, toneVar, toXY } from "@/ui/board";
import { CUT_PIECES } from "@/ui/board/pieces-cut";
import { easeOut } from "@/ui/motion";
import type { Side } from "./lib/roles";

/** One board is 800 wide, the space between them 112. Everything here is drawn in those units. */
export const GAP = 112;
export const WIDE = 1600 + GAP;
const LEFT = [0, 800 + GAP] as const;

export interface Thread { key: string; tone: Tone; at: [Square, Square]; /** Height of each end, away from the middle of its square. */ lift: [number, number]; /** Board the learner touched last. The line grows towards it. */ end: Side; strong: boolean }
export interface Loose { side: Side; square: Square; tone: Tone; lift: number }

/** Where a thread leaves a square: the middle of the edge that faces the other board. */
function port(side: Side, sq: Square, orientation: Color, lift: number) {
  const { x, y } = toXY(sq, orientation);
  return { x: LEFT[side] + x * 100 + (side === 0 ? 95 : 5), y: y * 100 + 50 + lift };
}
function curve(ax: number, ay: number, bx: number, by: number) {
  const k = Math.max(40, Math.abs(bx - ax) * 0.42);
  return `M${ax} ${ay} C${ax + k} ${ay} ${bx - k} ${by} ${bx} ${by}`;
}

/**
 * Lines that join the matching pieces of two boards. They pass behind the pieces, like every other line on the board,
 * so the pieces are cut out of them here.
 */
export function Threads({ threads, loose, pointer, fens, orientations }: {
  threads: Thread[]; loose: Loose | null; pointer: { x: MotionValue<number>; y: MotionValue<number> };
  fens: [string, string]; orientations: [Color, Color];
}) {
  const { pieceSet } = useContext(BoardPrefsContext);
  const mask = useId();
  return (
    <svg viewBox={`0 0 ${WIDE} 800`} aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
      <mask id={mask} maskUnits="userSpaceOnUse" x={0} y={-20} width={WIDE} height={840}>
        <rect x={0} y={-20} width={WIDE} height={840} fill="white" />
        {([0, 1] as const).flatMap((side) => readPieces(fens[side]).map((p) => {
          const { x, y } = toXY(p.square, orientations[side]);
          const place = `translate(${LEFT[side] + x * 100} ${y * 100})`;
          return pieceSet === "classic"
            ? <image key={side + p.square} transform={place} href={`/pieces/classic/${p.color}${p.type}.svg`} width={100} height={100} style={{ filter: "brightness(0)" }} />
            : <path key={side + p.square} transform={place} d={CUT_PIECES[p.type]} fill="black" stroke="black" strokeWidth={9} strokeLinejoin="round" />;
        }))}
      </mask>
      <g mask={`url(#${mask})`}>
        <AnimatePresence>
          {threads.map((t) => <Joined key={t.key} thread={t} orientations={orientations} />)}
        </AnimatePresence>
        {loose && <Reaching key={loose.side + loose.square} loose={loose} orientation={orientations[loose.side]} pointer={pointer} />}
      </g>
    </svg>
  );
}

function Joined({ thread, orientations }: { thread: Thread; orientations: [Color, Color] }) {
  const a = port(0, thread.at[0], orientations[0], thread.lift[0]), b = port(1, thread.at[1], orientations[1], thread.lift[1]);
  const c = toneVar[thread.tone];
  const d = curve(a.x, a.y, b.x, b.y);
  const grow = { duration: 0.62, ease: easeOut };
  // Drawn towards the piece that was just found, so the line arrives where the eye already is.
  const back = thread.end === 0;
  return (
    <motion.g exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
      <motion.path d={back ? reversed(a, b) : d} fill="none" stroke={c} strokeLinecap="round" initial={{ pathLength: 0, strokeWidth: 9 }} animate={{ pathLength: 1, strokeWidth: thread.strong ? 9 : 5 }} transition={{ pathLength: grow, strokeWidth: { duration: 0.3 } }} />
      {[a, b].map((p, i) => (
        <motion.circle key={i} cx={p.x} cy={p.y} fill={c} initial={{ r: 0 }} animate={{ r: thread.strong ? 11 : 8 }} transition={{ duration: 0.3, ease: easeOut, delay: i === thread.end ? 0.42 : 0 }} />
      ))}
    </motion.g>
  );
}
function reversed(a: { x: number; y: number }, b: { x: number; y: number }) {
  const k = Math.max(40, Math.abs(b.x - a.x) * 0.42);
  return `M${b.x} ${b.y} C${b.x - k} ${b.y} ${a.x + k} ${a.y} ${a.x} ${a.y}`;
}

/** Half a line: tied to the piece already found, its free end follows the pointer until the match is made. */
function Reaching({ loose, orientation, pointer }: { loose: Loose; orientation: Color; pointer: { x: MotionValue<number>; y: MotionValue<number> } }) {
  const still = useReducedMotion();
  const from = port(loose.side, loose.square, orientation, loose.lift);
  const middle = 800 + GAP / 2;
  const tx = useMotionValue(middle), ty = useMotionValue(from.y);
  const feel = still ? { stiffness: 4000, damping: 200 } : { stiffness: 320, damping: 32, mass: 0.6 };
  const x = useSpring(from.x, feel), y = useSpring(from.y, feel);
  useEffect(() => {
    const aim = () => {
      // It always reaches as far as the middle, so there is something to follow even before the pointer moves over.
      const px = pointer.x.get(), py = pointer.y.get();
      tx.set(loose.side === 0 ? Math.max(middle, px) : Math.min(middle, px));
      ty.set(Math.max(20, Math.min(780, Number.isFinite(py) ? py : from.y)));
      x.set(tx.get()); y.set(ty.get());
    };
    aim();
    const off = [pointer.x.on("change", aim), pointer.y.on("change", aim)];
    return () => off.forEach((f) => f());
  }, [pointer, loose.side, from.y, middle, tx, ty, x, y]);
  const d = useTransform([x, y], ([bx, by]: number[]) => (loose.side === 0 ? curve(from.x, from.y, Math.max(bx, from.x + 1), by) : curve(Math.min(bx, from.x - 1), by, from.x, from.y)));
  const c = toneVar[loose.tone];
  return (
    <g>
      <motion.path d={d} fill="none" stroke={c} strokeWidth={9} strokeLinecap="round" />
      <circle cx={from.x} cy={from.y} r={11} fill={c} />
      <motion.circle cx={x} cy={y} r={11} fill={c} />
    </g>
  );
}
