# Automation

**Rule:** nothing in Chess Core should wait for a person. If a step needs someone to write, import, press or remember, it is a fault. People decide direction and approve merges to `main`. Everything after that runs by itself.

## In the app
| Was manual | Now |
|---|---|
| Choosing what to practise | The daily session is planned from memory cards, weak ideas and recent games |
| Setting the level | Moves after each session |
| Importing games | Give a Lichess or Chess.com name once. New games arrive at start and every few hours. Off until a name is given |
| Pressing Review | Every new game is reviewed in the background while the machine is idle |
| Someone writing puzzles | **The mine.** Positions from the learner's games are turned into exercises on their own machine, then checked by Stockfish before they are shown |
| Running out of positions | Every reviewed game goes through the mine once, so new positions keep coming |
| Backups | One file a day, the last seven kept |
| Updating | New versions download quietly and install on the next quit |

### The mine
Input: reviewed games. Output: `Exercise`, `Foil` and `QuietPosition` records, the same types as the bundled pack, so every screen can use them.
A position is only kept when all of these hold, the same rules the bundled pack passes:
1. One move is clearly best at depth 16 or more, and clearly better than the second.
2. The motif detector names the idea and `annotate` finds every role.
3. The line replays legally and the gain is real at the end of it.
4. Its distance from the anchor gives it a rung.
Anything arguable is dropped. A wrong exercise costs more than a missing one.

### Background work
One queue, one engine, lowest priority. It stops at once when a game, a review or a session needs the engine, on battery saver, and when the app quits. It resumes where it stopped. Settings shows what it is doing in one line and has one switch.

### Privacy
The only outside requests are game downloads for the name the learner typed in, and the update check. Both can be turned off. Nothing is ever uploaded.

## In the repository
| Workflow | When | What |
|---|---|---|
| `ci.yml` | every push and pull request | types, unit tests, pack check, web build, Electron smoke test on Linux and Windows |
| `release.yml` | push to `main` with a new version in `package.json` | runs all checks, tags, builds the Windows installer, publishes the release that the app updates from |
| `pack.yml` (planned) | monthly | downloads fresh Lichess data, rebuilds and checks the pack, opens a pull request when it differs |

Dependency updates come as grouped pull requests from Dependabot.
