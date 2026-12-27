import { Rating, createEmptyCard, fsrs, type Card } from "ts-fsrs";
import type { Attempt, SkillCard, SkillKey } from "../types";

/** No fuzz and no steps of a few minutes: an idea comes back tomorrow at the earliest, in a new position. */
const scheduler = fsrs({ request_retention: 0.9, enable_fuzz: false, enable_short_term: false });
const SEEN_LIMIT = 500;

/** Dates become numbers so the card survives any storage. */
const pack = (c: Card) => ({ ...c, due: +c.due, last_review: c.last_review ? +c.last_review : undefined });
function unpack(stored: unknown): Card {
  const c = stored as Card;
  return { ...c, due: new Date(c.due), last_review: c.last_review ? new Date(c.last_review) : undefined };
}

export function newCard(key: SkillKey, now: number): SkillCard {
  return { key, fsrs: pack(createEmptyCard(new Date(now))), due: now, seen: [] };
}

/** Wrong is Again, right with help is Hard, right alone is Good, right alone and quick is Easy. */
export function ratingFor(a: Attempt): Rating.Again | Rating.Hard | Rating.Good | Rating.Easy {
  if (!a.correct) return Rating.Again;
  if (a.assisted) return Rating.Hard;
  return a.ms > 0 && a.ms <= 6000 && a.score >= 1 ? Rating.Easy : Rating.Good;
}

/** Returns a new card. The item is remembered so it is never shown again for this skill. */
export function applyAttempt(card: SkillCard, attempt: Attempt, now: number): SkillCard {
  const { card: next } = scheduler.next(unpack(card.fsrs), new Date(now), ratingFor(attempt));
  const seen = [...card.seen.filter((id) => id !== attempt.itemId), attempt.itemId].slice(-SEEN_LIMIT);
  return { key: card.key, fsrs: pack(next), due: +next.due, seen };
}
