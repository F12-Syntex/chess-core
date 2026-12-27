"use client";
import { motion } from "motion/react";
import { useMemo } from "react";
import { MIN_TRANSFER, MOTIFS, motifSkill, parseMotifKey } from "@/core/learn";
import { MOTIF_BY_ID } from "@/core/motifs/content";
import type { MotifSkill } from "@/core/types";
import { farTries } from "@/features/progress/measures";
import { Button, List, Row, TransferCurve } from "@/ui/kit";
import { rise } from "@/ui/motion";
import { levelSentence, type LevelChange } from "./level";
import { useKeys } from "./use-keys";
import type { Today } from "./use-today";

interface Move { before: MotifSkill; after: MotifSkill; missing: number }

function words({ before, after, missing }: Move): string {
  if (after.transfer === null) return `No score yet. ${missing} more ${missing === 1 ? "answer" : "answers"} and you get one.`;
  if (before.transfer === null) return `${after.transfer} of 100, its first score.`;
  if (before.transfer === after.transfer) return `Still at ${after.transfer}.`;
  return `From ${before.transfer} to ${after.transfer}.`;
}

/** What moved today: transfer for each motif that came up, before and after, and the level if it changed. */
export function End({ today, level, onDone }: { today: Today; level?: LevelChange | null; onDone: () => void }) {
  const { attempts, record } = today;
  const from = record?.startedAt ?? 0;
  const to = record?.finishedAt ?? Infinity;
  const moves = useMemo(() => {
    const until = attempts.filter((a) => a.at <= to);
    const earlier = until.filter((a) => a.at < from);
    const seen = new Set(until.filter((a) => a.at >= from && !a.assisted && a.mode !== "judge").map((a) => parseMotifKey(a.skill)?.motif));
    return MOTIFS.filter((m) => seen.has(m))
      .map((m): Move => ({ before: motifSkill(m, earlier), after: motifSkill(m, until), missing: Math.max(1, MIN_TRANSFER - farTries(m, until)) }))
      .sort((a, b) => size(b) - size(a));
  }, [attempts, from, to]);
  useKeys({ enter: onDone });

  return (
    <div className="scroll-area grid h-full place-items-center">
      <motion.div {...rise} className="w-full max-w-[584px] px-8 pb-16 pt-10">
        <h1 className="text-display">What moved</h1>
        <p className="mt-2 max-w-[52ch] text-ink-2">
          {moves.length
            ? `How often each idea works for you in positions you have not seen, out of 100.${
                moves.some((m) => m.before.accuracy.some((v) => v !== null)) ? " The pale line is where you were before this session." : ""}`
            : "Nothing to measure today. Scores move when you solve positions with a tactic in them."}
        </p>
        {moves.length > 0 && (
          <List className="mt-6">
            {moves.map((m) => (
              <Row
                key={m.after.motif} title={MOTIF_BY_ID[m.after.motif].name} detail={<span className="tnum">{words(m)}</span>}
                trail={m.after.accuracy.some((v) => v !== null) &&
                  <span className="relative shrink-0">
                    <span aria-hidden className="absolute inset-0 opacity-25"><TransferCurve values={m.before.accuracy} /></span>
                    <TransferCurve values={m.after.accuracy} className="relative" />
                  </span>
                }
              />
            ))}
          </List>
        )}
        {level && <p className="tnum mt-6 text-ink-2">{levelSentence(level)}</p>}
        <Button variant="primary" size="lg" className="mt-8" onClick={onDone}>Done</Button>
      </motion.div>
    </div>
  );
}

/** Biggest change first, then first scores, then motifs without one. */
function size({ before, after }: Move): number {
  if (after.transfer === null) return -1;
  return before.transfer === null ? 0.5 : Math.abs(after.transfer - before.transfer);
}
