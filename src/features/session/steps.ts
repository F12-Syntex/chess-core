/** Words and numbers for the steps of a session. */
import { estimateMinutes, MOTIF_PLURAL } from "@/core/learn";
import { STRUCTURES } from "@/core/structures/content";
import type { Attempt, SessionPlan, SessionStep, SightDrillId } from "@/core/types";

const SIGHT_NAME: Record<SightDrillId, string> = {
  loose: "Spot loose pieces",
  contact: "See what can be won",
  delta: "See what a move changed",
  escape: "Find escape squares",
  holes: "Find holes",
  line: "Follow a line in your head",
  rebuild: "Rebuild positions",
  skeleton: "Read the pawns",
};

export function stepName(step: SessionStep): string {
  switch (step.kind) {
    case "sight":
      return SIGHT_NAME[step.drill];
    case "ladder":
      return step.motif === "remove-defender" ? "Practise removing the defender" : `Practise ${MOTIF_PLURAL[step.motif]}`;
    case "mixed":
      return "Mixed positions";
    case "structure":
      return `Pawns: ${STRUCTURES.find((s) => s.id === step.structure)?.name ?? "a structure"}`;
    case "playout":
      return "Play it out";
  }
}

/** Whole minutes, so that the rows add up to the total. */
export function stepMinutes(step: SessionStep, plan: SessionPlan, attempts: Attempt[]): number {
  const length = plan.minutes === 10 || plan.minutes === 30 ? plan.minutes : 20;
  return Math.max(1, Math.round(estimateMinutes([step], length, attempts)));
}

export function minutesLeft(plan: SessionPlan, done: number[], attempts: Attempt[]): number {
  return plan.steps.reduce((n, s, i) => (done.includes(i) ? n : n + stepMinutes(s, plan, attempts)), 0);
}

/** First step that is not finished, or -1. */
export const nextStep = (plan: SessionPlan, done: number[]): number => plan.steps.findIndex((_, i) => !done.includes(i));
