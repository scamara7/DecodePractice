// What the player has already shown he knows, and when he is told something he does not.
//
// A tip is given at the line, while nothing moves: nobody can read with a rusher in his face. It is one short sentence, it
// leaves after a few seconds or with the snap, and it is given once, at most one a play. It comes back in plainer words only
// when the plays that followed showed that it did not arrive, and never more than three times.
import { safeStore } from '../input/bindings.js';

const KEY = 'padlevel.learned', MOST = 3;

export function createLearned(store = safeStore()) {
  let n = {};
  try { n = JSON.parse(store?.getItem(KEY) || '{}') || {}; } catch { n = {}; }
  const save = () => { try { store?.setItem(KEY, JSON.stringify(n)); } catch { /* private browsing */ } };
  return {
    count: (id) => n[id] || 0,
    did(id) { if ((n[id] || 0) < 20) { n[id] = (n[id] || 0) + 1; save(); } },
    reset() { n = {}; save(); },
  };
}

const MOVES = ['skill', 'jukeL', 'jukeR', 'truck', 'spin', 'stiffarm', 'hurdle', 'dive'], STOPS = ['tackle', 'hitstick', 'dive', 'swat', 'pick'], EYES = ['look', 'nextRead', 'prevRead'];

// In order of importance: the first one that is due is the one given.
//   at: the moments it is for. 'pass' 'run' 'defense': at the line, with that kind of play called. 'return': waiting for their kick. 'kick'
//   knows: [actions, how often]: he has done it himself, so there is nothing to tell.   after: only once he has done that so often
//   lost(did, saw): the play that followed shows he did not get it. did: his actions, saw: seconds spent in each mode.   slack: how many such plays
//   idle: only when he has stood there for so many seconds.
//   touch, pad, keys: the words, {id} is the picture of that control. badge: for whoever has the round badges over his men, whatever is in his hands.     again: the plainer words for the second time
//   pro: other words when he passes the long way (looks at a man, winds up, lets go).   only: 'pro' or 'tap', for that way of passing alone
export const TIPS = [
  { id: 'steer', at: ['return', 'run'], knows: [['stick'], 4], lost: (did, saw) => saw.run > 0.8 && !did.has('stick'),
    touch: 'The yellow ring is you. Left thumb runs, all the way is a sprint.', again: 'Put your left thumb on the grass and push where he should run.',
    pad: 'The yellow ring is you. The left stick runs him.', keys: 'The yellow ring is you. {up}{left}{down}{right} or the mouse runs him.' },
  { id: 'throw', at: ['pass'], knows: [['chargeEnd'], 3], lost: (did, saw) => saw.pass > 1.5 && !['chargeEnd', 'throwAway', 'tuck'].some((a) => did.has(a)),
    touch: 'Tap a man to throw to him. Hold him for a harder ball.', again: 'See the round numbers? Tap one and the ball goes there.',
    pad: 'Every receiver wears his button. Tap it to throw, hold it to drill it.', keys: 'Click a man to throw to him, or press his key. Hold it for a harder ball.',
    pro: { touch: 'Tap a number to look at him. Hold Throw, let go to pass.', again: 'Hold the yellow button. The ball leaves when you let go.', pad: 'Right stick looks at a receiver. Hold {charge}, let go to pass.', keys: 'Point at a receiver. Hold {charge}, let go to pass.' } },
  { id: 'lead', only: 'tap', at: ['pass'], after: ['chargeEnd', 3], touch: 'Pull a man before you let go and the ball leads him that way.', pad: 'Left stick while you hold his button: the ball leads him that way.', keys: 'Hold his key and steer, or pull him: the ball leads him that way.' },
  { id: 'look', only: 'pro', at: ['pass'], after: ['chargeEnd', 3], knows: [EYES, 2],
    touch: 'He throws where he looks. Tap another number first.', pad: 'He throws where he looks. {nextRead} is the next man.', keys: 'He throws where he looks. {nextRead} is the next man.' },
  { id: 'mesh', at: ['option'], knows: [['keep', 'tuck'], 2], touch: 'Watch the ringed man. He comes for the back: Keep. He waits: do nothing.', all: 'Watch the ringed man. He comes for the back: {keep}. He waits: do nothing.' },
  { id: 'rpo', at: ['rpo'], knows: [['chargeTo', 'chargeEnd'], 9], all: 'Watch the ringed man. He goes for the run: throw behind him.' },
  { id: 'motion', at: ['pass'], after: ['chargeEnd', 4], knows: [['motion'], 1], touch: 'Change, then Motion: if somebody runs with him, they play man.', all: '{motion} sends a man across. Somebody runs with him: man coverage.' },
  { id: 'open', at: ['pass'], after: ['chargeEnd', 1], badge: 'Green ring: he is open. Yellow: half a step. Red: covered.', all: 'The ring round a button fills up as he comes open.', pro: { touch: 'Brackets wide apart: he is open. Shut: he is covered.', keys: 'Brackets wide apart: he is open. Shut: he is covered.' } },
  { id: 'touch', at: ['pass'], after: ['chargeEnd', 2], all: 'A tap floats the ball. Hold it longer and he drills it.' },
  { id: 'away', at: ['pass'], after: ['chargeEnd', 3], knows: [['throwAway', 'tuck'], 1],
    touch: 'Nobody open? Run with your left thumb.', pro: { touch: 'Nobody open? Slide off Throw: down is away, left is run.' }, pad: 'Nobody open? {throwAway} throws it away, {tuck} runs.', keys: 'Nobody open? {throwAway} throws it away. Or run for it.' },
  { id: 'catch', at: ['pass'], after: ['chargeEnd', 4], knows: [['catchHigh', 'catchSecure', 'catchRun'], 2],
    touch: 'In the air you are the receiver. Swipe up: he jumps for it.', all: 'In the air you are the receiver. {catchSecure} holds on in a crowd.' },
  { id: 'route', at: ['pass'], after: ['chargeEnd', 6], knows: [['hotRoute'], 1],
    touch: 'Change, then tap a man: he gets another route.', all: 'Before the snap you can change a route: point at the man.' },
  { id: 'pro', only: 'tap', at: ['pass'], after: ['chargeEnd', 30], all: 'Want to aim it all yourself? Settings, Controls, Passing: Pro.' },
  { id: 'moves', at: ['run'], after: ['stick', 1], knows: [MOVES, 6], slack: 2, lost: (did, saw) => saw.run > 1.2 && !MOVES.some((a) => did.has(a)),
    touch: 'Right thumb: swipe sideways to juke, down to run him over, up to jump.', again: 'A man in the way? Swipe past him with your right thumb.',
    pad: 'Right stick: sideways jukes, up runs him over, down spins.', keys: '{skill} or a click makes a man miss, just before he is on you.' },
  { id: 'timing', at: ['run'], after: ['move', 3], all: 'Wait with the move until he is almost on you. Too early is wasted.' },
  { id: 'tackle', at: ['defense'], knows: [STOPS, 5], slack: 3, lost: (did, saw) => saw.def > 1.5 && !STOPS.some((a) => did.has(a)),
    touch: 'Get close, then Tackle. Flick it up for the big hit.', again: 'Run at the ball. When you can touch him, tap Tackle.',
    pad: 'Hold {tackle}: after him. Right stick up, close to him: the big hit.', keys: 'Hold {tackle}: after him. {hitstick}, close to him: the big hit.' },
  { id: 'switch', at: ['defense'], knows: [['switch'], 2], touch: 'You are the ring. Switch picks another man.', keys: 'You are the ring. {preSwitch} or a click on a man picks another.', all: 'You are the ring. {preSwitch} picks another man.' },
  { id: 'ball', at: ['defense'], after: ['tackle', 2], knows: [['pick', 'swat'], 2],
    touch: 'When they throw, Pick it goes for the ball. Flick it up to swat.', all: 'When they throw, {pick} goes for the ball, {swat} bats it down.' },
  { id: 'kick', at: ['kick'], knows: [['kickSwing', 'kick'], 4],
    touch: 'Drag to aim. Tap to start, tap for power, tap on the line.', all: 'Aim left or right. {kick} starts, sets the power, and strikes.' },
  { id: 'snap', at: ['pass', 'run'], idle: 9, knows: [['snap'], 3], touch: 'Tap Snap when you are ready.', all: '{snap} snaps the ball.' },
];

/** Seconds a sentence stays: time to notice it, and to read it at an easy pace. */
export const stay = (text) => Math.max(3.2, Math.min(6.5, 1.6 + text.replace(/\{\w+\}/g, 'xx').length * 0.062));

const sum = (learned, ids) => ids.reduce((s, a) => s + learned.count(a), 0);
const knows = (t, learned) => !!t.knows && sum(learned, t.knows[0]) >= t.knows[1];
/** The tip for this moment, or null. lost: ids of tips that clearly did not arrive. */
export function dueTip(at, learned, { lost = new Set(), idle = 0, pro = false } = {}) {
  for (const t of TIPS) {
    if (!t.at.includes(at) || t.only && (t.only === 'pro') !== pro || knows(t, learned) || (t.idle || 0) > idle || t.after && sum(learned, [t.after[0]]) < t.after[1]) continue;
    const n = learned.count(`tip.${t.id}`); if (n === 0 || n < MOST && (lost.has(t.id) || t.idle)) return t;
  }
  return null;
}

/** Hands out the tips of a game. update() once a frame, with the moment and the play it belongs to. */
export function createTips(learned) {
  let at = '', play = null, wait = 0, stood = 0, now = null, left = 0, gave = null, live = false, turn = 0; const did = new Set(), saw = {}, lost = new Set(), missed = {};
  const give = (t) => { const n = learned.count(`tip.${t.id}`); now = t; now.plain = n > 0 && !!t.again; left = null; gave = play; lost.delete(t.id); learned.did(`tip.${t.id}`); };
  return {
    did(name) { did.add(name); learned.did(name); if (MOVES.includes(name)) learned.did('move'); stood = 0; if (now?.knows?.[0].includes(name)) now = null; },
    /** m: { at: moment or '', mode, live, play: any number that changes with the play, how: 'auto' | 'on' | 'off', device, badged: the men wear round badges, pro: he passes the long way } -> { id, text } or null. busy: its place is taken. */
    update(m, dt, busy = false) {
      if (m.play !== play) { play = m.play; did.clear(); for (const k in saw) delete saw[k]; }
      if (m.live) saw[m.mode] = (saw[m.mode] || 0) + dt;
      if (live && !m.live) for (const t of TIPS) if (t.lost && learned.count(`tip.${t.id}`) > 0 && t.lost(did, saw)) { missed[t.id] = (missed[t.id] || 0) + 1; if (missed[t.id] >= (t.slack || 1)) { missed[t.id] = 0; lost.add(t.id); } }
      live = !!m.live;
      if (m.at !== at) { at = m.at; now = null; wait = 0.35; stood = 0; }
      if (!at || m.how === 'off') { now = null; return null; }
      wait -= dt; stood += dt;
      if (!now && wait <= 0 && !busy) {
        if (m.how === 'on') { if (gave !== play) { const all = TIPS.filter((t) => t.at.includes(at) && !t.idle && !(t.only && (t.only === 'pro') !== !!m.pro)); if (all.length) give(all[turn++ % all.length]); } }
        else { const t = dueTip(at, learned, { lost, idle: stood, pro: !!m.pro }); if (t && (gave !== play || t.idle)) give(t); }
      }
      if (!now) return null;
      const w = m.pro && now.pro ? { ...now, ...now.pro } : now, text = now.plain && m.device === 'touch' ? w.again : m.badged && w.badge || w[m.device] || w.all || w.touch;
      if (left === null) left = stay(text); if (!busy) left -= dt; if (left <= 0) { now = null; return null; }
      return { id: now.id, text };
    },
    /** For the settings page: everything may be told again. */
    reset() { learned.reset(); lost.clear(); gave = null; now = null; },
    get now() { return now?.id || ''; },
  };
}
