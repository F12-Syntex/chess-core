# Chess Core: design

**Status:** approved in conversation, 2026-12-27.

## Intent
A desktop chess trainer for a 1000 to 1500 player who wants to change how they *see* the board. The user wants an idea learned once to work in positions that look completely different, wants their own games to feed training, and wants to understand structures rather than memorise moves.

Success: the user notices loose pieces, lines and structure without being asked, and solves a motif in positions that look nothing like the one they learned.

## What the research says, and what we do with it

| Finding | Strength | What the app does |
|---|---|---|
| Strong players take in more of the board per glance, but only in real positions ([Reingold et al. 2001](https://www.cs.umb.edu/~marc/pubs/reingold_et_al_psysci2001.pdf)). The edge is learned encoding, not general memory. | Strong, chess specific | **See**: short perception drills on real positions. Never random ones. |
| Chess knowledge is stored as chunks and templates: a fixed core with variable slots ([Gobet & Simon](https://www.gwern.net/doc/psychology/chess/1996-gobet.pdf)). | Strong, chess specific | **Structures**: fixed pawn skeleton, changing pieces. |
| Many short classify-and-respond trials with feedback build pattern pickup that carries to new instances ([Kellman et al. 2008](https://kellmanlab.psych.ucla.edu/wp-content/uploads/sites/357/2025/09/kellman_et_al_2008.pdf)). Transfer depends heavily on task design. | Good, other domains | Answer first, reveal after. Every trial uses a new position. |
| Comparing two examples creates a schema; one example rarely does ([Gick & Holyoak 1983](https://www.gwern.net/doc/psychology/1983-gick.pdf)). | Strong, other domains | Each motif opens with two positions side by side. The learner matches who plays which role. |
| Mixing categories beats blocks, g = 0.42 overall and 0.67 for paintings ([Brunmair & Richter 2019](https://pubmed.ncbi.nlm.nih.gov/31556629/)). It helps people notice differences. | Strong, other domains | **Mixed** sets with no label, including positions where nothing is there, and foils where the motif fails. |
| Serious solitary study was the strongest predictor of rating ([Charness et al. 2005](https://onlinelibrary.wiley.com/doi/10.1002/acp.1106)). | Correlational, self reported | Daily session built around focused study, then one position played out. |

Not established by what we found: that puzzle repetition by itself raises ratings. The app therefore measures transfer directly instead of counting puzzles.

## The loop
**See → Learn → Stretch → Spot → Play → back to See**

1. **See.** Sight drills. Predict, then the lens shows the truth.
2. **Learn.** Two anchor positions, same idea. Match the roles.
3. **Stretch.** Five rungs. Same idea, growing distance: other piece, other wing, other phase, other structure, hidden behind a quiet move. The app says what changed after each one.
4. **Spot.** No label. Motifs, foils and quiet positions mixed.
5. **Play.** Play the resulting position out against Stockfish. Play full games with Blink.
6. **Your games.** Mistakes are classified into motifs and sight failures, then feed new positions of the same kind.

What is new here:
- **Spacing the idea, not the puzzle.** A review never shows the same position again. The card is "fork, rung 3".
- **Transfer score.** Accuracy as distance grows, which is the thing the user asked to improve.
- **Lenses.** The board can be looked through: control as a living field, loose pieces, tension, lines, holes, king, skeleton.
- **Blink.** While playing, hold Space to look through a lens, release and it is gone. The count per game should fall over time. That is the scaffold coming off.
- **Look again.** Before a losing move lands, the game can pause and name the lens to use, never the move.

## Layout
Frameless window with our own title bar. One slim sidebar: Today, See, Patterns, Structures, Play, Games, Progress. Settings at the foot. One primary action per screen.

- **Today**: today's session as a short checklist, one button.
- **See**: eight drills, and an explorer to look at any position through any lens.
- **Patterns**: motif list with a transfer curve per motif. Motif page: compare, ladder, judge, mixed.
- **Structures**: skeleton gallery. Structure page: picture, plans drawn on the board, questions, real games, play it out.
- **Play**: opponent strength, start position or structure, Blink, Look again.
- **Games**: list, import PGN, review with win graph, moments, lens suggestion, cousins of the mistake.
- **Progress**: transfer map, sight speed, blinks per game, session history.

## Design language
Reference: Things 3 and Apple. Quiet surfaces, generous space, soft corners, exact motion. Ours, not theirs: **the interface is ink and paper; colour appears only on the board and only to tell you something about the position.** Blue is yours, orange is theirs, yellow is the key square.

Signature: control drawn as a continuous topographic field that flows when a move is played.
Pieces are drawn in the language of the cut knight mark: solid ink, 45 degree cuts, even gaps. A classic set is available.

## Technology
Electron, Next.js static export over a custom `app://` protocol, React, Tailwind, Motion, Radix, Zustand, Dexie, ts-fsrs, chess.js, Stockfish 19 lite (WASM worker, threaded when isolated). Positions from the Lichess puzzle database (CC0) and Lichess broadcast games (CC BY-SA 4.0). Everything runs offline.

Licence: GPL-3.0-or-later, because Stockfish is bundled.

## Approaches considered
1. **Transfer first** (picked). Unique, matches the request, measurable.
2. Games first. Strong personal relevance but slow to give volume, and few examples per motif.
3. Structures first. Good for understanding, weak on the tactics that decide games at this level.

## Non-goals
Online play, accounts, opening repertoire building, an AI chat coach, mobile.

## Anti-goals
Streak pressure, confetti, a puzzle counter as the headline number, explanations the engine cannot back up.
