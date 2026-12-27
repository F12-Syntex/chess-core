# Design system

**One rule:** the interface is ink and paper. Colour appears only on the board, and only to tell you something.

| Token | Meaning |
|---|---|
| `mine` blue | your pieces, your control |
| `theirs` orange | their pieces, their control |
| `key` yellow | the square or piece that decides it |
| `good` / `bad` | right and wrong answers only |
| `ink`, `ink-2`, `ink-3` | text. `ink-4` is for shapes, never text |
| `chrome`, `sheet`, `raised`, `well` | window, page, floating, inset |

**Type.** Figtree. `text-display` page title, `text-title` panel title, `text-head` section, `text-body`, `text-small`, `text-tiny`. Weight and size make hierarchy, never colour. Use `tnum` for numbers that change.

**Shape.** Radii: control 10, card 16, sheet 18, board 14. Hairlines and space separate things. No card inside a card, no coloured edges, no badges for decoration, no small capitals labels.

**Motion.** `src/ui/motion.ts`. `spring` for things that move, `rise` for things that arrive, 150 ms for hover. Pieces take 260 ms. Nothing loops. Reduced motion is honoured from the system and from Settings.

**One primary button per screen.** `Button variant="primary"` is ink. Everything else is `secondary` or `quiet`.

## Building blocks (`src/ui`)
- `Board` draws a FEN, a `Scene`, moves or taps. `mini` for lists. `taps` shows answers. It owns drag, click, keyboard, promotion.
- `Stage` places board, dock, panel and an optional evaluation bar (`side`). Every board screen uses it so the board never jumps between screens. Use the component; do not lay out a board by hand.
- `Panel` (title, help, above, children, footer) is the only thing that goes in a Stage panel.
- `LensDock` with `LENS_ITEMS`. Pass `note={describeLens(...)}`: the line underneath always names the active lens and says what it found, even when that is nothing. Number keys 1 to 7.
- `Page`, `PageHeader`, `Section`, `List`, `Row`, `Empty`, `Skeleton` for reading screens.
- `TransferCurve`, `Pips`, `EvalBar`, `WinGraph` (shaded around 50%, names the move under the pointer), `Shift` (hollow dot before, solid dot now, on one scale), `Check`.
- Layouts the owner can switch between live in Settings: `todayLook` (focus, plan, overview) and `tacticsLook` (list, pictures).
- `Segmented`, `Switch`, `Slider`, `Dialog`, `Tooltip`, `Kbd`, `Button`, `ButtonLink`, `IconButton`.
- `useWindowTitle(title, progress)` names the screen in the title bar.

## Panel pattern (right of the board)
The panel is exactly as tall as the board. Pips or a back link sit above the title, the title says what to do, one line of help follows, one answer or explanation goes in the middle, buttons sit at the foot on the board's bottom edge. One thing at a time, cross-faded with `rise`.

`Pips`: solid is right, hollow is wrong, wide is now. Ink only.

## Board
Order from back to front: squares, control field, marks, lines, pieces, taps. Pieces always win. Lines carry weight by width, not opacity. A number on a square shows only while that square is pointed at. Pieces are solid silhouettes with one edge; only the knight has the cut from the logo.

## Signature
`FieldLayer`: control as a landscape. A WebGL shader interpolates 64 values with a cubic B-spline and draws contour lines. It flows out from the square where a move lands.
