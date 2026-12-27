/** Reads and writes PGN. Reading is forgiving: one bad game never stops the rest. */
import { Chess, DEFAULT_POSITION } from "chess.js";
import type { Color, GameRecord, Uci } from "@/core/types";

export interface ImportedMove {
  san: string;
  uci: Uci;
  /** Seconds left on the mover's clock, from a [%clk] comment. */
  clock?: number;
}

export interface ImportedGame {
  headers: Record<string, string>;
  /** Set only when the game does not begin from the usual position. */
  startFen?: string;
  moves: ImportedMove[];
  result: GameRecord["result"];
}

export interface PgnImport {
  games: ImportedGame[];
  /** `game` counts from 1 in file order. `message` can be shown as it is. */
  errors: { game: number; message: string }[];
}

type Token =
  | { kind: "header"; name: string; value: string }
  | { kind: "san"; text: string }
  | { kind: "comment"; text: string }
  | { kind: "result"; text: GameRecord["result"] };

const RESULTS = new Set(["1-0", "0-1", "1/2-1/2", "*"]);
const HEADER = /\[\s*([A-Za-z0-9_]+)\s+"((?:[^"\\]|\\.)*)"\s*\]/y;

/** Main line only: variations, move numbers, glyphs and escapes are dropped here. */
function* tokens(text: string): Generator<Token> {
  let i = 0;
  let depth = 0;
  while (i < text.length) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      i++;
    } else if (ch === "%" && (i === 0 || text[i - 1] === "\n")) {
      i = lineEnd(text, i);
    } else if (ch === ";") {
      const end = lineEnd(text, i);
      if (depth === 0) yield { kind: "comment", text: text.slice(i + 1, end) };
      i = end;
    } else if (ch === "{") {
      const close = text.indexOf("}", i);
      const end = close < 0 ? text.length : close;
      if (depth === 0) yield { kind: "comment", text: text.slice(i + 1, end) };
      i = end + 1;
    } else if (ch === "(") {
      depth++;
      i++;
    } else if (ch === ")") {
      depth = Math.max(0, depth - 1);
      i++;
    } else if (ch === "[") {
      HEADER.lastIndex = i;
      const m = HEADER.exec(text);
      if (m) {
        // A header always starts a new game, even after an unclosed variation.
        depth = 0;
        yield { kind: "header", name: m[1], value: m[2].replace(/\\(.)/g, "$1").trim() };
        i = HEADER.lastIndex;
      } else {
        i = lineEnd(text, i);
      }
    } else {
      let end = i + 1;
      while (end < text.length && !/[\s{}();[\]]/.test(text[end])) end++;
      const word = text.slice(i, end);
      i = end;
      if (depth > 0) continue;
      if (RESULTS.has(word)) {
        yield { kind: "result", text: word as GameRecord["result"] };
        continue;
      }
      // "12.", "12...", "12.e4", "$3" and loose "!?" are not moves.
      const san = word.replace(/^\d+\.+/, "").replace(/^\.+/, "");
      if (san && !/^(\d+|\$\d+|[!?]+|e\.p\.)$/.test(san)) yield { kind: "san", text: san };
    }
  }
}

function lineEnd(text: string, from: number): number {
  const end = text.indexOf("\n", from);
  return end < 0 ? text.length : end;
}

interface RawGame {
  headers: Record<string, string>;
  moves: { san: string; comment: string }[];
  result: GameRecord["result"] | null;
}

function splitGames(text: string): RawGame[] {
  const games: RawGame[] = [];
  let game: RawGame | null = null;
  const fresh = () => {
    game = { headers: {}, moves: [], result: null };
    games.push(game);
    return game;
  };
  for (const token of tokens(text)) {
    const g: RawGame = game ?? fresh();
    switch (token.kind) {
      case "header": {
        const target: RawGame = g.moves.length > 0 || g.result ? fresh() : g;
        target.headers[token.name] = token.value;
        break;
      }
      case "san":
        (g.result ? fresh() : g).moves.push({ san: token.text, comment: "" });
        break;
      case "comment": {
        const last = g.moves.at(-1);
        if (last) last.comment += ` ${token.text}`;
        break;
      }
      case "result":
        g.result = token.text;
        break;
    }
  }
  return games.filter((g) => g.moves.length > 0 || Object.keys(g.headers).length > 0);
}

function readClock(comment: string): number | undefined {
  const m = /\[%clk\s+(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\s*\]/.exec(comment);
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined;
}

const STANDARD_VARIANTS = new Set([
  "standard", "chess", "normal", "from position", "blitz", "rapid", "bullet", "classical",
]);

function readGame(raw: RawGame): ImportedGame {
  const variant = raw.headers.Variant?.toLowerCase();
  if (variant && !STANDARD_VARIANTS.has(variant)) {
    throw new Error(`${raw.headers.Variant} games are not supported.`);
  }
  const fen = raw.headers.FEN;
  let chess: Chess;
  try {
    chess = new Chess(fen || DEFAULT_POSITION);
  } catch {
    throw new Error("The starting position is not valid.");
  }
  const start = chess.fen();
  if (raw.moves.length === 0) throw new Error("There are no moves.");

  const moves = raw.moves.map(({ san, comment }): ImportedMove => {
    const clean = san.replace(/^0-0-0/, "O-O-O").replace(/^0-0/, "O-O").replace(/[!?]+$/, "");
    const number = `${chess.moveNumber()}${chess.turn() === "w" ? "." : "..."}`;
    try {
      const m = chess.move(clean);
      const clock = readClock(comment);
      return { san: m.san, uci: m.lan, ...(clock === undefined ? {} : { clock }) };
    } catch {
      throw new Error(`Move ${number} ${san.slice(0, 12)} is not possible.`);
    }
  });

  const header = raw.headers.Result;
  const said = raw.result ?? (RESULTS.has(header) ? (header as GameRecord["result"]) : "*");
  const result = chess.isCheckmate() ? (chess.turn() === "w" ? "0-1" : "1-0") : said;
  return {
    headers: raw.headers,
    ...(start === DEFAULT_POSITION ? {} : { startFen: start }),
    moves,
    result,
  };
}

export function importPgn(text: string): PgnImport {
  const out: PgnImport = { games: [], errors: [] };
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  splitGames(clean).forEach((raw, i) => {
    try {
      out.games.push(readGame(raw));
    } catch (error) {
      out.errors.push({ game: i + 1, message: (error as Error).message });
    }
  });
  if (out.games.length === 0 && out.errors.length === 0) {
    out.errors.push({ game: 1, message: "No games found in that text." });
  }
  return out;
}

/* ------------------------------- writing ------------------------------ */

export interface PgnSource {
  headers?: Record<string, string | number | undefined>;
  startFen?: string;
  /** SAN moves from the start position. */
  moves: string[];
  result: GameRecord["result"];
}

const ROSTER = ["Event", "Site", "Date", "Round", "White", "Black", "Result"];

export function exportPgn({ headers = {}, startFen, moves, result }: PgnSource): string {
  const all: Record<string, string> = {
    Event: "?", Site: "?", Date: "????.??.??", Round: "?", White: "?", Black: "?",
  };
  for (const [name, value] of Object.entries(headers)) {
    if (value !== undefined && value !== "") all[name] = String(value);
  }
  all.Result = result;
  delete all.FEN;
  delete all.SetUp;
  const custom = startFen !== undefined && startFen !== DEFAULT_POSITION;
  if (custom) Object.assign(all, { SetUp: "1", FEN: startFen });

  const names = [...ROSTER, ...Object.keys(all).filter((k) => !ROSTER.includes(k))];
  const escape = (v: string) => v.replace(/[\r\n]+/g, " ").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const head = names.map((k) => `[${k} "${escape(all[k])}"]`).join("\n");

  const [, turn, , , , full] = (startFen ?? DEFAULT_POSITION).split(" ");
  let number = Number(full) || 1;
  let white = turn !== "b";
  const words: string[] = [];
  for (const san of moves) {
    if (white) words.push(`${number}.`);
    else if (words.length === 0) words.push(`${number}...`);
    words.push(san);
    if (!white) number++;
    white = !white;
  }
  words.push(result);

  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line && line.length + 1 + word.length > 80) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  return `${head}\n\n${[...lines, line].join("\n")}\n`;
}

/** PGN header date for a moment in local time. */
export function pgnDate(at: number): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${two(d.getMonth() + 1)}.${two(d.getDate())}`;
}

/** Stable id from the content, so importing the same file twice adds nothing. */
function contentId(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

function playedAt(headers: Record<string, string>): number | null {
  const date = headers.UTCDate ?? headers.Date ?? "";
  const m = /^(\d{4})[.-](\d{2})[.-](\d{2})$/.exec(date);
  if (!m) return null;
  const t = /^(\d{2}):(\d{2}):(\d{2})/.exec(headers.UTCTime ?? "");
  const [h, min, s] = t ? [+t[1], +t[2], +t[3]] : [12, 0, 0];
  const at = Date.UTC(+m[1], +m[2] - 1, +m[3], h, min, s);
  return Number.isFinite(at) ? at : null;
}

/** Which side `name` had, or null when neither name matches. */
export function sideOf(game: ImportedGame, name: string): Color | null {
  const same = (v?: string) => v?.trim().toLowerCase() === name.trim().toLowerCase();
  if (!name.trim()) return null;
  return same(game.headers.White) ? "w" : same(game.headers.Black) ? "b" : null;
}

/** The same for one game however it arrived: sites and files differ in headers, not in players, start and moves. */
export function gameKey({ createdAt, white, black, pgn }: Pick<GameRecord, "createdAt" | "white" | "black" | "pgn">): string {
  return [createdAt, white, black, pgn.slice(pgn.lastIndexOf("]\n") + 1).replace(/\s+/g, " ").trim()].join("|");
}

export function toGameRecord(game: ImportedGame, userColor: Color, now = Date.now()): GameRecord {
  const { headers, moves, result, startFen } = game;
  const white = headers.White && headers.White !== "?" ? headers.White : "White";
  const black = headers.Black && headers.Black !== "?" ? headers.Black : "Black";
  const pgn = exportPgn({ headers, startFen, moves: moves.map((m) => m.san), result });
  const rating = Number(userColor === "w" ? headers.BlackElo : headers.WhiteElo);
  return {
    id: `pgn-${contentId(pgn)}`,
    createdAt: playedAt(headers) ?? now,
    source: "imported",
    pgn,
    white,
    black,
    userColor,
    result,
    ...(rating > 0 ? { opponentRating: rating } : {}),
    ...(startFen ? { startFen } : {}),
  };
}
