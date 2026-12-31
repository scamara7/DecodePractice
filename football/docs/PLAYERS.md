# The shape of the players

What a football player looks like was measured in photos and brought into the model. The unit is the width of the helmet
as it is seen, mask included, because it is about 27 cm on everybody. Photos are for measuring only; none is in the game.

## Photos

| Man | Seen | Shoulders with sleeves | Chest | Waist | Hips | Thigh | Knee | Calf | Upper arm |
|---|---|---|---|---|---|---|---|---|---|
| Passer 1 | 3/4 front | 2.46 | 1.55 | 1.49 | 1.56 | .70 | .51 | | |
| Passer 2 | front | 2.10 | | 1.44 | | | | | |
| Receiver 1 | front | 2.33 | | 1.35 | 1.47 | | | | |
| Receiver 2 | 3/4 | 1.97 | 1.06 | 1.13 | | | | | |
| Receiver 3 | front | 2.25 | | 1.33 | 1.29 | | | | |
| Back 1 | turned | 2.05 | 1.24 | 1.15 | | | | | .60 |
| Back 2 | front | 2.30 to 2.50 | 1.44 | 1.34 | 1.52 | .76 | .55 | .58 | .44 |
| Linebacker 1 | front | 2.29 | 1.37 | 1.46 | 1.60 | .87 | .64 | | |
| Linebacker 2 | front | 2.29 | 1.24 | 1.30 | 1.54 | .80 | .61 | .53 | .51 |
| Linebacker 3 | front | 2.32 | 1.45 | 1.42 | 1.54 | | .54 | | |
| Tight end | front | 2.19 | 1.46 | | | | | | |
| End 1 | 3/4 | 2.05 | 1.26 | 1.41 | 1.70 | 1.05 | .58 | .56 | .46 |
| End 2 | front | 2.38 | 1.71 | 1.52 | 1.52 | .73 | .57 | | |
| Offensive line 1 | 3/4 | 2.11 | 1.34 | 1.50 | 1.80 | .79 | .63 | | |
| Offensive line 2 | front | | | | | .75 | .66 | .56 | .56 |
| Offensive line 3 | front | | | | | .82 | .70 | .60 | .60 |
| Offensive line 4 | back 3/4 | | | 1.71 | | 1.00 | .64 | .60 | |

Seen from the front the shoulder line is level to 13 cm from the middle, 1 cm lower at 19 cm, 6 cm lower at 25 cm and 13 cm
lower at 30 cm. The pads end 4 cm above the lower edge of the chin cup. A man in full gear is 6.4 to 7.2 helmets tall, and
the hem of the jersey at the belt halves him.

## The model

| Man | Shoulders | Pads | Chest | Waist | Hips | Thigh | Knee | Calf |
|---|---|---|---|---|---|---|---|---|
| Receiver, before | 2.50 | 2.47 | 1.29 | 1.39 | 1.56 | .82 | .52 | .59 |
| Receiver | 2.30 | 2.29 | 1.29 | 1.30 | 1.39 | .71 | .47 | .50 |
| Passer, before | 2.53 | 2.51 | 1.32 | 1.40 | 1.58 | .83 | .54 | .60 |
| Passer | 2.33 | 2.32 | 1.32 | 1.33 | 1.41 | .72 | .48 | .51 |
| Tight end | 2.37 | 2.36 | 1.37 | 1.37 | 1.49 | .77 | .52 | .57 |
| Linebacker, before | 2.61 | 2.61 | 1.41 | 1.45 | 1.63 | .87 | .58 | .65 |
| Linebacker | 2.41 | 2.41 | 1.42 | 1.41 | 1.52 | .78 | .53 | .59 |
| Back, before | 2.62 | 2.62 | 1.46 | 1.51 | 1.68 | .88 | .59 | .66 |
| Back | 2.42 | 2.41 | 1.47 | 1.45 | 1.56 | .79 | .55 | .60 |
| End | 2.42 | 2.41 | 1.45 | 1.44 | 1.55 | .78 | .54 | .59 |
| Lineman, before | 2.65 | 2.65 | 1.66 | 1.73 | 1.87 | .90 | .64 | .70 |
| Lineman | 2.44 | 2.44 | 1.64 | 1.62 | 1.72 | .85 | .62 | .66 |

The bodies under the cloth hold 85, 110 and 143 litres (light, athletic, heavy). Every man is a mixture of these three by
his weight for his height (`bulk` in `src/football/ratings.js`). `grow()` in `src/render/athlete-shader.js` then gives him his
own belly, neck and limbs and draws the trousers close to the leg from the outside: by a sixth on a receiver, by a tenth on
a back, by a fourteenth on a lineman. Inside, the thighs fill out at the top until they touch when he stands. Turned by 35
degrees the passer's thigh measures .73; the photo of passer 1 says .70.

## The crouch

A blocker's hips bend by 117 degrees with his thighs 33 degrees apart; a tackle on the other side goes to 142. The trousers are
draped over a man who stands, and no weights on two bones make a seat out of that: the cloth hung between his thighs like a
hammock. So `tools/model/squat.py` drapes them a second time over the man in his stance (the mean of five real stances) and
keeps the difference for every point: a shift, a change of its normal and the open sky it sees then, which is not what it sees
when he stands. They are the attribute `aSquat`, the last bytes of `aLean` and `aHeavy`, and the low byte of the way around the
leg in `aPaint.z`. `athlete()` mixes them in by how far each hip bends (`stance()` in `src/render/athlete-folds.js`); the towel
takes the shift of the cloth under it. The waistband and the hems do not move.

The seat is two round halves with a soft valley, and the line from the crotch to the knee is straight on the inside. Coloured
trousers are matt with a broad soft gleam; only white satin shines. Rain makes them dark and heavy, not like foil.
