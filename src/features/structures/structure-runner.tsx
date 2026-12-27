"use client";
import type { RunnerProps } from "../runners";
import { StructureStudy } from "./study";

/** One structure inside a session: the picture, two questions, one plan. */
export function StructureRunner({ step, onProgress, onDone, doneLabel }: RunnerProps<"structure">) {
  return <StructureStudy key={step.structure} id={step.structure} short onProgress={onProgress} onDone={onDone} doneLabel={doneLabel} />;
}
