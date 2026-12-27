/** What a step asks you to do, in one or two sentences, before you start it. */
import { MOTIF_BY_ID } from "@/core/motifs/content";
import { getDrill } from "@/core/sight/drills";
import type { SessionStep } from "@/core/types";

export function stepTask(step: SessionStep): string {
  switch (step.kind) {
    case "sight":
      return `${step.count} positions. ${getDrill(step.drill).prompt}`;
    case "ladder":
      return `${MOTIF_BY_ID[step.motif].idea} You get ${step.count} positions where it works. Find the move and play it on the board.`;
    case "mixed":
      return `${step.count} positions, and nobody says what is in them. Play the best move, or say there is nothing special.`;
    case "structure":
      return "Look at where the pawns stand, answer a couple of questions, and learn one plan that fits them.";
    case "playout":
      return "Play a position from here against the computer. It plays at your level.";
  }
}
