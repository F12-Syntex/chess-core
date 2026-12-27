# Handover

State at v0.14.0, 2026-12-27, branch `claude/magical-wozniak-tch39r`. Start here in a new session.

## Latest instruction
**Clone it onto the owner's machine and start coding.** Done: it lives in `programming2\chess-core` on their Windows PC, a packaged copy was handed over, and work goes on down the list below. First feedback, on v0.13.0: the sidebar and the coloured board were confusing, and there was too little guidance on what to do and how to improve. v0.14.0 answers it: Today shows one step with an example and a reason, the sidebar is grouped and named by purpose (See is now Board vision, Patterns is Tactics, Structures is Pawn plans; routes are unchanged), lens icons have names, and Progress starts with what to do next.

Then: **"do a deep improvement run, with ui variations, ai improvement, better visualisations, deep scan of everything"**. v0.15.0 to v0.18.1 answer it:
- Reviews say why a move was bad, what it won or lost after equal trades, and one habit for next time (`src/core/review/explain.ts`, `line.ts`).
- Settings has three layouts for Today (One step, Plan, Overview) and two for Tactics (List, Pictures). One step and Pictures are the defaults, on the design reviewer's advice. The owner has not chosen yet; remove the losers once they do.
- The game graph names moves, and Board vision shows the first week against the last (`Shift` in `viz.tsx`).
- "Leave me chances" in Play: among the mistakes a level makes anyway, those that allow a practised tactic come up more often (`slips` in `policy.ts`). `node scripts/measure/run.mjs 1000 1000 100 hanging,fork,pin` measures it.
- "AI" was read as the opponent and the explanations, both offline. A hosted model would need the network, a key and money, so that is the owner's choice.

```
npm ci
npm run build
npm start
```
Needs Node 22. Electron downloads itself on the first start. `npm run dev` runs it with live reload on port 3210. `npm run dist:win` builds the Windows installer into `release/`. Do not build into a folder whose copy is open, and give test runs their own `--user-data-dir`: the normal profile holds the owner's progress.

## What the owner asked for
1. An Electron and Next.js desktop chess trainer. Modern, rounded, professional, minimal. Use 21st.dev, Mobbin and other references, and the cut knight logo.
2. Learn interactively by playing and analysing games in a new way, understand structures, and learn one idea and then use it in completely different positions.
3. Base it on deep research into how people improve. Use proper libraries and Stockfish.
4. Build locally and push to GitHub. Use the design-overhaul-swarm skill.
5. A custom Windows header that adds to the design.
6. Change how the player perceives the board: more visual, so that a position is understood by intuition.
7. Make everything automatic. Manual work is a bottleneck. See `AUTOMATION.md`.

Choices made by the owner: reference is Things 3 and Apple, design reviewer is a Jony Ive persona who can veto, level is 1000 to 1500, and the core loop is transfer training.

## Read next
`docs/superpowers/specs/2026-12-27-chess-core-design.md` (why, research, loop), `docs/SCREENS.md` (every screen), `docs/AUTOMATION.md`, `DESIGN_SYSTEM.md`, `STACK.md`, `src/core/types.ts` (all contracts).

## State
| Part | State |
|---|---|
| Lenses, drills, review, learning model | Done, tested |
| Design system, board, pieces, header, Find (Ctrl K) | Done, passed design gate 1 |
| Electron, Stockfish workers, local database | Done. The smoke test passes on Windows |
| Today, session, Welcome, Progress, Settings | Done. A whole session was played through |
| See, Patterns | Done. All drills run to the end. "Go again" works |
| Structures, Play, Games, review | Done. Holding an arrow key lands on the right move in a review. Not tried in the structures game viewer |
| Position pack | 14 motifs, 12 structures, 600 drill positions, 250 quiet positions. `verify.ts` finds no problems. The foils of 11 motifs come from game positions in the pack (`8b-fill-foils.ts`) and share a guessed rating of 1400, or that of the puzzle they came from |
| Backups, update line, game sync, background review | Done, tested with a stand-in for the desktop. **The live sites were never called**, and no update was ever installed |
| The mine (`src/core/mine/generate.ts`) | Done. Every reviewed game is mined once. Ratings are guessed from line length and distance |
| GitHub workflows | `ci`, `release` and Dependabot are in. `release` waits for a `main` branch, which does not exist yet |
| Unattended pack build and `pack.yml` | Not started. The full build was never run end to end, and needs the Lichess puzzle file (311 MB) and broadcast files |

## Next, in order
1. Ask the owner whether it is now clear what to do, and which layouts to keep.
2. Try game sync against the live sites with a name the owner gives.
3. Design gate with the Jony Ive reviewer on the screens built after gate 1. An accessibility sweep of 16 screens in both themes is done (names, contrast, target sizes, headings, answers read out). The 21st.dev `check` was only run on the buttons and controls. Nobody has tried a real screen reader.
4. Test the installer, header and snap layouts on Windows.
5. Make `main`, so that releases and quiet updates start. The owner decides when.
6. Run the full pack build once, then add `pack.yml`.
7. `npm audit` still lists 8 problems, all in the packaging tools and not in the app. They need a new electron-builder.

## Decisions worth keeping
- Colour appears only on the board and always means something. The interface is ink and paper.
- Answer first, reveal after. Reviews bring a new position for the same idea, never the same puzzle.
- Windows draws the three window buttons over our header in our colours. Buttons drawn by us would probably lose the snap layout menu.
- GPL-3.0-or-later, because Stockfish is bundled. Puzzles are CC0. Broadcast games are CC BY-SA 4.0 and need the credit shown in Settings.
- Mobbin could not be used: its connector needs a paid plan. 21st.dev components are listed in `COMPONENTS_21ST.md`.
- It is not established that repeating puzzles alone raises a rating. The app should not claim it does.
- Opponent strength is tuned by self-play, not measured against people. With "Leave me chances" it leaves 1.7 to 2 times as many chances between 800 and 1500, and scores 45 to 50% against its normal self (1500 games).

## Working rules
One logical change per commit: `type(scope): description [vX.Y.Z]`, with the version in `package.json` bumped in the same commit. Interface words are short and plain, in sentence case, with no exclamation marks and no em dashes.
