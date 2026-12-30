# Break Time Arcade

A fast, no-download arcade site with thirty browser games: Pong Duel, Dots &
Boxes, Reaction Duel, Checkers, Battleship, Hoop Shot, Nova Striker, Lane Blitz,
Connect Four, Reversi, Snake, 2048, Brick Breaker, Memory Match, Lights Out,
Quick Tap, Laser Garden, Orbit Guard, Code Cracker, Word Scramble, Tower of
Hanoi, Sky Stack, Minesweeper, Maze Dash, Colour Echo, Mind Reader,
Whack-a-Bot, Odd Shade, Type Sprint, and Tic Tac Toe.

Three games are local two-player games on one device: Pong Duel, Dots & Boxes,
and Reaction Duel. They need no accounts or network connection.

The home page has category filters (Action, Arcade, Multiplayer, Strategy,
Puzzle, Brain, Reflex, Words), a "Jump back in" row that remembers recent games
on the device, a "Surprise me" picker that respects the active filter, and a
scrolling info ribbon.

All games use a shared effects layer (`public/games/fx.js`, `public/fx.css`) for
sound, particle bursts, floating score text, flashes, shakes, and confetti.
Sound is made in the browser (no audio files) and has an on/off button in the
game window; the choice is saved under `bta.sound` (on by default).

It is a static site (HTML, CSS, and plain JavaScript) with no build step and no
third-party libraries. A tiny Worker serves the files.

## Files

| Path | What it does |
| --- | --- |
| `public/index.html` | Home page: hero, game cards, info section, game window |
| `public/styles.css` | All page and game styles, including mobile layouts |
| `public/fx.css` | Shared animation helpers: particles, floating text, confetti, stat bumps |
| `public/app.js` | Game catalog, game window, high scores, focus trap, sound toggle, ad setup |
| `public/site-config.js` | Public settings; ads are off by default |
| `public/games/shared.js` | Local best-score storage and small helpers |
| `public/games/fx.js` | Shared sound synth and visual effects used by every game |
| `public/games/novastriker.js` | Nova Striker wave shooter (Action) |
| `public/games/laneblitz.js` | Lane Blitz three-lane runner (Action) |
| `public/games/connectfour.js` | Connect Four against a careful computer (Strategy) |
| `public/games/reversi.js` | Reversi (Othello) against a computer (Strategy) |
| `public/games/pongduel.js` | Pong Duel two-player paddle game (Multiplayer) |
| `public/games/dotsboxes.js` | Dots & Boxes two-player line game (Multiplayer) |
| `public/games/reactionduel.js` | Reaction Duel two-player reflex game (Multiplayer) |
| `public/games/checkers.js` | Checkers against a careful computer (Strategy) |
| `public/games/battleship.js` | Battleship against a computer (Strategy) |
| `public/games/hoopshot.js` | Hoop Shot 60-second basketball game (Arcade) |
| `public/games/snake.js` | Snake game |
| `public/games/game2048.js` | 2048 game |
| `public/games/breakout.js` | Brick Breaker game |
| `public/games/memory.js` | Memory Match game |
| `public/games/lightsout.js` | Lights Out puzzle |
| `public/games/quicktap.js` | Quick Tap reaction test |
| `public/games/lasergarden.js` | Laser Garden mirror puzzle (unique) |
| `public/games/orbitguard.js` | Orbit Guard meteor-defense arcade game (unique) |
| `public/games/codebreaker.js` | Code Cracker colour-code logic game |
| `public/games/wordscramble.js` | Word Scramble three-word round |
| `public/games/hanoi.js` | Tower of Hanoi disc puzzle |
| `public/games/skystack.js` | Sky Stack timing block stacker |
| `public/games/minesweeper.js` | Minesweeper (8×8, 10 mines, first tap safe) |
| `public/games/mazedash.js` | Maze Dash procedural maze |
| `public/games/echo.js` | Colour Echo sequence memory game |
| `public/games/mindreader.js` | Mind Reader adaptive rock-paper-scissors |
| `public/games/whackabot.js` | Whack-a-Bot 30-second reflex game |
| `public/games/oddshade.js` | Odd Shade spot-the-different-tile game |
| `public/games/typesprint.js` | Type Sprint 30-second typing game |
| `public/games/tictactoe.js` | Tic Tac Toe against a careful computer |
| `public/games/*.css` | Per-game styles for the new action/strategy games and polish keyframes |
| `worker.js` | Serves the static files through `env.ASSETS` |
| `freebuff-site.json` | Sites deploy manifest |
| `MONETIZATION.md` | How to switch on ads and other earning ideas |
| `notes/` | Morning summary and other working notes (not published) |

## Run locally

```bash
python3 -m http.server 3000 --directory public
```

Open <http://localhost:3000>. No install or build is needed.

## Publish

The site uses the Sites manifest in `freebuff-site.json`. Deploy the `preview`
environment first. Publish `production` only after checking the preview.

## High scores

Each game saves one best score in `localStorage` under `bta.best.<game-id>`.
Scores are per browser and per device. If storage is blocked, the games still
work; scores just do not persist.

- Pong Duel: longest rally in hits
- Dots & Boxes: most boxes claimed by one player in a game
- Reaction Duel: fastest winning reaction time in milliseconds
- Checkers: longest win streak
- Battleship: longest win streak
- Hoop Shot: highest score
- Nova Striker: highest score
- Lane Blitz: highest score
- Connect Four: longest win streak
- Reversi: longest win streak
- Snake: highest score
- 2048: highest score
- Brick Breaker: highest score
- Memory Match: fewest moves
- Lights Out: fewest moves
- Quick Tap: lowest average reaction time in milliseconds
- Laser Garden: fewest moves across all five gardens
- Orbit Guard: highest score
- Code Cracker: fewest guesses
- Word Scramble: highest score across three words
- Tower of Hanoi: fewest moves
- Sky Stack: most blocks in one tower
- Minesweeper: fastest clear in seconds
- Maze Dash: fewest moves to reach the goal
- Colour Echo: longest sequence repeated
- Mind Reader: longest win streak
- Whack-a-Bot: highest score
- Odd Shade: highest score
- Type Sprint: most letters typed in 30 seconds
- Tic Tac Toe: longest win streak

Recent games are stored in `localStorage` under `bta.recent` (up to four game
IDs, newest first). The sound setting is stored under `bta.sound` (`on` or
`off`).

## Adding another game

1. Create `public/games/my-game.js` that exports a default `mount({ stage, api, actions })` function and returns a cleanup function.
2. Add an entry to `GAMES` and `LOADERS` in `public/app.js`.
3. Add a card with a `data-play="my-game"` button and a `data-best-for="my-game"` label in `public/index.html`; add its art styles in `public/styles.css`.
4. Inside the game, use `api.setStats`, `api.showOverlay`, `api.hideOverlay`,
   `api.setPause`, `api.getBest`, and `api.submitBest`, and set
   `actions.overlay`, `actions.pause`, and `actions.restart`.

## Ads

Ads are off until `public/site-config.js` is filled in and `ads.enabled` is set
to `true`. See `MONETIZATION.md` for the full checklist.
