import type { SightDrill, SightDrillId } from "../types";

export const SIGHT_DRILLS: SightDrill[] = [
  {
    id: "loose", name: "Loose pieces", lens: "loose",
    trains: "Noticing which pieces nobody is looking after, because most tactics start there.",
    prompt: "Tap every piece that nobody defends, on both sides. There may be none.",
  },
  {
    id: "contact", name: "Winning captures", lens: "tension",
    trains: "Seeing what can be taken at a profit before you think about plans.",
    prompt: "Tap everything you can win by capturing it now.",
  },
  {
    id: "delta", name: "What changed", lens: "tension",
    trains: "Reading what a move did, both what it attacks and what it stopped protecting.",
    prompt: "Tap what the last move newly attacks and what it left unprotected.",
  },
  {
    id: "escape", name: "Escape squares", lens: "king",
    trains: "Seeing where a king can run, which is how mating nets become visible.",
    prompt: "Tap every square the king can step to.",
  },
  {
    id: "holes", name: "Holes", lens: "holes",
    trains: "Finding the squares where a piece of yours can never be chased away by a pawn.",
    prompt: "Tap the holes in their camp.",
  },
  {
    id: "line", name: "Follow the line", lens: "lines",
    trains: "Keeping the board clear in your head while the pieces move.",
    prompt: "Follow the moves in your head, then answer.",
  },
  {
    id: "rebuild", name: "Rebuild the position", lens: "control",
    trains: "Remembering pieces as groups that work together instead of one by one.",
    prompt: "Look at the position, then put the missing pieces back.",
  },
  {
    id: "skeleton", name: "Pawns only", lens: "skeleton",
    trains: "Reading the pawns on their own, since they decide where the pieces belong.",
    prompt: "Look only at the pawns, then answer.",
  },
];

export function getDrill(id: SightDrillId): SightDrill {
  const found = SIGHT_DRILLS.find((d) => d.id === id);
  if (!found) throw new Error(`Unknown drill: ${id}`);
  return found;
}
