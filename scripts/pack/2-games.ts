/** Step 2. Broadcast games of strong players: PGN to a compact list of moves with the evals Lichess stored. */
import fs from "node:fs";
import { type Pos, attackers, colorOf, idx, inCheck, legalMoves, parseFen, play, sqName, typeOf } from "../../src/core/motifs/board";
import { DATA, data, zstdLines } from "./env";

export interface Game {
  id: string;
  white: string;
  black: string;
  event: string;
  year: number;
  elo: number;
  opening: string;
  result: "1-0" | "0-1" | "1/2-1/2";
  /** UCI moves joined by spaces. */
  uci: string;
  san: string;
  /** Eval in centipawns after each ply, White's view. null when missing. */
  cp: (number | null)[];
}

export const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** SAN to UCI on our own board. Null when nothing legal matches. */
export function sanToUci(pos: Pos, san: string): string | null {
  const s = san.replace(/[+#!?]+$/g, "");
  if (s.startsWith("O-O")) {
    const r = pos.turn === "w" ? "1" : "8";
    return s === "O-O" ? `e${r}g${r}` : `e${r}c${r}`;
  }
  const m = /^([KQRBN])?([a-h])?([1-8])?x?([a-h][1-8])(?:=?([QRBN]))?$/.exec(s);
  if (!m) return null;
  const [, piece, f, r, dest, promo] = m;
  const to = idx(dest);
  const t = (piece ?? "P").toLowerCase();
  const fits = (from: number) => (!f || sqName(from)[0] === f) && (!r || sqName(from)[1] === r);
  if (t === "p") {
    const list = legalMoves(pos).filter((u) => u.slice(2, 4) === dest && typeOf(pos.b[idx(u)]) === "p" && fits(idx(u)) && (u[4] ?? "") === (promo ?? "").toLowerCase());
    return list.length === 1 ? list[0] : null;
  }
  if (colorOf(pos.b[to]) === pos.turn) return null;
  const list = attackers(pos, to, pos.turn).filter((a) => typeOf(pos.b[a]) === t && fits(a));
  const ok = list.filter((a) => !inCheck(play(pos, sqName(a) + dest), pos.turn));
  return ok.length === 1 ? sqName(ok[0]) + dest : null;
}

async function main() {
  const out = fs.createWriteStream(data("games.jsonl"));
  const files = fs.readdirSync(DATA).filter((f) => /^bc_.*\.zst$/.test(f)).sort().reverse();
  const seen = new Set<string>();
  let kept = 0;
  let bad = 0;
  for (const file of files) {
    let tags: Record<string, string> = {};
    for await (const line of zstdLines(data(file))) {
      if (line.startsWith("[")) {
        const m = /^\[(\w+) "(.*)"\]$/.exec(line);
        if (m) tags[m[1]] = m[2];
        continue;
      }
      if (!line) continue;
      const t = tags;
      tags = {};
      const elo = Math.min(+t.WhiteElo || 0, +t.BlackElo || 0);
      // Broadcasts also carry engine tournaments. Those games are not played the way people play.
      const machines = Math.max(+t.WhiteElo, +t.BlackElo) > 2900 || /TCEC|CCRL|CCC|engine/i.test(`${t.Event} ${t.BroadcastName}`) || !(t.WhiteFideId || t.WhiteTitle) || t.WhiteTitle === "BOT" || t.BlackTitle === "BOT";
      if (elo < 2200 || machines || (t.Variant && t.Variant !== "Standard") || t.FEN || !/^(1-0|0-1|1\/2-1\/2)$/.test(t.Result ?? "")) continue;
      const pos0 = parseFen(START);
      let pos = pos0;
      const uci: string[] = [];
      const san: string[] = [];
      const cp: (number | null)[] = [];
      let ok = true;
      for (const tok of line.matchAll(/\{([^}]*)\}|([^\s{}]+)/g)) {
        if (tok[1] !== undefined) {
          const e = /\[%eval ([^\]]+)\]/.exec(tok[1]);
          if (e && uci.length) cp[uci.length - 1] = e[1].startsWith("#") ? (e[1][1] === "-" ? -10000 : 10000) : Math.round(parseFloat(e[1]) * 100);
          continue;
        }
        const w = tok[2];
        if (/^\d+\.+$/.test(w) || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(w) || w.startsWith("$")) continue;
        const u = sanToUci(pos, w);
        if (!u) {
          ok = false;
          break;
        }
        uci.push(u);
        san.push(w.replace(/[!?]+$/, ""));
        cp.push(null);
        pos = play(pos, u);
      }
      if (!ok) bad++;
      if (!ok || uci.length < 40) continue;
      const keyStr = `${t.White}|${t.Black}|${uci.slice(0, 40).join("")}`;
      if (seen.has(keyStr)) continue;
      seen.add(keyStr);
      const g: Game = {
        id: (t.GameURL ?? "").split("/").pop() || `g${kept}`,
        white: t.White,
        black: t.Black,
        // Event is often only the pairing. The broadcast carries the tournament's name.
        event: (t.BroadcastName ?? t.Event).split(" | ")[0],
        year: +(t.Date ?? "").slice(0, 4) || +(t.UTCDate ?? "").slice(0, 4),
        elo,
        opening: t.Opening ?? "",
        result: t.Result as Game["result"],
        uci: uci.join(" "),
        san: san.join(" "),
        cp,
      };
      out.write(JSON.stringify(g) + "\n");
      kept++;
    }
    console.log(file, kept, "bad", bad);
  }
  out.end();
}
if (process.argv[1]?.endsWith("2-games.ts")) void main();
