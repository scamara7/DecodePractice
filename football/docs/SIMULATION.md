# The simulation: how the parts talk to each other

Read ARCHITECTURE.md first. This is the contract inside `src/sim` and `src/football`. A working first version of every
file exists: plays run, games finish, `node tools/simulate.mjs 4` prints league numbers. Each file below gets replaced by
the real thing by its owner. Names and shapes here are fixed; you may add fields if you document them at the bottom.

## One tick (`Sim.step`, 60 Hz)

1. `game.before(dt)`: clock, phases, play calls, snap.
2. `runBrains(sim, dt)` (`football/ai/index.js`): one brain per man. **Brains only write intentions**, never `p`, `v` or outcomes.
3. `applyUser` (`sim/user.js`): the user's stick and buttons overwrite the intentions of the man he controls. Same body, same limits.
4. `stepMove` (`sim/move.js`) for every man who is free: not `engaged`, no `body`.
5. `stepContact` (`sim/contact.js`): `stepBlocks` (blocks.js), overlapping men, `stepTackles` (tackle.js), physical bodies (body.js).
6. `stepBall` (`sim/play-ball.js`): held, thrown, caught, tipped, loose.
7. `sim.animate.apart` (no two helmets and no two trunks in one place), then `sim.animate.stepAnim` for every man, if a motion library is attached.
8. `game.after(dt)`: lines, whistles, scoring.

Randomness: `sim.rng.ai` (decisions), `sim.rng.phys` (execution error), `sim.rng.game` (play calling, penalties). Same seed, same game. Never let
the renderer, the wall clock or iteration over unordered things change an outcome.

## Intentions a brain may write on its man `e`

| field | meaning | read by |
|---|---|---|
| `cmd {x,z,yaw,sprint}` | wanted velocity (m/s, world), facing or null, 0..1 effort | move.js, blocks.js, body.js |
| `look {x,y,z,w,turn}` (`eyes()`) | where the eyes are, and with `turn` the shoulders too: a receiver sells the wrong way before a hard break | animation, coverage logic (`sim.play.focus` for the QB) |
| `hands.L/R {x,y,z,w}` | world hand targets | animation, catching |
| `block {on, kind, x, z, lean?}` | wants to block entity `on`. kind `pass drive double cut stalk screen`; (x, z) = the way he wants to move him; lean -1..1 which shoulder he has to win (minus = offense's left) | blocks.js |
| `rush {move, x, z}` | what an engaged defender is trying: move `bull swimL swimR ripL ripR spin longarm` or null, and the point he wants to reach | blocks.js |
| `tackle {on, style}` | is trying to tackle `on`: `wrap hit dive ankle strip` | tackle.js |
| `move {name}` | carrier's requested move, names of ARCHITECTURE.md | moves.js |
| `jam {on}` | press or hand-fight a receiver | handfight.js |
| `play` on the ball: `catchMode 'secure' 'high' 'rac' 'swat'` | how he plays a ball in the air | play-ball.js |

`e.ai` is cleared before every play (`resetForPlay`). `e.ai.why` = a short plain-English reason for what he is doing right now ("carrying #2 up the seam",
"eyes pulled him to the stick"). The film room shows it, so every brain sets it when it changes its mind. Never build a string every tick.

## Physics hands back

`e.engaged` null or `{ kind, o, d, others[], t, lev -1..1 (who is lower), win -1..1 (+ = blocker winning), side -1..1 }`; `e.state`; `e.body`; `e.v` after contact; events.
`e.stamina`, and `e.ai.beat = { t, by }` when a blocker has just been beaten.

## `sim.play`: the current down

`off` Play, `def` Call, `flip`, `dir`, `losZ`, `ballX`, `offTeam`, `t` seconds since the snap, `snapped`, `dead`, `qb` id, `reads` ids in progression order,
`focus` id the QB is looking at, `focusT` seconds he has been looking, `pressure` 0..1, `throwing {to, power, at, ...}` or null, `thrown {t, air, to, away}` or null,
`caught {by, z, t}`, `holeU` yards, `userDef` id, `adjust` coverage adjustments in force, `special` null or the kick in progress, `rushers` ids, `prot` protection in force.

## Plays and calls (all distances in YARDS in play space: u to the offense's right, d downfield)

```
Play = { id, name, group, kind: 'pass'|'run'|'playaction'|'rpo'|'screen'|'qbrun', formation, personnel, tags: [],
         routes: { slot: 'name' | { route:'name', ...changes } }, reads: [slots], drop: 'quick'|'three'|'five'|'seven'|'boot',
         protect: name in playbook/protection.js, motion: null | { slot, to:[u, d], when:'settle'|'snap' },
         scheme, hole (run plays, see playbook/runs.js), beats: [call groups or ids], tip: one plain sentence }
Call = { id, name, group: 'Man'|'Zone'|'Match'|'Pressure'|'Goal line', personnel, front, shell: 1|2|0, assign: { slot: Assignment },
         adjust: [{ id, label, tip }], strong: [], weak: [], tip }
Assignment = { do:'rush', gap, path? } | { do:'man', on: slot | 'back' | ..., ... } | { do:'zone', zone, side, ... } | { do:'spy' } | match rules with do:'match'
```

* `playbook/index.js` is the only door: `OFFENSE OFF DEFENSE DEF FORMATIONS ZONES ROUTES alignOffense alignDefense routePoints countReceivers`.
* `alignOffense(play, { flip, roomL, roomR }) -> { slot: { u, d, pos, stance } }`, always eleven.
* `alignDefense(call, align, { roomL, roomR, adjust }) -> { slot: { u, d, pos, stance, assign } }`, always eleven.
* `playArt(play, { flip }) -> { men: [{ slot, u, d }], paths: [{ slot, kind: 'route'|'block'|'run'|'motion', pts: [[u, d]], read: 1.. }] }` and
  `callArt(call, align) -> { men, zones: [{ slot, u, d, w, h, kind: 'zone'|'match'|'deep' }], lines: [{ slot, to:[u,d], kind: 'man'|'rush' }] }` give the interface its diagrams.

## Who owns what

| area | files |
|---|---|
| bodies | `sim/body.js` (new), `sim/tackle.js`, `sim/contact.js`, `tools/body/*`, `tests/bodies.test.mjs`, `tests/pages/body.html` |
| trenches | `sim/blocks.js`, `football/ai/line.js`, `football/ai/rush.js`, `football/playbook/protection.js` (new), `football/playbook/runs.js` (new), `tests/trenches.test.mjs` |
| passing | `sim/ball.js`, `sim/play-ball.js`, `football/ai/qb.js`, `football/ai/receivers.js`, `football/ai/routes.js`, `football/playbook/offense.js`, `football/playbook/routes.js`, `football/playbook/formations.js` (new), `football/playbook/index.js`, `tests/passing.test.mjs` |
| coverage | `football/playbook/defense.js`, `football/ai/coverage.js` and `coverage-*.js`, `football/ai/pursuit.js`, `sim/handfight.js` (new), `tests/coverage.test.mjs` |
| runner | `football/ai/carrier.js`, `sim/moves.js`, `sim/move.js`, `sim/user.js`, `tests/runner.test.mjs` |
| game | `football/game.js`, `football/rules.js` `special.js` `caller.js` `explain.js` `penalties.js` (new), `football/stats.js`, `football/roster.js`, `football/scenario.js`, `football/ai/between.js`, `tests/game.test.mjs` |
| integration (the lead) | `sim/sim.js`, `sim/player.js`, `football/ai/index.js`, `football/ai/common.js`, `src/render/*`, `src/main.js`, `index.html`, `tools/*.mjs`, both contract documents |

## Tools

* `node tools/simulate.mjs [games] [seed]` whole games, league numbers. `node tools/check.mjs` the gate.
* `node tools/film.mjs --off verts --def c3sky --seed 5 --times 0,1,2,3 --out x.png` draws a play from above. Look at a lot of these.
* `node tools/share.mjs start|pull|deliver <area> [files]` private copies and safe delivery.
* `src/football/scenario.js`: `scenario({...})` puts a sim at the line for any play, call, spot and seed; `runPlay(sim)` runs it out.
