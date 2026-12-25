// The football school: what is taught, in which order, how a repetition is set up, what the right answer is and what the
// film shows afterwards. Pure: it only reads the simulation. Every answer and every sentence is worked out from what the
// men on the field really did, never from a script, so a defender who guesses wrong is shown guessing wrong.
//
// A lesson: { id, name, chapter, idea, reps: [rep] }.  A rep:
//   off, def   tests that choose a play and a call from the playbook        flip spot down toGo cov    the situation
//   side       'O' (default) or 'D', the side you play
//   ask        { text, kind: 'pick' | 'man' | 'lane', at?, options?, right(S), among?(S), tell(S, right) }   at = seconds after the
//              snap: the play stops there for the question ('hand' = as the runner gets the ball). No at = before the snap
//   cue        what to do now, on screen while the play runs
//   look(S)    { key, men }  the defender who decides and the receivers it is about: what the film marks
//   judge      'read' | 'quick' | 'run' | 'cover' | 'stop'   how the play is graded and explained
import { OFFENSE, DEFENSE, ROUTES } from './playbook/index.js';
import { YD } from '../core/units.js';
import { clamp01 } from '../core/math.js';

const _q = {};
const base = (r) => String(r || '').replace(/[<>]/g, '');
const pickOf = (list, test) => { const L = list.filter(test); return L.sort((a, b) => (b.w ?? 1) - (a.w ?? 1))[0] || null; };
/** The first play that has these routes, or satisfies a test. Lessons never name a play: the playbook may change. */
const withRoutes = (...names) => (p) => p.kind === 'pass' && !p.screen && !p.pa && names.every((n) => Object.values(p.routes).some((r) => base(r) === n));
const scheme = (s) => (p) => p.kind === 'run' && p.scheme === s;
const zoneCall = (shell, corner) => (c) => c.group === 'Zone' && c.shell === shell && (!corner || c.assign.CB1.zone === corner);
const manCall = (shell) => (c) => c.group === 'Man' && c.shell === shell;
const matchCall = (corner) => (c) => c.group === 'Match' && c.assign.CB1.zone === corner && c.assign.CB2.zone === corner;
const comes = (slot, n) => (c) => c.group === 'Pressure' && c.assign[slot]?.do === 'rush' && c.assign.CB1.do === 'man' && (!n || rushers(c) === n);
const rushers = (c) => Object.values(c.assign).filter((a) => a.do === 'rush').length;
export const playFor = (test) => pickOf(OFFENSE, test) || OFFENSE[0];
export const callFor = (test) => pickOf(DEFENSE, test) || DEFENSE[0];

// ---- what the field says ------------------------------------------------------------------------------------------
export const uOf = (sim, e) => sim.toPlay(e.p.x, e.p.z, _q).u / YD;
export const dOf = (sim, e) => sim.toPlay(e.p.x, e.p.z, _q).d / YD;
const men = (sim, f) => sim.defense().filter((e) => e.onField && f(e));
export const JOB = { FS: 'free safety', SS: 'strong safety', CB: 'corner', MLB: 'middle linebacker', OLB: 'outside linebacker', DE: 'end', DT: 'tackle' };
export const jobOf = (e) => (e.slot === 'NB' && e.pos === 'CB' ? 'slot corner' : JOB[e.pos] || 'defender');
const back7 = (sim) => men(sim, (e) => e.pos !== 'DE' && e.pos !== 'DT').map((e) => e.id);
/** The same, on the side of the first read. */
const half = (sim) => { const s = sideOf(sim); return back7(sim).filter((id) => uOf(sim, sim.players[id]) * s > 0.5); };
/** Safeties who stand deep in the middle of the field. */
export const highs = (sim) => men(sim, (e) => (e.pos === 'FS' || e.pos === 'SS') && dOf(sim, e) > 9.5 && Math.abs(uOf(sim, e)) < 15).map((e) => e.id);
export const box = (sim) => men(sim, (e) => dOf(sim, e) < 7 && Math.abs(uOf(sim, e)) < 7.6).map((e) => e.id);
const running = (sim, ...names) => sim.offense().filter((e) => names.includes(e.ai.routeName));
const first = (sim) => sim.players[sim.play.reads[0]];
const sideOf = (sim) => Math.sign(uOf(sim, first(sim))) || 1;
const near = (sim, list, u) => list.sort((a, b) => Math.abs(uOf(sim, a) - u) - Math.abs(uOf(sim, b) - u))[0];
const cornerOn = (sim, s) => near(sim, men(sim, (e) => e.slot === 'CB1' || e.slot === 'CB2'), s * 20);
const flatOn = (sim, s) => near(sim, men(sim, (e) => e.assign?.do === 'zone' && /flat/i.test(e.assign.zone) && Math.sign(e.assign.side || 1) === s), s * 12) || cornerOn(sim, s);
const blitzers = (sim) => men(sim, (e) => e.assign?.do === 'rush' && e.pos !== 'DE' && e.pos !== 'DT');
const onSide = (sim, s, ...names) => running(sim, ...names).filter((e) => Math.sign(e.ai.from0 ?? uOf(sim, e)) === s);
const ids = (L) => L.filter(Boolean).map((e) => e.id);
const WORD = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven'];

/** Three lanes for a runner: back against the flow, the hole that was called, outside it. open = yards of daylight. */
export function lanes(sim) {
  const c = sim.carrier() || sim.slot('RB'), h = sim.play.holeU || 1, s = Math.sign(h) || 1, me = c ? uOf(sim, c) : 0;
  const D = men(sim, (e) => e.state === 'up' || e.state === 'contact').map((e) => ({ u: uOf(sim, e), d: dOf(sim, e), late: e.engaged ? 1.15 : 0.3 })), O = sim.offense().filter((e) => e !== c && e.onField).map((e) => ({ u: uOf(sim, e), d: dOf(sim, e) })), y0 = c ? dOf(sim, c) : -4;
  // how far he gets before the first defender meets him, if everybody runs at seven yards a second and a blocked man comes late
  const room = (u) => { const t0 = Math.hypot(u - me, 0.3 - y0) / 6.2; let far = 14; for (let d = 0; d < far; d += 0.5) { const t = t0 + d / 7; for (const m of D) if (m.late + Math.max(0, Math.hypot(m.u - u, m.d - d) - 1.1) / 6.8 < t) { far = d; break; } } let tight = 0; for (const m of O.concat(D)) tight = Math.max(tight, 1.5 - Math.hypot(m.u - u, (m.d - 0.4) * 0.8)); return far + 1 - tight * 1.6; };
  const best = (a, b) => { let u = a, r = -9; for (let x = a; x <= b + 1e-6; x += 0.25) { const q = room(x); if (q > r) { r = q; u = x; } } return { u, open: Math.max(0, r) }; };
  const w = Math.abs(h) > 4 ? 2.2 : 1.6, mid = [h - w, h + w], span = (a, b) => (s > 0 ? best(a, b) : best(-b, -a)), H = Math.abs(h);
  return [{ id: 'back', label: 'Cutback', ...span(H - w - 5, H - w - 0.6) }, { id: 'hole', label: 'Hole', ...best(mid[0], mid[1]) }, { id: 'edge', label: 'Edge', ...span(H + w + 0.6, H + w + 4.5) }];
}
/** What each lane was worth, once somebody has run all of them (whatif.js): the best one is the answer, and so is one as good. */
export function settleLanes(q, gains) { q.lanes.forEach((l, i) => { l.gain = gains[i]; }); const b = q.lanes.reduce((a, l) => (l.gain > a.gain ? l : a)); q.best = b.id; q.right = q.lanes.filter((l) => l.gain > b.gain - 0.8).map((l) => l.id); return q; }

// ---- lessons ------------------------------------------------------------------------------------------------------
const VERTS = (p) => withRoutes('seam', 'go')(p) && Object.values(p.routes).filter((r) => base(r) === 'seam').length === 2, SMASH = withRoutes('hitch', 'corner'), FLOOD = withRoutes('sail', 'arrow'), MESH = withRoutes('mesh', 'drag'), SLANT = (p) => withRoutes('slant', 'arrow')(p) && p.formation === 'gunDoubles';
const COUNT = { text: 'How many safeties are deep in the middle?', kind: 'pick', options: ['One', 'Two'], right: (S) => highs(S.sim).length - 1, mark: (S) => highs(S.sim), tell: (S) => (highs(S.sim).length === 1 ? 'One high. The space is on both sides of him.' : 'Two high. That leaves one man fewer near the line.') };
const seams = (S) => ({ key: highs(S.sim)[0] ?? -1, men: ids(running(S.sim, 'seam')) }), count2 = (S) => ({ key: -1, men: highs(S.sim), tag: 'safety' });

const MAN = { text: 'Look at the corner. Man or zone?', kind: 'pick', at: 1.05, options: ['Man', 'Zone'], right: (S) => (cornerOn(S.sim, sideOf(S.sim)).assign.do === 'man' ? 0 : 1), mark: (S) => { const s = sideOf(S.sim), c = cornerOn(S.sim, s), r = near(S.sim, S.sim.offense().filter((e) => e.ai.legs), uOf(S.sim, c)); return [c.id, r.id]; },
  tell: (S, r) => (r === 0 ? 'Man. He watches the receiver and runs with him.' : 'Zone. He backs off to a place and watches you.') };
const crossers = (S) => ({ key: -1, men: ids(running(S.sim, 'mesh', 'drag', 'dig', 'corner')) });

const smashLook = (S) => { const s = sideOf(S.sim); return { key: cornerOn(S.sim, s).id, men: ids(onSide(S.sim, s, 'corner', 'hitch')) }; };
const SMASH_ASK = { half: true, text: 'One route goes over the corner, one stays under him. Tap the man who decides.', kind: 'man', right: (S) => ids([cornerOn(S.sim, sideOf(S.sim))]), tell: () => 'The corner. He can take the deep one or the short one, not both.' };
const floodLook = (S) => { const s = sideOf(S.sim); return { key: flatOn(S.sim, s).id, men: ids(onSide(S.sim, s, 'sail', 'arrow')) }; };
const FLOOD_ASK = { half: true, text: 'The outside man clears the deep corner. Who has to choose between the other two?', kind: 'man', right: (S) => ids([flatOn(S.sim, sideOf(S.sim))]), tell: (S) => `The ${jobOf(flatOn(S.sim, sideOf(S.sim)))}. The flat is his, and the sail lands behind him.` };
const BLITZ_ASK = { text: 'Somebody extra is coming. Tap him.', kind: 'man', at: 0.5, right: (S) => ids(blitzers(S.sim)), tell: (S) => { const b = blitzers(S.sim)[0]; return b ? `The ${jobOf(b)}. Nobody stands where he came from.` : 'Only four came.'; } };
const blitzLook = (S) => { const b = blitzers(S.sim)[0]; return { key: b ? b.id : -1, men: S.sim.play.reads.slice(0, 4) }; };
const LANE_ASK = { text: 'He has the ball. Where is the daylight?', kind: 'lane', at: 'hand', tell: (S, r, q) => { const g = q.lanes.find((l) => l.id === r).gain; return `${{ back: 'Back against the flow, behind their backs', hole: 'Straight into the hole that was drawn', edge: 'Outside, round the end' }[r]}. ${g < 1.5 ? 'It is not much, but it is the best there is.' : `Worth about ${Math.round(g)} yards.`}`; } };
const BOX_ASK = { text: 'How many men are in the box, close enough to stop a run?', kind: 'pick', options: ['Six or fewer', 'Seven or more'], right: (S) => (box(S.sim).length <= 6 ? 0 : 1), mark: (S) => box(S.sim), tell: (S) => { const n = box(S.sim).length; return n <= 6 ? `${WORD[n] || n} men. You can block that many.` : `${WORD[n] || n} men. One of them has nobody to block him.`; } };

export const CHAPTERS = ['Before the snap', 'One defender, two throws', 'Handle pressure', 'Run the ball', 'Move the defense', 'Play defense'];

export const LESSONS = [
  { id: 'safeties', chapter: 0, name: 'Count the safeties', idea: 'The deepest men show you the space.', intro: 'Find the deepest defenders before every snap. How many there are tells you where the space is.',
    reps: [
      { off: VERTS, def: zoneCall(1), judge: 'read', ask: { text: 'Tap the deepest man in the middle.', kind: 'man', right: (S) => highs(S.sim), tell: () => 'One safety, all alone back there. The space is on both sides of him.' }, cue: 'One high. Throw a seam, to 1 or 2.', look: seams },
      { off: scheme('insideZone'), def: zoneCall(2, 'flat'), judge: 'run', ask: COUNT, cue: 'Two high. Run at it: steer with your left thumb.', look: count2 },
      { off: VERTS, def: zoneCall(1), flip: true, spot: 45, judge: 'read', ask: COUNT, cue: 'One high. He cannot cover both seams.', look: seams },
      { off: scheme('insideZone'), def: matchCall('quarterOut'), flip: true, judge: 'run', ask: COUNT, cue: 'Two high. Run at the light box.', look: count2 },
    ] },
  { id: 'manzone', chapter: 0, name: 'Man or zone', idea: 'One second after the snap you know.', intro: 'In man coverage every defender follows somebody. In zone he guards a place and watches you.',
    reps: [
      { off: MESH, def: manCall(1), cov: 'press', judge: 'read', ask: MAN, cue: 'They chase. Throw to a crosser running away from his man.', look: crossers },
      { off: MESH, def: zoneCall(1), judge: 'read', ask: MAN, cue: 'They wait. Throw into the gap between two of them.', look: crossers },
      { off: MESH, def: zoneCall(2, 'flat'), flip: true, judge: 'read', ask: MAN, cue: (S, r) => (r === 0 ? 'Man again. Find the crosser.' : 'Zone. Find the gap.'), look: crossers },
      { off: MESH, def: manCall(2), flip: true, judge: 'read', ask: MAN, cue: (S, r) => (r === 0 ? 'Man, and two safeties on top. Stay short.' : 'Zone. Find the gap.'), look: crossers },
    ] },
  { id: 'highlow', chapter: 1, name: 'High and low', idea: 'Two receivers, one corner to read.', intro: 'Smash puts two receivers on one corner: one over him, one under him. Watch him, then throw the other one.',
    reps: [
      { off: SMASH, def: zoneCall(2, 'flat'), judge: 'read', ask: SMASH_ASK, cue: 'He stays low: throw 1 over him. He drops: throw 2.', look: smashLook },
      { off: SMASH, def: zoneCall(1), judge: 'read', ask: { ...SMASH_ASK, text: 'Same play, new coverage. Tap the man you read.' }, cue: 'He stays low: throw 1. He drops: throw 2.', look: smashLook },
      { off: SMASH, def: zoneCall(2, 'flat'), flip: true, spot: 50, judge: 'read', ask: { text: 'The corner stands five yards off with a safety behind him. What will he do?', kind: 'pick', options: ['Stay low', 'Drop deep'], right: (S) => (S.sim.players[smashLook(S).key].assign.zone === 'flat' ? 0 : 1), mark: (S) => [smashLook(S).key], tell: (S, r) => (r === 0 ? 'He has the flat, so he stays low. Look over him.' : 'He has the deep third. Look under him.') }, cue: 'Trust your eyes. Throw the man he leaves.', look: smashLook },
      { off: SMASH, def: zoneCall(1), flip: true, spot: 50, judge: 'read', ask: { text: 'One safety deep, the corner seven yards off. What will he do?', kind: 'pick', options: ['Stay low', 'Drop deep'], right: (S) => (S.sim.players[smashLook(S).key].assign.zone === 'flat' ? 0 : 1), mark: (S) => [smashLook(S).key], tell: (S, r) => (r === 0 ? 'He has the flat, so he stays low. Look over him.' : 'He has the deep third alone. Look under him.') }, cue: 'Throw the man he leaves.', look: smashLook },
    ] },
  { id: 'flood', chapter: 1, name: 'Flood a zone', idea: 'Three receivers, two defenders.', intro: 'A zone has only so many men on each side. Send three receivers there and one is free.',
    reps: [
      { off: FLOOD, def: zoneCall(1), judge: 'read', ask: FLOOD_ASK, cue: 'He goes out: throw 1 behind him. He stays back: throw 2.', look: floodLook },
      { off: FLOOD, def: zoneCall(1), flip: true, judge: 'read', ask: { ...FLOOD_ASK, text: 'Other side now. Tap the man who has to choose.' }, cue: 'Watch him, not the receivers.', look: floodLook },
      { off: FLOOD, def: zoneCall(2), spot: 55, judge: 'read', ask: { ...FLOOD_ASK, text: 'A different zone. Who has the flat this time?', tell: (S) => `The ${jobOf(flatOn(S.sim, sideOf(S.sim)))} has it. Same read: make him choose.` }, cue: 'Same read. Throw the one he leaves.', look: floodLook },
    ] },
  { id: 'blitz', chapter: 2, name: 'Beat the blitz', idea: 'Throw it where he came from.', intro: 'When an extra man rushes, he leaves a place empty. Get the ball out before he arrives.',
    reps: [
      { off: SLANT, def: comes('NB'), judge: 'quick', ask: BLITZ_ASK, cue: 'Throw it now, to the open slant.', look: blitzLook },
      { off: SLANT, def: comes('MLB', 5), judge: 'quick', ask: BLITZ_ASK, cue: 'The middle is empty. Quick.', look: blitzLook },
      { off: SLANT, def: comes('WLB', 6), judge: 'quick', ask: { text: 'Count the men on the line. How many will rush?', kind: 'pick', options: ['Four', 'Six'], right: (S) => (men(S.sim, (e) => e.assign.do === 'rush').length > 5 ? 1 : 0), mark: (S) => ids(men(S.sim, (e) => e.assign.do === 'rush')), tell: () => 'Six, against five blockers. One of them will be free.' }, cue: 'You have two seconds. First open man.', look: blitzLook },
    ] },
  { id: 'cutback', chapter: 3, name: 'Hole and cutback', idea: 'The hole moves. Press it, then cut.', intro: 'Every run has a hole on paper. The defense moves, so you find the real one with your eyes.',
    reps: [
      { off: scheme('insideZone'), def: zoneCall(2, 'flat'), judge: 'run', ask: BOX_ASK, cue: 'Walk at the hole, then hit it.', look: count2 },
      { off: scheme('split'), def: matchCall('quarterOut'), judge: 'run', ask: LANE_ASK, cue: 'Steer into the daylight.', look: null },
      { off: scheme('outsideZone'), def: matchCall('quarterOut'), flip: true, judge: 'run', ask: LANE_ASK, cue: 'One cut, then straight up the field.', look: null },
      { off: scheme('insideZone'), def: manCall(2), judge: 'run', ask: LANE_ASK, cue: 'Trust it and go.', look: null },
    ] },
];
export const LESSON = Object.fromEntries(LESSONS.map((l) => [l.id, l]));

/** The situation of a repetition in the form practice mode understands (Game.drill). */
export function situation(rep) {
  const off = playFor(rep.off), def = callFor(rep.def);
  return { off: off.id, def: def.id, flip: !!rep.flip, spot: rep.spot ?? 35, hash: rep.hash ?? 0, down: rep.down ?? 1, toGo: rep.toGo ?? 10, cov: rep.cov || null };
}
/** What a repetition asks, with everything worked out for this snap. */
export function question(rep, sim) {
  const A = rep.ask, S = { sim };
  if (A.kind === 'lane') return { kind: 'lane', text: A.text, lanes: lanes(sim), right: [], best: '' };
  if (A.kind === 'man') return { kind: 'man', text: A.text, among: A.among ? A.among(S) : A.half ? half(sim) : back7(sim), right: A.right(S) };
  return { kind: 'pick', text: A.text, options: A.options, right: [Math.max(0, Math.min(A.options.length - 1, A.right(S)))], mark: A.mark ? A.mark(S) : [] };
}
export const tell = (rep, sim, q) => rep.ask.tell({ sim }, q.kind === 'lane' ? q.best : q.right[0], q);
export const cueOf = (rep, sim, q) => (typeof rep.cue === 'function' ? rep.cue({ sim }, q?.right?.[0]) : rep.cue);
export const lookOf = (rep, sim) => (rep.look ? rep.look({ sim }) : { key: -1, men: [] });

// ---- after the whistle --------------------------------------------------------------------------------------------
const TITLE = { go: 'go', seam: 'seam', corner: 'corner route', hitch: 'hitch', sail: 'sail', arrow: 'flat route', drag: 'crosser', mesh: 'crosser', dig: 'dig', slant: 'slant', check: 'back', curl: 'curl', wheel: 'wheel' };
const routeOf = (e) => TITLE[e?.ai.routeName] || ROUTES[e?.ai.routeName]?.name || 'route';
const yd = (v) => `${v.toFixed(1)} yards`;

/**
 * Grade one repetition. facts and track are what the session wrote down (coach.js, session.js); where(t, id) gives a man's
 * place in the field at t seconds after the snap.
 * @returns {{ t, read: [got, of], play: [got, of], result, lines: [string, string], tags: [{ id, text, tone }], key, men, hero }}
 */
export function review(rep, sim, { facts, track, snapAt, where, look, lane = null, other = null }) {
  const g = sim.game, r = g.result || {}, th = r.thrown, out = { t: 0, read: [0, 0], play: [0, 1], result: '', lines: [], tags: [], key: look.key, men: look.men.slice(), hero: -1 };
  if (rep.judge === 'run') return reviewRun(rep, sim, r, track, snapAt, where, look, lane, out);
  const live = track.filter((m) => m.open && m.at >= snapAt), at = (t) => live.reduce((a, b) => (Math.abs(b.at - snapAt - t) < Math.abs(a.at - snapAt - t) ? b : a), live[0]);
  const reads = look.men.length ? look.men : sim.play.reads, thrown = th && !th.away && th.to >= 0;
  // the moment of truth: when he threw, or when somebody was most open if he never did
  let t = facts.throwT; const latest = rep.judge === 'quick' ? 2.2 : 3.2;
  if (t === undefined) { let best = -1; t = Math.min(latest, r.t || latest); for (const m of live) { const s = m.at - snapAt; if (s < 0.9 || s > latest) continue; for (const o of m.open) if (reads.includes(o.id) && o.open > best) { best = o.open; t = s; } } }
  out.t = t; const now = at(t), open = (id) => now?.open.find((o) => o.id === id) || { sep: 0, open: 0 };
  const best = reads.reduce((a, b) => (open(b).open > open(a).open ? b : a), reads[0]), to = thrown ? th.to : -1, mine = to >= 0 ? open(to) : null, B = sim.players[best], bo = open(best);
  for (const id of reads) if (open(id).sep !== undefined) out.tags.push({ id, text: `${Math.max(0, open(id).sep).toFixed(1)} yd`, tone: open(id).open > 0.5 ? 'open' : open(id).open > 0.28 ? 'tight' : 'shut' });
  if (to >= 0 && !reads.includes(to)) { out.tags.push({ id: to, text: `${Math.max(0, mine.sep).toFixed(1)} yd`, tone: mine.open > 0.5 ? 'open' : mine.open > 0.28 ? 'tight' : 'shut' }); out.men.push(to); }
  const K = look.key >= 0 ? sim.players[look.key] : null; if (K) out.tags.push({ id: K.id, text: jobOf(K).replace(/^./, (c) => c.toUpperCase()), tone: 'key' });
  // the same throw to the others, played out for real from the same instant (whatif.js)
  const alt = other && other.length ? other.filter((o) => o.id !== to).reduce((a, o) => (!a || o.yards > a.yards ? o : a), null) : null;
  const right = thrown && (mine.open >= bo.open - 0.2 || mine.open > 0.55); out.read = [right ? 1 : 0, 1]; out.hero = to >= 0 ? to : best;
  const good = r.why === 'touchdown' || (thrown && r.why !== 'incomplete' && !r.turnover && r.yards > 0); out.play = [good ? 1 : 0, 1];
  out.result = r.why === 'touchdown' ? 'Touchdown' : r.turnover ? 'Intercepted' : th?.away ? 'Thrown away' : thrown ? (r.why === 'incomplete' ? (facts.drop ? 'Dropped' : facts.breakup >= 0 ? 'Broken up' : 'Incomplete') : `Complete for ${Math.round(r.yards)}`) : facts.sack ? 'Sack' : `Run for ${Math.round(r.yards || 0)}`;
  // first sentence: what the man who decides did. second: what that meant for the throw
  const what = K && rep.judge === 'read' ? choice(sim, K, look.men, where, t) : null;
  if (what) out.lines.push(what.text);
  else if (rep.judge === 'quick') out.lines.push(K ? `The ${jobOf(K)} came, and you had ${thrown ? `the ball out in ${t.toFixed(1)} seconds` : 'no time to wait'}.` : `The ball left after ${t.toFixed(1)} seconds.`);
  if (!thrown) out.lines.push(`${B.last} on the ${routeOf(B)} had ${yd(Math.max(0, bo.sep))} of space here. This is when to throw.`);
  else if (right) out.lines.push(good ? `You threw it to the open man: ${yd(Math.max(0, mine.sep))} of space.` : `Right man, ${yd(Math.max(0, mine.sep))} of space. ${facts.throwT > 3 ? 'Throw it a little earlier.' : 'Next time it falls in.'}`);
  else if (alt && alt.yards > Math.max(3, r.yards || 0)) out.lines.push(`The same throw to ${sim.players[alt.id].last} on the ${routeOf(sim.players[alt.id])} goes for ${Math.round(alt.yards)} yards.`);
  else out.lines.push(`${B.last} on the ${routeOf(B)} had ${yd(Math.max(0, bo.sep))}. Your man had ${Math.max(0, mine.sep).toFixed(1)}.`);
  return out;
}
/** Which of two receivers a defender went with, from where he stood when the ball left. */
function choice(sim, K, list, where, t) {
  if (list.length < 2) return null; const p = where(t, K.id), L = list.map((id) => ({ e: sim.players[id], q: where(t, id) })).sort((a, b) => b.q.d - a.q.d), hi = L[0], lo = L[L.length - 1], D = (a) => Math.hypot(a.q.u - p.u, a.q.d - p.d), dh = D(hi), dl = D(lo), n = jobOf(K);
  if (hi.q.d - lo.q.d < 2.5) return { text: `The ${n} had both of them near him.` };
  if (Math.abs(dh - dl) < 1.2) return { text: `The ${n} stood between the two.` };
  return dh < dl ? { left: lo.e, text: `The ${n} went back with the ${routeOf(hi.e)}.` } : { left: hi.e, text: `The ${n} stayed down with the ${routeOf(lo.e)}.` };
}
function reviewRun(rep, sim, r, track, snapAt, where, look, lane, out) {
  const c = r.by >= 0 ? sim.players[r.by] : sim.slot('RB'), y = r.yards || 0; let t = 0, prev = null; const end = Math.max(0.6, (r.t || 2) - 0.05);
  for (let s = 0.3; s <= end; s += 1 / 30) { const q = where(s, c.id); t = s; if (q.d >= 0.2) break; prev = q; }
  out.t = Math.min(t, end); out.hero = c.id; out.key = -1; const at = where(out.t, c.id);
  out.play = [y >= 3.5 || r.why === 'touchdown' || r.first ? 1 : 0, 1]; out.result = r.why === 'touchdown' ? 'Touchdown' : y < 0.5 ? 'No gain' : `${Math.round(y)} ${Math.round(y) === 1 ? 'yard' : 'yards'}`;
  if (lane) { // he was asked where the daylight is: did he go there?
    const L = lane.lanes, near = L.reduce((a, b) => (Math.abs(b.u - at.u) < Math.abs(a.u - at.u) ? b : a)), best = L.find((l) => l.id === lane.best), ok = Math.abs(best.u - at.u) < 1.9 || lane.right.includes(near.id);
    out.read = [ok ? 1 : 0, 1]; out.lane = best; out.lines.push(ok ? `You took ${near.id === 'back' ? 'the cutback' : near.id === 'hole' ? 'the called hole' : 'the edge'}, where the space was.` : `You ran ${near.id === 'back' ? 'back inside' : near.id === 'hole' ? 'at the called hole' : 'outside'}. The space was ${best.id === 'back' ? 'on the cutback' : best.id === 'hole' ? 'in the called hole' : 'on the edge'}.`);
    out.lines.push(y >= 3.5 ? 'One cut and straight up the field.' : y < 1 ? 'A hole closes in half a second. Hit it at full speed.' : 'Push the stick to its edge and sprint through it.');
    return out;
  }
  const h = look.men.length; for (const id of look.men) out.tags.push({ id, text: `${Math.round(Math.hypot(where(out.t, id).d - at.d, where(out.t, id).u - at.u))} yards away`, tone: 'key' });
  const n = box(sim).length; out.boxAt = n; out.men = look.men;
  out.lines.push(h === 2 ? 'Both safeties were this far away when you hit the line.' : 'He was the last man between you and the end zone.'); out.lines.push(y >= 3.5 ? `${Math.round(y)} yards because nobody extra was there.` : 'The numbers were right. Go through the line at full speed.');
  return out;
}

/** 0 to 3 marks for a lesson, from what was understood and what was done. */
export function marks(score) { const r = score.read[1] ? score.read[0] / score.read[1] : 0, p = score.play[1] ? score.play[0] / score.play[1] : 0; return { read: r, play: p, passed: r >= 0.6, both: clamp01(r) * 0.6 + clamp01(p) * 0.4 }; }
