/** Test positions: known openings, sensible playouts and random playouts. All legal and reproducible. */
import { Chess } from "chess.js";
import { rankMoves } from "./moves";
import { seededRng } from "./util";

export const OPENINGS = [
  "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3 h6 Nbd2",
  "d4 d5 c4 e6 Nc3 Nf6 cxd5 exd5 Bg5 Be7 e3 O-O Bd3 Nbd7 Qc2 Re8 Nf3 Nf8 O-O c6 Rab1",
  "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be2 e6 O-O Be7 f4 O-O Be3 Nc6 Qe1",
  "d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7 f3 f5",
  "e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6 a3 Nh6 b4 cxd4 cxd4 Nf5 Bb2",
  "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3",
  "d4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5 O-O a6 dxc5 Qxd1 Rxd1 Bxc5",
  "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Na5 Bc2 c5 d4 Qc7",
  "c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 Nf3 Nc6 O-O Be7 d3 O-O a3 Be6 b4 f6",
  "e4 c5 c3 d5 exd5 Qxd5 d4 Nf6 Nf3 e6 Bd3 Nc6 O-O cxd4 cxd4 Be7 Nc3 Qd6",
];

let cached: { calm: string[]; wild: string[] } | null = null;

export function testFens() {
  if (cached) return cached;
  const rng = seededRng(7);
  const calm: string[] = [];
  const wild: string[] = [];
  for (const o of OPENINGS) {
    const c = new Chess();
    o.split(" ").forEach((m, i) => {
      c.move(m);
      if (i > 5 && i % 5 === 0) calm.push(c.fen());
    });
    calm.push(c.fen());
    for (let i = 0; i < 44 && !c.isGameOver(); i++) {
      c.move(rankMoves(c, rng)[0]);
      if (i % 4 === 3 && !c.isGameOver()) calm.push(c.fen());
    }
  }
  while (wild.length < 80) {
    const c = new Chess();
    const stop = 10 + Math.floor(rng() * 90);
    for (let i = 0; i < stop && !c.isGameOver(); i++) {
      const m = c.moves();
      c.move(m[Math.floor(rng() * m.length)]);
    }
    if (!c.isGameOver()) wild.push(c.fen());
  }
  return (cached = { calm, wild });
}
