# Speed

What the game costs, how that was found out, and which rules keep it that way. Every number says where it comes from:
**measured** on a real machine, **timed** on the machine the game is written on (four processor cores shared by many jobs, no
graphics card), or **counted** (instructions or cycles from a compiler: they say what is dear and what is cheap, not how many
milliseconds it takes).

## What it has to hold

| Machine | Picture | Tier | Has to hold |
| --- | --- | --- | --- |
| Windows laptop, Intel Iris Xe, 15 watts, 60 Hz (the owner's) | 848 x 987 | medium | 60 pictures a second. 7 ms a picture on the chip, because the processor and the page live off the same 15 watts |
| iPhone 12 and newer | about 936 x 2026 | medium | 60 pictures a second |
| phone of 2019 | about 1.0 million pixels | low | 60 pictures a second |
| desktop with a graphics card | up to 8.9 million pixels | high, ultra | the rate of the screen |

The title stands within two seconds of opening, everywhere. Nothing is built, unpacked or uploaded in the middle of a play.

## The start

What comes first, and why it is fast now:

1. `index.html` alone shows the stadium (one of four pictures of 37 to 75 KB, by the shape of the window, made by `tools/still.mjs`)
   and the name of the game. No script needed.
2. `src/main.js` loads what the menu needs. A second after opening the menu can be used; a line under it says how far the rest is.
3. Beside the menu, in small steps with a breath in between: models, cloth, sounds (unpacked in a worker, `src/core/beside.js`),
   then every shader is named to the driver at once, and each one paints a small picture nobody sees as soon as it stands
   (`src/app/warm.js`). What only close men need comes last, while the game may already be played.

| Start | Before | Now | How known |
| --- | --- | --- | --- |
| the owner's laptop, opening to the title | 13 s, of it 6.8 s building 52 shaders and 4.1 s drawing with each for the first time | the notes of the next visit will say | measured (speed notes) |
| the same start played through here, with a driver that takes as long for each shader as the laptop does: menu / living stadium / finest paint of the men | not timed | 0.9 s / 3.9 s / 7.1 s; the page never stands still for a shader | timed |
| low tier, processor slowed four times, 20 Mbit line, painting left out: first picture / menu / living stadium | 21.1 s for all of it | 0.7 s / 1.0 s / 12.4 s | timed |
| the same at full processor speed: menu / living stadium | not timed | 1.0 s / 3.6 s | timed |
| what the living stadium waits for | 12.5 MB, all of it | 5.6 MB of 10.9 MB | counted |

## Windows: Direct3D 11 and its compiler

Chrome on Windows hands every shader to Direct3D 11. Microsoft's compiler (fxc) reads it before the chip's own driver does, and
its time grows with the number of instructions. The numbers here are from that very compiler, run on the test bench; the bench
takes about 3.3 times as long as the owner's laptop.

| Shaders | Instructions per pixel before | now | Building all of them before | now |
| --- | --- | --- | --- | --- |
| near men: shirt, trousers, socks and shoes, helmet, skin | 1901, 1348, 1066, 1166, 1888 | 741, 617, 629, 797, 781 | | |
| close men (more than half the height of the window) | 2963, 1558, 1117, 1354, 1983 | 1013, 672, 693, 894, 1185 | | |
| all of the men, both halves | | | 16.0 s | 5.0 s |
| everything else (field, stadium, crowd, sky, passes) | | | 6.8 s | 2.6 s |
| together, on the bench | | | 22.8 s | 7.6 s |
| together, on the laptop | | | 6.8 s (measured) | about 2.5 s (counted), several side by side |

Rules that came out of it:

* Every function is written out again for every call. One paint function per thing, called in one place.
* There are two sets of shaders for the men, `near` and `close`, written from **one** text: what only close men show stands in
  `` fine`…` ``. A new kind of man needs a slot in the look table, not a new shader. `tools/limits.mjs` counts them.
* A shape a team cuts into cloth (stripes, shoulder caps, side panels) is a picture made at the start (`athlete-cuts.js`), not a
  branch in the shader; its colours are numbers in the look table (`athlete-look.js`).
* Whole numbers at a corner of a mesh must be `normalized` and multiplied back in the shader. Otherwise Direct3D builds the
  corner half of the shader a second time at the first draw, in the middle of a picture.
* No shader may be built after the first picture of a game. A new material belongs into `src/app/warm.js` or into the scene
  before it runs.
* `atan` is 17 to 20 instructions, one slot of the look table 2, one picture read 1 to 3. Counting is cheap, count.
* More than about 16 vectors alive at once make Intel's chip paint 8 pixels at a time instead of 16. The men of the near set
  stand at 15 to 20.

## One picture

What a whole picture from behind the line consists of on medium, night, clear, in the middle of a play, 936 x 2026 (counted for a
Mali-G715, millions of cycles, one core):

| Part | Cycles | Share |
| --- | --- | --- |
| field | 7.7 | 27 % |
| men, close and near | 8.3 | 29 % |
| corners of all meshes | 5.1 | 18 % |
| last pass (sharpening, glare, grading, grain) | 3.4 | 12 % |
| stadium without the crowd | 2.1 | 7 % |
| soft shadows on the grass | 1.4 | 5 % |
| crowd, screens, city, glare | 1.1 | 4 % |

Since then the stadium, the crowd, the city and the sky are painted half as large on low and medium and hang behind the game out of focus
(`src/render/house.js`). In the browser this is written with, which paints without a graphics chip, that takes 3 to 9 % off a whole picture.

The men were 34.9 million cycles of it before the wave that made this table, so the whole picture is about half of what it was.
The owner's laptop needed 11.4 ms for the old one at 848 x 987 (measured); what it needs now it will say itself, see below.

The processor's part: 5.6 ms a picture on the machine this is written on (timed), of it 1.9 ms the football of one tick and the
rest poses, skins and 63 draw calls; about 880 calls into WebGL. Garbage: 0.6 MB a picture in the first minutes, most of it numbers
of functions the browser has not yet translated; the collector takes under 2 ms at a time. The longest tick of a game was the first
big hit: the browser needed 10 ms and more to learn how this country writes a thousand. The game writes the comma itself now
(`thousands` in `src/core/units.js`), and a test keeps such words of the browser out.

The page around the picture (score, buttons, cards) costs the browser about a tenth of what the game's script costs. Two habits
keep it there: nothing on the screen is written that has not changed (`src/ui/dom.js`), and a changed word goes into the text that
is there, because for a new piece of text the browser goes through all rules of the style sheets that ask what an element contains.

## What the speed notes say

`src/app/pace.js` writes one small record per visit into the database of the page itself, which only its owner can read: the
graphics chip, sizes, times, and one small picture of the field. It is the only way to know how the game runs on a machine nobody
here has. Of interest in it:

* `start`, `title`, `first`: milliseconds until each of them.
* `fps`, `ms` (10th, 50th, 90th, 95th and 99th of a hundred pictures), `over50`, `worst` (the longest waits and when they were).
* `chip`: what every part of a picture costs on the chip, timed over a few pictures at the line and a few in a play: `all`, `field`,
  `player`, `staff`, `fans`, `city`, `sky`, `shadows`, `passes`, `last`, `resolve` and smaller ones. Chrome gives such a clock on
  Windows, Safari does not; without it the entry is missing. The clock disturbs the picture a little, that is why it runs only then.
* `shaders`, `broken`: how many there are and which one a driver refused.

## Memory

Counted from every picture and target the page makes, medium tier on a phone of 390 x 844 points (1.95 million pixels):
208 MB in the title and in the game, against 250 as the limit an iPhone's browser puts up with. The sounds need 64 MB more in a game; the theme
of the menus, ten more, is let go when a game begins, and of the booth only the last sixteen pieces stay unpacked. The
canvas has no depth of its own (8 MB): only the last pass paints on it.
Half-size faces, arms and folds are used below the high tier; pictures are thrown away in main memory once the chip has them.

## Tiers and the governor

`src/render/quality.js` holds every number that costs time on the chip. The first guess comes from the name of the chip, then one
real picture is timed behind the menu, and what worked is remembered for the next visit. In the game the governor trades
resolution for frame rate, never below `least`; when even that is not enough the next tier down is taken at a quiet moment.

A screen with one pixel for each pixel of the page, like the owner's, shows every bit of softness. There the picture is painted dot
for dot, to the very pixel (a canvas of 988 lines in a window of 987 is smeared in its middle), up to 1920 x 1200 on medium and
1366 x 768 on low. It is not painted smaller at the start unless a tenth less is not enough, and the lighter tier takes over as soon
as its picture is the sharper one: in the owner's window at once, on a full screen when medium would have to go under two thirds.
On phones, with two or three pixels for each of the page, the picture may go down to 55 %.

## Rules for shaders on phones

* 16 pictures and 15 vectors per shader is what WebGL 2 promises. The most any shader here takes is 12 and 11; `tools/limits.mjs`
  stops at 14 and 12.
* No `flat` varyings (they break on some Mali drivers), whole numbers travel as float and are read with `int(v + .5)`.
* No `fwidth`, no `dFdx`, no automatic mip level inside an `if` that differs from pixel to pixel.
* No draw call, no target and no pass more than needed: an iPhone's chip works in tiles, each switch of target writes them out.

## How to measure

| Question | Tool |
| --- | --- |
| Does every shader fit, are the men the right colour? | `node tools/limits.mjs --tier low,medium,high` |
| Does everything still run? | `node tools/check.mjs` |
| How big is the page, what does the start wait for? | `node tools/pack.mjs <folder>` |
| How long does it take on the machine of somebody else? | the speed notes, collection `speed` of the page |

Time under a full processor means nothing: count instructions and bytes, and time only what runs alone.

## Not measured

Real phones of any kind, the owner's laptop since the changes above, Firefox, and a Mac. The 60 pictures a second on an iPhone 12
and on a phone of 2019 are an estimate from counted cycles.
