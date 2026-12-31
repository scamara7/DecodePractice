// The player entity: one plain object per man, reused for the whole game.

export function makeEntity(id, team, entry) {
  const e = {
    id, team,
    side: team === 0 ? 'O' : 'D',
    slot: '', pos: entry.pos,
    num: entry.num, first: entry.first, last: entry.last,
    height: entry.height, mass: entry.mass,
    rt: entry.rt, ph: entry.ph, appearance: entry.look || {}, entry,

    p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, a: { x: 0, z: 0 },
    yaw: 0, yawRate: 0,
    cmd: { x: 0, z: 0, yaw: null, sprint: 0 },
    look: { x: 0, y: 1.6, z: 0, w: 0, turn: 0 },
    hands: { L: { x: 0, y: 0, z: 0, w: 0 }, R: { x: 0, y: 0, z: 0, w: 0 } },

    state: 'up', stateT: 0,
    act: null, stance: null, flank: 0,                // which side of his own ball he lines up on: 1 right, -1 left
    rise: null, lies: null,                           // on his way up from the grass, and how he lay there (rise.js)
    cue: '',                                          // something only the picture needs: the snap out of the centre's hand, the catch in the gun
    cut: false,                                       // he was just put somewhere: nothing of how he stood before is seen any more
    engaged: null, foe: null, foeT: 0,
    hasBall: false,
    stamina: 1,
    body: null,
    anim: null,
    ai: mind(),
    assign: null,
    onField: true,
    gait: null, lean: null, plant: null, balance: 1, padLevel: 0.3,                                    // his feet (move.js)
    mv: null, mvStore: null, guard: null, spinT: null, tuck: 0, knees: 0, meet: 0, crouch: 0, stall: 0, // his moves (moves.js), and what is right before him (blocks.js)
    tackle: null, rush: null, block: null,                                                             // what he wants to do to whom, new every tick
    tip: null, tipV: null, bodyStore: null, ghostStore: null, carry: null, holds: null, towing: 0,     // off balance, on the ground, with the ball, with men on him
  };
  for (const o of [e.p, e.v, e.a, e.cmd, e.look, e.hands.L, e.hands.R]) fractions(o); fractions(e, 'height', 'mass', 'yaw', 'yawRate', 'stateT', 'flank', 'foeT', 'stamina', 'balance', 'padLevel', 'tuck', 'knees', 'meet', 'crouch', 'stall', 'towing');
  resetForPlay(e); fractions(e, 'stuck', 'gripped', 'free', 'hurry'); return e;
}
/**
 * These numbers will hold fractions, and say so from the start. An engine lays a man out in memory by what his fields have held so far; were each of
 * the 22 laid out in his own way, it would throw away what it has compiled for them again and again in the middle of a play.
 */
export function fractions(o, ...keys) { for (const k of keys.length ? keys : Object.keys(o)) if (typeof o[k] === 'number') { const v = o[k]; o[k] = v + 0.5; o[k] = v; } return o; }
/** What goes on in his head, new for every play: whatever the brains want to remember about him. A new field gets its place in this list, for the same reason. */
const mind = () => ({
  aim: undefined, arm: undefined, armed: undefined, away: undefined, ballArm: undefined, ballAt: undefined, ballMode: undefined, batted: undefined, bcr: undefined,
  beatUntil: undefined, bend: undefined, bite: undefined, called: undefined, calm: undefined, catchMode: undefined, chance: undefined, cheered: undefined, chosen: undefined,
  convoy: undefined, crash: undefined, cut: undefined, decoy: undefined, deep: undefined, felt: undefined, film: undefined, free: undefined, freeUntil: undefined,
  from: undefined, from0: undefined, go: undefined, gone: undefined, grabAt: undefined, guard: undefined, guess: undefined, gun: undefined, h: undefined,
  had: undefined, handsFor: undefined, has: undefined, heave: undefined, held: undefined, helps: undefined, hist: undefined, hn: undefined, home: undefined,
  hot: undefined, huddle: undefined, hurry: undefined, idle: undefined, jam: undefined, job: undefined, joined: undefined, joy: undefined, key: undefined,
  kind: undefined, knee: undefined, last: undefined, late: undefined, launch: undefined, lead: undefined, leap: undefined, leapt: undefined, leaveIt: undefined,
  left: undefined, legs: undefined, look: undefined, loose: undefined, manId: undefined, mate: undefined, mesh: undefined, mind: undefined, mine: undefined,
  mine2: undefined, missUntil: undefined, moved: undefined, near: undefined, next: undefined, nextLook: undefined, nextRun: undefined, normal: undefined, off: undefined,
  open: undefined, option: undefined, outward: undefined, pace: undefined, palm: undefined, pickup: undefined, place: undefined, post: undefined, power: undefined,
  prone: undefined, range: undefined, reached: undefined, read: undefined, release: undefined, rode: undefined, room: undefined, route: undefined, routeName: undefined,
  run: undefined, runner: undefined, scan: undefined, scoop: undefined, scrambled: undefined, seeBall: undefined, seeRun: undefined, sees: undefined, set: undefined,
  settleAt: undefined, shoot: undefined, sink: undefined, sit: undefined, sneak: undefined, spiked: undefined, stalk: undefined, steered: undefined, strut: undefined,
  sure: undefined, taken: undefined, throwAway: undefined, throwTo: undefined, thump: undefined, tossed: undefined, trail: undefined, triedAt: undefined, twice: undefined,
  under: undefined, until: undefined, wait: undefined, wall: undefined, wallId: undefined, wary: undefined, way: undefined, why: undefined,
});

/** Swap the man in an entity (substitution) without touching his place in the arrays. */
export function dressEntity(e, entry) {
  e.pos = entry.pos; e.num = entry.num; e.first = entry.first; e.last = entry.last;
  e.height = entry.height; e.mass = entry.mass; e.rt = entry.rt; e.ph = entry.ph;
  e.appearance = entry.look || {}; e.entry = entry;
  e.stamina = entry.stamina ?? 1;
}

export function resetForPlay(e) {
  e.v.x = e.v.y = e.v.z = 0; e.a.x = e.a.z = 0; e.p.y = 0; e.yawRate = 0;
  e.cmd.x = e.cmd.z = 0; e.cmd.yaw = null; e.cmd.sprint = 0;
  e.look.w = 0; e.hands.L.w = e.hands.R.w = 0;
  e.state = 'up'; e.stateT = 0; e.act = null; e.engaged = null; e.hasBall = false; e.body = null;
  e.hold = null; e.foe = null; e.ghost = null; e.save = null; e.jar = null; if (e.holds) e.holds.length = 0; e.lunge = null; e.touched = undefined; e.touchedBy = -1; e.fellBy = -1; e.over = -1; e.stuck = 0; e.best = undefined; e.gripped = 0; e.free = 1; e.hurry = 0; e.flat = e.belly = false; e.rise = e.lies = null; if (e.tip) e.tip.x = e.tip.z = e.tipV.x = e.tipV.z = 0;
  e.ai = mind(); e.assign = null; e.stance = null;
}

export function setState(e, state) { if (e.state !== state) { e.state = state; e.stateT = 0; } }

/** Start a whole-body action. dur in seconds; extra fields travel with it to the animator. */
export function startAct(e, name, dur, extra) {
  e.act = Object.assign({ name, t: 0, dur }, extra);
  return e.act;
}

export const speedOf = (e) => Math.sqrt(e.v.x * e.v.x + e.v.z * e.v.z);
export const canAct = (e) => e.state === 'up' && !e.body;
