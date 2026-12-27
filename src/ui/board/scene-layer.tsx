"use client";
import { AnimatePresence, motion } from "motion/react";
import type { Color, Line, Mark, Scene, Square, Tone } from "@/core/types";
import { toXY } from "./geometry";
import { easeOut } from "../motion";

export const toneVar: Record<Tone, string> = {
  mine: "var(--mine)", theirs: "var(--theirs)", key: "var(--key)",
  good: "var(--good)", bad: "var(--bad)", neutral: "var(--ink)",
};

function MarkShape({ mark, orientation, order }: { mark: Mark; orientation: Color; order: number }) {
  const { x, y } = toXY(mark.square, orientation);
  const w = mark.weight ?? 1;
  const c = toneVar[mark.tone];
  const t = { duration: 0.26, ease: easeOut, delay: Math.min(order * 0.018, 0.25) };
  const cx = x * 100 + 50, cy = y * 100 + 50;
  const style = { transformBox: "fill-box", transformOrigin: "center" } as const;
  if (mark.kind === "fill")
    return <motion.rect initial={{ opacity: 0 }} animate={{ opacity: 0.18 + 0.32 * w }} exit={{ opacity: 0 }} transition={t} x={x * 100} y={y * 100} width={100} height={100} fill={c} />;
  if (mark.kind === "dot")
    return <motion.circle style={style} initial={{ opacity: 0, scale: 0.4 }} animate={{ opacity: 0.35 + 0.6 * w, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }} transition={t} cx={cx} cy={cy} r={13} fill={c} />;
  if (mark.kind === "glow")
    return <motion.circle style={style} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 0.4 + 0.6 * w, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={t} cx={cx} cy={cy} r={58} fill={`url(#glow-${mark.tone})`} />;
  return <motion.rect style={style} initial={{ opacity: 0, scale: 0.86 }} animate={{ opacity: 0.4 + 0.6 * w, scale: 1 }} exit={{ opacity: 0, scale: 0.94 }} transition={t} x={x * 100 + 5} y={y * 100 + 5} width={90} height={90} rx={22} fill="none" stroke={c} strokeWidth={5.5} />;
}

function LineShape({ line, orientation, order, paired }: { line: Line; orientation: Color; order: number; paired: boolean }) {
  const a = toXY(line.from, orientation), b = toXY(line.to, orientation);
  const w = line.weight ?? 1;
  const c = toneVar[line.tone];
  const len = Math.hypot(b.x - a.x, b.y - a.y) * 100 || 1;
  const ux = ((b.x - a.x) * 100) / len, uy = ((b.y - a.y) * 100) / len;
  // Two pieces attacking each other: shift each arrow to its own side so both stay readable.
  const off = paired ? 11 : 0;
  const x1 = a.x * 100 + 50 - uy * off, y1 = a.y * 100 + 50 + ux * off, x2 = b.x * 100 + 50 - uy * off, y2 = b.y * 100 + 50 + ux * off;
  const arrow = line.kind === "arrow";
  const width = arrow ? 4.5 + 5 * w : 4 + 3 * w;
  const head = arrow ? 17 + 8 * w : 0;
  // Heads stop at the target square's edge, so several can point at one piece without piling up on it.
  const tip = 45 / Math.max(Math.abs(ux), Math.abs(uy), 0.01);
  const s = arrow ? 30 : 28, e = arrow ? tip + head : 20;
  const sx = x1 + ux * s, sy = y1 + uy * s, ex = x2 - ux * e, ey = y2 - uy * e;
  const t = { duration: 0.3, ease: easeOut, delay: Math.min(order * 0.025, 0.3) };
  const dashed = line.kind === "xray";
  return (
    <motion.g initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={t}>
      <motion.line
        x1={sx} y1={sy} x2={ex} y2={ey} stroke={c} strokeWidth={width} strokeLinecap="round"
        strokeDasharray={dashed ? "1 17" : undefined}
        {...(dashed ? {} : { initial: { pathLength: 0 }, animate: { pathLength: 1 }, transition: t })}
      />
      {arrow && (
        <path fill={c} stroke={c} strokeWidth={5} strokeLinejoin="round"
          d={`M${x2 - ux * tip} ${y2 - uy * tip} L${ex - uy * head * 0.62} ${ey + ux * head * 0.62} L${ex + uy * head * 0.62} ${ey - ux * head * 0.62} Z`} />
      )}
    </motion.g>
  );
}

export function SceneUnder({ scene, orientation }: { scene?: Scene; orientation: Color }) {
  return (
    <svg viewBox="0 0 800 800" aria-hidden className="pointer-events-none absolute inset-0 size-full">
      <defs>
        {(Object.keys(toneVar) as Tone[]).map((t) => (
          <radialGradient key={t} id={`glow-${t}`}>
            <stop offset="0%" stopColor={toneVar[t]} stopOpacity={0.85} />
            <stop offset="55%" stopColor={toneVar[t]} stopOpacity={0.42} />
            <stop offset="100%" stopColor={toneVar[t]} stopOpacity={0} />
          </radialGradient>
        ))}
      </defs>
      <AnimatePresence>
        {scene?.marks.map((m, i) => <MarkShape key={`${m.kind}${m.tone}${m.square}`} mark={m} orientation={orientation} order={i} />)}
        {scene?.lines.map((l, i) => <LineShape key={`${l.kind}${l.tone}${l.from}${l.to}`} line={l} orientation={orientation} order={i} paired={scene.lines.some((o) => o.from === l.to && o.to === l.from)} />)}
      </AnimatePresence>
    </svg>
  );
}

/** Counts such as "2 v 1" appear only for the square being pointed at. */
export function SceneOver({ scene, orientation, at }: { scene?: Scene; orientation: Color; at: Square | null }) {
  return (
    <svg viewBox="0 0 800 800" aria-hidden className="pointer-events-none absolute inset-0 size-full">
      <AnimatePresence>
        {scene?.marks.filter((m) => m.label && m.square === at).map((m) => {
          const { x, y } = toXY(m.square, orientation);
          const width = 14 + m.label!.length * 9.5;
          return (
            <motion.g key={`label${m.square}${m.label}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <rect x={Math.min(x * 100 + 97 - width, 800 - width - 3)} y={y * 100 + 4} width={width} height={23} rx={11.5} fill="var(--ink)" />
              <text x={Math.min(x * 100 + 97 - width, 800 - width - 3) + width / 2} y={y * 100 + 20.5} textAnchor="middle" fontSize={16} fontWeight={650} fill="var(--on-ink)" fontFamily="var(--font-sans)">{m.label}</text>
            </motion.g>
          );
        })}
      </AnimatePresence>
    </svg>
  );
}
