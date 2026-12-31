// The player entity: one plain object per man, reused for the whole game.

export function makeEntity(id, team, entry) {
  return {
    id, team,
    side: team === 0 ? 'O' : 'D',
    slot: '', pos: entry.pos,
    num: entry.num, first: entry.first, last: entry.last,
    height: entry.height, mass: entry.mass,
    rt: entry.rt, ph: entry.ph, appearance: entry.look || {}, entry,

    p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, a: { x: 0, z: 0 },
    yaw: 0, yawRate: 0,
    cmd: { x: 0, z: 0, yaw: null, sprint: 0 },
    look: { x: 0, y: 1.6, z: 0, w: 0 },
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
    ai: {},
    assign: null,
    onField: true,
  };
}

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
  e.ai = {}; e.assign = null; e.stance = null;
}

export function setState(e, state) { if (e.state !== state) { e.state = state; e.stateT = 0; } }

/** Start a whole-body action. dur in seconds; extra fields travel with it to the animator. */
export function startAct(e, name, dur, extra) {
  e.act = Object.assign({ name, t: 0, dur }, extra);
  return e.act;
}

export const speedOf = (e) => Math.sqrt(e.v.x * e.v.x + e.v.z * e.v.z);
export const canAct = (e) => e.state === 'up' && !e.body;
