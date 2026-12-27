/** The twelve pawn structures: picture, key squares and plans. Games and questions are added by the pack build. */
import type { Color, Line, Mark, Scene, Square, Structure, StructureId, StructurePlan, Tone } from "../types";

export type StructureContent = Omit<Structure, "games" | "questions" | "playouts">;

type Sq = Square;
const arrow = (from: Sq, to: Sq, tone: Tone = "mine"): Line => ({ from, to, tone, kind: "arrow" });
const ray = (from: Sq, to: Sq, tone: Tone = "mine"): Line => ({ from, to, tone, kind: "ray" });
const key = (square: Sq): Mark => ({ square, tone: "key", kind: "fill" });
const goal = (square: Sq): Mark => ({ square, tone: "mine", kind: "dot" });
const target = (square: Sq): Mark => ({ square, tone: "theirs", kind: "ring" });

const plan = (side: Color, title: string, text: string, marks: Mark[], lines: Line[]): StructurePlan => {
  const scene: Scene = { marks, lines };
  return { side, title, text, scene };
};

export const STRUCTURES: StructureContent[] = [
  {
    id: "carlsbad",
    name: "Carlsbad",
    picture: "White has a pawn on d4 and an open view down the c-file, Black has c6 and d5 and a half open e-file.",
    skeleton: "8/pp3ppp/2p5/3p4/3P4/4P3/PP3PPP/8",
    arises: ["Queen's Gambit Declined, Exchange", "Caro-Kann, Exchange (colours reversed)"],
    keySquares: [
      { square: "b5", tone: "mine", note: "Where White's b-pawn wants to go." },
      { square: "c6", tone: "theirs", note: "The pawn that turns weak after a trade on c6." },
      { square: "e4", tone: "key", note: "Black's knight likes it here. White also wants to push a pawn to it." },
      { square: "c4", tone: "key", note: "A good square for a black knight once White has played b4." },
    ],
    plans: [
      plan("w", "Minority attack", "Push the b-pawn to b5 and trade on c6. Black is left with a weak pawn on c6 or d5.", [target("c6"), goal("b5")], [arrow("b2", "b4"), arrow("b4", "b5"), arrow("b5", "c6")]),
      plan("w", "Push in the centre", "Play f3 and then e4 when your pieces are ready. The centre opens and your extra centre pawn starts to roll.", [key("e4")], [arrow("f2", "f3"), arrow("e3", "e4")]),
      plan("b", "Knight on e4", "Put a knight on e4 and a rook behind it on e8. Then turn your pieces toward the white king.", [key("e4")], [ray("e8", "e4"), arrow("f6", "e4")]),
      plan("b", "Block with a knight on c4", "Once White has played b4, no pawn guards c4. A knight that goes there slows the whole queenside attack.", [key("c4")], [arrow("d6", "c4")]),
    ],
  },
  {
    id: "iqp",
    name: "Isolated queen's pawn",
    picture: "White has a lone pawn on d4 with no pawns next to it, and open lines on both sides of it.",
    skeleton: "8/pp3ppp/4p3/8/3P4/8/PP3PPP/8",
    arises: ["Queen's Gambit Accepted", "Caro-Kann, Panov Attack", "Tarrasch Defence (colours reversed)", "Nimzo-Indian"],
    keySquares: [
      { square: "d5", tone: "key", note: "White wants to push here. Black wants a piece here." },
      { square: "e5", tone: "mine", note: "The d4 pawn holds a white knight on e5." },
      { square: "d4", tone: "theirs", note: "In an endgame this pawn needs a guard all the time." },
    ],
    plans: [
      plan("w", "Break with d5", "Push d4 to d5 while your pieces are active. The lines open at the moment your pieces stand better.", [key("d5")], [arrow("d4", "d5")]),
      plan("w", "Knight on e5, eyes on the king", "The d-pawn holds a knight on e5. Point your bishops and queen at the black king before pieces get traded.", [goal("e5"), target("h7")], [arrow("f3", "e5"), ray("d3", "h7")]),
      plan("b", "Put a piece on d5", "A knight on d5 stops the pawn for good. No white pawn can ever chase it away.", [key("d5")], [arrow("f6", "d5")]),
      plan("b", "Trade, then hit d4", "Every trade takes some of White's activity away. With few pieces left, d4 is simply a target.", [target("d4")], [ray("d8", "d4")]),
    ],
  },
  {
    id: "hanging-pawns",
    name: "Hanging pawns",
    picture: "White has pawns side by side on c4 and d4, with no pawns on the b-file or e-file to help them.",
    skeleton: "8/p4ppp/1p2p3/8/2PP4/8/P4PPP/8",
    arises: ["Queen's Gambit Declined, Tartakower (colours reversed)", "Queen's Indian", "Nimzo-Indian"],
    keySquares: [
      { square: "d5", tone: "mine", note: "The break White is waiting for." },
      { square: "c5", tone: "theirs", note: "If the d-pawn moves, c5 falls into Black's hands." },
      { square: "c4", tone: "key", note: "The usual target on the c-file." },
    ],
    plans: [
      plan("w", "Break with d5", "Push d5 when Black's pieces are not ready. It opens lines for your bishops and can give you a passed pawn.", [key("d5")], [arrow("d4", "d5")]),
      plan("w", "Keep them side by side", "Next to each other the pawns cover b5, c5, d5 and e5. Put your rooks behind them and a knight on e5.", [goal("b5"), goal("c5"), goal("d5"), goal("e5")], [ray("c1", "c4"), ray("d1", "d4")]),
      plan("b", "Make one pawn move", "Hit them with a pawn on b5 or e5. Once one steps forward, the other is weak and the square beside it is yours.", [target("c4"), target("d4")], [arrow("b6", "b5"), arrow("e6", "e5")]),
      plan("b", "Pile up on the two files", "Put rooks on c8 and d8 and aim at the pawns. White's pieces end up guarding instead of attacking.", [target("c4"), target("d4")], [ray("c8", "c4"), ray("d8", "d4")]),
    ],
  },
  {
    id: "french-chain",
    name: "French chain",
    picture: "White's pawns on d4 and e5 lean toward the kingside, Black's pawns on d5 and e6 lean toward the queenside.",
    skeleton: "8/pp3ppp/4p3/2ppP3/3P4/2P5/PP3PPP/8",
    arises: ["French Defence, Advance", "French Defence, Tarrasch and Steinitz", "Caro-Kann, Advance"],
    keySquares: [
      { square: "d4", tone: "theirs", note: "The foot of White's chain. Black attacks it with c5, a knight and the queen." },
      { square: "f6", tone: "key", note: "White's e5 pawn keeps a black knight off this square. Black's f-pawn can break here." },
      { square: "f5", tone: "key", note: "Black's knight often lands here. White would like a pawn on it." },
    ],
    plans: [
      plan("w", "Use the kingside room", "The e5 pawn keeps black knights off f6. Bring your queen and knight to the kingside while Black is short of room.", [goal("g4"), target("h7"), target("g7")], [ray("d3", "h7"), arrow("d1", "g4")]),
      plan("w", "Push f4 and f5", "Your chain points at the kingside, so your pawns run there. A pawn on f5 hits e6, the foot of Black's chain.", [target("e6"), goal("f5")], [arrow("f2", "f4"), arrow("f4", "f5"), arrow("f5", "e6")]),
      plan("b", "Attack the foot on d4", "Hit d4 with the c5 pawn, a knight on c6 and the queen on b6. If d4 falls, e5 falls next.", [target("d4")], [arrow("c5", "d4"), arrow("c6", "d4"), ray("b6", "d4")]),
      plan("b", "Break with f6", "The pawn on f6 hits the head of the chain. After a trade the f-file opens for your rook.", [target("e5"), goal("f6")], [arrow("f7", "f6"), arrow("f6", "e5")]),
    ],
  },
  {
    id: "caro-slav",
    name: "Caro and Slav wall",
    picture: "White has more room with a pawn on d4, Black is solid behind pawns on c6 and e6.",
    skeleton: "8/pp3ppp/2p1p3/8/2PP4/8/PP3PPP/8",
    arises: ["Caro-Kann, Classical", "Slav Defence", "Semi-Slav", "Scandinavian Defence", "Open Catalan"],
    keySquares: [
      { square: "e5", tone: "mine", note: "A fine square for a white knight." },
      { square: "c5", tone: "key", note: "Black's main freeing push goes here." },
      { square: "d5", tone: "key", note: "White's break, and the square Black's pawns watch." },
    ],
    plans: [
      plan("w", "Knight on e5", "Put a knight on e5 and keep the pieces on. Black has less room, so trades help Black.", [key("e5")], [arrow("f3", "e5")]),
      plan("w", "Break with d5", "Push d4 to d5 before Black is fully developed. More open lines help the side with more room.", [key("d5")], [arrow("d4", "d5")]),
      plan("b", "Free yourself with c5", "Push c6 to c5 and trade off the d4 pawn. White's extra room is gone and your bishop can breathe.", [target("d4"), goal("c5")], [arrow("c6", "c5"), arrow("c5", "d4")]),
      plan("b", "Free yourself with e5", "The other freeing push is e6 to e5. Prepare it with a knight on d7 and a rook on e8.", [target("d4"), goal("e5")], [arrow("e6", "e5"), arrow("d7", "e5")]),
    ],
  },
  {
    id: "maroczy",
    name: "Maroczy bind",
    picture: "White's pawns on c4 and e4 hold the d5 square like a clamp, and Black waits behind d6.",
    skeleton: "8/pp2pp1p/3p2p1/8/2P1P3/5P2/PP4PP/8",
    arises: ["Sicilian, Accelerated Dragon", "Sicilian, Kan and Taimanov", "English, Hedgehog", "Queen's Indian"],
    keySquares: [
      { square: "d5", tone: "mine", note: "Held by both pawns. A white knight loves it here." },
      { square: "b5", tone: "key", note: "Black's main break hits c4 from here." },
      { square: "c4", tone: "theirs", note: "The pawn Black presses down the c-file." },
    ],
    plans: [
      plan("w", "Knight on d5", "Both pawns hold d5, so a knight there is very strong. If Black takes it, you take back with a pawn and gain more room.", [key("d5")], [arrow("c3", "d5")]),
      plan("w", "Stop both breaks", "Black needs b5 or d5 to breathe. Keep both squares covered, avoid trades, and gain room slowly.", [key("b5"), key("d5")], [arrow("c4", "b5"), arrow("c4", "d5"), arrow("e4", "d5")]),
      plan("b", "Break with b5", "Prepare b5 with a6 and a rook on the b-file. It hits c4, the pawn that holds the clamp.", [target("c4"), goal("b5")], [arrow("a7", "a6"), arrow("b7", "b5"), arrow("b5", "c4")]),
      plan("b", "Press on c4 and trade", "Put a rook on c8 and a knight on e5 or a5. You are short of room, so each trade helps you.", [target("c4")], [ray("c8", "c4"), arrow("e5", "c4")]),
    ],
  },
  {
    id: "scheveningen",
    name: "Small centre",
    picture: "Black's pawns on d6 and e6 stand side by side, low and flexible, against White's pawn on e4.",
    skeleton: "8/1p3ppp/p2pp3/8/4P3/8/PPP2PPP/8",
    arises: ["Sicilian, Scheveningen", "Sicilian, Najdorf", "Sicilian, Taimanov", "Sicilian, Classical"],
    keySquares: [
      { square: "d5", tone: "key", note: "Black's dream push. If it works, Black is usually fine." },
      { square: "e5", tone: "mine", note: "White's break. It opens lines toward the king." },
      { square: "c4", tone: "theirs", note: "A black knight or rook often lands here." },
    ],
    plans: [
      plan("w", "Break with e5", "Play f4 and then push e4 to e5. It chases the knight on f6 and opens lines toward the king.", [key("e5")], [arrow("f2", "f4"), arrow("e4", "e5")]),
      plan("w", "Run the g-pawn", "Push g4 and g5 to chase the knight from f6. That knight is the best guard of the black king.", [target("f6"), goal("g5")], [arrow("g2", "g4"), arrow("g4", "g5"), arrow("g5", "f6")]),
      plan("b", "Break with d5", "Push d6 to d5 when it cannot be punished. It frees all your pieces at once.", [key("d5")], [arrow("d6", "d5"), arrow("d5", "e4")]),
      plan("b", "Queenside play", "Push b5, put a rook on c8 and press down the half open c-file. A knight on c4 is the dream.", [goal("c4"), target("c2")], [arrow("b7", "b5"), ray("c8", "c2")]),
    ],
  },
  {
    id: "kings-indian",
    name: "Closed King's Indian",
    picture: "The centre is locked by d5 and e4 against d6 and e5, so both sides play on the wings.",
    skeleton: "8/ppp2p1p/3p2p1/3Pp3/2P1P3/8/PP3PPP/8",
    arises: ["King's Indian, Classical", "King's Indian, Samisch", "Old Indian", "Ruy Lopez with d5"],
    keySquares: [
      { square: "c5", tone: "mine", note: "White's break. It hits d6, the foot of Black's chain." },
      { square: "f5", tone: "theirs", note: "Black's break. It hits e4, the foot of White's chain." },
      { square: "f4", tone: "key", note: "A strong square for a black knight or pawn." },
    ],
    plans: [
      plan("w", "Break with c5", "Your chain points at the queenside, so play there. Push c4 to c5 and hit d6.", [target("d6"), goal("c5")], [arrow("c4", "c5"), arrow("c5", "d6")]),
      plan("w", "Down the c-file", "After a trade on d6 the c-file is open. Put your rooks there and go for c7.", [goal("c7")], [ray("c1", "c7")]),
      plan("b", "Break with f5", "Push f7 to f5 and hit e4. Your chain points at the kingside, so your play is there.", [target("e4"), goal("f5")], [arrow("f7", "f5"), arrow("f5", "e4")]),
      plan("b", "Pawn storm", "Push f4, then g5 and g4. The centre is locked, so your pawns can run at the king.", [target("g2")], [arrow("f5", "f4"), arrow("g6", "g5"), arrow("g5", "g4")]),
    ],
  },
  {
    id: "stonewall",
    name: "Stonewall",
    picture: "Black builds a wall on light squares with d5, e6 and f5, and leaves a hole on e5.",
    skeleton: "8/pp4pp/2p1p3/3p1p2/2PP4/4P1P1/PP3P1P/8",
    arises: ["Dutch Defence, Stonewall", "Queen's Pawn, Stonewall Attack (colours reversed)", "Slav and Semi-Slav with f5"],
    keySquares: [
      { square: "e5", tone: "mine", note: "No black pawn can ever guard this square again." },
      { square: "e4", tone: "theirs", note: "Black's best square. Two pawns hold it." },
      { square: "a3", tone: "key", note: "White can offer to trade dark squared bishops from here." },
    ],
    plans: [
      plan("w", "Knight on e5", "No black pawn can chase a piece from e5. Put a knight there and back it up with the other one.", [key("e5")], [arrow("f3", "e5")]),
      plan("w", "Trade the dark squared bishops", "Black's pawns stand on light squares, so the dark ones need that bishop. Play b3 and Ba3 to trade it.", [key("a3"), target("d6")], [arrow("b2", "b3"), ray("a3", "d6")]),
      plan("b", "Knight on e4", "The d5 and f5 pawns hold e4. A knight there is the heart of your attack.", [key("e4")], [arrow("f6", "e4")]),
      plan("b", "Attack the king", "The centre is shut, so go for the king. A rook can swing from f6 to h6 and the queen can join on h4.", [target("h2")], [arrow("f6", "h6"), ray("h6", "h2")]),
    ],
  },
  {
    id: "symmetric-e5",
    name: "Symmetric e4 e5",
    picture: "Pawns on e4 and e5 face each other, with both d-pawns still at home or one step out.",
    skeleton: "8/ppp2ppp/3p4/4p3/4P3/2PP4/PP3PPP/8",
    arises: ["Italian Game", "Ruy Lopez", "Four Knights", "Petroff with d3"],
    keySquares: [
      { square: "d4", tone: "mine", note: "White's break, usually prepared by c3." },
      { square: "d5", tone: "theirs", note: "Black's break. If it works, Black has equalised." },
      { square: "f5", tone: "key", note: "A white knight here looks straight at the black king." },
    ],
    plans: [
      plan("w", "Break with d4", "Play c3 and then push to d4. You challenge e5 and take more of the centre.", [target("e5"), goal("d4")], [arrow("d3", "d4"), arrow("d4", "e5")]),
      plan("w", "Knight to f5", "Walk the queen's knight from d2 to f1, g3 and f5. From there it looks at g7 and d6.", [key("f5")], [arrow("d2", "f1"), arrow("f1", "g3"), arrow("g3", "f5")]),
      plan("b", "Break with d5", "Push d6 to d5 when e5 is safe. It frees your pieces and takes away White's edge.", [target("e4"), goal("d5")], [arrow("d6", "d5"), arrow("d5", "e4")]),
      plan("b", "Knight to f4", "Walk a knight from e7 to g6 and f4. It looks at g2 and h3.", [key("f4")], [arrow("e7", "g6"), arrow("g6", "f4")]),
    ],
  },
  {
    id: "open-centre",
    name: "Open centre",
    picture: "There are no pawns on the d-file or e-file, so rooks and bishops see all the way across.",
    skeleton: "8/ppp2ppp/8/8/8/8/PPP2PPP/8",
    arises: ["Four Knights, Scotch", "Scotch Game, Schmidt", "Petroff", "Philidor, Exchange"],
    keySquares: [
      { square: "e1", tone: "mine", note: "A rook here looks down the whole file." },
      { square: "e8", tone: "theirs", note: "Black meets it from here." },
      { square: "e7", tone: "key", note: "The seventh rank is the prize for winning the file." },
    ],
    plans: [
      plan("w", "Take the file first", "Put a rook on e1 or d1 at once. Whoever owns the file reaches the seventh rank.", [goal("e7")], [ray("e1", "e7")]),
      plan("w", "Gain time with threats", "Nothing blocks the middle, so each quick move counts. Develop with threats before Black is ready.", [target("f7"), target("h7")], [ray("c4", "f7"), ray("d3", "h7")]),
      plan("b", "Meet the rook on the file", "Put your own rook on e8 and offer a trade. With the rooks gone the position is calm.", [key("e8")], [ray("e8", "e1")]),
      plan("b", "Take squares with small pawn moves", "With no centre pawns, a pawn on c6 keeps white pieces off d5 and b5. Your pieces can then finish developing.", [key("d5"), key("b5")], [arrow("c7", "c6"), arrow("c6", "d5"), arrow("c6", "b5")]),
    ],
  },
  {
    id: "benoni",
    name: "Benoni",
    picture: "White has more pawns in the centre with d5 and e4, Black has more pawns on the queenside with c5.",
    skeleton: "8/pp3p1p/3p2p1/2pP4/4P3/8/PP3PPP/8",
    arises: ["Modern Benoni", "Fianchetto Benoni", "King's Indian with c5 and e6"],
    keySquares: [
      { square: "e5", tone: "key", note: "White wants to push here. Black wants a knight here." },
      { square: "c4", tone: "mine", note: "A white knight on c4 looks at d6." },
      { square: "b5", tone: "theirs", note: "Where Black's queenside pawns start to move." },
    ],
    plans: [
      plan("w", "Break with e5", "Push e4 to e5 with help from f4 or a rook on e1. It hits d6 and lets the d5 pawn run.", [target("d6"), goal("e5")], [arrow("e4", "e5"), arrow("e5", "d6")]),
      plan("w", "Knight to c4", "Walk a knight from f3 to d2 and c4. It presses on d6 and helps the push to e5.", [key("c4"), target("d6")], [arrow("f3", "d2"), arrow("d2", "c4"), arrow("c4", "d6")]),
      plan("b", "Roll the queenside pawns", "Play a6 and b5, then c4. You have three pawns against two on that side.", [goal("b5"), goal("c4")], [arrow("a7", "a6"), arrow("b7", "b5"), arrow("c5", "c4")]),
      plan("b", "Press on e4", "The e-file is half open for you. A rook on e8 and a bishop on g7 slow White's centre down.", [target("e4"), key("e5")], [ray("e8", "e4"), ray("g7", "e5")]),
    ],
  },
];

export const STRUCTURE_BY_ID = Object.fromEntries(STRUCTURES.map((s) => [s.id, s])) as Record<StructureId, StructureContent>;
