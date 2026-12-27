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
- `Stage` places board, dock and panel. Every board screen uses it so the board never jumps between screens.
- `LensDock` with `LensIcon`. Number keys 1 to 7.
- `Page`, `PageHeader`, `Section`, `List`, `Row`, `Empty`, `Skeleton` for reading screens.
- `TransferCurve`, `Pips`, `EvalBar`, `WinGraph`, `Check`.
- `Segmented`, `Switch`, `Slider`, `Dialog`, `Tooltip`, `Kbd`, `Button`, `ButtonLink`, `IconButton`.
- `useWindowTitle(title, progress)` names the screen in the title bar.

## Panel pattern (right of the board)
Top to bottom, left aligned: what to do (`text-title`), one line of help (`text-body text-ink-2`), `Pips`, then the answer or explanation, then buttons at the foot. The panel holds one thing at a time and cross-fades with `rise`.

## Signature
`FieldLayer`: control as a landscape. A WebGL shader interpolates 64 values with a cubic B-spline and draws contour lines. It flows out from the square where a move lands.
