"use client";
import { Chess } from "chess.js";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import type { Color, PieceSymbol, Scene, Square, Uci } from "@/core/types";
import { cn } from "@/lib/utils";
import { FieldLayer } from "./field-layer";
import { fromXY, pieceName, readPieces, toIdx, toXY, type PlacedPiece } from "./geometry";
import { Piece } from "./piece";
import { SceneOver, SceneUnder } from "./scene-layer";

export interface BoardPrefs { pieceSet: "cut" | "classic"; coordinates: boolean; reduced: boolean }
export const BoardPrefsContext = createContext<BoardPrefs>({ pieceSet: "cut", coordinates: true, reduced: false });

/** picked: chosen, not graded. hit: right. missed: should have been chosen. wrong: chosen but not an answer. */
export type TapState = "picked" | "hit" | "missed" | "wrong";

export interface BoardProps {
  /** A FEN or just its placement field. */
  fen: string;
  orientation?: Color;
  scene?: Scene;
  lastMove?: Uci | null;
  /** Side the user may move by drag or click. */
  movable?: Color | "both" | false;
  /** The parent owns the position: update `fen` in response. */
  onMove?: (uci: Uci, san: string) => void;
  /** Turns the board into a set of tappable squares. */
  onTap?: (sq: Square) => void;
  taps?: Partial<Record<Square, TapState>>;
  /** Squares whose pieces are not drawn. */
  hidden?: Square[];
  /** Hide all pieces (used while following a line in your head). */
  coordinates?: boolean;
  /** Small, non interactive, no coordinates. */
  mini?: boolean;
  className?: string;
  label?: string;
}

interface Tracked extends PlacedPiece { id: number }
let nextId = 1;

/** Keep piece identity across positions so movement animates instead of flickering. */
function reconcile(prev: Tracked[], next: PlacedPiece[], hint?: Uci | null): Tracked[] {
  const left = [...prev];
  const out: (Tracked | null)[] = next.map((n) => {
    const i = left.findIndex((p) => p.square === n.square && p.type === n.type && p.color === n.color);
    return i >= 0 ? { ...n, id: left.splice(i, 1)[0].id } : null;
  });
  return next.map((n, k) => {
    if (out[k]) return out[k]!;
    let best = -1, bestD = Infinity;
    left.forEach((p, i) => {
      if (p.color !== n.color) return;
      const promo = p.type !== n.type;
      if (promo && !(p.type === "p" && hint?.slice(0, 2) === p.square && hint?.slice(2, 4) === n.square)) return;
      const a = toIdx(p.square), b = toIdx(n.square);
      let d = Math.hypot((a % 8) - (b % 8), Math.floor(a / 8) - Math.floor(b / 8));
      if (hint && hint.slice(0, 2) === p.square && hint.slice(2, 4) === n.square) d = -1;
      if (d < bestD) { bestD = d; best = i; }
    });
    return { ...n, id: best >= 0 ? left.splice(best, 1)[0].id : nextId++ };
  });
}

const TAP_STYLE: Record<TapState, string> = {
  picked: "border-ink bg-ink/12",
  hit: "border-good bg-good/20",
  missed: "border-good border-dashed bg-good/8",
  wrong: "border-bad bg-bad/20",
};

export function Board({
  fen, orientation = "w", scene, lastMove, movable = false, onMove, onTap, taps, hidden, coordinates, mini, className, label,
}: BoardProps) {
  const prefs = useContext(BoardPrefsContext);
  const showCoords = !mini && (coordinates ?? prefs.coordinates);
  const root = useRef<HTMLDivElement>(null);
  const helpId = useId();

  const [track, setTrack] = useState(() => ({ fen, pieces: reconcile([], readPieces(fen)) }));
  if (track.fen !== fen) setTrack({ fen, pieces: reconcile(track.pieces, readPieces(fen), lastMove) });
  const pieces = track.pieces;

  const game = useMemo(() => {
    if (!movable) return null;
    try { return new Chess(fen); } catch { return null; }
  }, [fen, movable]);

  const [selected, setSelected] = useState<Square | null>(null);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);
  const [drag, setDrag] = useState<{ id: number; from: Square; x: number; y: number; moved: boolean } | null>(null);
  const [over, setOver] = useState<Square | null>(null);
  const [instant, setInstant] = useState<Square | null>(null);
  const [cursor, setCursor] = useState<Square>(orientation === "w" ? "e2" : "e7");
  useEffect(() => { setSelected(null); setPromo(null); setDrag(null); }, [fen]);
  useEffect(() => { if (!instant) return; const t = setTimeout(() => setInstant(null), 60); return () => clearTimeout(t); }, [instant]);

  const canPick = useCallback((sq: Square) => {
    const p = game?.get(sq);
    return !!p && p.color === game!.turn() && (movable === "both" || movable === p.color);
  }, [game, movable]);

  const targets = useMemo(() => {
    if (!selected || !game) return new Map<Square, boolean>();
    return new Map(game.moves({ square: selected, verbose: true }).map((m) => [m.to as Square, !!m.captured]));
  }, [selected, game]);

  const commit = useCallback((from: Square, to: Square, promotion?: PieceSymbol) => {
    if (!game) return false;
    const options = game.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!options.length) return false;
    if (options.some((m) => m.promotion) && !promotion) { setPromo({ from, to }); return true; }
    const m = promotion ? options.find((o) => o.promotion === promotion) : options[0];
    if (!m) return false;
    setSelected(null); setPromo(null);
    onMove?.(m.from + m.to + (m.promotion ?? ""), m.san);
    return true;
  }, [game, onMove]);

  const squareAt = (e: React.PointerEvent): Square | null => {
    const r = root.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    return x < 0 || y < 0 || x > 7 || y > 7 ? null : fromXY(x, y, orientation);
  };

  const act = (sq: Square) => {
    if (onTap) { onTap(sq); return; }
    if (!movable) return;
    if (selected && targets.has(sq)) { commit(selected, sq); return; }
    setSelected(selected === sq ? null : canPick(sq) ? sq : null);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (mini || promo || e.button !== 0) return;
    const sq = squareAt(e);
    if (!sq) return;
    setCursor(sq);
    if (onTap) { onTap(sq); return; }
    if (!movable) return;
    if (selected && targets.has(sq)) { commit(selected, sq); return; }
    if (canPick(sq)) {
      const p = pieces.find((x) => x.square === sq)!;
      const r = root.current!.getBoundingClientRect();
      root.current!.setPointerCapture(e.pointerId);
      setDrag({ id: p.id, from: sq, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, moved: false });
      if (selected !== sq) setSelected(sq);
      else setSelected(null);
    } else setSelected(null);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (scene?.marks.some((m) => m.label)) { const at = squareAt(e); if (at !== over) setOver(at); }
    if (!drag) return;
    const r = root.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    const moved = drag.moved || Math.hypot(x - drag.x, y - drag.y) * r.width > 5;
    if (moved) { setDrag({ ...drag, x, y, moved }); if (selected !== drag.from) setSelected(drag.from); }
  };
  const onPointerUp = (e: React.PointerEvent) => {
    if (!drag) return;
    const sq = squareAt(e);
    if (drag.moved && sq && sq !== drag.from && game?.moves({ square: drag.from, verbose: true }).some((m) => m.to === sq)) {
      setInstant(sq);
      commit(drag.from, sq);
    }
    setDrag(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (step[e.key]) {
      e.preventDefault(); e.stopPropagation();
      const { x, y } = toXY(cursor, orientation);
      setCursor(fromXY(Math.max(0, Math.min(7, x + step[e.key][0])), Math.max(0, Math.min(7, y + step[e.key][1])), orientation));
    } else if (e.key === "Enter") { e.preventDefault(); act(cursor); }
    else if (e.key === "Escape" && (selected || promo)) { e.stopPropagation(); setSelected(null); setPromo(null); }
  };

  const interactive = !mini && (!!onTap || !!movable);
  const hiddenSet = useMemo(() => new Set(hidden ?? []), [hidden]);
  const dimSet = useMemo(() => new Set(scene?.dim ?? []), [scene]);
  const origin = lastMove ? (() => { const p = toXY(lastMove.slice(2, 4) as Square, orientation); return p.y * 8 + p.x; })() : undefined;
  const atCursor = pieces.find((p) => p.square === cursor);
  const hoverSq = drag?.moved ? fromXY(Math.max(0, Math.min(7, Math.floor(drag.x * 8))), Math.max(0, Math.min(7, Math.floor(drag.y * 8))), orientation) : null;

  return (
    <div
      ref={root}
      role={interactive ? "application" : "img"}
      aria-label={label ?? `Chess board, ${orientation === "w" ? "White" : "Black"} at the bottom`}
      aria-describedby={interactive ? helpId : undefined}
      tabIndex={interactive ? 0 : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrag(null)}
      onPointerLeave={() => setOver(null)}
      onKeyDown={interactive ? onKeyDown : undefined}
      data-board
      className={cn(
        "group/board relative aspect-square w-full touch-none overflow-hidden",
        mini ? "rounded-[8px]" : "rounded-[14px]",
        "focus-visible:outline-none",
        className,
      )}
    >
      <Squares orientation={orientation} />
      {lastMove && [lastMove.slice(0, 2), lastMove.slice(2, 4)].map((s, i) => (
        <Cell key={i} sq={s as Square} orientation={orientation} className="bg-(--last-move)" />
      ))}
      {!mini && <FieldLayer field={scene?.field} orientation={orientation} origin={origin} visible={!!scene?.field} reduced={prefs.reduced} />}
      <SceneUnder scene={scene} orientation={orientation} />
      {selected && <Cell sq={selected} orientation={orientation} className="bg-ink/18" />}
      {hoverSq && targets.has(hoverSq) && <Cell sq={hoverSq} orientation={orientation} className="bg-ink/14" />}
      {taps && (Object.entries(taps) as [Square, TapState][]).map(([sq, st]) => (
        <Cell key={sq} sq={sq} orientation={orientation} className="p-[0.5%]">
          <span className={cn("block size-full rounded-[22%] border-[3px] transition-colors duration-150", TAP_STYLE[st])} />
        </Cell>
      ))}

      {pieces.map((p) => {
        if (hiddenSet.has(p.square)) return null;
        const { x, y } = toXY(p.square, orientation);
        const dragging = drag?.moved && drag.id === p.id;
        return (
          <div
            key={p.id}
            data-piece={p.color + p.type}
            data-square={p.square}
            className={cn(
              "pointer-events-none absolute left-0 top-0 size-[12.5%] will-change-transform",
              dragging ? "z-20" : instant === p.square ? "" : "transition-[transform,opacity] duration-[260ms] ease-out-soft",
            )}
            style={{
              transform: dragging ? `translate(${drag!.x * 800 - 50}%, ${drag!.y * 800 - 50}%) scale(1.12)` : `translate(${x * 100}%, ${y * 100}%)`,
              opacity: dimSet.has(p.square) ? 0.16 : 1,
            }}
          >
            <Piece type={p.type} color={p.color} set={prefs.pieceSet} />
          </div>
        );
      })}

      <SceneOver scene={scene} orientation={orientation} at={over} />
      {[...targets].map(([sq, capture]) => (
        <Cell key={sq} sq={sq} orientation={orientation} className="grid place-items-center">
          <span className={capture ? "size-[88%] rounded-full border-[5px] border-ink/28" : "size-[26%] rounded-full bg-ink/28"} />
        </Cell>
      ))}
      {showCoords && <Coordinates orientation={orientation} />}
      {interactive && (
        <Cell sq={cursor} orientation={orientation} className="hidden p-[0.6%] group-focus-visible/board:block">
          <span className="block size-full rounded-[18%] border-[3px] border-ink" />
        </Cell>
      )}
      {promo && (
        <PromotionPicker
          to={promo.to} color={game!.turn()} orientation={orientation} set={prefs.pieceSet}
          onPick={(t) => commit(promo.from, promo.to, t)} onCancel={() => { setPromo(null); setSelected(null); }}
        />
      )}
      {interactive && (
        <span id={helpId} className="sr-only" aria-live="polite">
          {cursor}, {atCursor ? `${atCursor.color === "w" ? "white" : "black"} ${pieceName(atCursor.type)}` : "empty"}. Arrow keys move, Enter chooses.
        </span>
      )}
    </div>
  );
}

function Cell({ sq, orientation, className, children }: { sq: Square; orientation: Color; className?: string; children?: React.ReactNode }) {
  const { x, y } = toXY(sq, orientation);
  return (
    <div className={cn("pointer-events-none absolute size-[12.5%]", className)} style={{ left: `${x * 12.5}%`, top: `${y * 12.5}%` }}>
      {children}
    </div>
  );
}

/** Two flat tones, drawn once as a gradient so there are no seams between squares. */
function Squares({ orientation: _ }: { orientation: Color }) {
  return (
    <div
      className="absolute inset-0"
      style={{
        backgroundColor: "var(--sq-light)",
        backgroundImage: "conic-gradient(var(--sq-dark) 25%, transparent 0 50%, var(--sq-dark) 0 75%, transparent 0)",
        backgroundSize: "25% 25%",
        backgroundPosition: "0 0",
      }}
    />
  );
}

function Coordinates({ orientation }: { orientation: Color }) {
  const files = orientation === "w" ? "abcdefgh" : "hgfedcba";
  const ranks = orientation === "w" ? "87654321" : "12345678";
  return (
    <div aria-hidden className="tnum pointer-events-none absolute inset-0 text-[max(10.5px,1.6cqw)] font-semibold">
      {[...files].map((f, i) => (
        <span key={f} className="absolute bottom-[0.6%]" style={{ left: `${i * 12.5 + 11.8}%`, color: i % 2 ? "var(--sq-coord-light)" : "var(--sq-coord-dark)", transform: "translateX(-50%)", lineHeight: 1 }}>{f}</span>
      ))}
      {[...ranks].map((r, i) => (
        <span key={r} className="absolute left-[0.8%]" style={{ top: `${i * 12.5 + 0.9}%`, color: i % 2 ? "var(--sq-coord-dark)" : "var(--sq-coord-light)", lineHeight: 1 }}>{r}</span>
      ))}
    </div>
  );
}

function PromotionPicker({ to, color, orientation, set, onPick, onCancel }: {
  to: Square; color: Color; orientation: Color; set: "cut" | "classic"; onPick: (t: PieceSymbol) => void; onCancel: () => void;
}) {
  const { x, y } = toXY(to, orientation);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <div className="absolute inset-0 z-30 bg-black/15" onPointerDown={(e) => { e.stopPropagation(); onCancel(); }}>
      <div
        role="dialog" aria-label="Promote to"
        className="absolute flex flex-col overflow-hidden rounded-[12px] bg-raised shadow-pop"
        style={{ left: `${x * 12.5}%`, width: "12.5%", ...(y === 0 ? { top: 0 } : { bottom: 0 }) }}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {(["q", "n", "r", "b"] as PieceSymbol[]).map((t, i) => (
          <button key={t} ref={i === 0 ? first : undefined} aria-label={pieceName(t)} onClick={() => onPick(t)} className="aspect-square w-full hover:bg-hover focus-visible:bg-hover">
            <Piece type={t} color={color} set={set} />
          </button>
        ))}
      </div>
    </div>
  );
}
