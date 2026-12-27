import type { LensId, Scene, SightGrade, Square } from "@/core/types";
import { toSq } from "@/ui/board";

export const GUESS_ASK: Record<LensId, { title: string; help: string }> = {
  control: { title: "Mark squares you control", help: "As many as you like. Yours are the squares where your side has the firmer grip." },
  loose: { title: "Mark every loose piece", help: "On both sides. Nothing defends it, or it can be won where it stands." },
  tension: { title: "Mark everything that can be taken", help: "On both sides, good trade or bad." },
  lines: { title: "Mark what the long lines hit", help: "The first piece each rook, bishop or queen meets on its way to a king or queen." },
  holes: { title: "Mark the holes", help: "In both camps. No pawn can ever defend them again." },
  king: { title: "Mark where the kings can step", help: "Every free square next to either king." },
  skeleton: { title: "Mark the pawns that stand out", help: "Passed, isolated, left behind or doubled." },
};

const uniq = (l: Square[]) => [...new Set(l)];

function targets(lens: LensId, scene: Scene): Square[] {
  switch (lens) {
    case "tension": return uniq(scene.lines.map((l) => l.to));
    case "lines": return uniq(scene.lines.filter((l) => l.kind === "ray").map((l) => l.to));
    case "king": return uniq(scene.marks.filter((m) => m.kind === "dot" && m.tone !== "neutral").map((m) => m.square));
    case "holes": return uniq(scene.marks.filter((m) => m.kind === "fill").map((m) => m.square));
    case "skeleton": return uniq([...scene.marks.map((m) => m.square), ...scene.lines.filter((l) => l.tone === "key").flatMap((l) => [l.from, l.to])]);
    default: return uniq(scene.marks.map((m) => m.square));
  }
}

export function gradeGuess(lens: LensId, scene: Scene, picks: Square[]): SightGrade {
  if (lens === "control") {
    // Naming all of your squares would be a chore, so only what was marked is judged.
    const mine = new Set((scene.field ?? []).flatMap((v, i) => (v > 0.15 ? [toSq(i)] : [])));
    const hits = picks.filter((s) => mine.has(s)), wrong = picks.filter((s) => !mine.has(s));
    const score = picks.length ? hits.length / picks.length : 0;
    return { score, hits, wrong, missed: [], passed: score >= 0.75 };
  }
  const all = targets(lens, scene);
  const hits = all.filter((s) => picks.includes(s)), missed = all.filter((s) => !picks.includes(s)), wrong = picks.filter((s) => !all.includes(s));
  const n = hits.length + missed.length + wrong.length;
  const score = n ? hits.length / n : 1;
  return { score, hits, missed, wrong, passed: score >= 0.75 };
}
