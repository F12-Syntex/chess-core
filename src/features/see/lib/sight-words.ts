import type { SightDrillId, SightGrade, SightItem } from "@/core/types";
import { median } from "@/core/learn";
import { cap, duration, lower, plural, word } from "./words";

export interface SightResult { item: SightItem; grade: SightGrade; ms: number; assisted: boolean }

/** A short question for the title and the exact rules underneath. */
export function ask(item: SightItem): { title: string; help: string } {
  switch (item.drill) {
    case "loose": return { title: "Which pieces are loose?", help: item.prompt };
    case "contact": return { title: "What can you win?", help: item.prompt };
    case "delta": return { title: `What did ${item.setup?.san ?? "that move"} change?`, help: item.prompt };
    case "escape": return { title: "Where can the king go?", help: item.prompt };
    case "holes": return { title: "Where are the holes?", help: item.prompt };
    case "rebuild": return { title: "Put the pieces back", help: "Choose a piece below the board, then tap its square. Tap a piece you placed to take it off." };
    case "line": return { title: item.prompt.replace("Follow the moves in your head. ", ""), help: "Follow the moves in your head. The board stays as it is." };
    case "skeleton": {
      const cut = item.prompt.indexOf("? ");
      return cut < 0 ? { title: item.prompt, help: "Only the pawns and kings are shown." } : { title: item.prompt.slice(0, cut + 1), help: item.prompt.slice(cut + 2) };
    }
  }
}

const NOT: Record<SightDrillId, string> = {
  loose: "is not loose", contact: "cannot be won", delta: "did not change", escape: "is not open to the king", holes: "is not a hole",
  rebuild: "was empty", line: "", skeleton: "",
};
const NOT_MANY: Record<SightDrillId, string> = {
  loose: "are not loose", contact: "cannot be won", delta: "did not change", escape: "are not open to the king", holes: "are not holes",
  rebuild: "were empty", line: "", skeleton: "",
};

const midSentence = (s: string) => (/^(The|A|Both|Neither|Nothing) /.test(s) || s === "Nothing" ? lower(s) : s);

export function verdict(item: SightItem, g: SightGrade): { title: string; key: string | null } {
  if (item.answer.kind === "choice") {
    const right = midSentence(item.answer.options[item.answer.correct]);
    return { title: g.passed ? `Yes, ${right}` : `It is ${right}`, key: null };
  }
  const n = g.hits.length + g.missed.length;
  const extra = g.wrong.length ? `Red marks ${g.wrong.length === 1 ? `a square that ${NOT[item.drill]}` : `squares that ${NOT_MANY[item.drill]}`}.` : "";
  const missed = g.missed.length ? (item.drill === "rebuild" ? "A dashed square is one you left empty or filled with something else." : "A dashed square is one you missed.") : "";
  const key = [missed, extra].filter(Boolean).join(" ") || null;
  if (!n) return { title: g.wrong.length ? "Nothing to find here" : "Right, there is nothing here", key };
  if (item.drill === "rebuild") return { title: `${cap(word(g.hits.length))} of ${word(n)} in place`, key };
  if (!g.missed.length) return { title: n === 1 ? "You found it" : `You found all ${word(n)}`, key };
  return { title: g.hits.length ? `You found ${word(g.hits.length)} of ${word(n)}` : n === 1 ? "There was one" : `There were ${word(n)}`, key };
}

const THINGS: Record<SightDrillId, string> = {
  loose: "loose pieces", contact: "pieces you could win", delta: "changes", escape: "escape squares", holes: "holes",
  rebuild: "missing pieces", line: "questions", skeleton: "questions",
};

export interface SightSummary { correct: number; total: number; headline: string; pace: string | null; look: SightResult | null }

export function summarise(drill: SightDrillId, results: SightResult[]): SightSummary {
  const correct = results.filter((r) => r.grade.passed).length;
  const total = results.length;
  const hits = results.reduce((n, r) => n + r.grade.hits.length, 0);
  const missed = results.reduce((n, r) => n + r.grade.missed.length, 0);
  const wrong = results.reduce((n, r) => n + r.grade.wrong.length, 0);
  let headline: string;
  if (drill === "line" || drill === "skeleton") {
    headline = `You answered ${correct} of ${total} questions correctly.`;
  } else if (!hits && !missed) {
    headline = `You read ${correct} of ${total} positions correctly.`;
  } else {
    const lead = missed ? `You found ${hits} of ${hits + missed} ${THINGS[drill]}` : `You found all ${hits} ${THINGS[drill]}`;
    headline = wrong ? `${lead} and marked ${wrong} ${plural(wrong, "square")} too many.` : `${lead}, with nothing marked by mistake.`;
  }
  const mid = median(results.map((r) => r.ms));
  // The weakest answer first, the slowest one when they were all right.
  const look = [...results].sort((a, b) => a.grade.score - b.grade.score || b.ms - a.ms)[0] ?? null;
  return { correct, total, headline, pace: mid === null ? null : `Half of your answers took ${duration(mid)} or less.`, look };
}
