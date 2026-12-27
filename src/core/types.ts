/**
 * Shared contracts. Every module and screen builds against this file.
 * Square index convention everywhere: 0 = a8, 7 = h8, 56 = a1, 63 = h1.
 */
import type { Color, PieceSymbol, Square } from "chess.js";
export type { Color, PieceSymbol, Square };

export type Uci = string; // "e2e4", "e7e8q"

/* ------------------------------------------------------------------ */
/* Scene: the single overlay protocol the board knows how to draw.      */
/* Lenses, drills, motif explanations and review all produce Scenes.    */
/* ------------------------------------------------------------------ */

/** Colour carries meaning only. mine = side being trained, theirs = opponent. */
export type Tone = "mine" | "theirs" | "key" | "good" | "bad" | "neutral";

export interface Mark {
  square: Square;
  tone: Tone;
  /** ring: outline round the square, fill: tinted square, dot: small centre dot, glow: soft halo behind the piece */
  kind: "ring" | "fill" | "dot" | "glow";
  /** 0..1, defaults to 1 */
  weight?: number;
  /** Very short label drawn in the square corner, e.g. "2 v 1" */
  label?: string;
}

export interface Line {
  from: Square;
  to: Square;
  tone: Tone;
  /** arrow: move or threat, ray: clear line, xray: line continuing behind a piece (dashed), link: undirected relation */
  kind: "arrow" | "ray" | "xray" | "link";
  weight?: number;
}

export interface Scene {
  /** 64 values, -1..1. +1 = fully controlled by the `mine` side, -1 = by the `theirs` side. */
  field?: number[];
  marks: Mark[];
  lines: Line[];
  /** Squares whose pieces fade back so the rest reads first. */
  dim?: Square[];
}

/* ------------------------------------------------------------------ */
/* Lenses                                                              */
/* ------------------------------------------------------------------ */

export type LensId =
  | "control" // who owns each square, as a continuous field
  | "loose" // undefended and under-defended pieces
  | "tension" // every capture currently available, both sides
  | "lines" // slider lines, including what sits behind the first piece
  | "holes" // squares no pawn can ever defend again, and outposts on them
  | "king" // king zone: attackers, defenders, escape squares
  | "skeleton"; // pawns only

export interface Lens {
  id: LensId;
  name: string;
  /** What to ask yourself while looking through it. */
  question: string;
  /** Single key that toggles it, "1".."7" */
  key: string;
  compute(fen: string, perspective: Color): Scene;
}

/* ------------------------------------------------------------------ */
/* Sight drills (perception training: answer first, lens reveals after) */
/* ------------------------------------------------------------------ */

export type SightDrillId =
  | "loose" // tap every loose piece
  | "contact" // tap every piece of theirs you can capture right now for free or for profit
  | "delta" // a move was just played: tap everything it now attacks or leaves unprotected
  | "escape" // tap every square the king can go to
  | "holes" // tap the holes in their camp
  | "line" // follow moves in your head, then say where a piece stands or what is attacked
  | "rebuild" // see a position briefly, rebuild it
  | "skeleton"; // see pawns only, name the structure or the side with the space

export interface SightDrill {
  id: SightDrillId;
  name: string;
  /** One sentence on what this trains. */
  trains: string;
  prompt: string;
  /** Which lens reveals the answer. */
  lens: LensId;
}

export type SightAnswer =
  | { kind: "squares"; squares: Square[] }
  | { kind: "choice"; options: string[]; correct: number }
  | { kind: "rebuild"; pieces: { square: Square; type: PieceSymbol; color: Color }[] };

export interface SightItem {
  id: string;
  drill: SightDrillId;
  /** Position shown while answering (for `line`: the START position, which stays on the board). */
  fen: string;
  orientation: Color;
  prompt: string;
  answer: SightAnswer;
  /** For `delta`: the move that was just played, and the position before it. */
  setup?: { fenBefore: string; uci: Uci; san: string };
  /** For `line`: moves to follow mentally, SAN. */
  sanLine?: string[];
  /** For `line`: position after the line, for the reveal. */
  fenAfter?: string;
  /** For `rebuild`: how long the position is visible. */
  exposeMs?: number;
  reveal: Scene;
  /** One plain sentence shown with the reveal. */
  explain: string;
}

export interface SightGrade {
  /** 0..1 */
  score: number;
  hits: Square[];
  missed: Square[];
  wrong: Square[];
  passed: boolean;
}

/* ------------------------------------------------------------------ */
/* Motifs and the transfer ladder                                      */
/* ------------------------------------------------------------------ */

export type MotifId =
  | "hanging"
  | "fork"
  | "pin"
  | "skewer"
  | "discovered"
  | "double-check"
  | "remove-defender"
  | "deflection"
  | "attraction"
  | "trapped"
  | "back-rank"
  | "intermezzo"
  | "xray"
  | "promotion";

export interface MotifRole {
  /** "attacker", "target", "screen", "defender", "blocker" ... */
  id: string;
  label: string;
  tone: Tone;
}

export interface Motif {
  id: MotifId;
  name: string;
  /** The idea in one sentence, no jargon. */
  idea: string;
  /** The visual cue that should make you look for it. */
  cue: string;
  /** The question to ask on the board. */
  question: string;
  /** Why it fails when it fails. */
  trap: string;
  roles: MotifRole[];
}

export type Phase = "opening" | "middlegame" | "endgame";

/** Rung 0 is the clearest example. Rung 4 looks nothing like it, but the idea is the same. */
export type Rung = 0 | 1 | 2 | 3 | 4;

export interface Exercise {
  id: string;
  motif: MotifId;
  /** Position with the solver to move. */
  fen: string;
  /** Solver to move first, then alternating. */
  line: Uci[];
  /** Opponent's move that led here, animated on load. */
  setup?: { fenBefore: string; uci: Uci };
  rating: number;
  rung: Rung;
  /** 0..1, measured difference from the motif's anchor position. */
  distance: number;
  /** What changed compared with the anchor, plain words: "knight instead of queen", "other wing", "endgame", "hidden behind a quiet move". */
  changed: string[];
  phase: Phase;
  /** Ply index into `line` where the motif itself happens. */
  keyPly: number;
  /** Role id -> squares, on the board right AFTER the key ply is played. */
  roles: Record<string, Square[]>;
  structure?: StructureId;
}

/** The motif looks available but fails. The learner decides: does it work here? */
export interface Foil {
  id: string;
  motif: MotifId;
  fen: string;
  tempting: Uci;
  /** Moves after the tempting move that refute it. */
  refutation: Uci[];
  /** A sound move instead. */
  better: Uci;
  /** Plain sentence: what was different this time. */
  why: string;
  rating: number;
}

/** No tactic here. Used so that mixed sets never promise one. */
export interface QuietPosition {
  id: string;
  fen: string;
  /** Good moves with centipawn loss, best first (all within 30cp). */
  good: { uci: Uci; loss: number }[];
  structure?: StructureId;
}

export interface MotifPack {
  motif: MotifId;
  /** Two clear examples for side by side comparison. */
  anchors: [Exercise, Exercise];
  exercises: Exercise[];
  foils: Foil[];
}

/* ------------------------------------------------------------------ */
/* Structures                                                          */
/* ------------------------------------------------------------------ */

export type StructureId =
  | "carlsbad"
  | "iqp"
  | "hanging-pawns"
  | "french-chain"
  | "caro-slav"
  | "maroczy"
  | "scheveningen"
  | "kings-indian"
  | "stonewall"
  | "symmetric-e5"
  | "open-centre"
  | "benoni";

export interface StructurePlan {
  side: Color;
  title: string;
  /** Two sentences at most. */
  text: string;
  /** Drawn on the skeleton. */
  scene: Scene;
}

export interface StructureGame {
  id: string;
  fen: string;
  white: string;
  black: string;
  event: string;
  year: number;
  moveNo: number;
  /** What was played next, SAN. */
  continuation: string[];
  result: "1-0" | "0-1" | "1/2-1/2";
}

/** Same skeleton, new pieces: where does the break or the piece belong? */
export interface StructureQuestion {
  id: string;
  fen: string;
  side: Color;
  prompt: string;
  /** Accept any of these squares. */
  squares: Square[];
  explain: string;
}

export interface Structure {
  id: StructureId;
  name: string;
  /** One sentence that gives the picture. */
  picture: string;
  /** Pawns only (kings omitted), placement field of a FEN. */
  skeleton: string;
  arises: string[];
  keySquares: { square: Square; tone: Tone; note: string }[];
  plans: StructurePlan[];
  games: StructureGame[];
  questions: StructureQuestion[];
  /** Balanced positions to play out against the engine. */
  playouts: { fen: string; side: Color }[];
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export interface EngineLine {
  /** Centipawns, always from White's point of view. Undefined when mate is set. */
  cp?: number;
  /** Moves to mate, positive = White mates. */
  mate?: number;
  pv: Uci[];
}

export interface Analysis {
  fen: string;
  depth: number;
  lines: EngineLine[];
  final: boolean;
}

export interface AnalyseOptions {
  depth?: number;
  movetime?: number;
  multipv?: number;
  signal?: AbortSignal;
  onInfo?: (a: Analysis) => void;
}

export interface EngineClient {
  ready(): Promise<void>;
  /** Queued. An aborted request resolves with the best analysis so far, or rejects with AbortError if none. */
  analyse(fen: string, opts: AnalyseOptions): Promise<Analysis>;
  /** Human-like move at roughly this rating (600..2600). */
  play(fen: string, rating: number, signal?: AbortSignal, aims?: readonly MotifId[]): Promise<Uci>;
  dispose(): void;
}

/* ------------------------------------------------------------------ */
/* Games and review                                                    */
/* ------------------------------------------------------------------ */

export type Verdict = "best" | "good" | "inaccuracy" | "mistake" | "blunder";

export interface ReviewedMove {
  ply: number;
  san: string;
  uci: Uci;
  fenBefore: string;
  fenAfter: string;
  color: Color;
  /** White's win percentage 0..100 before and after the move. */
  winBefore: number;
  winAfter: number;
  cp?: number;
  mate?: number;
  best: Uci;
  bestLine: Uci[];
  /** Reply line that punishes the move played. */
  punish: Uci[];
  verdict: Verdict;
  accuracy: number;
}

/** A turning point worth training on. */
export interface Moment {
  ply: number;
  /** missed: you had something. allowed: you let them have something. */
  kind: "missed" | "allowed";
  motif: MotifId | null;
  /** Which lens would have shown it. */
  lens: LensId;
  swing: number;
  text: string;
}

export interface GameRecord {
  id: string;
  createdAt: number;
  source: "played" | "imported" | "playout";
  pgn: string;
  white: string;
  black: string;
  /** The side the user had. */
  userColor: Color;
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  opponentRating?: number;
  startFen?: string;
  structure?: StructureId;
  /** Times the user held the lens key during the game. */
  blinks?: number;
  review?: { moves: ReviewedMove[]; moments: Moment[]; accuracy: { w: number; b: number } };
}

/* ------------------------------------------------------------------ */
/* Learning state                                                      */
/* ------------------------------------------------------------------ */

/** What a memory card is about. Reviews always bring a NEW position for the same key. */
export type SkillKey =
  | `motif:${MotifId}:${Rung}`
  | `sight:${SightDrillId}`
  | `structure:${StructureId}`;

export interface Attempt {
  id?: number;
  at: number;
  skill: SkillKey;
  /** Exercise, foil, quiet or sight item id. */
  itemId: string;
  mode: "ladder" | "judge" | "mixed" | "sight" | "structure" | "game";
  correct: boolean;
  score: number;
  ms: number;
  /** Lens or hint was used. */
  assisted: boolean;
}

export interface SkillCard {
  key: SkillKey;
  /** Serialised ts-fsrs card. */
  fsrs: unknown;
  due: number;
  seen: string[];
}

export interface MotifSkill {
  motif: MotifId;
  /** Highest rung unlocked, 0..4. */
  rung: Rung;
  /** Accuracy per rung 0..1, null when untested. */
  accuracy: (number | null)[];
  /** 0..100. How well the idea survives when the position changes. */
  transfer: number | null;
  /** Median ms to first move on correct unassisted answers. */
  speed: number | null;
  /** Correct rate when nobody said the motif was there. */
  unprompted: number | null;
}

export type SessionStep =
  | { kind: "sight"; drill: SightDrillId; count: number; reason: string }
  | { kind: "ladder"; motif: MotifId; rung: Rung; count: number; reason: string }
  | { kind: "mixed"; skills: SkillKey[]; count: number; reason: string }
  | { kind: "structure"; structure: StructureId; reason: string }
  | { kind: "playout"; fen: string; side: Color; reason: string; motif?: MotifId; structure?: StructureId };

export interface SessionPlan {
  date: string; // YYYY-MM-DD local
  minutes: number;
  steps: SessionStep[];
}

export interface Settings {
  theme: "light" | "dark" | "system";
  rating: number;
  sound: boolean;
  sessionMinutes: 10 | 20 | 30;
  pieceSet: "cut" | "classic";
  showCoordinates: boolean;
  engineDepth: number;
  /** Pause before a move that throws the game away, and ask to look again. */
  lookAgain: boolean;
  reducedMotion: boolean;
  /** How Today and Tactics are laid out. */
  todayLook: "focus" | "plan" | "overview";
  tacticsLook: "list" | "pictures";
  onboarded: boolean;
  displayName: string;
  /** Names on the sites games are fetched from. Empty means off. */
  lichess: string;
  chesscom: string;
  /** Review new games in the background. */
  autoReview: boolean;
}
