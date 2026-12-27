import { MOTIFS as ORDER, motifSkill, nextRung, parseMotifKey, pickUnseen, unlockedRung } from "@/core/learn";
import { loadMotifPack, loadQuiet } from "@/core/pack";
import { shuffle } from "@/core/sight/util";
import type { Attempt, Exercise, Foil, MotifId, MotifPack, QuietPosition, Rung, SkillCard, SkillKey } from "@/core/types";
import { listAttempts, listCards, getSettings } from "@/platform/db";

const rng = Math.random;

export interface Known {
  attempts: Attempt[];
  /** Every pattern position already met, whatever it was met as. */
  seen: Set<string>;
  rating: number;
}
export async function loadKnown(): Promise<Known> {
  const [attempts, cards, settings] = await Promise.all([listAttempts(), listCards(), getSettings()]);
  return { attempts, seen: seenIn(cards), rating: settings.rating };
}
const seenIn = (cards: SkillCard[]) => new Set(cards.filter((c) => c.key.startsWith("motif:")).flatMap((c) => c.seen));

/** A position not met before. When a step has run dry, any one that was not in this set. */
export function pickExercise(pack: MotifPack, rung: Rung, seen: Set<string>, used: Set<string>, rating: number): Exercise | null {
  const anchors = new Set(pack.anchors.map((a) => a.id));
  const pool = pack.exercises.filter((e) => e.rung === rung && !anchors.has(e.id) && !used.has(e.id));
  return pickUnseen(pool, seen, rating, rng) ?? pickUnseen(pool, [], rating, rng) ?? pack.exercises.find((e) => !used.has(e.id)) ?? null;
}

/**
 * Where the next exercise comes from, after the last answer in `run`. The top step opens up on the full history, the
 * same way the unlocked step is worked out. Moving back, and returning, only look at answers since the last change.
 */
export function advise(motif: MotifId, rung: Rung, before: Attempt[], run: Attempt[]): ReturnType<typeof nextRung> {
  const all = [...before, ...run].filter((a) => parseMotifKey(a.skill)?.motif === motif && a.mode !== "judge");
  const open = unlockedRung(motif, all.slice(0, -1));
  if (rung >= open && unlockedRung(motif, all) > rung) return { rung: (rung + 1) as Rung, change: "up" };
  const here = nextRung(rung, run);
  if (here.change === "back" || (here.change === "up" && rung < open)) return here;
  return { rung, change: "stay" };
}

export type MixedItem =
  | { kind: "motif"; id: string; fen: string; skill: SkillKey; ex: Exercise }
  | { kind: "foil"; id: string; fen: string; skill: SkillKey; foil: Foil }
  | { kind: "quiet"; id: string; fen: string; skill: SkillKey; quiet: QuietPosition };

/** One in four, at least one in a set of three or more. */
const emptyShare = (count: number) => (count < 3 ? 0 : Math.max(1, Math.round(count / 4)));

export async function buildMixed(skills: SkillKey[], count: number): Promise<MixedItem[]> {
  const known = await loadKnown();
  const keys = shuffle(skills.filter((k) => parseMotifKey(k)), rng);
  const packs = new Map<MotifId, MotifPack>();
  const loaded = await Promise.allSettled([...new Set(keys.map((k) => parseMotifKey(k)!.motif))].map(loadMotifPack));
  for (const r of loaded) if (r.status === "fulfilled") packs.set(r.value.motif, r.value);
  if (!packs.size) throw new Error("No pack could be read");
  const usable = keys.filter((k) => packs.has(parseMotifKey(k)!.motif));
  const quiet = await loadQuiet().catch(() => [] as QuietPosition[]);

  const used = new Set<string>();
  const items: MixedItem[] = [];
  const fresh = <T extends { id: string }>(list: T[]) => {
    const pool = list.filter((x) => !used.has(x.id));
    const unseen = pool.filter((x) => !known.seen.has(x.id));
    return shuffle(unseen.length ? unseen : pool, rng)[0] ?? null;
  };
  let empty = emptyShare(count);
  for (let i = 0; empty > 0 && i < empty * 2; i++) {
    const skill = usable[i % usable.length];
    const foils = packs.get(parseMotifKey(skill)!.motif)!.foils;
    // Quiet positions and near misses take turns, and either fills in for the other.
    const foil = i % 2 === 1 || !quiet.length ? fresh(foils) : null;
    const q = foil ? null : fresh(quiet);
    if (foil) items.push({ kind: "foil", id: foil.id, fen: foil.fen, skill, foil });
    else if (q) items.push({ kind: "quiet", id: q.id, fen: q.fen, skill, quiet: q });
    else continue;
    used.add(items.at(-1)!.id);
    if (items.length >= empty) break;
  }
  empty = items.length;
  for (let i = 0; items.length < count && i < count * 3; i++) {
    const skill = usable[i % usable.length];
    const { motif, rung } = parseMotifKey(skill)!;
    const ex = pickExercise(packs.get(motif)!, rung, known.seen, used, known.rating);
    if (!ex) continue;
    used.add(ex.id);
    items.push({ kind: "motif", id: ex.id, fen: ex.fen, skill: `motif:${motif}:${ex.rung}`, ex });
  }
  return spread(items);
}

/** Shuffled, but never the same motif twice in a row when it can be helped. */
function spread(items: MixedItem[]): MixedItem[] {
  const left = shuffle(items, rng);
  const out: MixedItem[] = [];
  const label = (x: MixedItem) => (x.kind === "motif" ? x.ex.motif : "none");
  while (left.length) {
    const i = left.findIndex((x) => !out.length || label(x) !== label(out.at(-1)!));
    out.push(...left.splice(Math.max(0, i), 1));
  }
  return out;
}

/** What to mix when nobody planned it: ideas already met at the step they have reached, or the first few ideas. */
export async function mixedSkills(max = 6): Promise<SkillKey[]> {
  const attempts = await listAttempts();
  const met = ORDER.filter((m) => attempts.some((a) => parseMotifKey(a.skill)?.motif === m));
  const base = met.length >= 3 ? met : [...met, ...ORDER.filter((m) => !met.includes(m))].slice(0, 4);
  // The ones found least often without help come first.
  const skills = base.map((m) => motifSkill(m, attempts)).sort((a, b) => (a.unprompted ?? 0.5) - (b.unprompted ?? 0.5));
  return skills.slice(0, max).map((s) => `motif:${s.motif}:${s.rung}` as SkillKey);
}
