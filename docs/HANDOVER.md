# Handover

State at v0.8.1, 2026-12-27, branch `claude/magical-wozniak-tch39r`. Start here in a new session.

## Latest instruction
**Install and set everything up, run the program, and hand it over for testing.** Feedback follows from that test. Not done yet: it needs the owner's own machine.

```
npm ci
npm run build
npm start
```
Needs Node 22. Electron downloads itself on the first start. `npm run dev` runs it with live reload on port 3210. `npm run dist:win` builds the Windows installer into `release/`.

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
| Electron, two Stockfish workers, local database | Done. Passed a smoke test in Electron on Linux at v0.5.0 |
| Today, session, Welcome, Progress, Settings | Done, checked in a browser |
| See, Patterns | Built. Stopped before the final check. Open: the full drill run hit a time limit, unexplained audio warnings, "Go again" remount not tested |
| Structures, Play, Games, review | Built. Stopped before the final check. Known bug: stepping quickly through a long game (holding an arrow key) drops steps. Fix planned: merge steps into one update per frame |
| Position pack | 14 motifs, 12 structures, 600 drill positions, 250 quiet positions. `scripts/pack/verify.ts` reports 12 problems: 11 motifs have no foils, so Judge is thin for them, and the `hanging` index entry is stale |
| Quiet updates, daily backups, Lichess and Chess.com download | Desktop side written and unit tested. **No screen uses them yet**, `useAutoBackup` is not mounted, and the live sites were never called |
| The mine (exercises from own games) | Only the shared rules in `src/core/mine`. The generator does not exist |
| Background review, game sync setting | Not started |
| Unattended pack build | Part done. The steps were being moved onto shared rules. Not run end to end since |
| GitHub workflows (`ci`, `release`, `pack`, Dependabot) | Not started. Creating workflow files was blocked in the cloud session |

At v0.8.0: 243 unit tests pass, typecheck is clean, and a clean `npm ci` and `npm run build` pass. The Electron smoke test (`npm run e2e`) has not been run on this version. Seven screens (Welcome, See, a drill, Explorer, Patterns, Compare, Stretch) opened in Electron shortly before it. **Never run on real Windows.**

## Next, in order
1. Run it on the owner's machine and take feedback.
2. Run `npm run e2e`, then walk through Structures, Play, Games and a whole session. Fix the open points above.
3. Fill the missing foils and get `npx tsx scripts/pack/verify.ts` to zero problems.
4. Rename the motif "Loose piece" to "Hanging piece". It clashes with the Loose pieces lens and drill.
5. Finish `AUTOMATION.md`: sync setting, background review, the mine, backups mounted, update line in Settings, then the workflows.
6. Design gate on all screens, 21st.dev `check` on the interface code, accessibility pass.
7. Test the installer, header and snap layouts on Windows. Remove `/lab`.

## Decisions worth keeping
- Colour appears only on the board and always means something. The interface is ink and paper.
- Answer first, reveal after. Reviews bring a new position for the same idea, never the same puzzle.
- Windows draws the three window buttons over our header in our colours. Buttons drawn by us would probably lose the snap layout menu.
- GPL-3.0-or-later, because Stockfish is bundled. Puzzles are CC0. Broadcast games are CC BY-SA 4.0 and need the credit shown in Settings.
- Mobbin could not be used: its connector needs a paid plan. 21st.dev components are listed in `COMPONENTS_21ST.md`.
- It is not established that repeating puzzles alone raises a rating. The app should not claim it does.
- Opponent strength is tuned by self-play, not measured against people.

## Working rules
One logical change per commit: `type(scope): description [vX.Y.Z]`, with the version in `package.json` bumped in the same commit. Interface words are short and plain, in sentence case, with no exclamation marks and no em dashes.
