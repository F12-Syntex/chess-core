import { memo } from "react";
import type { Color, PieceSymbol } from "@/core/types";
import { CUT_PIECES } from "./pieces-cut";

const INK = "#16181d";
const PAPER = "#ffffff";

/** One chess piece. Fills its box. */
export const Piece = memo(function Piece({
  type, color, set = "cut", className,
}: { type: PieceSymbol; color: Color; set?: "cut" | "classic"; className?: string }) {
  if (set === "classic") {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={`/pieces/classic/${color}${type}.svg`} alt="" draggable={false} className={className ?? "size-full"} />;
  }
  return (
    <svg viewBox="0 0 100 100" className={className ?? "size-full"} aria-hidden>
      <path
        d={CUT_PIECES[type]}
        fill={color === "w" ? PAPER : INK}
        stroke={color === "w" ? INK : PAPER}
        strokeWidth={color === "w" ? 4.8 : 3}
        fillRule="evenodd"
        strokeLinejoin="round"
        style={{ paintOrder: "stroke" }}
      />
    </svg>
  );
});
