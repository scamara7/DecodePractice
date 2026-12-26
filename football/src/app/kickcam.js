// Which camera a kick wants, and what that camera has to know. Used by show.js.
const K = { x: 0, z: 0, yaw: 0, place: false, away: false };
/** Where the ball is kicked from and where it is aimed; null when the play is no kick. */
export function kickOf(sp) {
  if (!sp) return null; K.x = sp.spot.x; K.z = sp.spot.z; K.yaw = sp.yaw - (sp.meter || sp.away ? sp.aim * sp.turnMax * 0.8 : 0); K.place = sp.kind === 'fieldgoal' || sp.kind === 'pat'; K.away = sp.away; return K;
}
/** Behind the kicker, or behind the returner when he is ours. True when the kick has chosen the shot. */
export function kickShot(sim, d) {
  const g = sim.game, sp = sim.play.special, c = sim.carrier(), user = sim.settings.user, place = sp.kind === 'fieldgoal' || sp.kind === 'pat', recv = user !== null && user !== sim.play.offTeam;
  if (g.phase === 'presnap') { const want = !recv ? 'kick' : place ? 'defense' : 'field'; d.go(want, { cut: d.shot !== want }); return true; }
  if (g.phase !== 'live') return place || !(g.result?.by >= 0); // the pile and the man, as after any play
  if (place && recv && !sp.away) return true; // he rushes from behind his own man, and the picture changes with the kick
  if (place && recv && d.shot === 'defense') { d.go('kick', { cut: true }); return true; }
  if (sp.away && !place && user === sim.play.offTeam && (c ? c.team !== user : sp.kind === 'punt' || sim.play.t > 1.1)) d.go('cover'); // on a kickoff the ball is seen off first
  else if (c && c.ai.runner && sp.away) d.go('run', { cut: d.shot === 'kickAir' && c.team !== sim.play.offTeam });
  else if (place && !sp.blocked) d.go('kick'); else if (recv) d.go('field'); else if (sp.away) d.go('kickAir');
  return true;
}
