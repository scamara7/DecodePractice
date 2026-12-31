# Pad Level

American football for the browser, built on physics: twenty-two bodies with weight, and every tackle comes out of speed, mass, height and leverage.
Open the page, press Play, and the ball can be snapped three taps later. Eight invented teams, no licences of any league.

"Pad Level" is a working title. Version 0.2, 31 December 2026.

## Run it

```
node tools/serve.mjs 8080        then open http://localhost:8080
```

There is nothing to install and nothing to build. The game is written in plain JavaScript modules, the one library it uses (three.js) lies in `vendor/`.
It needs a browser with WebGL2: Chrome, Edge, Firefox and Safari of the last three years should do, but only Chrome's engine has been tried.

## Play it

| | Keys and mouse | Controller |
| --- | --- | --- |
| Choose a play | `1` to `4`, or click a card | the button drawn on the card |
| Snap, best move, wrap up | `Space` | A or cross |
| Run | `W` `A` `S` `D`, `Shift` to sprint | left stick, right trigger to sprint |
| Throw | `J` `I` `L` `K` `O`, or click the man. Tap for a lob, hold for a hard ball, pull to lead him | the button over his head |
| Look at the next man | `E` and `Q` | right stick, or the cross left and right |
| Lower the pads with the ball, big hit without it | `K` | left bumper with the ball, flick the right stick without it |
| Everything else | `Esc`, then Controls. Every button can be changed | the same |

On a phone the thumbs do it: slide anywhere to run, tap a man to throw.

## What is in it

* **Play**: a road of seven opponents, five to eight minutes a game. A game you leave can be continued.
* **Daily drive and moments**: one situation a day, and thirty more: down four with 80 seconds left, fourth and goal, protect the lead.
* **League**: eight teams, fourteen weeks, playoffs, contracts, free agency, draft, training camp, year after year.
* **School**: count the safeties, man or zone, high and low, flood a zone, beat the blitz, hole and cutback. Short repetitions, no pages of text.
* **Practice and film room**: any of 49 plays against any of 17 calls; the last play again from every angle, with what each man was thinking.

## How it is built

`src/core`, `src/sim`, `src/anim` and `src/football` are the game itself: no page, no graphics, no clock, the same seed gives the same game to the last bit.
Everything else only shows it.

| Folder | What |
| --- | --- |
| `src/sim` | bodies, contact, tackles, the ball, kicks |
| `src/anim` | movement and poses |
| `src/football` | rules, playbook, brains of players and coaches, league, school |
| `src/render` | field, stadium, men, light, cameras |
| `src/ui`, `src/app`, `src/audio`, `src/input` | screens, the course of the broadcast, sound, controls |
| `tools` | the workshop: measuring, filming, building the models and sounds |
| `tests` | 21 files, run with `npm test` |

Read on in [docs](docs): [architecture](docs/ARCHITECTURE.md), [simulation](docs/SIMULATION.md), [players](docs/PLAYERS.md), [speed](docs/PERFORMANCE.md),
and where all of this is going, next to Madden: [roadmap](docs/ROADMAP.md).

Useful tools: `node tools/games.mjs 8` plays eight games and holds them against the numbers of the NFL. `node tools/check.mjs` proves that a game repeats
itself exactly. `node tools/pack.mjs <folder>` makes the small version for the web.

## Thanks

Motion, sounds, textures and fonts come from people who gave them away: see [docs/credits](docs/credits). All voices are made by a computer; no real person was copied.
