/**
 * Questions per structure. Squares are written for the skeleton (White has White's pawns) and
 * mirrored when a game has colours reversed. {R} is the side with White's role, {O} the other side.
 */
import type { Square, StructureId } from "../../src/core/types";

export interface Template {
  /** Who is asked: "w" is the side with White's pawns in the skeleton. */
  role: "w" | "b";
  piece: string;
  to: Square[];
  /** Pawn moves straight ahead only. */
  push?: boolean;
  prompt: string;
  explain: string;
  /** Used instead of `explain` when only this square is right. */
  only?: Partial<Record<Square, string>>;
  /** Pieces that must stand there for the words to be true. "O" is the other side, "R" the side with White's role. */
  need?: { square: Square; who: "R" | "O"; piece?: string }[];
}

const t = (role: "w" | "b", piece: string, to: Square[], prompt: string, explain: string, extra: Pick<Template, "only" | "need"> = {}): Template => ({
  role,
  piece,
  to,
  prompt,
  explain,
  ...(piece === "p" ? { push: true } : {}),
  ...extra,
});

export const TEMPLATES: Record<StructureId, Template[]> = {
  carlsbad: [
    t("w", "p", ["b4", "b5"], "{R} attacks on the queenside. Where does the b-pawn go now?", "The b-pawn heads for {b5}, to trade on {c6} and leave {O} with a weak pawn.", { need: [{ square: "c6", who: "O", piece: "p" }] }),
    t("w", "p", ["e4"], "{R} wants to open the centre. Which square does the pawn go to?", "The push to {e4} hits {d5} and opens the middle for {R}'s pieces."),
    t("b", "n", ["e4"], "Which central square is best for {O}'s knight?", "The {d5} pawn holds {e4}, and from there the knight looks at {R}'s kingside."),
  ],
  iqp: [
    t("w", "p", ["d5"], "{R} wants to open the game. Which square does the d-pawn go to?", "The push to {d5} opens lines while {R}'s pieces are active, and the lone pawn is no longer a worry."),
    t("w", "n", ["e5"], "Which square does the {d4} pawn hold for {R}'s knight?", "A knight on {e5} is held by the d-pawn and points at {f7} and {g6}."),
    t("b", "n", ["d5"], "Where does {O} put a knight to stop the lone pawn?", "A knight on {d5} blocks the pawn, and no {R} pawn can ever chase it away."),
  ],
  "hanging-pawns": [
    t("w", "p", ["d5"], "{R} wants to break through. Which square does the d-pawn go to?", "The push to {d5} opens lines and can give {R} a passed pawn."),
    t("w", "n", ["e5"], "Which square do the pawns hold for {R}'s knight?", "The {d4} pawn holds {e5}, and a knight there looks at both wings."),
    t("b", "p", ["b5", "e5", "c5"], "{O} wants to break up the pair of pawns. Which square does a pawn go to?", "A pawn hit makes one of the pair step forward or trade, and the one left behind is weak."),
    t("b", "r", ["c8", "d8"], "Where does {O}'s rook press on the pair of pawns?", "The rook lines up with one of the two pawns, so {R} has to keep guarding it."),
  ],
  "french-chain": [
    t("b", "p", ["f6", "f5"], "{O} wants room on the kingside. Where does the f-pawn go?", "The f-pawn takes on {R}'s space. On {f6} it hits {e5}, on {f5} it shuts the kingside.", {
      only: { f6: "The pawn on {f6} hits {e5}, the head of {R}'s chain, and opens the f-file.", f5: "The pawn on {f5} shuts the kingside and gains some room there." },
    }),
    t("b", "p", ["c5", "c4"], "Where does {O}'s c-pawn go now?", "On {c5} the pawn hits {d4}, the foot of the chain. On {c4} it closes the queenside and gains room.", {
      only: { c5: "The pawn on {c5} hits {d4}, the foot of {R}'s chain.", c4: "The pawn on {c4} gains room on the queenside, where {O}'s chain points." },
    }),
    t("w", "p", ["f4", "f5"], "{R}'s chain points at the kingside. Where does the f-pawn go?", "The f-pawn runs to {f5} to hit {e6}, the foot of {O}'s chain."),
    t("b", "n", ["f5"], "The {f6} square is covered. Where does {O}'s knight stand well instead?", "From {f5} the knight hits {d4}, and pawns on {e6} and {d5} keep it steady."),
  ],
  "caro-slav": [
    t("b", "p", ["c5"], "{O} wants to free the position. Where does the c-pawn go?", "The push to {c5} hits {d4} and takes away {R}'s extra room."),
    t("b", "p", ["e5"], "{O} wants to free the position in the centre. Where does the e-pawn go?", "The push to {e5} hits {d4} and gives {O}'s pieces more room."),
    t("w", "n", ["e5"], "Which square is best for {R}'s knight?", "The {d4} pawn holds {e5}, and {O} has less room to chase the knight away."),
    t("w", "p", ["d5"], "{R} has more room. Where does the d-pawn break?", "The push to {d5} opens the centre while {O} is still tucked in."),
  ],
  maroczy: [
    t("w", "n", ["d5"], "Which square do {R}'s pawns hold for a knight?", "The pawns on {c4} and {e4} both hold {d5}, so a knight there is hard to shift."),
    t("b", "p", ["b5"], "{O} wants to break the clamp. Where does the b-pawn go?", "The push to {b5} hits {c4}, the pawn that keeps {O} short of room."),
    t("b", "r", ["c8"], "Where does {O}'s rook press on the clamp?", "From {c8} the rook looks down the half open file at {c4}."),
    t("b", "n", ["e5", "c5", "a5"], "Where does {O}'s knight work against {c4} or {e4}?", "From here the knight hits one of the two pawns that hold the clamp.", {
      only: { e5: "From {e5} the knight hits {c4}, one of the two pawns that hold the clamp.", c5: "From {c5} the knight hits {e4}, one of the two pawns that hold the clamp.", a5: "From {a5} the knight hits {c4}, one of the two pawns that hold the clamp." },
    }),
  ],
  scheveningen: [
    t("w", "p", ["e5"], "{R} wants to open lines. Which square does the e-pawn go to?", "The push to {e5} hits {d6} and opens lines toward {O}'s king."),
    t("b", "p", ["d5"], "{O}'s dream push frees everything. Where does the d-pawn go?", "The push to {d5} hits {e4} and gives all of {O}'s pieces room."),
    t("w", "p", ["g4", "g5"], "{R} wants to chase the knight from {f6}. Where does the g-pawn go?", "The g-pawn runs to {g5} to push away the knight that guards {O}'s king.", { need: [{ square: "f6", who: "O", piece: "n" }] }),
    t("b", "p", ["b5", "b4"], "{O} plays on the queenside. Where does the b-pawn go?", "The b-pawn gains room and can drive a knight away from {c3}."),
  ],
  "kings-indian": [
    t("w", "p", ["c5"], "{R}'s chain points at the queenside. Where does the c-pawn break?", "The push to {c5} hits {d6}, the foot of {O}'s chain."),
    t("b", "p", ["f5"], "{O}'s chain points at the kingside. Where does the f-pawn break?", "The push to {f5} hits {e4}, the foot of {R}'s chain."),
    t("b", "n", ["f4", "c5"], "Where does {O}'s knight find a strong square?", "From {f4} the knight looks at {g2} and {d3}. From {c5} it hits {e4} and {d3}.", {
      only: { f4: "From {f4} the knight looks at {g2} and {d3}, right next to {R}'s camp.", c5: "From {c5} the knight hits {e4} and looks at {d3}." },
    }),
  ],
  stonewall: [
    t("w", "n", ["e5"], "The wall leaves a hole. Which square belongs to {R}'s knight?", "{O}'s d-pawn and f-pawn have already gone past, so a knight on {e5} is very hard to chase away."),
    t("b", "n", ["e4"], "Which square does the wall hold for {O}'s knight?", "The pawns on {d5} and {f5} hold {e4}, and the knight points at {R}'s king."),
    t("w", "p", ["f3"], "{R} wants to chase a piece from {e4} and break the wall. Where does the f-pawn go?", "The pawn on {f3} takes {e4} away and prepares a push there.", { need: [{ square: "e4", who: "O" }] }),
  ],
  "symmetric-e5": [
    t("w", "p", ["d4"], "{R} wants more of the centre. Where does the d-pawn go?", "The push to {d4} hits {e5} and opens the middle."),
    t("b", "p", ["d5"], "{O} wants to free the position. Where does the d-pawn go?", "The push to {d5} hits {e4} and gives {O} an equal share of the centre."),
    t("w", "n", ["f5", "g3", "f1"], "{R}'s knight is walking to the kingside. Which square is next?", "The walk ends on {f5}, where the knight looks at {g7} and {d6}."),
    t("b", "n", ["f4", "g6"], "{O}'s knight is walking to the kingside. Which square is next?", "The walk ends on {f4}, where the knight looks at {g2} and {h3}."),
  ],
  "open-centre": [
    t("w", "r", ["e1", "d1"], "The middle is empty. Where does {R}'s rook belong?", "A rook on an open file controls the way into {O}'s camp."),
    t("b", "r", ["e8", "d8"], "The middle is empty. Where does {O}'s rook belong?", "The rook meets {R} on the open file, so nobody gets to the seventh rank for free."),
    t("b", "p", ["c6"], "{O} wants to keep pieces away from {d5} and {b5}. Which pawn move does that?", "The pawn on {c6} covers {d5} and {b5}, and {O} can finish developing in peace."),
  ],
  benoni: [
    t("w", "p", ["e5"], "{R} has more pawns in the centre. Where is the break?", "The push to {e5} hits {d6} and lets the {d5} pawn run."),
    t("w", "n", ["c4", "d2"], "{R}'s knight is heading for its best square. Which square is next?", "The knight goes over {d2} to {c4}, where it presses on {d6}."),
    t("b", "p", ["b5"], "{O} has more pawns on the queenside. Where does the b-pawn go?", "The push to {b5} sets the queenside pawns rolling and takes {c4} from a knight."),
    t("b", "n", ["e5"], "Which central square does {O}'s knight want?", "On {e5} the knight blocks {R}'s break and looks at {c4} and {d3}."),
  ],
};

/** Moves that show the typical plans. Games that contain them come first. */
export const THEMATIC: Record<StructureId, { role: "w" | "b"; piece: string; to: Square[] }[]> = Object.fromEntries(
  Object.entries(TEMPLATES).map(([id, list]) => [id, list.map(({ role, piece, to }) => ({ role, piece, to }))]),
) as Record<StructureId, { role: "w" | "b"; piece: string; to: Square[] }[]>;
