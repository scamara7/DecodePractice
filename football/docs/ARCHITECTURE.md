# Pad Level: architecture and contracts

Working title: **Pad Level** (low man wins). A physics-based American football simulation that runs in a
browser on a phone or a desktop, with a simulation core that knows nothing about the browser.

The goal is a football game that beats Madden at the things physics makes possible: tackles, blocks and
catches that are never canned, coverages that really read routes and really read the quarterback's eyes,
and a game that teaches football while you play it.

## The one rule

**The simulation decides, everything else only shows.** `src/core`, `src/sim`, `src/anim`, `src/football`
are plain JavaScript modules with no DOM, no three.js, no `Math.random`, no `Date`. They run in Node at
hundreds of times real time, which is how NFL realism gets measured instead of guessed, and how the core can
later move to another engine. `src/render`, `src/ui`, `src/audio`, `src/input` may read simulation state but
never change it, except through `sim.setUser(cmd)` and `game.*` calls.

No build step. Native ES modules, served as they are. three.js 0.187 is vendored; `index.html` has the import
map (`three`, `three/addons/`). Nothing loads from another host.

## Units and axes (src/core/units.js)

SI everywhere: metres, seconds, kilograms, radians. Yards, mph and pounds only in data entry and UI.

* World: x across the field, y up, z along the field, right handed (three.js). Midfield is the origin. Goal
  lines z = +-45.72, end lines z = +-54.864, sidelines x = +-24.384.
* Heading `yaw`: forward vector is (sin yaw, 0, cos yaw). yaw 0 faces +z. A character facing +z has his left at +x.
* `dir` = +1 when the offense attacks +z, else -1. Play space `(u, d)`: u metres to the offense's right of the
  ball, d metres downfield of the line of scrimmage. Convert only with `playToWorld` / `worldToPlay`.
* Simulation tick: 60 Hz fixed (`TICK`). Contact physics substeps inside a tick. Rendering interpolates.

## Skeleton (src/anim/skeleton-data.js, skeleton.js)

28 bones, T-pose rest, rest rotations are identity, so a pose is one quaternion per bone relative to the
T-pose. `pose.q[0]` (hips) is a world rotation that includes heading; the rest are local to the parent.
`fk(pose, scale, W)` gives world joint positions `W.p` (N*3) and rotations `W.q` (N*4). The skin matrix of bone
i is `T(W.p[i]) * R(W.q[i]) * S(scale) * T(-REST[i])`. Rest positions may be refined to fit the mesh; names,
order and parents may not change.

## Player entity (src/sim/player.js)

```
id 0..21        index in sim.players; 0..10 belong to team 0, 11..21 to team 1 (fixed for a game)
team 0|1        side 'O'|'D' (this play)     slot  assignment slot this play: QB RB FB X Z H Y TE2 LT LG C RG RT /
                                             DE1 DT1 DT2 DE2 WLB MLB SLB CB1 CB2 NB SS FS DB (see playbook)
pos             roster position: QB HB FB WR TE T G C DE DT OLB MLB CB FS SS K P LS
num first last  jersey and name             rt   ratings 0..99 (see src/football/ratings.js)
ph              { height m, mass kg, vmax m/s, tau s, alat m/s2, brake m/s2, turn rad/s, reach m, jump m, radius m,
                  scale = height / REF_HEIGHT, bulk 0..1 (0 lean, 1 lineman) }
p {x,y,z}       root: ground point under the pelvis; y > 0 while airborne
v {x,y,z}  a {x,z}  yaw
cmd             { x, z desired velocity m/s; yaw desired facing or null; sprint 0..1 }   written by a brain or the user
look            { x, y, z, w, turn } where the eyes go, w = weight 0..1, turn = how much more than usual the shoulders go with them
state           'up' | 'air' | 'contact' | 'falling' | 'down' | 'getup'
engaged         null or the block engagement he is part of
foe  foeT       the man in front of him and the seconds until their pads meet (`sees` in blocks.js; for the eye only)
act             null or { name, t, dur, ...params } the current whole-body action (see Actions)
stance          pre-snap stance name (see Stances)
hands           { L:{x,y,z,w}, R:{x,y,z,w} } world IK targets with weights 0..1
hasBall         stamina 0..1
body            null, or the physical body while contact physics owns him (see Physics)
lies  rise      how he lay when physics let go of him { front, low, hips, chest }; null, or his way up { clip, mirrored, t, rate, up, ... }
gait  plant     the step he is in { foot, phase, rate, steps }; null, or the foot he digs in to cut or stop { side, t, dur, strength }
anim            animator state (src/anim/motion.js)
ai              scratch space for his brain, cleared every snap
assign          his assignment this play (see Playbook)
```

Every field a man can ever have is there from the start (`makeEntity`, `mind`): a browser translates a function for men who are laid out alike, and
starts over in the middle of a play when one of them turns out to be different.

## Actions and stances (names are the contract between sim, animation and audio)

Actions `act.name`: `snap throw pumpfake handoff takeHandoff pitch jukeL jukeR spinL spinR stiffarmL stiffarmR truck
hurdle dive slide catch jumpCatch diveCatch swat tackle tackleDive hitstick passSet drive cutblock swimL swimR rip
bull kick punt hold fairCatch celebrate* getupFront getupFrontKnee getupFrontCrawl getupFrontTired
getupBack getupBackKnee getupBackRoll pulledFront pulledBack stumble signalTD signalFirst signalIncomplete
signalDead throwFlag`.

Stances `stance`: `three (3-point) four two (2-point tackle) center qbUnder qbGun back wr slot te lb db safety
kicker punter holder official`.

## Physics (src/sim/)

`move.js` locomotion with force limits; `balance.js` staying on two feet (`e.tip`, `shove`, the hand on the turf `e.save`, and `e.jar`:
a blow he survives, which `motion.js` shows as a twist of the trunk and a whip of the head); `tackle.js` commit,
lunge, contact, and then one of: wrap (`held`), hang on (`hangOn`: his whole body pulls at the runner, who stays on his feet), knocked off his feet
(`blast`), run over (`trample`), a miss; the pile and getting up. Who hits instead of holding is decided three steps away (`thumps` in
`src/football/ai/pursuit.js`, rating `hitPower`). `rise.js` how a man gets up: one of seven recorded movements that fits how he lies, how heavy and
tired he is and where nobody is in his way, and he is moved along it. `ground.js` keeps whoever lies, rises or stands by out of each other once physics has let go. `body.js` is the physical body of a man off his feet: 13 rigid parts with real
masses, joints with limits and muscles, grips, contacts (XPBD, 7 substeps); `Ghost` stands in for a man still on his feet. `loose.js` how the ball gets
out and the scramble for it. `impact.js` gives a hit its name from what the collision did, never from dice, and emits `impact`; `src/app/impact.js`
makes the moment of it (time, lens, tag), `src/app/highlights.js` plans the replay, `src/render/angles.js` finds the place for the lens. `ball.js`
the ball as a spinning ellipsoid with drag, lift, wobble and bounce. Player-to-player forces are always equal and opposite; only the ground is
external. Outcomes come from momentum, leverage and grip, never from a scripted "tackle animation". `settings.hits` 'big' | 'real' says how far a
big hit throws a man, not who wins it.

When `player.body` is set, `player.body.W` holds the world pose (same layout as `fk`) and overrides animation.
A man who comes down upside down goes over at once (`topple` in `tackle.js`): nobody balances on his helmet.
`poseWorld(player, W)` in `src/anim/motion.js` returns whichever applies: renderers call only that.

## Movement (src/anim/)

`motion.js` turns what a man does (speed, turning, `act`, `stance`, `engaged`, `crouch`, `meet`) into a pose, 60 times a second. **Legs**: families of
cycles (`fwd easy strut back side chop set pocket drive`, and `drop burst brake`) are blended by speed and by the way he goes relative to his hips; a foot
that is down stays down in the world (`plant`) and is let go with a real step, never by sliding. **Trunk**: lean from the acceleration he really has,
absorbed at every step. **Block**: hands first (`stepApproach` in `grapple.js`, by `e.foeT`), then the pads, then both men trade blows; `apart` keeps two helmets
and two trunks out of one place, `engaged.past` is the outside of a double team. **Before the snap**: `waiting.js` (weight, bounce, small steps, eyes, busy hands; who may
do what stands in `HABITS`), and the real steps of the back seven come from `creep` in `src/football/ai/between.js`. **After the whistle**: `winds` (he straightens up and runs it out), the clips come from `src/football/ai/after.js`. The picture changes 1.3 seconds
after an ordinary play, so nobody waits lying down: the heap comes apart from the top (`untangle` in `tackle.js`), and whoever is on his knees or sits rises from
there (`startRise` in `src/sim/rise.js`; `e.rise` says which recording and where in it he is, the animation only shows it). **Rhythm**: the drawn legs follow the
simulated step (`e.gait`) closely only in a real cut; else within a sixth, so a man at full speed takes 4 to 4.6 steps a second as sprinters do. The library is written by
`tools/motion/build.mjs` from mirrored motion capture and `tools/motion/author/*.mjs`; it also writes the times of all actions (`action-times.js`).
What to run after a change: `tests/motion`, `motion-man`, `after`, `athlete`, and `tools/bodycheck.mjs 16` (sliding feet, limbs in the turf, bodies in each other).

## Events (`sim.events`, drained once per rendered frame by `sim.takeEvents()`)

`{ type, t, ... }` types: `whistle snap throw{by,to,speed} catch{by,contested} drop{by} breakup{by} intercept{by} incomplete
hit{a,b,impulse,x,y,z,big} tackle{by,on,yards,big} breakTackle{by,from} juke{by} spin{by} stiffarm{by,on} hurdle{by} pancake{by,on}
sack{by,on,yards} pressure{by} fumble{by} recover{by} handoff firstDown touchdown{team,by} safety{team} fieldgoal{good,dist}
pat{good} twopoint{good} punt{by} kickoff{by} touchback fairCatch{by} bounce{x,z,speed} post{x,y,z} footstep{id,x,z,speed} outOfBounds{by}
flag{foul,on} impact{name,force,mph,show,big,by,on,x,y,z,nx,nz} named{name,on,by,more} (the hit has a better name and is worth more) save{by} (a hand on the turf keeps him up) squirt{by,x,z} (the loose ball slips away from under him) quarterEnd twoMinute halftime final timeout{team} playCalled{off,def} read{by,key,decision}`

## Game (src/football/game.js)

`game.choice` = { title, detail, options, then } while the game waits for an answer (toss, try, kickoff, penalty); answer with
`game.choose(id)`. `play.special` describes a kick (src/football/special.js), `play.quick` is 'kneel' or 'spike'.
Rules: rules.js (what a dead ball means), penalties.js (what a foul costs), flags.js (who sees it), decide.js (the coach).
Events of the kicks and the officials: `coin meter snapCaught kick fieldgoal blocked fielded muff downed flag{foul,by,dead} kneel spike
timeout twoMinute quarterEnd`.
`game.phase`: `coin kickoff playcall presnap live dead try halftime final paper`. Also `quarter clock playClock
clockRunning score[2] timeouts[2] possession down toGo los (world z) ballX dir`. The game never waits for the UI: an
uncontrolled side calls its own plays, and a controlled side that waits too long is auto-called.

## The course of a quick game: tap, snap, play, hit, next

"Play" sends `startGame { quick: true }`. The game opens in `playcall` with `g.lined`: his ball at his own 25, the men stand at the line, four cards lie
over the live field (`src/ui/callsheet.js`). The best one is first: `g.advice` from `src/football/advice.js`; `withKick` puts a kick in its place among them.
`g.callPlay` lines the men up anew, "Snap" lies where the card was. After the whistle `rest()` in `game.js` says how long the pile is looked at (1.3 to 2.8
seconds), then the next cards are there; a tap is `g.skip()`. No toss, no kickoffs, overtime from the 25.
* `sim.settings`: `quick`; `defense` 'none' | 'big' (their third and fourth downs and the last twenty yards) | 'all'; `first`: somebody's very first game (four
  plays that work against a defense that sits back, no flags, weaker drives told).
* Phase `paper` (`src/football/paper.js`): the part of their drive that he does not play comes from `quick-game.js` with the state of this game, one row after the other
  in `g.paper`, shown by `src/ui/ticker.js`: five lines at most (scores, flags, sacks, third downs, long gains, how it ended), half a second each, the plays between them only
  counted. `g.paper.ball` runs over the field, `FieldPaint.way` draws the way it has come, `Show.along` films it. When one story follows another, both together are kept short. `g.giveBack()` tells the rest of a drive that has begun. How good such a drive is goes by the level (`LIFT`).
* `src/ui/setup.js` keeps what is played next and his record. Everybody begins as a rookie; `book(won)` makes him a pro after his second win.
* `src/ui/spot.js`: the very first times two or three words stand where the thumb has to go, each until he has done it once (`env.learned`).
* `HASTE` in `src/app/app.js`: how fast the game runs (1, 1.15, 1.25). A pass play gets a third of that, somebody new less.
* After the game: `src/app/story.js` (headline, three figures, the man of the game, the play worth seeing again) and `src/ui/screens/post.js`.
* A place for something of the day: `dailyTile(env, bus, nav, where)` in `src/ui/screens/daily.js` returns `{ el, update?(model) }` or null; where is 'title' or 'post'.
`tests/tempo.test.mjs` counts the taps and the seconds.
Menus are walked through with arrows, the cross or a stick (`src/ui/focus.js`): everything that can be pressed carries `data-focus`, what a button does at once `data-pad`.

## What there is to come back for

Everything here lives on the device (`localStorage`, always in `try`), nothing knows of other players. The rules are headless in `src/football`, the books in `src/app`, the
pages in `src/ui/screens`, their looks in `css/modes.css`. Every page is a `.title` page: a man on the field in the hole `.title-stage` (`bus.emit('stage', ...)`), one big thing to do.
* **Situations** (`moments.js`): thirty written down in five groups, and `daily('2026-12-31')` makes one a day from the date, the same for everybody (the app passes the day in).
  `Trial(sim, M)` puts a game into the situation, is asked by `Game.begin` whether it is over (`g.trial.ends`), and judges it (`verdict()`: won, three stars, three figures).
  `sim.settings.only` = the plays on the sheet, `they` = what the story says about the other defense. `src/app/challenges.js` starts them and keeps stars and days (`padlevel.moments`,
  `padlevel.days`), `src/ui/mission.js` is the card before the first play, `screens/daily.js` and `moments.js` are the pages and the verdict. After a change of the football run
  `tests/moments.test.mjs`: each one has to be won and lost by the computer.
* **His career** (`goals.js`): `Count` counts what he does in a game, forty goals, twenty levels, nineteen gifts (`GIFTS`: uniform, helmet, celebration, ball, lights). `src/app/progress.js` keeps
  the books (`padlevel.career`) and puts on what he has chosen: `kits`, `worn(kind)`, `sim.settings.joy`, `ball.wear`, `world.house`. Page: `card.js`. A goal that is reached in the middle of a game is his
  after that play (`early`, `whistle`: "Goal 3 of 40: Got him" in the line under the score); what a new level brings goes on by itself until he has chosen something of that kind himself (`S.own`), the helmet
  in the picture after the game in the moment the bar gets there (`paint`, `unveil`).
* **The road** (`road.js`): quick games lead past the seven other teams, and round again, one level harder. `ahead()` and `book()` in `src/ui/setup.js`.
* **A game that was left** (`src/app/kept.js`, `padlevel.game`): written down after every play, the title offers it first.
* **The second copy** (`src/app/cloud.js`): where the page offers `claude.use('db')` and knows who is there (`claude.use('user')`, both have to be declared for the page), all of this is also written to
  `data/users/<id>/`: `career`, `stars`, `game`, `season0`-`2`, `live0`-`2`, packed. Nobody else can read it, the owner of the page included. It is read once at the start and joined: books by `both()` and
  `Challenges.take`, of a season or a game the newer one counts (`at`), two different leagues both stay. `tests/cloud.test.mjs` plays it with two devices.
* **The season**: the league on paper is `season.js` (table, weeks, `finishWeek`), `quick-game.js` (one game in milliseconds), `offseason.js` (`summer(L)` does all of it), `news.js` (`ahead`, `after`: the
  headlines around his game), `focus.js` (the one decision a week: `offers`, `choose`, `prepare` changes the rosters of that game, `brought` says what it was good for). `src/app/career.js` keeps three of them
  (`padlevel.season.N`) and carries his game onto the field. `screens/week.js` is the front, a page with one button for every state (pick, before, live, film, after, out, cup); `season*.js` are the
  paper pages behind it (screen id `league`).

## User commands (`sim.setUser(cmd)` once per tick)

```
{ team: 0|1|null, moveX, moveY: -1..1 camera relative (moveY + = away from the camera), sprint 0..1,
  lookX, lookY: right stick, screen space, camYaw: camera heading,
  leadX, leadY: how far the finger pulls the badge it holds, camera relative: where in front of his man the ball goes,
  real: handling by the numbers alone, glass: no stick in his hand (whoever lets go runs on), easy: the men are the buttons ("Pro passing" is off),
  chase: the tackle button is held down: his defender goes after the ball by himself, assist 0..1: help with the aim of a kick,
  actions: [ ...edge-triggered since the last tick ] }
```
Actions: `snap nextRead prevRead {look:id} chargeStart {chargeTo:id, stay, tap, finger} chargeEnd {chargeEnd:{x,y}} chargeCancel throwAway tuck keep
pumpfake skill (the right move) lower (truck, or dive near a line) jukeL jukeR spin stiffarm truck hurdle dive slide switch switchL switchR {take:id}
tackle hitstick strip swat pick catchHigh catchSecure catchRun fairCatch kickAim{v} kickPower kickSwing motion motionL motionR`.
What a level changes: how wide the right moment is (`EASY` in src/sim/timing.js), and on 'rookie' also that the computer's men see everything later
(`level()` in src/football/gameplan.js: what they read, never how they run or hit) and that his runner helps himself (`help()` in src/sim/user.js).
When a move is worth something is written in src/sim/timing.js; `input.field` (src/app/app.js) tells the mouse what lies under it on the grass.

## HUD model (what the UI is given each frame)

```
model = {
  screen: 'title'|'game', paused, teams:[home, away], userTeam: 0|1|null,
  game: { phase, quarter, clock, playClock, clockRunning, score, timeouts, possession, down, toGo (yards), goalToGo,
          spot: {yard, half, text:'POR 35'}, },
  mode: 'offPre'|'pass'|'run'|'air'|'defPre'|'def'|'kick'|'field'|'watch'|'playcall',   // field: under a kick, before the catch
  user: { id, num, last, pos } | null,
  play: { off: Play|null, def: Call|null },
  passing: { focusId, charge 0..1, charging, pressure 0..1, receivers: [{ id, slot, num, order, open 0..1, x, y, onScreen }] } | null,
  runner: { mph, stamina } | null,
  kick: { stage:'aim'|'power'|'accuracy', aim, power, accuracy, distance } | null,
  result: { title, detail, tone:'good'|'bad'|'big'|'info' } | null,
  playSheet: { side:'O'|'D', groups: [{ name, plays: [Play|Call] }], suggested: [ids] } | null,
  adjust: { title, options: [{ id, label, on }] } | null,        // pre-snap coverage / protection choices
  film: { t, dur, speed, playing, cam, notes: [{ t, text, focus }] } | null,
  stats, settings
}
```
Receivers' `x, y` are CSS pixels. UI intents go out on one bus: `bus.emit(name, payload)` with names `startGame startPractice
pause resume quit callPlay flipPlay audible hotRoute adjust timeout film filmSeek filmPlay filmCam setting photo`.

## Rendering contracts

* `src/render/athlete.js`: `loadAthletes(renderer, base)`, `new AthleteRenderer(assets, {max, quality})` with `.group`,
  `.setLook(i, look)`, `.setPose(i, W)`, `.setVisible(i, on)`, `.update(camera)`. All people on the field, officials included.
* `src/render/world.js`: `createWorld(renderer, scene, {home, away, time, weather, quality})` with `.update(dt, {camera, focus,
  excitement})`, `.setConditions({time, weather})` (a new game: fresh turf, the stand on its feet), `.dispose()`. Stadium, field, crowd, sky,
  lights, shadows, weather. `.react(kind, {team})` moves the house: touchdown sack turnover groan kickoff bigplay thirdDown wave, and the shows
  `entrance` and `win`. A touchdown at home, an entrance and a win dim the lamps and light the fires at the tunnel (`stadium-fire.js`).
* `src/render/post.js`: `createPost(renderer, scene, camera, quality)` with `.render(dt, {focusDist, dof 0..1, ...})`, `.setSize`.
* `src/render/house.js`: on low and medium whatever stands outside the wall of the field (stands, crowd, boards, city, sky) is painted into a
  picture of its own, half as large, smeared and hung behind the game: sharp men in front of a soft house, for less than sharp stands cost.
  Such things live on the camera layer `HOUSE` (`outside(group)`), everything else on layer 0, lights on both. High and ultra have a real lens.
* `src/render/quality.js`: tiers `low medium high ultra`, automatic choice, dynamic resolution, render scale 0.5 to 2.
* `src/render/director.js` cameras, `overlays.js` coverage zones, reads, routes and eyes, `fx.js` turf and impact particles,
  `replay.js` records world poses at 60 Hz and plays them back at any speed.

Everything is lit with physical units in mind and written to be resolution independent: field lines, numbers, jersey
numbers and stripes are computed in shaders, so they stay sharp at 4K and beyond.

## Performance budget

Phone (recent iPhone, WebGL2, about 780 x 1690 render target): 60 fps, under 350k triangles and 60 draw calls a frame,
under 4 ms of JavaScript. Desktop: 4K at 60 or more, with quality to spare for supersampling.

## Files and owners

One owner per file. If you need a change in a file you do not own, say so in your report; do not edit it.
Test pages live in `tests/pages/<area>.html`, tests in `tests/<area>.test.mjs` (node:test), credits and licences for any
outside asset in `docs/credits/<area>.md`. `tools/shoot.mjs` screenshots a page; `tools/serve.mjs` serves the folder.
