// The offense's playbook. A play is data: where everybody lines up, what each man does, and in which order the
// quarterback looks. Everything in yards in play space (u right, d downfield), written strong right.
//
//   routes  slot -> route name ('dig', 'flat>'), 'block' (stays in to protect) or 'stalk' (blocks for the catch)
//   pa      { scheme, hole }  the run he shows first; linebackers believe it for a moment
//   boot    [u, d]            where he ends up after the fake, away from the run
//   screen  'back' | 'bubble' | 'tunnel': the line lets the rush go and gets in front of the ball
//   option  { key: 'end' | 'backer' | 'slot', keep: true }  on a run: the quarterback reads that man and gives, keeps or throws
//   w       how often it is called compared with the others of its group (1 = normal)
import { alignOffense, routePoints, routeSpec, FORMATIONS } from './formations.js';
export { alignOffense, routePoints, routeSpec, FORMATIONS };

const P = (id, name, group, formation, routes, reads, extra) => ({ id, name, group, kind: 'pass', formation, routes, reads, drop: 'five', w: 1, ...extra });
const R = (id, name, group, formation, scheme, hole, extra) => ({ id, name, group, kind: 'run', formation, scheme, hole, routes: {}, reads: [], w: 1, ...extra });

export const OFFENSE = [
  // ---- runs -------------------------------------------------------------------------------------------------------
  R('izr', 'Inside Zone', 'Runs', 'gunDoubles', 'insideZone', 1.0, { w: 2, tip: 'Press the A gap, then bend it back if the front flows over.' }),
  R('ozr', 'Outside Zone', 'Runs', 'singleback', 'outsideZone', 5.2, { w: 1.8, tip: 'Aim at the tight end, one cut, get north.' }),
  R('split', 'Split Zone', 'Runs', 'pistol', 'split', 0.8, { w: 1.2, tip: 'The tight end comes back across and kicks out the end. The cutback opens where he hits him.' }),
  R('duo', 'Duo', 'Runs', 'iForm', 'duo', 1.7, { tip: 'Double teams inside. Make the middle linebacker commit first.' }),
  R('powero', 'Power', 'Runs', 'iForm', 'power', 3.0, { tip: 'Down blocks, kick out, and the guard pulls through. Follow him.' }),
  R('counter', 'Counter', 'Runs', 'aceTight', 'counter', 3.2, { tip: 'One step the wrong way, then follow the guard and the tight end coming across.' }),
  R('iso', 'Iso', 'Runs', 'iForm', 'iso', 1.4, { w: 0.6, tip: 'The fullback takes the linebacker in the hole. Run right behind him.' }),
  R('stretch', 'Stretch', 'Runs', 'gunTrips', 'outsideZone', 5.0, { w: 0.9, tip: 'Three receivers pull the box apart. Get to the edge, or cut up inside the man who chases.' }),
  R('toss', 'Toss', 'Runs', 'pistol', 'toss', 8.5, { w: 0.7, tip: 'Out in space at once. Beat the first man to the corner and turn it up.' }),
  R('draw', 'Draw', 'Runs', 'gunSpread', 'draw', 0.8, { w: 0.6, tip: 'Show pass, let the rush run past you.' }),
  // ---- options: he decides after the snap (ai/options.js). key = the man nobody blocks ---------------------------------
  R('zread', 'Zone Read', 'Options', 'gunDoubles', 'insideZone', 1.0, { option: { key: 'end', keep: true }, w: 0.9, tip: 'Nobody blocks the end on the back side. He chases the back: keep it. He waits for you: let it go.' }),
  R('rpoglance', 'Glance RPO', 'Options', 'gunDoubles', 'insideZone', 1.0, { option: { key: 'backer' }, routes: { X: 'glance' }, reads: ['X'], w: 0.8, tip: 'Watch the linebacker on the back side. He steps up for the run: throw it right behind him. He stays: hand it off.' }),
  R('rpobubble', 'Bubble RPO', 'Options', 'gunOpen', 'insideZone', 1.0, { option: { key: 'slot' }, routes: { Y: 'bubble', X: 'hitch' }, reads: ['Y', 'X'], w: 0.8, tip: 'The man across from the slot cannot play the run and the bubble. Whatever he picks, take the other one.' }),
  // ---- quick game --------------------------------------------------------------------------------------------------
  P('stick', 'Stick', 'Quick', 'gunTrips', { X: 'hitch', Y: 'stick', H: 'speedOut', Z: 'go', RB: 'flat' }, ['Y', 'H', 'X', 'RB', 'Z'],
    { drop: 'three', w: 1.4, tip: 'Read the flat defender: if he widens with the out, the stick is open inside him.' }),
  P('slantflat', 'Slant Flat', 'Quick', 'gunDoubles', { X: 'slant', H: 'arrow', Y: 'arrow', Z: 'slant', RB: 'check' }, ['X', 'H', 'Z', 'Y', 'RB'],
    { drop: 'three', w: 1.1, tip: 'The curl-flat defender cannot cover both. Throw the slant behind him when he jumps the flat.' }),
  P('dslant', 'Double Slants', 'Quick', 'gunSpread', { X: 'slant', H: 'slant', Y: 'arrow', Z: 'slant', RB: 'check' }, ['H', 'X', 'Z', 'Y', 'RB'],
    { drop: 'three', w: 0.7, tip: 'The inside slant drags the linebacker with it. The outside one runs into the space he leaves.' }),
  P('spacing', 'Spot', 'Quick', 'gunBunch', { X: 'hitch', Y: 'corner', H: 'arrow', Z: 'spot', RB: 'swing' }, ['Z', 'H', 'Y', 'X', 'RB'],
    { drop: 'three', tip: 'Three levels on one side: corner, spot, flat. One defender is always wrong.' }),
  P('hitches', 'Hitch Seam', 'Quick', 'gunSpread', { X: 'hitch', H: 'seam', Y: 'seam', Z: 'hitch', RB: 'check' }, ['X', 'Z', 'H', 'Y', 'RB'],
    { drop: 'three', w: 1.4, tip: 'Look at the corners before the snap. If one of them is off, the hitch is yours. If they sit on it, throw the seam.' }),
  P('outs', 'Slot Outs', 'Quick', 'gunSpread', { X: 'fade', H: 'speedOut', Y: 'speedOut', Z: 'fade', RB: 'check' }, ['H', 'Y', 'X', 'Z', 'RB'],
    { drop: 'three', w: 1.1, tip: 'The fades take the corners away. Two slot men run to open grass on the outside.' }),
  P('choice', 'Empty Choice', 'Quick', 'gunEmpty', { X: 'slant', RB: 'arrow', Y: 'choice', H: 'seam', Z: 'hitch' }, ['Y', 'X', 'H', 'Z', 'RB'],
    { drop: 'three', w: 0.8, tip: 'Nobody is in the backfield. The tight end goes in, out or sits: away from the man on him.' }),
  // ---- screens -----------------------------------------------------------------------------------------------------
  P('rbscreen', 'Back Screen', 'Screens', 'gunDoubles', { X: 'go', H: 'seam', Y: 'block', Z: 'go', RB: 'slip' }, ['RB'],
    { screen: 'back', hole: -8, w: 1.3, tip: 'Let the rush come. Hold the ball until they are almost on you, then drop it over their heads.' }),
  P('bubble', 'Bubble Screen', 'Screens', 'gunOpen', { X: 'slant', Y: 'bubble', H: 'stalk', Z: 'stalk', RB: 'block' }, ['Y', 'X'],
    { drop: 'three', screen: 'bubble', hole: 15, w: 1.2, tip: 'Count: two blockers for two defenders out there means four free yards. Throw it at once.' }),
  P('tunnel', 'Tunnel Screen', 'Screens', 'gunOpen', { X: 'go', H: 'stalk', Y: 'stalk', Z: 'tunnel', RB: 'block' }, ['Z'],
    { drop: 'three', screen: 'tunnel', hole: 10, tip: 'He comes back inside behind his linemen. Catch it, find the lane, straight up the field.' }),
  // ---- play action -------------------------------------------------------------------------------------------------
  P('paboot', 'Boot', 'Play action', 'singleback', { X: 'go', H: 'sail', Y: 'drag', Z: 'deepOver', RB: 'block' }, ['H', 'Y', 'Z', 'X'],
    { pa: { scheme: 'outsideZone', hole: 5.2 }, boot: [-8.5, -7.5], w: 1.4, tip: 'Everybody runs right, you come out left. Three receivers at three depths in front of you.' }),
  P('padig', 'Play-Action Dig', 'Play action', 'gunDoubles', { X: 'deepDig', H: 'seam', Y: 'arrow', Z: 'curl', RB: 'block' }, ['X', 'Z', 'H', 'Y'],
    { pa: { scheme: 'insideZone', hole: 1.0 }, w: 1.2, tip: 'The linebackers step up for the run. The dig lands in the hole behind them.' }),
  P('pacross', 'Play-Action Cross', 'Play action', 'aceTight', { X: 'go', H: 'over', Y: 'arrow', Z: 'comeback', RB: 'block' }, ['H', 'Z', 'Y', 'X'],
    { pa: { scheme: 'duo', hole: 1.7 }, w: 1.1, tip: 'Watch the middle linebacker. If he bites on the run, the tight end crosses right behind his back.' }),
  P('papost', 'Post Cross', 'Play action', 'aceTight', { X: 'post', H: 'block', Y: 'block', Z: 'deepOver', RB: 'check' }, ['X', 'Z', 'RB'],
    { drop: 'seven', pa: { scheme: 'outsideZone', hole: 5.2 }, w: 0.8, tip: 'Two routes, seven blockers. If the safety takes the cross, the post is alone behind him.' }),
  P('leak', 'Leak', 'Play action', 'aceTight', { X: 'deepOver', H: 'leak', Y: 'block', Z: 'comeback', RB: 'block' }, ['X', 'H', 'Z'],
    { drop: 'seven', pa: { scheme: 'outsideZone', hole: 5.2 }, w: 0.35, tip: 'The tight end blocks, everybody forgets him, and he slips out the back door up the sideline.' }),
  // ---- man beaters -------------------------------------------------------------------------------------------------
  P('mesh', 'Mesh', 'Man beaters', 'gunDoubles', { X: 'drag', H: 'corner', Y: 'mesh', Z: 'dig', RB: 'wheel' }, ['H', 'X', 'Y', 'Z', 'RB'],
    { w: 1.2, tip: 'Crossers rub man coverage. Against zone they settle in the windows.' }),
  P('drive', 'Drive', 'Man beaters', 'gunTrips', { X: 'post', Y: 'basic', H: 'drag', Z: 'curl', RB: 'flat' }, ['H', 'Y', 'RB', 'Z', 'X'],
    { w: 1.2, tip: 'Shallow then basic: the linebacker who chases the drag opens the dig.' }),
  P('texas', 'Texas', 'Man beaters', 'gunDoubles', { X: 'curl', H: 'corner', Y: 'seam', Z: 'dig', RB: 'angle' }, ['RB', 'X', 'Z', 'H', 'Y'],
    { w: 0.8, tip: 'The back shows the flat, then breaks inside. No linebacker likes that matchup.' }),
  P('whip', 'Whip', 'Man beaters', 'gunBunch', { X: 'curl', Y: 'corner', H: 'whip', Z: 'drag', RB: 'check' }, ['H', 'Z', 'Y', 'X', 'RB'],
    { drop: 'three', w: 0.7, tip: 'He goes in with the traffic, plants, and comes back out. His man is still going the other way.' }),
  // ---- zone beaters ------------------------------------------------------------------------------------------------
  P('smash', 'Smash', 'Zone beaters', 'gunDoubles', { X: 'hitch', H: 'corner', Y: 'corner', Z: 'hitch', RB: 'check' }, ['H', 'X', 'Y', 'Z', 'RB'],
    { tip: 'High-low the corner. If he sinks under the corner route, take the hitch.' }),
  P('flood', 'Sail', 'Zone beaters', 'gunTrips', { X: 'post', Y: 'arrow', H: 'sail', Z: 'go', RB: 'check' }, ['H', 'Y', 'Z', 'X', 'RB'],
    { w: 1.1, tip: 'Three receivers in one deep third. The go clears it, the sail lands behind the flat defender.' }),
  P('curlflat', 'Curl Flat', 'Zone beaters', 'singleback', { X: 'curl', H: 'arrow', Y: 'arrow', Z: 'curl', RB: 'check' }, ['X', 'H', 'Z', 'Y', 'RB'],
    { w: 1.2, tip: 'Throw opposite the curl-flat defender, on time, as the receiver turns.' }),
  P('levels', 'Levels', 'Zone beaters', 'gunTrips', { X: 'go', Y: 'seam', H: 'basic', Z: 'in5', RB: 'check' }, ['H', 'Z', 'RB', 'Y', 'X'],
    { w: 1.1, tip: 'Two men come inside, one short and one behind him. Whichever the linebacker takes, throw the other.' }),
  P('ycross', 'Y Cross', 'Zone beaters', 'gunDoubles', { X: 'go', H: 'arrow', Y: 'over', Z: 'dig', RB: 'swing' }, ['Y', 'H', 'RB', 'Z', 'X'],
    { w: 1.2, tip: 'The tight end runs to the far side, over the linebackers and under the safeties. Wait for him to clear the second one.' }),
  P('deepouts', 'Deep Outs', 'Zone beaters', 'gunSpread', { X: 'out', H: 'seam', Y: 'seam', Z: 'out', RB: 'check' }, ['X', 'Z', 'H', 'Y', 'RB'],
    { tip: 'Two seams hold the safeties. Throw the out before he turns: late is an interception.' }),
  P('scissors', 'Scissors', 'Zone beaters', 'gunBunch', { X: 'dig', Y: 'corner', H: 'arrow', Z: 'post', RB: 'check' }, ['Y', 'X', 'H', 'Z', 'RB'],
    { w: 0.7, tip: 'A post and a corner cross in front of the same safety. He has to pick one.' }),
  // ---- shots -------------------------------------------------------------------------------------------------------
  P('dagger', 'Dagger', 'Shots', 'gunDoubles', { X: 'deepDig', H: 'seam', Y: 'drag', Z: 'comeback', RB: 'check' }, ['X', 'Y', 'H', 'Z', 'RB'],
    { drop: 'seven', w: 2, tip: 'The seam pulls the safety, the dig comes in behind the linebackers.' }),
  P('mills', 'Mills', 'Shots', 'gunDoubles', { X: 'post', H: 'dig', Y: 'drag', Z: 'comeback', RB: 'check' }, ['H', 'X', 'Y', 'Z', 'RB'],
    { drop: 'seven', w: 1.2, tip: 'If the safety steps up on the dig, throw the post over his head. If he stays, take the dig.' }),
  P('verts', 'Four Verticals', 'Shots', 'gunDoubles', { X: 'go', H: 'seam', Y: 'seam', Z: 'go', RB: 'check' }, ['H', 'Y', 'X', 'Z', 'RB'],
    { w: 1.1, tip: 'Hold the deep safety with your eyes, then throw the seam away from him.' }),
  P('tverts', 'Trips Verticals', 'Shots', 'gunTrips', { X: 'comeback', Y: 'bender', H: 'seam', Z: 'go', RB: 'check' }, ['H', 'Y', 'X', 'Z', 'RB'],
    { w: 0.8, tip: 'Three go up one side and the inside man bends across. The middle safety cannot be everywhere.' }),
  P('sluggo', 'Sluggo', 'Shots', 'gunDoubles', { X: 'sluggo', H: 'stick', Y: 'over', Z: 'curl', RB: 'check' }, ['X', 'Y', 'H', 'Z', 'RB'],
    { drop: 'seven', w: 0.6, tip: 'Slant, and go. It works when they have already been hurt by the slant.' }),
  P('postwheel', 'Post Wheel', 'Shots', 'gunTrips', { X: 'dig', Y: 'drag', H: 'slotWheel', Z: 'post', RB: 'check' }, ['H', 'X', 'Y', 'Z', 'RB'],
    { drop: 'seven', w: 0.6, tip: 'The post takes the corner inside, the wheel goes up the sideline he left.' }),
  // ---- goal line and short yardage -----------------------------------------------------------------------------------
  R('sneak', 'Quarterback Sneak', 'Goal line', 'goalLine', 'sneak', 0.6, { tip: 'Low, behind the center, everybody pushes. One yard, almost every time.' }),
  R('dive', 'Goal Line Dive', 'Goal line', 'goalLine', 'iso', 1.2, { tip: 'Three tight ends and a fullback. Pads down, straight ahead.' }),
  R('glpower', 'Goal Line Power', 'Goal line', 'goalLine', 'power', 3.4, { tip: 'Everyone blocks down and the guard comes round. Follow him in.' }),
  P('glflat', 'Fullback Flat', 'Goal line', 'goalLine', { X: 'corner', Y: 'block', Z: 'drag', H: 'flat>', RB: 'block' }, ['H', 'X', 'Z'],
    { drop: 'three', pa: { scheme: 'power', hole: 3.0 }, tip: 'They see the same run they have to stop, and the fullback runs right past them into the flat.' }),
];
export const OFF = Object.fromEntries(OFFENSE.map((p) => [p.id, p]));
/**
 * Against which calls a play is good, and against which it is not: [good, bad]. Not an opinion, but what tools/matrix.mjs measured, thirty plays a pair.
 * The headset uses it, and so does a defense that has seen a play too often (callsheet.js).
 */
export const VERSUS = {
};
