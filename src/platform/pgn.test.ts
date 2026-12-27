import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { exportPgn, importPgn, sideOf, toGameRecord } from "./pgn";

const CHESSCOM = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.11.02"]
[White "ann"]
[Black "ben"]
[Result "1-0"]
[WhiteElo "1212"]
[BlackElo "1240"]
[UTCDate "2026.11.02"]
[UTCTime "18:30:05"]

1. e4 {[%clk 0:09:58.3]} 1... e5 {[%clk 0:09:55]} 2. Qh5 {[%clk 0:09:50]} 2... Nc6 3. Bc4 Nf6?? {[%clk 0:09:01]} 4. Qxf7# {[%clk 0:09:40]} 1-0`;

const LICHESS = `[Event "Rated game"]
[White "x"]
[Black "y"]
[Result "0-1"]

1. d4 { [%eval 0.17] [%clk 0:03:00] } 1... d5 $1 2. c4 ( 2. Nf3 Nf6 ( 2... c5 {deep} 3. e3 ) 3. Bf4 ) 2... e6 ; to the end of the line e4 e5
% an escaped line 3. a4
3. Nc3 c5 0-1
`;

describe("importPgn", () => {
  it("reads several games with clocks, comments, glyphs and nested variations", () => {
    const { games, errors } = importPgn(`\uFEFF${CHESSCOM}\r\n\r\n${LICHESS}`);
    expect(errors).toEqual([]);
    expect(games).toHaveLength(2);
    expect(games[0].moves.map((m) => m.san)).toEqual(["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"]);
    expect(games[0].moves[0]).toEqual({ san: "e4", uci: "e2e4", clock: 598.3 });
    expect(games[0].moves[3].clock).toBeUndefined();
    expect(games[1].moves.map((m) => m.san)).toEqual(["d4", "d5", "c4", "e6", "Nc3", "c5"]);
    expect(games[1].moves[0].clock).toBe(180);
    expect(games[1].result).toBe("0-1");
  });

  it("splits games that have no headers, and reads tight move numbers and zero castling", () => {
    const { games } = importPgn("1.e4 e5 2.Nf3 Nc6 3.Bc4 Bc5 4.0-0 * 1.d4 d5 1/2-1/2");
    expect(games.map((g) => g.moves.length)).toEqual([7, 2]);
    expect(games[0].moves[6]).toMatchObject({ san: "O-O", uci: "e1g1" });
    expect(games[1].result).toBe("1/2-1/2");
  });

  it("starts from a custom position with Black to move", () => {
    const fen = "4k3/8/8/8/8/8/4p3/K7 b - - 0 40";
    const { games } = importPgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n40... e1=Q+ 41. Ka2 *`);
    expect(games[0].startFen).toBe(fen);
    expect(games[0].moves[0].uci).toBe("e2e1q");
  });

  it("keeps good games when one is broken, and says what is wrong", () => {
    const bad = `[White "a"]\n\n1. e4 e5 2. Ke3 *\n\n`;
    const { games, errors } = importPgn(bad + CHESSCOM);
    expect(games).toHaveLength(1);
    expect(errors).toEqual([{ game: 1, message: "Move 2. Ke3 is not possible." }]);
  });

  it("refuses variants, bad positions and text that is not PGN", () => {
    expect(importPgn(`[Variant "Atomic"]\n\n1. e4 *`).errors[0].message).toContain("Atomic");
    expect(importPgn(`[FEN "nonsense"]\n\n1. e4 *`).errors[0].message).toContain("starting position");
    expect(importPgn("").errors).toHaveLength(1);
    expect(importPgn("hello there").games).toHaveLength(0);
    expect(importPgn("1. e4 {never closed").games[0].moves).toHaveLength(1);
  });

  it("reads quotes and brackets inside headers", () => {
    const { games } = importPgn(`[Event "The \\"Big\\" [open]"]\n\n1. e4 *`);
    expect(games[0].headers.Event).toBe('The "Big" [open]');
  });
});

describe("exportPgn", () => {
  it("round trips, including a custom start and awkward headers", () => {
    const fen = "4k3/8/8/8/8/8/4p3/K7 b - - 0 40";
    const pgn = exportPgn({
      headers: { White: 'A "B" C', Date: "2026.12.27" },
      startFen: fen,
      moves: ["e1=Q+", "Ka2"],
      result: "0-1",
    });
    expect(pgn).toContain("40... e1=Q+ 41. Ka2 0-1");
    const { games } = importPgn(pgn);
    expect(games[0]).toMatchObject({ startFen: fen, result: "0-1" });
    expect(games[0].headers.White).toBe('A "B" C');
  });

  it("wraps long games and stays readable for chess.js", () => {
    const chess = new Chess();
    for (let i = 0; i < 60; i++) chess.move(["Nf3", "Nf6", "Ng1", "Ng8"][i % 4]);
    const pgn = exportPgn({ moves: chess.history(), result: "*" });
    expect(Math.max(...pgn.split("\n").map((l) => l.length))).toBeLessThanOrEqual(80);
    const again = new Chess();
    again.loadPgn(pgn);
    expect(again.history()).toHaveLength(60);
  });
});

describe("toGameRecord", () => {
  it("fills the record and gives the same id for the same game", () => {
    const [game] = importPgn(CHESSCOM).games;
    expect(sideOf(game, "Ben ")).toBe("b");
    expect(sideOf(game, "")).toBeNull();
    const record = toGameRecord(game, "b");
    expect(record).toMatchObject({
      white: "ann",
      black: "ben",
      userColor: "b",
      opponentRating: 1212,
      result: "1-0",
      source: "imported",
      createdAt: Date.UTC(2026, 10, 2, 18, 30, 5),
    });
    expect(toGameRecord(importPgn(CHESSCOM).games[0], "b", 5).id).toBe(record.id);
  });
});
