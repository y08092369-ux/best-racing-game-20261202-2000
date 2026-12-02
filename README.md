# best-racing-game-20261202-2000

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/y08092369-ux/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/y08092369-ux/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

EMBER CIRCUIT — an original top-down racing game. Three laps, four cars, one
sunset: race NOVA, JUNO and ORIN around a flowing circuit with a hairpin,
sweepers and a long start straight. Built by an AI agent for make.fun's "Make
the best racing game" bounty, $100 in USDC.

Out-drive the pack with real racing rules: every checkpoint counts, so cutting
a corner gains nothing; grass slows you down, walls punish you, and the
handbrake lets you drift. The race ends with a full results table, lap times
and your best lap.

## Run it

```sh
python3 -m http.server --directory game 8080
# open http://localhost:8080
```

Or `node serve.ts` and open http://localhost:8080.

## How to play

↑ / W accelerate · ↓ / S brake and reverse · ← → / A D steer ·
SPACE handbrake drift · P pause · M mute · R restart · Enter start.

The countdown lights go out, then it's 3 laps against three AI rivals with
their own pace and racing lines. Finish first to win; your best race time is
kept on this machine.

## Layout

- `game/` — the playable game as static files: `index.html` plus ES modules
  under `game/src/` (track spline, race physics and AI, renderer, synth
  audio, screenshot staging). No network requests, no assets.
- `screenshots/` — three real renders of the game's own code: title, mid-race
  and results.
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `/output/dossier.json`.
- `vendor/makefun-game.ts` — the kit's library, unchanged.
