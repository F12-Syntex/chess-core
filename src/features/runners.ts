/**
 * A runner fills the whole sheet (it renders its own Stage) and works through one session step.
 * Screens use runners on their own; the daily session plays several in a row.
 */
import type { SessionStep } from "@/core/types";

export type StepOf<K extends SessionStep["kind"]> = Extract<SessionStep, { kind: K }>;

export interface StepSummary {
  correct: number;
  total: number;
  /** One plain sentence about what the results show. Never praise, always information. */
  headline: string;
}

export interface RunnerProps<K extends SessionStep["kind"]> {
  step: StepOf<K>;
  /** 0..1 within this step. */
  onProgress?: (p: number) => void;
  /** Called once, when the user leaves the last item. */
  onDone: (s: StepSummary) => void;
  /** Label of the button that ends the step, "Next" inside a session, "Done" elsewhere. */
  doneLabel?: string;
}
