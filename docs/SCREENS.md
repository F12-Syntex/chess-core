# Screens

Read with `DESIGN_SYSTEM.md`. Routes are fixed because Find, the menu and other screens link to them.
Static export: no dynamic routes. Query params via `useSearchParams` inside `<Suspense>`. Links end in `/`.

| Route | Owner | What it is |
|---|---|---|
| `/` | T5 | Today. First run shows Welcome in the same place |
| `/session/` | T5 | Runs today's plan step by step |
| `/progress/` | T5 | What has changed |
| `/settings/` | T5 | Settings |
| `/see/` | T6 | Drills, and the way into the explorer |
| `/see/drill/?id=` | T6 | `SightRunner` with 12 items |
| `/see/explore/?fen=` | T6 | Any position through any lens |
| `/patterns/` | T6 | Motifs |
| `/patterns/motif/?id=&mode=` | T6 | One motif: `compare`, `ladder`, `judge` |
| `/patterns/mixed/` | T6 | `MixedRunner`, unlabelled |
| `/structures/` | T7 | Twelve skeletons |
| `/structures/study/?id=` | T7 | One structure |
| `/play/?fen=&side=&structure=` | T7 | Set up, then play |
| `/games/?import=1` | T7 | Games, import |
| `/games/review/?id=&ply=` | T7 | Review |

## Everywhere
- Answer first, reveal after. Never show a lens, colour or motif name before the learner has committed.
- Every answer calls `recordAttempt` once, with honest `ms`, `assisted` true if a lens or hint was used, and the item id. Choose items with `pickUnseen` so a position does not come back.
- Feedback is information, not praise. "The knight on c6 had no defender" and never "Great job". No exclamation marks, no em dashes, sentence case, short words.
- Sounds through `playSound`: `move`, `capture`, `check` on moves; `right`, `wrong` on commit; `reveal` when a lens opens.
- Loading: `undefined` from a hook shows `Skeleton` or nothing for the first 150 ms, never "0" or an empty state. Errors say what happened and offer one way on.
- Keyboard: Enter is the primary action, Escape goes back or cancels, H asks for a hint, F flips the board where flipping makes sense. Show keys in tooltips, not all over the panel.
- Every screen works at 1080x720 and 1920x1080, light and dark. The panel may scroll, the board and the primary button may not.
- One primary button per screen.
- `useWindowTitle` on every screen, progress only inside a run.
- Boards on list pages are `mini` and real, never decoration.

## T5
**Welcome** (when `!settings.onboarded`). Three steps, one idea each, on a real board, no carousel dots. 1: a position, the learner taps what they notice first, then control and loose lenses open on it: "This is what you will learn to see." 2: a short placement, 8 positions unlabelled from several motifs and rungs near the chosen level, which sets the rating with `estimateRating`; can be skipped by choosing a level (Under 1000, 1000 to 1200, 1200 to 1500, over 1500; default 1200). 3: session length, then start. No name required.

**Today**. One thing at a time: the next step of the plan as the title, what you do, why this one, then the steps after it. The board shows a solved example of that step with a caption, never something unrelated. Until the first finished session the panel also says how you improve here: session, game, mistakes. When the plan is done, the one button is "Play a game". Settings can change the layout to Plan (all steps, numbered) or Overview. The first version showed the whole plan beside a coloured position of the day, and the owner did not know what to do.

**Session**. Plays steps with the five runners. Between steps a single quiet page: the headline from the summary and what comes next. At the end: what moved (transfer by motif, before and after), nothing else. Leaving midway keeps finished steps. The title bar shows progress.

**Progress**. First "Next", one thing to do now with a button. No curve before a motif has a score. Then in this order: (1) Tactics: every practised motif with its `TransferCurve`, weakest first, one sentence on what it means; (2) Seeing: drill accuracy and median time, first week against last week; (3) Looks per game over time, "falling is the goal"; (4) Rating estimate with its uncertainty said in words; (5) session history as a calendar strip. Only show what has enough data and say what is needed for the rest.

**Settings**. Theme, piece set with live mini board, coordinates, sound, reduced motion, session length, level, Look again, engine depth in plain words (Quick, Normal, Deep), data export, import and reset (reset needs confirmation by dialog), About with sources from `loadPackIndex().sources`, licences and links through `getDesktop().openExternal`.

## T6
**See**. Eight drills as a list: icon of the lens, name, what it trains, last accuracy. The explorer has a prominent place. Primary: the weakest or least recent drill.

**SightRunner**. Squares: tap to pick, Enter to check, then `taps` hit, missed, wrong and the reveal scene. Choice: four options in the panel, 1 to 4 on the keyboard. Line: moves shown as text one after another, the board does not move until the reveal. Rebuild: show `fenAfter` for `exposeMs` with a thin time bar, then `fen` with an empty cluster and a small tray of pieces to place. Skeleton: `fen` first, `fenAfter` on reveal. Delta: play `setup` first. Time is recorded and not shown as a countdown. At the end: accuracy, median time, and the one position worth a second look.

**Explorer**. Any position through any lens, moves playable for both sides, paste FEN or PGN, `whatChanged` after each move with the field flowing, point at a piece to see its attackers. "Guess first" toggle: when you pick a lens you mark squares before it opens.

**Patterns**. All 14 motifs with `TransferCurve`, plain words for state ("You solve these when told, not yet when mixed"). Primary: Mixed set.

**Motif page**, `Segmented`: Learn, Practise, Spot the trap (in code: compare, ladder, judge). *Learn*: two anchor positions side by side, both boards visible at once. The learner taps who plays each role on both boards, one role at a time; when a role is matched, a line joins the two pieces across the boards. Then the idea, cue and trap appear. This is the moment the schema forms, so give it real care. *Practise* is `LadderRunner`. *Spot the trap* shows foils and real examples mixed: "Does it work here?", yes or no, then the refutation or the point plays on the board.

**LadderRunner**. Starts at the step's rung. Each exercise: setup move plays, solve by moving, opponent replies. After it: `motifScene`, `explainExercise`, and "What changed" from `changed`, with the anchor position as a `mini` beside it so that the likeness is visible. The rung ladder shows distance travelled. After a miss, show the answer, then offer another at the same distance. Hint order: the cue, then the lens, then the square.

**MixedRunner**. No label. Motifs from `skills`, foils and quiet positions mixed, about one in four has no tactic. Two ways to answer: play the move, or press "Nothing here" and then play a calm move. On reveal say what it was and which lens would have shown it. For quiet positions any of `good` counts.

## T7
**Structures**. Twelve skeletons as `mini` boards, name, and where they arise. Each shows whether the learner has studied it.

**Study** and **StructureRunner** (the runner is the same thing cut short: picture, two questions, one plan). Order: skeleton only; questions ask for the square before a plan is shown; plans draw on the skeleton with sides switched by `Segmented`; then real games with that skeleton, stepping through the continuation, pieces fading in over the pawns; then "Play it out".

**Play**. Setup in the panel: strength slider (600 to 2600) in plain words, "Leave me chances" (on by default, names the tactics it aims for), side, start from: initial, structure, own FEN. During the game: moves, clockless, take back, resign, offer draw. **Look** (in code: blink): hold Space for the last view (number keys choose), release and it is gone; count shown quietly. **Look again**: with the setting on, if the move loses 15 or more win points against the best, pause before it lands: "Look again." with the view to try, with "Play it anyway" and "Take another look". Never name the move. After the game: result, looks, and one button to review.

**PlayoutRunner**. Same board from a given position, against an opponent at the learner's level, ends on a result, on clear advantage held for 8 moves, or after 25 moves. Says plainly what was held or lost.

**Games**. List with result, opponent, structure, accuracy, mistakes by lens. Import PGN by button, paste or dropping a file anywhere on the page; ask which side was theirs when names do not settle it.

**Review**. Analyse with progress (`analyseGame`, `getAnalysisEngine`). `WinGraph` under the board, moves with quiet verdict marks. Opens on **moments**: one at a time, position first, "What did you miss?" or "What did they get?", the learner tries a move or square, then lens, line and text. Then **cousins**: three other positions with the same motif from the pack, looking different, solved on the spot. Free browsing with lenses and engine line on request.
