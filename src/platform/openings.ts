/**
 * A small book of openings people really play, so that games against the engine
 * reach different structures. Weights are rough and only need to feel natural.
 */
import { Chess } from "chess.js";
import type { Uci } from "@/core/types";

const LINES: [weight: number, line: string][] = [
  // 1. e4 e5
  [10, "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6"],
  [6, "e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Bc5 O-O d6"],
  [7, "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7"],
  [4, "e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6"],
  [5, "e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6"],
  [4, "e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O"],
  [4, "e4 e5 Nf3 d6 d4 exd4 Nxd4 Nf6 Nc3 Be7"],
  [3, "e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5"],
  [3, "e4 e5 Nc3 Nf6 Bc4 Nc6 d3 Bb4 Nge2 d6"],
  [2, "e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6"],
  // Sicilian
  [6, "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6"],
  [4, "e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5"],
  [4, "e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7"],
  [4, "e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6"],
  [4, "e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6"],
  [3, "e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7 Re1 e5"],
  // French
  [5, "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6"],
  [3, "e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7 e5 Nfd7"],
  [3, "e4 e6 d4 d5 exd5 exd5 Nf3 Nf6 Bd3 Bd6"],
  // Caro-Kann
  [5, "e4 c6 d4 d5 e5 Bf5 Nf3 e6 Be2 c5"],
  [3, "e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6 c3 Nf6"],
  [3, "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6"],
  // Others against 1. e4
  [4, "e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5"],
  [2, "e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O"],
  // 1. d4 d5
  [6, "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O"],
  [4, "d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7"],
  [5, "d4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5"],
  [3, "d4 d5 c4 c6 Nf3 Nf6 e3 e6 Nc3 Nbd7"],
  [3, "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5"],
  [8, "d4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6"],
  [4, "d4 d5 Nf3 Nf6 e3 e6 Bd3 c5 c3 Nc6"],
  // Indian defences and the Dutch
  [5, "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O"],
  [4, "d4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5"],
  [3, "d4 Nf6 c4 e6 Nf3 b6 g3 Bb7 Bg2 Be7"],
  [3, "d4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6"],
  [4, "d4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O Be2 d6"],
  [2, "d4 f5 g3 Nf6 Bg2 e6 Nf3 d5 O-O Bd6"],
  // Flank openings
  [3, "c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6"],
  [2, "c4 c5 Nf3 Nf6 Nc3 Nc6 g3 g6 Bg2 Bg7"],
  [3, "Nf3 d5 g3 Nf6 Bg2 e6 O-O Be7 d3 O-O"],
];

/** Position without move counters, so that transpositions meet. */
export function positionKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

let book: Map<string, Map<Uci, number>> | null = null;

function buildBook(): Map<string, Map<Uci, number>> {
  const out = new Map<string, Map<Uci, number>>();
  for (const [weight, line] of LINES) {
    const chess = new Chess();
    for (const san of line.split(" ")) {
      const key = positionKey(chess.fen());
      const move = chess.move(san);
      const moves = out.get(key) ?? new Map<Uci, number>();
      moves.set(move.lan, (moves.get(move.lan) ?? 0) + weight);
      out.set(key, moves);
    }
  }
  return out;
}

export function bookMoves(fen: string): { uci: Uci; weight: number }[] {
  book ??= buildBook();
  const moves = book.get(positionKey(fen));
  return moves ? [...moves].map(([uci, weight]) => ({ uci, weight })) : [];
}
